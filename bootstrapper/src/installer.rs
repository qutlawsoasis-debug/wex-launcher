//! Backend installer & bootstrapper worker:
//! - Installed state / version detection
//! - Manifest fetch with fast timeout for launch splash
//! - HTTPS streaming download + Ed25519 minisign verification
//! - Silent NSIS install/update + self-copy to Wex.exe + shortcut wiring

use base64::Engine;
use serde::{Deserialize, Serialize};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::Sender;
use std::sync::Arc;
use std::time::{Duration, Instant};

pub const LATEST_JSON_URL: &str =
    "https://github.com/qutlawsoasis-debug/wex-launcher/releases/latest/download/latest.json";

/// Exact minisign public key from wex-launcher/app/src-tauri/tauri.conf.json.
pub const UPDATER_PUBKEY_B64: &str =
    "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IDg1NzVFNTE2RkUyNDVBRjgKUldUNFdpVCtGdVYxaFNqTWpsRWZ6RWt3RURlTHlKNDkvY2QyUjNUWXhOMW9CRDFtaW5qdFNXRVcK";

pub const BOOTSTRAP_EXE_NAME: &str = "Wex.exe";
pub const APP_EXE_NAME: &str = "wex-app.exe";
const BOOTSTRAP_META_FILE: &str = "wex-bootstrap.json";

#[derive(Debug, Clone, Deserialize)]
pub struct LatestManifest {
    pub version: String,
    #[serde(default)]
    #[allow(dead_code)]
    pub notes: String,
    #[serde(default)]
    #[allow(dead_code)]
    pub pub_date: String,
    pub platforms: Platforms,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Platforms {
    #[serde(rename = "windows-x86_64")]
    pub win_x64: PlatformAsset,
}

#[derive(Debug, Clone, Deserialize)]
pub struct PlatformAsset {
    pub signature: String,
    pub url: String,
}

#[derive(Debug, Clone)]
pub struct ReleaseInfo {
    pub version: String,
    #[allow(dead_code)]
    pub notes: String,
    pub url: String,
    pub signature_b64: String,
    /// Present when a matching setup.exe + .sig was discovered right next to WexSetup.exe.
    pub local_setup: Option<PathBuf>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct BootstrapMeta {
    version: String,
}

#[derive(Debug, Clone)]
pub struct InstalledInfo {
    pub install_dir: PathBuf,
    pub version: Option<String>,
}

#[derive(Debug, Clone)]
pub enum WorkerMsg {
    ManifestLoaded(Result<ReleaseInfo, String>),
    Phase {
        step: u8, // 0=download, 1=verify, 2=install
        detail: String,
    },
    DownloadProgress {
        downloaded: u64,
        total: Option<u64>,
        speed_bps: f64,
    },
    Done {
        version: String,
        install_dir: PathBuf,
        launched: bool,
    },
    Cancelled,
    Failed(String),
}

pub fn default_install_dir() -> PathBuf {
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        return PathBuf::from(local).join("Wex");
    }
    PathBuf::from(r"C:\Wex")
}

/// Detects whether Wex is already installed (either right beside this executable or via registry / default dir).
pub fn detect_installed() -> Option<InstalledInfo> {
    // 1. If we're already running from inside the Wex install dir (e.g. Wex.exe beside wex-app.exe).
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            if dir.join(APP_EXE_NAME).exists() {
                let version = read_installed_version(dir);
                return Some(InstalledInfo {
                    install_dir: dir.to_path_buf(),
                    version,
                });
            }
        }
    }

    // 2. Check Tauri NSIS uninstall registry entry.
    for key in [
        r"Software\Microsoft\Windows\CurrentVersion\Uninstall\Wex",
        r"Software\Microsoft\Windows\CurrentVersion\Uninstall\net.auramc.wex",
    ] {
        if let Some(loc) = crate::win::read_hkcu_string(key, "InstallLocation") {
            let dir = PathBuf::from(loc.trim().trim_matches('"'));
            if dir.join(APP_EXE_NAME).exists() {
                let version = crate::win::read_hkcu_string(key, "DisplayVersion")
                    .or_else(|| read_meta_version(&dir));
                return Some(InstalledInfo {
                    install_dir: dir,
                    version,
                });
            }
        }
    }

    // 3. Fallback to default %LOCALAPPDATA%\Wex.
    let def = default_install_dir();
    if def.join(APP_EXE_NAME).exists() {
        let version = read_installed_version(&def);
        return Some(InstalledInfo {
            install_dir: def,
            version,
        });
    }

    None
}

fn read_installed_version(dir: &Path) -> Option<String> {
    read_meta_version(dir).or_else(|| {
        for key in [
            r"Software\Microsoft\Windows\CurrentVersion\Uninstall\Wex",
            r"Software\Microsoft\Windows\CurrentVersion\Uninstall\net.auramc.wex",
        ] {
            if let Some(v) = crate::win::read_hkcu_string(key, "DisplayVersion") {
                if !v.trim().is_empty() {
                    return Some(v.trim().to_string());
                }
            }
        }
        None
    })
}

fn read_meta_version(dir: &Path) -> Option<String> {
    let raw = std::fs::read_to_string(dir.join(BOOTSTRAP_META_FILE)).ok()?;
    let meta: BootstrapMeta = serde_json::from_str(&raw).ok()?;
    let v = meta.version.trim();
    if v.is_empty() {
        None
    } else {
        Some(v.to_string())
    }
}

fn write_meta_version(dir: &Path, version: &str) {
    let meta = BootstrapMeta {
        version: version.trim().to_string(),
    };
    if let Ok(json) = serde_json::to_string_pretty(&meta) {
        let _ = std::fs::write(dir.join(BOOTSTRAP_META_FILE), json);
    }
}

/// Returns true if `remote` is strictly newer than `installed` (supports `v1.2.3` and `1.2.3`).
pub fn is_newer_version(installed: Option<&str>, remote: &str) -> bool {
    let Some(inst) = installed else {
        return true;
    };
    let parse = |s: &str| -> Option<(u64, u64, u64)> {
        let clean = s.trim().trim_start_matches(['v', 'V']);
        let core = clean.split(['-', '+']).next()?;
        let mut it = core.split('.');
        let major = it.next()?.parse().ok()?;
        let minor = it.next().unwrap_or("0").parse().ok()?;
        let patch = it.next().unwrap_or("0").parse().ok()?;
        Some((major, minor, patch))
    };
    match (parse(inst), parse(remote)) {
        (Some(a), Some(b)) => b > a,
        _ => inst.trim() != remote.trim(),
    }
}

/// Checks if an official `*-setup.exe` with companion `.sig` sits beside this executable.
fn find_local_bundle() -> Option<(PathBuf, String, String)> {
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?;
    let self_name = exe.file_name()?.to_string_lossy().to_lowercase();
    let entries = std::fs::read_dir(dir).ok()?;
    for entry in entries.flatten() {
        let path = entry.path();
        let name = path.file_name()?.to_string_lossy().to_string();
        let lower = name.to_lowercase();
        if lower == self_name || !lower.ends_with("-setup.exe") || !lower.starts_with("wex_") {
            continue;
        }
        let sig_path = PathBuf::from(format!("{}.sig", path.display()));
        if !sig_path.exists() {
            continue;
        }
        let sig_b64 = std::fs::read_to_string(&sig_path).ok()?.trim().to_string();
        let ver = name
            .strip_prefix("Wex_")
            .or_else(|| name.strip_prefix("wex_"))
            .and_then(|s| s.split('_').next())
            .unwrap_or("local")
            .to_string();
        return Some((path, sig_b64, ver));
    }
    None
}

pub fn fetch_release_info(timeout_secs: u64) -> Result<ReleaseInfo, String> {
    if let Some((local, sig_b64, version)) = find_local_bundle() {
        return Ok(ReleaseInfo {
            version,
            notes: "Найден локальный подписанный установщик рядом с WexSetup.exe.".into(),
            url: String::new(),
            signature_b64: sig_b64,
            local_setup: Some(local),
        });
    }

    let agent = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(timeout_secs.min(8)))
        .timeout_read(Duration::from_secs(timeout_secs))
        .build();
    let resp = agent
        .get(LATEST_JSON_URL)
        .set("User-Agent", "WexBootstrap/0.2")
        .call()
        .map_err(|e| format!("Не удалось проверить последнюю версию: {e}"))?;
    let manifest: LatestManifest = resp
        .into_json()
        .map_err(|e| format!("Не удалось прочитать latest.json: {e}"))?;
    Ok(ReleaseInfo {
        version: manifest.version,
        notes: manifest.notes.trim().to_string(),
        url: manifest.platforms.win_x64.url,
        signature_b64: manifest.platforms.win_x64.signature,
        local_setup: None,
    })
}

/// Verifies a file's raw bytes against the Tauri updater minisign signature (base64-encoded).
pub fn verify_minisign(data: &[u8], signature_b64: &str, pubkey_b64: &str) -> Result<(), String> {
    let pk_raw = base64::engine::general_purpose::STANDARD
        .decode(pubkey_b64.trim())
        .map_err(|e| format!("Неверный формат публичного ключа: {e}"))?;
    let pk_str = String::from_utf8(pk_raw).map_err(|e| format!("Публичный ключ не в UTF-8: {e}"))?;
    let pk = minisign_verify::PublicKey::decode(&pk_str)
        .map_err(|e| format!("Ошибка разбора ключа: {e}"))?;

    let sig_raw = base64::engine::general_purpose::STANDARD
        .decode(signature_b64.trim())
        .map_err(|e| format!("Неверный формат подписи: {e}"))?;
    let sig_str = String::from_utf8(sig_raw).map_err(|e| format!("Подпись не в UTF-8: {e}"))?;
    let sig = minisign_verify::Signature::decode(&sig_str)
        .map_err(|e| format!("Ошибка разбора подписи: {e}"))?;

    pk.verify(data, &sig, false)
        .map_err(|e| format!("Подпись установщика не прошла проверку: {e}"))
}

pub fn format_bytes(b: u64) -> String {
    let mb = b as f64 / (1024.0 * 1024.0);
    if mb >= 1.0 {
        format!("{mb:.1} МБ")
    } else {
        format!("{:.0} КБ", (b as f64 / 1024.0).max(1.0))
    }
}

pub fn format_speed(bps: f64) -> String {
    let mb = bps / (1024.0 * 1024.0);
    if mb >= 1.0 {
        format!("{mb:.1} МБ/с")
    } else {
        format!("{:.0} КБ/с", (bps / 1024.0).max(1.0))
    }
}

/// Copies the running bootstrapper binary into `<install_dir>\Wex.exe` and re-points
/// Desktop & Start Menu `Wex.lnk` shortcuts so every future launch runs the updater splash first.
pub fn wire_bootstrapper_and_shortcuts(install_dir: &Path, desktop_shortcut: bool) {
    let target_bootstrap = install_dir.join(BOOTSTRAP_EXE_NAME);
    if let Ok(cur_exe) = std::env::current_exe() {
        if normalize_path(&cur_exe) != normalize_path(&target_bootstrap) {
            let _ = std::fs::copy(&cur_exe, &target_bootstrap);
        }
    }

    let launch_target = if target_bootstrap.exists() {
        target_bootstrap.as_path()
    } else {
        return;
    };
    let icon_exe = install_dir.join(APP_EXE_NAME);
    let icon_opt = if icon_exe.exists() {
        Some(icon_exe.as_path())
    } else {
        Some(launch_target)
    };

    if let Some(desk) = crate::win::desktop_dir() {
        let lnk = desk.join("Wex.lnk");
        if desktop_shortcut {
            let _ = crate::win::create_shortcut(&lnk, launch_target, install_dir, icon_opt, "Wex Launcher");
        } else if lnk.exists() {
            let _ = std::fs::remove_file(lnk);
        }
    }

    if let Some(programs) = crate::win::start_menu_programs_dir() {
        let lnk = programs.join("Wex.lnk");
        if lnk.exists() {
            let _ = crate::win::create_shortcut(&lnk, launch_target, install_dir, icon_opt, "Wex Launcher");
        } else {
            let nested = programs.join("Wex").join("Wex.lnk");
            if nested.exists() {
                let _ = crate::win::create_shortcut(&nested, launch_target, install_dir, icon_opt, "Wex Launcher");
            }
        }
    }
}

#[derive(Debug, Clone)]
pub struct InstallOptions {
    pub info: ReleaseInfo,
    pub install_dir: PathBuf,
    pub desktop_shortcut: bool,
    pub launch_after: bool,
    pub is_update: bool,
    pub forward_args: Vec<String>,
}

pub fn run_install(opts: InstallOptions, tx: Sender<WorkerMsg>, cancel: Arc<AtomicBool>) {
    let temp_dir = std::env::temp_dir().join("wex-setup-cache");
    let _ = std::fs::create_dir_all(&temp_dir);
    let mut downloaded_temp: Option<PathBuf> = None;

    let setup_path = if let Some(local) = opts.info.local_setup.clone() {
        let _ = tx.send(WorkerMsg::Phase {
            step: 0,
            detail: "Используется локальный файл".into(),
        });
        let _ = tx.send(WorkerMsg::DownloadProgress {
            downloaded: 1,
            total: Some(1),
            speed_bps: 0.0,
        });
        local
    } else {
        let _ = tx.send(WorkerMsg::Phase {
            step: 0,
            detail: format!("Загрузка v{}…", opts.info.version),
        });
        let part_path = temp_dir.join(format!("Wex_{}_x64-setup.exe.part", opts.info.version));
        let final_path = temp_dir.join(format!("Wex_{}_x64-setup.exe", opts.info.version));
        let _ = std::fs::remove_file(&part_path);
        let _ = std::fs::remove_file(&final_path);

        let agent = ureq::AgentBuilder::new()
            .timeout_connect(Duration::from_secs(12))
            .timeout_read(Duration::from_secs(30))
            .build();
        let resp = match agent
            .get(&opts.info.url)
            .set("User-Agent", "WexBootstrap/0.2")
            .call()
        {
            Ok(r) => r,
            Err(e) => {
                let _ = tx.send(WorkerMsg::Failed(format!("Ошибка загрузки: {e}")));
                return;
            }
        };
        let total = resp
            .header("Content-Length")
            .and_then(|s| s.parse::<u64>().ok())
            .filter(|&v| v > 0);

        let mut file = match std::fs::File::create(&part_path) {
            Ok(f) => f,
            Err(e) => {
                let _ = tx.send(WorkerMsg::Failed(format!("Не удалось создать временный файл: {e}")));
                return;
            }
        };
        let mut reader = resp.into_reader();
        let mut buf = [0u8; 32 * 1024];
        let mut downloaded: u64 = 0;
        let started = Instant::now();
        let mut last_emit = Instant::now() - Duration::from_secs(1);

        loop {
            if cancel.load(Ordering::Relaxed) {
                drop(file);
                let _ = std::fs::remove_file(&part_path);
                let _ = tx.send(WorkerMsg::Cancelled);
                return;
            }
            match reader.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => {
                    if let Err(e) = file.write_all(&buf[..n]) {
                        drop(file);
                        let _ = std::fs::remove_file(&part_path);
                        let _ = tx.send(WorkerMsg::Failed(format!("Ошибка записи на диск: {e}")));
                        return;
                    }
                    downloaded += n as u64;
                    if last_emit.elapsed() >= Duration::from_millis(45) {
                        last_emit = Instant::now();
                        let elapsed = started.elapsed().as_secs_f64().max(0.05);
                        let _ = tx.send(WorkerMsg::DownloadProgress {
                            downloaded,
                            total,
                            speed_bps: downloaded as f64 / elapsed,
                        });
                    }
                }
                Err(e) => {
                    drop(file);
                    let _ = std::fs::remove_file(&part_path);
                    let _ = tx.send(WorkerMsg::Failed(format!("Соединение прервалось: {e}")));
                    return;
                }
            }
        }
        let elapsed = started.elapsed().as_secs_f64().max(0.05);
        let _ = tx.send(WorkerMsg::DownloadProgress {
            downloaded,
            total: total.or(Some(downloaded)),
            speed_bps: downloaded as f64 / elapsed,
        });
        drop(file);
        if let Err(e) = std::fs::rename(&part_path, &final_path) {
            let _ = std::fs::remove_file(&part_path);
            let _ = tx.send(WorkerMsg::Failed(format!("Не удалось сохранить файл: {e}")));
            return;
        }
        downloaded_temp = Some(final_path.clone());
        final_path
    };

    if cancel.load(Ordering::Relaxed) {
        if let Some(t) = downloaded_temp {
            let _ = std::fs::remove_file(t);
        }
        let _ = tx.send(WorkerMsg::Cancelled);
        return;
    }

    // Step 1: cryptographic minisign verification (Ed25519).
    let _ = tx.send(WorkerMsg::Phase {
        step: 1,
        detail: "Проверка цифровой подписи…".into(),
    });
    let bytes = match std::fs::read(&setup_path) {
        Ok(b) => b,
        Err(e) => {
            if let Some(t) = downloaded_temp {
                let _ = std::fs::remove_file(t);
            }
            let _ = tx.send(WorkerMsg::Failed(format!("Не удалось прочитать установщик: {e}")));
            return;
        }
    };
    if let Err(e) = verify_minisign(&bytes, &opts.info.signature_b64, UPDATER_PUBKEY_B64) {
        if let Some(t) = downloaded_temp {
            let _ = std::fs::remove_file(t);
        }
        let _ = tx.send(WorkerMsg::Failed(e));
        return;
    }
    drop(bytes);

    // Step 2: run official Tauri NSIS installer silently (/S).
    let _ = tx.send(WorkerMsg::Phase {
        step: 2,
        detail: if opts.is_update {
            "Установка обновления…".into()
        } else {
            "Распаковка файлов и ярлыки…".into()
        },
    });
    if opts.is_update {
        crate::win::stop_running_wex();
    }

    let mut cmd = std::process::Command::new(&setup_path);
    cmd.arg("/S");
    let def = default_install_dir();
    if normalize_path(&opts.install_dir) != normalize_path(&def) {
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            let raw = format!(
                "/D={}",
                opts.install_dir.to_string_lossy().trim_end_matches('\\')
            );
            cmd.raw_arg(raw);
        }
        #[cfg(not(windows))]
        {
            cmd.arg(format!("/D={}", opts.install_dir.display()));
        }
    }
    let status = match cmd.status() {
        Ok(s) => s,
        Err(e) => {
            if let Some(t) = downloaded_temp {
                let _ = std::fs::remove_file(t);
            }
            let _ = tx.send(WorkerMsg::Failed(format!("Не удалось запустить установщик: {e}")));
            return;
        }
    };
    if let Some(t) = downloaded_temp {
        let _ = std::fs::remove_file(t);
    }
    if !status.success() {
        let code = status
            .code()
            .map(|c| c.to_string())
            .unwrap_or_else(|| "?".into());
        let _ = tx.send(WorkerMsg::Failed(format!(
            "Установщик завершился с ошибкой (код {code})"
        )));
        return;
    }

    let target_exe = opts.install_dir.join(APP_EXE_NAME);
    if !target_exe.exists() {
        let _ = tx.send(WorkerMsg::Failed(format!(
            "Установка завершилась, но файл не найден: {}",
            target_exe.display()
        )));
        return;
    }

    // Persist version and wire Wex.exe as the single launcher entry point for future runs.
    write_meta_version(&opts.install_dir, &opts.info.version);
    wire_bootstrapper_and_shortcuts(&opts.install_dir, opts.desktop_shortcut);

    let launched = if opts.launch_after {
        crate::win::launch_wex(&opts.install_dir, &opts.forward_args).is_ok()
    } else {
        false
    };

    let _ = tx.send(WorkerMsg::Done {
        version: opts.info.version,
        install_dir: opts.install_dir,
        launched,
    });
}

fn normalize_path(p: &Path) -> String {
    p.to_string_lossy()
        .trim_end_matches(['\\', '/'])
        .to_lowercase()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn format_helpers() {
        assert_eq!(format_bytes(512), "1 КБ");
        assert_eq!(format_bytes(2048), "2 КБ");
        assert_eq!(format_bytes(8 * 1024 * 1024 + 512 * 1024), "8.5 МБ");
        assert_eq!(format_speed(1024.0 * 1024.0 * 12.34), "12.3 МБ/с");
    }

    #[test]
    fn version_comparison() {
        assert!(is_newer_version(None, "0.10.5"));
        assert!(is_newer_version(Some("0.10.4"), "0.10.5"));
        assert!(is_newer_version(Some("v0.10.4"), "0.11.0"));
        assert!(!is_newer_version(Some("0.10.5"), "0.10.5"));
        assert!(!is_newer_version(Some("0.10.6"), "0.10.5"));
    }

    #[test]
    fn pubkey_decodes_cleanly() {
        let pk_raw = base64::engine::general_purpose::STANDARD
            .decode(UPDATER_PUBKEY_B64)
            .unwrap();
        let pk_str = String::from_utf8(pk_raw).unwrap();
        assert!(minisign_verify::PublicKey::decode(&pk_str).is_ok());
    }
}
