//! Win32 helpers: native rounded window corners, dark border, folder picker, shortcuts, registry.

use std::path::{Path, PathBuf};

#[cfg(windows)]
pub fn hwnd_from_raw(raw: raw_window_handle::RawWindowHandle) -> Option<isize> {
    match raw {
        raw_window_handle::RawWindowHandle::Win32(h) => Some(h.hwnd.get()),
        _ => None,
    }
}

#[cfg(windows)]
pub fn style_window(hwnd_val: isize) {
    use windows::Win32::Foundation::{COLORREF, HWND};
    use windows::Win32::Graphics::Dwm::{
        DwmSetWindowAttribute, DWMWCP_ROUND, DWMWA_BORDER_COLOR, DWMWA_USE_IMMERSIVE_DARK_MODE,
        DWMWA_WINDOW_CORNER_PREFERENCE,
    };
    let hwnd = HWND(hwnd_val as *mut core::ffi::c_void);
    unsafe {
        let dark: u32 = 1;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_USE_IMMERSIVE_DARK_MODE,
            &dark as *const _ as *const _,
            std::mem::size_of::<u32>() as u32,
        );
        let corner = DWMWCP_ROUND.0 as u32;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            &corner as *const _ as *const _,
            std::mem::size_of::<u32>() as u32,
        );
        // Subtle crisp rim (#2A2D36 in BGR: 0x00362D2A).
        let border = COLORREF(0x0036_2D2A);
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_BORDER_COLOR,
            &border as *const _ as *const _,
            std::mem::size_of::<COLORREF>() as u32,
        );
    }
}

#[cfg(not(windows))]
pub fn style_window(_hwnd_val: isize) {}

/// Opens the modern Windows folder picker dialog (IFileOpenDialog).
#[cfg(windows)]
pub fn pick_folder(owner: Option<isize>, initial: &Path) -> Option<PathBuf> {
    use windows::core::w;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL,
        COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::UI::Shell::{
        FileOpenDialog, IFileOpenDialog, SHCreateItemFromParsingName, FOS_FORCEFILESYSTEM,
        FOS_PATHMUSTEXIST, FOS_PICKFOLDERS, SIGDN_FILESYSPATH,
    };

    unsafe {
        let init_hr = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let need_uninit = init_hr.is_ok();
        let res = (|| -> Option<PathBuf> {
            let dlg: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_ALL).ok()?;
            let opts = dlg.GetOptions().ok()?;
            let _ = dlg.SetOptions(opts | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST);
            let _ = dlg.SetTitle(w!("Выберите папку для установки Wex"));
            if initial.exists() {
                let wide = to_wide_null(initial.to_string_lossy().as_ref());
                let pcw = windows::core::PCWSTR(wide.as_ptr());
                if let Ok(item) = SHCreateItemFromParsingName::<_, _, windows::Win32::UI::Shell::IShellItem>(pcw, None) {
                    let _ = dlg.SetFolder(&item);
                }
            }
            let owner_hwnd = owner.map(|v| HWND(v as *mut core::ffi::c_void)).unwrap_or_default();
            if dlg.Show(owner_hwnd).is_err() {
                return None;
            }
            let item = dlg.GetResult().ok()?;
            let pw = item.GetDisplayName(SIGDN_FILESYSPATH).ok()?;
            let s = pw.to_string().ok();
            CoTaskMemFree(Some(pw.0 as *const _));
            s.map(PathBuf::from)
        })();
        if need_uninit {
            CoUninitialize();
        }
        res
    }
}

#[cfg(not(windows))]
pub fn pick_folder(_owner: Option<isize>, _initial: &Path) -> Option<PathBuf> {
    None
}

#[cfg(windows)]
pub fn desktop_dir() -> Option<PathBuf> {
    known_folder(&windows::Win32::UI::Shell::FOLDERID_Desktop)
}

#[cfg(not(windows))]
pub fn desktop_dir() -> Option<PathBuf> {
    None
}

#[cfg(windows)]
pub fn start_menu_programs_dir() -> Option<PathBuf> {
    known_folder(&windows::Win32::UI::Shell::FOLDERID_Programs)
}

#[cfg(not(windows))]
pub fn start_menu_programs_dir() -> Option<PathBuf> {
    None
}

#[cfg(windows)]
fn known_folder(id: &windows::core::GUID) -> Option<PathBuf> {
    use windows::Win32::System::Com::CoTaskMemFree;
    use windows::Win32::UI::Shell::{SHGetKnownFolderPath, KF_FLAG_DEFAULT};
    unsafe {
        let pw = SHGetKnownFolderPath(id, KF_FLAG_DEFAULT, None).ok()?;
        let s = pw.to_string().ok();
        CoTaskMemFree(Some(pw.0 as *const _));
        s.map(PathBuf::from)
    }
}

/// Reads a string value from HKCU.
#[cfg(windows)]
pub fn read_hkcu_string(subkey: &str, value_name: &str) -> Option<String> {
    use windows::core::PCWSTR;
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_SZ};
    let sub_w = to_wide_null(subkey);
    let val_w = to_wide_null(value_name);
    let mut size_bytes: u32 = 0;
    let status = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            PCWSTR(sub_w.as_ptr()),
            PCWSTR(val_w.as_ptr()),
            RRF_RT_REG_SZ,
            None,
            None,
            Some(&mut size_bytes),
        )
    };
    if status.is_err() || size_bytes < 2 {
        return None;
    }
    let mut buf = vec![0u16; (size_bytes as usize + 1) / 2];
    let status = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            PCWSTR(sub_w.as_ptr()),
            PCWSTR(val_w.as_ptr()),
            RRF_RT_REG_SZ,
            None,
            Some(buf.as_mut_ptr() as *mut _),
            Some(&mut size_bytes),
        )
    };
    if status.is_err() {
        return None;
    }
    let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    Some(String::from_utf16_lossy(&buf[..len]))
}

#[cfg(not(windows))]
pub fn read_hkcu_string(_subkey: &str, _value_name: &str) -> Option<String> {
    None
}

/// Creates or overwrites a Windows `.lnk` shortcut pointing at `target`.
#[cfg(windows)]
pub fn create_shortcut(
    lnk_path: &Path,
    target: &Path,
    work_dir: &Path,
    icon_path: Option<&Path>,
    description: &str,
) -> Result<(), String> {
    use windows::core::{Interface, PCWSTR};
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoUninitialize, IPersistFile, CLSCTX_INPROC_SERVER,
        COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::UI::Shell::{IShellLinkW, ShellLink};

    unsafe {
        let init_hr = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let need_uninit = init_hr.is_ok();
        let res = (|| -> Result<(), String> {
            let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)
                .map_err(|e| format!("ShellLink error: {e}"))?;
            let target_w = to_wide_null(target.to_string_lossy().as_ref());
            let work_w = to_wide_null(work_dir.to_string_lossy().as_ref());
            let desc_w = to_wide_null(description);
            link.SetPath(PCWSTR(target_w.as_ptr()))
                .map_err(|e| format!("SetPath error: {e}"))?;
            let _ = link.SetWorkingDirectory(PCWSTR(work_w.as_ptr()));
            let _ = link.SetDescription(PCWSTR(desc_w.as_ptr()));
            if let Some(ico) = icon_path {
                let ico_w = to_wide_null(ico.to_string_lossy().as_ref());
                let _ = link.SetIconLocation(PCWSTR(ico_w.as_ptr()), 0);
            }
            let persist: IPersistFile = link
                .cast()
                .map_err(|e| format!("IPersistFile cast error: {e}"))?;
            let lnk_w = to_wide_null(lnk_path.to_string_lossy().as_ref());
            persist
                .Save(PCWSTR(lnk_w.as_ptr()), true)
                .map_err(|e| format!("Save shortcut error: {e}"))?;
            Ok(())
        })();
        if need_uninit {
            CoUninitialize();
        }
        res
    }
}

#[cfg(not(windows))]
pub fn create_shortcut(
    _lnk_path: &Path,
    _target: &Path,
    _work_dir: &Path,
    _icon_path: Option<&Path>,
    _description: &str,
) -> Result<(), String> {
    Ok(())
}

/// Stops any running `wex-app.exe` so the NSIS update can overwrite binaries cleanly.
#[cfg(windows)]
pub fn stop_running_wex() {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let _ = std::process::Command::new("taskkill")
        .args(["/F", "/IM", "wex-app.exe"])
        .creation_flags(CREATE_NO_WINDOW)
        .status();
}

#[cfg(not(windows))]
pub fn stop_running_wex() {}

#[cfg(windows)]
fn to_wide_null(s: &str) -> Vec<u16> {
    let mut v: Vec<u16> = s.encode_utf16().collect();
    v.push(0);
    v
}

pub fn open_folder(path: &Path) {
    let _ = std::process::Command::new("explorer.exe").arg(path).spawn();
}

pub fn launch_wex(install_dir: &Path, args: &[String]) -> Result<(), String> {
    let exe = install_dir.join("wex-app.exe");
    if !exe.exists() {
        return Err(format!("Не найден {}", exe.display()));
    }
    std::process::Command::new(&exe)
        .args(args)
        .current_dir(install_dir)
        .spawn()
        .map_err(|e| format!("Не удалось запустить Wex: {e}"))?;
    Ok(())
}
