#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod installer;
mod win;

use eframe::egui::{
    self, Align, Align2, Color32, FontData, FontDefinitions, FontFamily, FontId, Frame, Margin,
    Painter, Pos2, Rect, Rounding, Sense, Stroke, TextureHandle, Vec2,
};
use installer::{
    default_install_dir, detect_installed, fetch_release_info, format_bytes, format_speed,
    is_newer_version, run_install, wire_bootstrapper_and_shortcuts, InstallOptions, InstalledInfo,
    ReleaseInfo, WorkerMsg,
};
use raw_window_handle::HasWindowHandle;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver};
use std::sync::Arc;
use std::time::{Duration, Instant};

// Installer window dimensions (first run).
const INSTALL_W: f32 = 460.0;
const INSTALL_H: f32 = 368.0;
const TOP_H: f32 = 52.0;

// Compact Discord-style splash/updater window dimensions (subsequent launches).
const SPLASH_W: f32 = 300.0;
const SPLASH_H: f32 = 316.0;

// Flat, calm dark palette.
const C_BG: Color32 = Color32::from_rgb(0x11, 0x11, 0x13);
const C_CARD: Color32 = Color32::from_rgb(0x19, 0x19, 0x1C);
const C_BTN_SEC: Color32 = Color32::from_rgb(0x23, 0x23, 0x27);
const C_BTN_SEC_HI: Color32 = Color32::from_rgb(0x2C, 0x2C, 0x31);
const C_EDGE: Color32 = Color32::from_rgb(0x27, 0x27, 0x2B);
const C_DIV: Color32 = Color32::from_rgb(0x24, 0x24, 0x28);
const C_LABEL: Color32 = Color32::from_rgb(0xF5, 0xF5, 0xF7);
const C_LABEL2: Color32 = Color32::from_rgb(0xA1, 0xA1, 0xAA);
const C_LABEL3: Color32 = Color32::from_rgb(0x71, 0x71, 0x7A);
const C_BLUE: Color32 = Color32::from_rgb(0x0A, 0x6F, 0xE0);
const C_BLUE_HI: Color32 = Color32::from_rgb(0x18, 0x7E, 0xF0);
const C_GREEN: Color32 = Color32::from_rgb(0x30, 0xD1, 0x58);
const C_RED: Color32 = Color32::from_rgb(0xFF, 0x45, 0x3A);
const C_TRACK: Color32 = Color32::from_rgb(0x26, 0x26, 0x2C);

const ICON_PNG: &[u8] = include_bytes!("../assets/wex_256.png");
const FONT_REG: &[u8] = include_bytes!("../assets/fonts/Onest-Regular.ttf");
const FONT_MED: &[u8] = include_bytes!("../assets/fonts/Onest-Medium.ttf");
const FONT_SEMI: &[u8] = include_bytes!("../assets/fonts/Onest-SemiBold.ttf");
const FONT_BOLD: &[u8] = include_bytes!("../assets/fonts/Onest-Bold.ttf");

fn stroke(w: f32, c: Color32) -> Stroke {
    Stroke::new(w, c)
}

fn fam(name: &'static str) -> FontFamily {
    FontFamily::Name(name.into())
}
fn f_reg(sz: f32) -> FontId {
    FontId::new(sz, FontFamily::Proportional)
}
fn f_med(sz: f32) -> FontId {
    FontId::new(sz, fam("medium"))
}
fn f_semi(sz: f32) -> FontId {
    FontId::new(sz, fam("semibold"))
}
fn f_bold(sz: f32) -> FontId {
    FontId::new(sz, fam("bold"))
}

fn setup_fonts(ctx: &egui::Context) {
    let mut fonts = FontDefinitions::default();
    fonts
        .font_data
        .insert("onest_reg".into(), FontData::from_static(FONT_REG));
    fonts
        .font_data
        .insert("onest_med".into(), FontData::from_static(FONT_MED));
    fonts
        .font_data
        .insert("onest_semi".into(), FontData::from_static(FONT_SEMI));
    fonts
        .font_data
        .insert("onest_bold".into(), FontData::from_static(FONT_BOLD));

    fonts
        .families
        .entry(FontFamily::Proportional)
        .or_default()
        .insert(0, "onest_reg".into());
    fonts
        .families
        .insert(fam("medium"), vec!["onest_med".into(), "onest_reg".into()]);
    fonts
        .families
        .insert(fam("semibold"), vec!["onest_semi".into(), "onest_reg".into()]);
    fonts
        .families
        .insert(fam("bold"), vec!["onest_bold".into(), "onest_reg".into()]);
    ctx.set_fonts(fonts);
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum AppMode {
    Install,
    Splash,
}

#[derive(Clone, Debug, PartialEq)]
enum Stage {
    // Install mode stages
    Welcome,
    Installing {
        step: u8,
        detail: String,
        downloaded: u64,
        total: Option<u64>,
        speed_bps: f64,
    },
    Done {
        version: String,
        install_dir: PathBuf,
        launched: bool,
    },
    Error(String),

    // Splash (Discord-style) stages
    SplashChecking,
    SplashUpdating {
        version: String,
        step: u8,
        detail: String,
        downloaded: u64,
        total: Option<u64>,
        speed_bps: f64,
    },
    SplashLaunching {
        version: String,
    },
}

struct WexApp {
    mode: AppMode,
    installed: Option<InstalledInfo>,
    forward_args: Vec<String>,
    started_at: Instant,
    launch_at: Option<Instant>,

    hwnd: Option<isize>,
    styled: bool,
    icon_tex: Option<TextureHandle>,

    release: Option<ReleaseInfo>,
    loading_manifest: bool,
    manifest_err: Option<String>,

    install_dir: PathBuf,
    desktop_shortcut: bool,
    launch_after: bool,

    stage: Stage,
    cancel: Option<Arc<AtomicBool>>,
    rx: Receiver<WorkerMsg>,
    tx: mpsc::Sender<WorkerMsg>,

    dump_path: Option<PathBuf>,
    dump_frames: u32,
}

impl WexApp {
    fn new(
        cc: &eframe::CreationContext<'_>,
        mode: AppMode,
        installed: Option<InstalledInfo>,
        forward_args: Vec<String>,
        preview_state: Option<String>,
    ) -> Self {
        setup_fonts(&cc.egui_ctx);
        let mut visuals = egui::Visuals::dark();
        visuals.panel_fill = C_BG;
        visuals.window_fill = C_BG;
        visuals.override_text_color = Some(C_LABEL);
        cc.egui_ctx.set_visuals(visuals);

        let icon_tex = image::load_from_memory(ICON_PNG).ok().map(|img| {
            let rgba = img.to_rgba8();
            let sz = [rgba.width() as usize, rgba.height() as usize];
            let ci = egui::ColorImage::from_rgba_unmultiplied(sz, rgba.as_raw());
            cc.egui_ctx
                .load_texture("wex_w", ci, egui::TextureOptions::LINEAR)
        });

        let hwnd = cc
            .window_handle()
            .ok()
            .and_then(|h| win::hwnd_from_raw(h.as_raw()));
        if let Some(h) = hwnd {
            win::style_window(h);
        }

        let (tx, rx) = mpsc::channel();
        let dump_path = std::env::var_os("WEX_INSTALLER_DUMP").map(PathBuf::from);
        let install_dir = installed
            .as_ref()
            .map(|i| i.install_dir.clone())
            .unwrap_or_else(default_install_dir);
        let initial_stage = match mode {
            AppMode::Install => Stage::Welcome,
            AppMode::Splash => Stage::SplashChecking,
        };

        let mut app = Self {
            mode,
            installed,
            forward_args,
            started_at: Instant::now(),
            launch_at: None,
            hwnd,
            styled: hwnd.is_some(),
            icon_tex,
            release: None,
            loading_manifest: true,
            manifest_err: None,
            install_dir,
            desktop_shortcut: true,
            launch_after: true,
            stage: initial_stage,
            cancel: None,
            rx,
            tx: tx.clone(),
            dump_path,
            dump_frames: 0,
        };

        if let Some(state) = preview_state {
            app.apply_preview(&state);
        } else {
            let timeout = if mode == AppMode::Splash { 6 } else { 15 };
            std::thread::spawn(move || {
                let _ = tx.send(WorkerMsg::ManifestLoaded(fetch_release_info(timeout)));
            });
        }
        app
    }

    fn apply_preview(&mut self, state: &str) {
        self.loading_manifest = false;
        self.release = Some(ReleaseInfo {
            version: "0.10.5".into(),
            notes: String::new(),
            url: String::new(),
            signature_b64: String::new(),
            local_setup: None,
        });
        self.stage = match state {
            "downloading" => Stage::Installing {
                step: 0,
                detail: "Wex_0.10.5_x64-setup.exe".into(),
                downloaded: 5_200_000,
                total: Some(8_100_000),
                speed_bps: 12_400_000.0,
            },
            "verifying" => Stage::Installing {
                step: 1,
                detail: "Проверка цифровой подписи…".into(),
                downloaded: 8_100_000,
                total: Some(8_100_000),
                speed_bps: 0.0,
            },
            "done" => Stage::Done {
                version: "0.10.5".into(),
                install_dir: self.install_dir.clone(),
                launched: false,
            },
            "error" => Stage::Error("Не удалось подключиться к GitHub Releases.".into()),
            "splash_checking" => Stage::SplashChecking,
            "splash_updating" => Stage::SplashUpdating {
                version: "0.10.6".into(),
                step: 0,
                detail: "Скачивание обновления v0.10.6…".into(),
                downloaded: 4_800_000,
                total: Some(8_200_000),
                speed_bps: 11_200_000.0,
            },
            "splash_launching" => Stage::SplashLaunching {
                version: "0.10.5".into(),
            },
            _ => match self.mode {
                AppMode::Splash => Stage::SplashChecking,
                AppMode::Install => Stage::Welcome,
            },
        };
    }

    fn start_install(&mut self) {
        let Some(info) = self.release.clone() else {
            self.refresh_manifest();
            return;
        };
        let cancel = Arc::new(AtomicBool::new(false));
        self.cancel = Some(cancel.clone());
        self.stage = Stage::Installing {
            step: 0,
            detail: "Подготовка…".into(),
            downloaded: 0,
            total: None,
            speed_bps: 0.0,
        };
        let opts = InstallOptions {
            info,
            install_dir: self.install_dir.clone(),
            desktop_shortcut: self.desktop_shortcut,
            launch_after: self.launch_after,
            is_update: false,
            forward_args: self.forward_args.clone(),
        };
        let tx = self.tx.clone();
        std::thread::spawn(move || run_install(opts, tx, cancel));
    }

    fn start_splash_update(&mut self, info: ReleaseInfo) {
        let cancel = Arc::new(AtomicBool::new(false));
        self.cancel = Some(cancel.clone());
        let ver = info.version.clone();
        self.stage = Stage::SplashUpdating {
            version: ver.clone(),
            step: 0,
            detail: format!("Скачивание обновления v{ver}…"),
            downloaded: 0,
            total: None,
            speed_bps: 0.0,
        };
        let opts = InstallOptions {
            info,
            install_dir: self.install_dir.clone(),
            desktop_shortcut: true,
            launch_after: false, // We transition to SplashLaunching cleanly before exit.
            is_update: true,
            forward_args: self.forward_args.clone(),
        };
        let tx = self.tx.clone();
        std::thread::spawn(move || run_install(opts, tx, cancel));
    }

    fn schedule_launch(&mut self, version: String) {
        self.stage = Stage::SplashLaunching { version };
        // Keep the splash visible briefly so it never flickers harshly.
        let min_elapsed = Duration::from_millis(550);
        let elapsed = self.started_at.elapsed();
        let delay = if elapsed < min_elapsed {
            min_elapsed - elapsed
        } else {
            Duration::from_millis(200)
        };
        self.launch_at = Some(Instant::now() + delay);
    }

    fn refresh_manifest(&mut self) {
        self.loading_manifest = true;
        self.manifest_err = None;
        let tx = self.tx.clone();
        std::thread::spawn(move || {
            let _ = tx.send(WorkerMsg::ManifestLoaded(fetch_release_info(15)));
        });
    }

    fn poll_worker(&mut self, ctx: &egui::Context) {
        while let Ok(msg) = self.rx.try_recv() {
            match msg {
                WorkerMsg::ManifestLoaded(Ok(info)) => {
                    self.loading_manifest = false;
                    self.manifest_err = None;
                    if self.mode == AppMode::Splash {
                        let inst_ver = self.installed.as_ref().and_then(|i| i.version.as_deref());
                        let needs_update = info.local_setup.is_some()
                            || is_newer_version(inst_ver, &info.version);
                        if needs_update {
                            self.release = Some(info.clone());
                            self.start_splash_update(info);
                        } else {
                            // Ensure Wex.exe & shortcuts stay wired if user launched WexSetup.exe directly.
                            wire_bootstrapper_and_shortcuts(&self.install_dir, true);
                            let ver = inst_ver
                                .unwrap_or(&info.version)
                                .to_string();
                            self.release = Some(info);
                            self.schedule_launch(ver);
                        }
                    } else {
                        self.release = Some(info);
                    }
                }
                WorkerMsg::ManifestLoaded(Err(e)) => {
                    self.loading_manifest = false;
                    self.manifest_err = Some(e);
                    if self.mode == AppMode::Splash {
                        // Never block offline users — launch installed Wex right away.
                        let ver = self
                            .installed
                            .as_ref()
                            .and_then(|i| i.version.clone())
                            .unwrap_or_default();
                        self.schedule_launch(ver);
                    }
                }
                WorkerMsg::Phase { step, detail } => match &mut self.stage {
                    Stage::Installing {
                        step: cur,
                        detail: d,
                        ..
                    }
                    | Stage::SplashUpdating {
                        step: cur,
                        detail: d,
                        ..
                    } => {
                        *cur = step;
                        *d = detail;
                    }
                    _ => {}
                },
                WorkerMsg::DownloadProgress {
                    downloaded,
                    total,
                    speed_bps,
                } => match &mut self.stage {
                    Stage::Installing {
                        downloaded: d,
                        total: t,
                        speed_bps: s,
                        ..
                    }
                    | Stage::SplashUpdating {
                        downloaded: d,
                        total: t,
                        speed_bps: s,
                        ..
                    } => {
                        *d = downloaded;
                        *t = total;
                        *s = speed_bps;
                    }
                    _ => {}
                },
                WorkerMsg::Done {
                    version,
                    install_dir,
                    launched,
                } => {
                    self.cancel = None;
                    if self.mode == AppMode::Splash {
                        self.install_dir = install_dir;
                        self.schedule_launch(version);
                    } else {
                        self.stage = Stage::Done {
                            version,
                            install_dir,
                            launched,
                        };
                    }
                }
                WorkerMsg::Cancelled => {
                    self.cancel = None;
                    if self.mode == AppMode::Splash {
                        ctx.send_viewport_cmd(egui::ViewportCommand::Close);
                    } else {
                        self.stage = Stage::Welcome;
                    }
                }
                WorkerMsg::Failed(err) => {
                    self.cancel = None;
                    if self.mode == AppMode::Splash {
                        self.mode = AppMode::Install;
                        ctx.send_viewport_cmd(egui::ViewportCommand::InnerSize(Vec2::new(
                            INSTALL_W, INSTALL_H,
                        )));
                    }
                    self.stage = Stage::Error(err);
                }
            }
        }

        if let Some(at) = self.launch_at {
            if Instant::now() >= at {
                self.launch_at = None;
                let _ = win::launch_wex(&self.install_dir, &self.forward_args);
                ctx.send_viewport_cmd(egui::ViewportCommand::Close);
            } else {
                ctx.request_repaint_after(Duration::from_millis(32));
            }
        }

        if matches!(
            self.stage,
            Stage::Installing { .. }
                | Stage::SplashChecking
                | Stage::SplashUpdating { .. }
                | Stage::SplashLaunching { .. }
        ) || self.loading_manifest
        {
            ctx.request_repaint_after(Duration::from_millis(32));
        }
    }
}

impl eframe::App for WexApp {
    fn update(&mut self, ctx: &egui::Context, frame: &mut eframe::Frame) {
        if !self.styled {
            if let Ok(h) = frame.window_handle() {
                if let Some(hv) = win::hwnd_from_raw(h.as_raw()) {
                    self.hwnd = Some(hv);
                    win::style_window(hv);
                    self.styled = true;
                }
            }
        }
        self.poll_worker(ctx);

        egui::CentralPanel::default()
            .frame(Frame::none().fill(C_BG))
            .show(ctx, |ui| {
                let full = ui.max_rect();
                if self.mode == AppMode::Splash {
                    self.paint_splash(ctx, ui, full);
                } else {
                    self.paint_topbar(ctx, ui, full);
                    let body = Rect::from_min_max(
                        Pos2::new(full.left() + 24.0, full.top() + TOP_H + 10.0),
                        Pos2::new(full.right() - 24.0, full.bottom() - 22.0),
                    );
                    ui.allocate_new_ui(egui::UiBuilder::new().max_rect(body), |ui| {
                        ui.set_min_size(body.size());
                        match self.stage.clone() {
                            Stage::Welcome => self.paint_welcome(ui),
                            Stage::Installing {
                                step,
                                detail,
                                downloaded,
                                total,
                                speed_bps,
                            } => self.paint_installing(
                                ui, step, &detail, downloaded, total, speed_bps,
                            ),
                            Stage::Done {
                                version,
                                install_dir,
                                launched,
                            } => self.paint_done(ctx, ui, &version, &install_dir, launched),
                            Stage::Error(msg) => self.paint_error(ctx, ui, &msg),
                            _ => {}
                        }
                    });
                }
            });

        if let Some(path) = self.dump_path.clone() {
            self.dump_frames += 1;
            ctx.request_repaint();
            if self.dump_frames >= 5 {
                let full = ctx.screen_rect();
                let ppp = ctx.pixels_per_point();
                let w = (full.width() * ppp).round() as i32;
                let h = (full.height() * ppp).round() as i32;
                ctx.layer_painter(egui::LayerId::new(
                    egui::Order::Debug,
                    egui::Id::new("wex_dump"),
                ))
                .add(egui::PaintCallback {
                    rect: full,
                    callback: Arc::new(eframe::egui_glow::CallbackFn::new(move |_info, painter| {
                        use eframe::glow::HasContext;
                        let gl = painter.gl();
                        let mut buf = vec![0u8; (w * h * 4) as usize];
                        unsafe {
                            gl.finish();
                            gl.read_buffer(eframe::glow::BACK);
                            gl.read_pixels(
                                0,
                                0,
                                w,
                                h,
                                eframe::glow::RGBA,
                                eframe::glow::UNSIGNED_BYTE,
                                eframe::glow::PixelPackData::Slice(&mut buf),
                            );
                        }
                        let row = (w * 4) as usize;
                        let mut out = vec![0u8; buf.len()];
                        for y in 0..h as usize {
                            let src = (h as usize - 1 - y) * row;
                            out[y * row..(y + 1) * row].copy_from_slice(&buf[src..src + row]);
                        }
                        if let Some(img) = image::RgbaImage::from_raw(w as u32, h as u32, out) {
                            let _ = img.save(&path);
                        }
                        std::process::exit(0);
                    })),
                });
            }
        }
    }
}

impl WexApp {
    /// Discord-style compact splash / updater window.
    fn paint_splash(&self, ctx: &egui::Context, ui: &mut egui::Ui, full: Rect) {
        // Whole background is draggable except the close button.
        let drag = ui.interact(full, ui.id().with("splash_drag"), Sense::drag());
        if drag.drag_started() {
            ctx.send_viewport_cmd(egui::ViewportCommand::StartDrag);
        }

        let p = ui.painter();

        // Subtle close button top-right.
        let close_r = Rect::from_min_size(Pos2::new(full.right() - 34.0, full.top() + 10.0), Vec2::new(24.0, 24.0));
        let cr = ui.interact(close_r, ui.id().with("splash_close"), Sense::click());
        if cr.hovered() {
            p.rect_filled(close_r, Rounding::same(6.0), C_RED);
        }
        let cc = close_r.center();
        let ccol = if cr.hovered() { Color32::WHITE } else { C_LABEL3 };
        p.line_segment([Pos2::new(cc.x - 3.8, cc.y - 3.8), Pos2::new(cc.x + 3.8, cc.y + 3.8)], stroke(1.3, ccol));
        p.line_segment([Pos2::new(cc.x + 3.8, cc.y - 3.8), Pos2::new(cc.x - 3.8, cc.y + 3.8)], stroke(1.3, ccol));
        if cr.clicked() {
            if let Some(c) = &self.cancel {
                c.store(true, Ordering::Relaxed);
            }
            ctx.send_viewport_cmd(egui::ViewportCommand::Close);
        }

        let cx = full.center().x;

        // Centered Wex icon.
        let icon_sz = 64.0;
        let icon_r = Rect::from_center_size(Pos2::new(cx, full.top() + 106.0), Vec2::splat(icon_sz));
        if let Some(tex) = &self.icon_tex {
            p.image(tex.id(), icon_r, Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)), Color32::WHITE);
        }

        // Wordmark.
        p.text(Pos2::new(cx, icon_r.bottom() + 22.0), Align2::CENTER_CENTER, "Wex", f_bold(22.0), C_LABEL);

        // Status & progress bar.
        let bar_w = 216.0;
        let bar_r = Rect::from_center_size(Pos2::new(cx, full.bottom() - 78.0), Vec2::new(bar_w, 4.0));
        p.rect_filled(bar_r, Rounding::same(99.0), C_TRACK);

        let (status, sub, ver_label) = match &self.stage {
            Stage::SplashChecking => {
                // Smooth sliding indeterminate bar.
                let t = (self.started_at.elapsed().as_secs_f32() * 1.15) % 1.0;
                let seg_w = bar_w * 0.34;
                let x = bar_r.left() - seg_w + t * (bar_w + seg_w);
                let fill_l = x.max(bar_r.left());
                let fill_r = (x + seg_w).min(bar_r.right());
                if fill_r > fill_l {
                    p.rect_filled(
                        Rect::from_min_max(Pos2::new(fill_l, bar_r.top()), Pos2::new(fill_r, bar_r.bottom())),
                        Rounding::same(99.0),
                        C_BLUE,
                    );
                }
                let ver = self
                    .installed
                    .as_ref()
                    .and_then(|i| i.version.as_deref())
                    .map(|v| format!("v{v}"))
                    .unwrap_or_default();
                ("Проверка обновлений…".to_string(), String::new(), ver)
            }
            Stage::SplashUpdating {
                version,
                step,
                detail,
                downloaded,
                total,
                speed_bps,
            } => {
                let frac = match step {
                    0 => total
                        .map(|t| (*downloaded as f32 / t.max(1) as f32).clamp(0.0, 1.0))
                        .unwrap_or(0.25),
                    1 => 0.86,
                    _ => 0.96,
                };
                let fw = (bar_w * frac).max(6.0);
                p.rect_filled(
                    Rect::from_min_size(bar_r.min, Vec2::new(fw, bar_r.height())),
                    Rounding::same(99.0),
                    C_BLUE,
                );
                let sub = if *step == 0 {
                    let pct = (frac * 100.0).round() as u32;
                    match total {
                        Some(t) if *t > 1 && *speed_bps > 10_000.0 => {
                            format!("{} / {} · {} · {pct}%", format_bytes(*downloaded), format_bytes(*t), format_speed(*speed_bps))
                        }
                        Some(t) if *t > 1 => {
                            format!("{} / {} · {pct}%", format_bytes(*downloaded), format_bytes(*t))
                        }
                        _ => format!("{pct}%"),
                    }
                } else {
                    String::new()
                };
                (detail.clone(), sub, format!("v{version}"))
            }
            Stage::SplashLaunching { version } => {
                p.rect_filled(bar_r, Rounding::same(99.0), C_GREEN);
                let v = if version.is_empty() {
                    String::new()
                } else {
                    format!("v{version}")
                };
                ("Запуск Wex…".to_string(), String::new(), v)
            }
            _ => (String::new(), String::new(), String::new()),
        };

        p.text(Pos2::new(cx, bar_r.top() - 18.0), Align2::CENTER_CENTER, status, f_med(12.5), C_LABEL2);
        if !sub.is_empty() {
            p.text(Pos2::new(cx, bar_r.bottom() + 16.0), Align2::CENTER_CENTER, sub, f_reg(11.0), C_LABEL3);
        }
        if !ver_label.is_empty() {
            p.text(Pos2::new(cx, full.bottom() - 22.0), Align2::CENTER_CENTER, ver_label, f_reg(11.0), C_LABEL3);
        }
    }

    fn paint_topbar(&self, ctx: &egui::Context, ui: &mut egui::Ui, full: Rect) {
        let bar = Rect::from_min_size(full.min, Vec2::new(full.width(), TOP_H));
        let drag = ui.interact(
            Rect::from_min_max(bar.min, Pos2::new(bar.right() - 80.0, bar.bottom())),
            ui.id().with("drag"),
            Sense::drag(),
        );
        if drag.drag_started() {
            ctx.send_viewport_cmd(egui::ViewportCommand::StartDrag);
        }

        let p = ui.painter();
        let icon_r = Rect::from_min_size(Pos2::new(bar.left() + 24.0, bar.center().y - 12.0), Vec2::splat(24.0));
        if let Some(tex) = &self.icon_tex {
            p.image(tex.id(), icon_r, Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)), Color32::WHITE);
        }
        let title_g = p.layout_no_wrap("Wex".into(), f_bold(15.0), C_LABEL);
        let tx = icon_r.right() + 9.0;
        let ty = bar.center().y - title_g.size().y * 0.5;
        let tw = title_g.size().x;
        p.galley(Pos2::new(tx, ty), title_g, C_LABEL);

        if let Some(info) = &self.release {
            let vg = p.layout_no_wrap(format!("v{}", info.version), f_reg(12.0), C_LABEL3);
            p.galley(Pos2::new(tx + tw + 8.0, bar.center().y - vg.size().y * 0.5 + 0.5), vg, C_LABEL3);
        }

        p.line_segment(
            [Pos2::new(bar.left(), bar.bottom()), Pos2::new(bar.right(), bar.bottom())],
            stroke(1.0, C_DIV),
        );

        let btn_sz = Vec2::new(28.0, 26.0);
        let close_r = Rect::from_min_size(Pos2::new(bar.right() - 40.0, bar.center().y - 13.0), btn_sz);
        let min_r = Rect::from_min_size(Pos2::new(close_r.left() - 32.0, close_r.top()), btn_sz);

        let mr = ui.interact(min_r, ui.id().with("min"), Sense::click());
        let cr = ui.interact(close_r, ui.id().with("close"), Sense::click());
        if mr.hovered() {
            p.rect_filled(min_r, Rounding::same(6.0), C_BTN_SEC);
        }
        let mc = min_r.center();
        p.line_segment([Pos2::new(mc.x - 4.5, mc.y), Pos2::new(mc.x + 4.5, mc.y)], stroke(1.3, if mr.hovered() { C_LABEL } else { C_LABEL2 }));
        if mr.clicked() {
            ctx.send_viewport_cmd(egui::ViewportCommand::Minimized(true));
        }

        if cr.hovered() {
            p.rect_filled(close_r, Rounding::same(6.0), C_RED);
        }
        let cc = close_r.center();
        let ccol = if cr.hovered() { Color32::WHITE } else { C_LABEL2 };
        p.line_segment([Pos2::new(cc.x - 4.0, cc.y - 4.0), Pos2::new(cc.x + 4.0, cc.y + 4.0)], stroke(1.3, ccol));
        p.line_segment([Pos2::new(cc.x + 4.0, cc.y - 4.0), Pos2::new(cc.x - 4.0, cc.y + 4.0)], stroke(1.3, ccol));
        if cr.clicked() {
            if let Some(c) = &self.cancel {
                c.store(true, Ordering::Relaxed);
            }
            ctx.send_viewport_cmd(egui::ViewportCommand::Close);
        }
    }

    fn paint_welcome(&mut self, ui: &mut egui::Ui) {
        ui.label(egui::RichText::new("Установка Wex").font(f_bold(19.0)).color(C_LABEL));
        ui.add_space(4.0);
        let sub = if let Some(info) = &self.release {
            if info.local_setup.is_some() {
                "Локальный подписанный пакет рядом с установщиком.".into()
            } else {
                "Скачает актуальную сборку с GitHub Releases и проверит подпись.".into()
            }
        } else if let Some(e) = &self.manifest_err {
            e.clone()
        } else {
            "Проверяю последнюю версию…".into()
        };
        ui.add(
            egui::Label::new(
                egui::RichText::new(sub)
                    .font(f_reg(12.5))
                    .color(if self.manifest_err.is_some() { C_RED } else { C_LABEL2 }),
            )
            .wrap(),
        );
        ui.add_space(16.0);

        let card_w = ui.available_width();
        Frame::none()
            .fill(C_CARD)
            .rounding(Rounding::same(10.0))
            .stroke(stroke(1.0, C_EDGE))
            .inner_margin(Margin::symmetric(14.0, 12.0))
            .show(ui, |ui| {
                ui.set_width(card_w - 28.0);

                ui.horizontal(|ui| {
                    ui.vertical(|ui| {
                        ui.label(egui::RichText::new("Папка").font(f_semi(12.5)).color(C_LABEL));
                        let full_s = self.install_dir.to_string_lossy().to_string();
                        ui.label(egui::RichText::new(truncate_path(&full_s, 36)).font(f_reg(11.5)).color(C_LABEL2))
                            .on_hover_text(full_s);
                    });
                    ui.with_layout(egui::Layout::right_to_left(Align::Center), |ui| {
                        if secondary_btn(ui, "Изменить", Vec2::new(78.0, 26.0)) {
                            if let Some(p) = win::pick_folder(self.hwnd, &self.install_dir) {
                                let leaf = p.file_name().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
                                self.install_dir = if leaf == "wex" { p } else { p.join("Wex") };
                            }
                        }
                    });
                });

                div(ui);

                ui.horizontal(|ui| {
                    ui.label(egui::RichText::new("Ярлык на рабочем столе").font(f_med(12.5)).color(C_LABEL));
                    ui.with_layout(egui::Layout::right_to_left(Align::Center), |ui| {
                        if checkbox(ui, self.desktop_shortcut) {
                            self.desktop_shortcut = !self.desktop_shortcut;
                        }
                    });
                });

                div(ui);

                ui.horizontal(|ui| {
                    ui.label(egui::RichText::new("Запустить после установки").font(f_med(12.5)).color(C_LABEL));
                    ui.with_layout(egui::Layout::right_to_left(Align::Center), |ui| {
                        if checkbox(ui, self.launch_after) {
                            self.launch_after = !self.launch_after;
                        }
                    });
                });
            });

        let rem = ui.available_height();
        if rem > 48.0 {
            ui.add_space(rem - 42.0);
        } else {
            ui.add_space(14.0);
        }

        let (lbl, enabled) = if self.release.is_some() {
            ("Установить", true)
        } else if self.manifest_err.is_some() {
            ("Повторить", true)
        } else {
            ("Загрузка…", false)
        };
        if primary_btn(ui, lbl, enabled, ui.available_width()) {
            self.start_install();
        }
    }

    fn paint_installing(
        &mut self,
        ui: &mut egui::Ui,
        step: u8,
        detail: &str,
        downloaded: u64,
        total: Option<u64>,
        speed_bps: f64,
    ) {
        let title = match step {
            0 => "Скачивание",
            1 => "Проверка подписи",
            _ => "Установка",
        };
        ui.label(egui::RichText::new(title).font(f_bold(19.0)).color(C_LABEL));
        ui.add_space(4.0);
        ui.label(egui::RichText::new(detail).font(f_reg(12.5)).color(C_LABEL2));
        ui.add_space(18.0);

        let frac = match step {
            0 => total.map(|t| (downloaded as f32 / t.max(1) as f32).clamp(0.0, 1.0)).unwrap_or(0.25),
            1 => 0.85,
            _ => 0.95,
        };

        let card_w = ui.available_width();
        Frame::none()
            .fill(C_CARD)
            .rounding(Rounding::same(10.0))
            .stroke(stroke(1.0, C_EDGE))
            .inner_margin(Margin::symmetric(14.0, 14.0))
            .show(ui, |ui| {
                ui.set_width(card_w - 28.0);
                ui.horizontal(|ui| {
                    let left = if step == 0 {
                        match total {
                            Some(t) if t > 1 => format!("{} / {}", format_bytes(downloaded), format_bytes(t)),
                            Some(_) => "Локальный файл".into(),
                            None => format_bytes(downloaded),
                        }
                    } else if step == 1 {
                        "Ed25519 / minisign".into()
                    } else {
                        "Распаковка и ярлыки".into()
                    };
                    ui.label(egui::RichText::new(left).font(f_reg(12.0)).color(C_LABEL2));
                    ui.with_layout(egui::Layout::right_to_left(Align::Center), |ui| {
                        let pct = (frac * 100.0).round() as u32;
                        let right = if step == 0 && speed_bps > 10_000.0 {
                            format!("{} · {pct}%", format_speed(speed_bps))
                        } else {
                            format!("{pct}%")
                        };
                        ui.label(egui::RichText::new(right).font(f_semi(12.0)).color(C_LABEL));
                    });
                });
                ui.add_space(10.0);
                let (pr, _) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 6.0), Sense::hover());
                let p = ui.painter();
                p.rect_filled(pr, Rounding::same(99.0), C_TRACK);
                let fw = (pr.width() * frac).max(6.0);
                p.rect_filled(Rect::from_min_size(pr.min, Vec2::new(fw, pr.height())), Rounding::same(99.0), C_BLUE);

                ui.add_space(16.0);
                for (i, label) in ["Скачивание пакета", "Проверка подписи", "Установка Wex"].iter().enumerate() {
                    let st = (i as u8).cmp(&step);
                    let col = match st {
                        std::cmp::Ordering::Less => C_GREEN,
                        std::cmp::Ordering::Equal => C_LABEL,
                        std::cmp::Ordering::Greater => C_LABEL3,
                    };
                    let mark = match st {
                        std::cmp::Ordering::Less => "✓",
                        std::cmp::Ordering::Equal => "•",
                        std::cmp::Ordering::Greater => " ",
                    };
                    ui.horizontal(|ui| {
                        ui.add_sized([14.0, 18.0], egui::Label::new(egui::RichText::new(mark).font(f_bold(12.5)).color(col)));
                        ui.label(egui::RichText::new(*label).font(f_med(12.5)).color(col));
                    });
                    if i < 2 {
                        ui.add_space(6.0);
                    }
                }
            });

        let rem = ui.available_height();
        if rem > 40.0 {
            ui.add_space(rem - 32.0);
        }
        ui.with_layout(egui::Layout::right_to_left(Align::Center), |ui| {
            if step == 0 && secondary_btn(ui, "Отмена", Vec2::new(82.0, 30.0)) {
                if let Some(c) = &self.cancel {
                    c.store(true, Ordering::Relaxed);
                }
            }
        });
    }

    fn paint_done(&self, ctx: &egui::Context, ui: &mut egui::Ui, version: &str, dir: &PathBuf, launched: bool) {
        ui.add_space(8.0);
        let (ir, _) = ui.allocate_exact_size(Vec2::new(36.0, 36.0), Sense::hover());
        let p = ui.painter();
        p.circle_filled(ir.center(), 18.0, Color32::from_rgb(0x16, 0x2F, 0x1D));
        draw_check(p, ir.center(), 7.5, C_GREEN, 2.2);
        ui.add_space(12.0);

        ui.label(egui::RichText::new(format!("Wex {version} установлен")).font(f_bold(19.0)).color(C_LABEL));
        ui.add_space(4.0);
        ui.label(
            egui::RichText::new(if launched { "Лаунчер уже запускается." } else { "Можно запускать." })
                .font(f_reg(12.5))
                .color(C_LABEL2),
        );
        ui.add_space(16.0);

        let card_w = ui.available_width();
        Frame::none()
            .fill(C_CARD)
            .rounding(Rounding::same(10.0))
            .stroke(stroke(1.0, C_EDGE))
            .inner_margin(Margin::symmetric(14.0, 12.0))
            .show(ui, |ui| {
                ui.set_width(card_w - 28.0);
                ui.label(egui::RichText::new("Папка").font(f_semi(11.5)).color(C_LABEL3));
                ui.add_space(2.0);
                ui.label(egui::RichText::new(truncate_path(&dir.to_string_lossy(), 46)).font(f_med(12.5)).color(C_LABEL));
            });

        let rem = ui.available_height();
        if rem > 48.0 {
            ui.add_space(rem - 40.0);
        }
        ui.horizontal(|ui| {
            ui.spacing_mut().item_spacing.x = 8.0;
            let bw = (ui.available_width() - 8.0) * 0.5;
            if secondary_btn(ui, "Открыть папку", Vec2::new(bw, 36.0)) {
                win::open_folder(dir);
            }
            let lbl = if launched { "Готово" } else { "Запустить" };
            if primary_btn(ui, lbl, true, bw) {
                if !launched {
                    let _ = win::launch_wex(dir, &self.forward_args);
                }
                ctx.send_viewport_cmd(egui::ViewportCommand::Close);
            }
        });
    }

    fn paint_error(&mut self, ctx: &egui::Context, ui: &mut egui::Ui, err: &str) {
        ui.add_space(8.0);
        let (ir, _) = ui.allocate_exact_size(Vec2::new(36.0, 36.0), Sense::hover());
        let p = ui.painter();
        p.circle_filled(ir.center(), 18.0, Color32::from_rgb(0x33, 0x18, 0x18));
        let c = ir.center();
        p.line_segment([Pos2::new(c.x - 5.5, c.y - 5.5), Pos2::new(c.x + 5.5, c.y + 5.5)], stroke(2.1, C_RED));
        p.line_segment([Pos2::new(c.x + 5.5, c.y - 5.5), Pos2::new(c.x - 5.5, c.y + 5.5)], stroke(2.1, C_RED));
        ui.add_space(12.0);

        ui.label(egui::RichText::new("Ошибка установки").font(f_bold(19.0)).color(C_LABEL));
        ui.add_space(10.0);

        let card_w = ui.available_width();
        Frame::none()
            .fill(C_CARD)
            .rounding(Rounding::same(10.0))
            .stroke(stroke(1.0, C_EDGE))
            .inner_margin(Margin::symmetric(14.0, 12.0))
            .show(ui, |ui| {
                ui.set_width(card_w - 28.0);
                ui.add(egui::Label::new(egui::RichText::new(err).font(f_reg(12.5)).color(C_LABEL)).wrap());
            });

        let rem = ui.available_height();
        if rem > 48.0 {
            ui.add_space(rem - 40.0);
        }
        ui.horizontal(|ui| {
            ui.spacing_mut().item_spacing.x = 8.0;
            let bw = (ui.available_width() - 8.0) * 0.5;
            if secondary_btn(ui, "Закрыть", Vec2::new(bw, 36.0)) {
                ctx.send_viewport_cmd(egui::ViewportCommand::Close);
            }
            if primary_btn(ui, "Повторить", true, bw) {
                if self.release.is_some() {
                    self.start_install();
                } else {
                    self.stage = Stage::Welcome;
                    self.refresh_manifest();
                }
            }
        });
    }
}

fn div(ui: &mut egui::Ui) {
    ui.add_space(10.0);
    let (r, _) = ui.allocate_exact_size(Vec2::new(ui.available_width(), 1.0), Sense::hover());
    ui.painter().line_segment([Pos2::new(r.left(), r.center().y), Pos2::new(r.right(), r.center().y)], stroke(1.0, C_DIV));
    ui.add_space(10.0);
}

fn checkbox(ui: &mut egui::Ui, on: bool) -> bool {
    let (r, resp) = ui.allocate_exact_size(Vec2::new(34.0, 20.0), Sense::click());
    let p = ui.painter();
    p.rect_filled(r, Rounding::same(99.0), if on { C_BLUE } else { Color32::from_rgb(0x32, 0x32, 0x38) });
    let kx = if on { r.right() - 10.0 } else { r.left() + 10.0 };
    p.circle_filled(Pos2::new(kx, r.center().y), 7.5, Color32::WHITE);
    resp.clicked()
}

fn primary_btn(ui: &mut egui::Ui, text: &str, enabled: bool, w: f32) -> bool {
    let (r, resp) = ui.allocate_exact_size(Vec2::new(w, 38.0), if enabled { Sense::click() } else { Sense::hover() });
    let p = ui.painter();
    let fill = if !enabled {
        C_BTN_SEC
    } else if resp.hovered() {
        C_BLUE_HI
    } else {
        C_BLUE
    };
    p.rect_filled(r, Rounding::same(8.0), fill);
    p.text(r.center(), Align2::CENTER_CENTER, text, f_semi(13.5), if enabled { Color32::WHITE } else { C_LABEL3 });
    enabled && resp.clicked()
}

fn secondary_btn(ui: &mut egui::Ui, text: &str, sz: Vec2) -> bool {
    let (r, resp) = ui.allocate_exact_size(sz, Sense::click());
    let p = ui.painter();
    p.rect_filled(r, Rounding::same(7.0), if resp.hovered() { C_BTN_SEC_HI } else { C_BTN_SEC });
    p.rect_stroke(r, Rounding::same(7.0), stroke(1.0, C_EDGE));
    p.text(r.center(), Align2::CENTER_CENTER, text, f_med(12.0), C_LABEL);
    resp.clicked()
}

fn draw_check(p: &Painter, c: Pos2, sz: f32, col: Color32, w: f32) {
    p.line_segment([Pos2::new(c.x - sz * 0.9, c.y + sz * 0.05), Pos2::new(c.x - sz * 0.2, c.y + sz * 0.72)], stroke(w, col));
    p.line_segment([Pos2::new(c.x - sz * 0.2, c.y + sz * 0.72), Pos2::new(c.x + sz * 0.95, c.y - sz * 0.65)], stroke(w, col));
}

fn truncate_path(s: &str, max_chars: usize) -> String {
    let count = s.chars().count();
    if count <= max_chars {
        return s.to_string();
    }
    let head: String = s.chars().take(12).collect();
    let tail: String = s.chars().skip(count.saturating_sub(max_chars - 15)).collect();
    format!("{head}…{tail}")
}

fn load_icon() -> Option<egui::IconData> {
    let img = image::load_from_memory(ICON_PNG).ok()?.to_rgba8();
    Some(egui::IconData {
        width: img.width(),
        height: img.height(),
        rgba: img.into_raw(),
    })
}

fn main() -> eframe::Result<()> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let force_install = args.iter().any(|a| a == "--install" || a == "--setup");
    let forward_args: Vec<String> = args
        .into_iter()
        .filter(|a| a != "--install" && a != "--setup" && a != "--check-update")
        .collect();

    let preview_state = if std::env::var_os("WEX_INSTALLER_DUMP").is_some() {
        Some(std::env::var("WEX_INSTALLER_STATE").unwrap_or_default())
    } else {
        None
    };

    let installed = detect_installed();
    let mode = if let Some(ref st) = preview_state {
        if st.starts_with("splash_") {
            AppMode::Splash
        } else {
            AppMode::Install
        }
    } else if !force_install && installed.is_some() {
        AppMode::Splash
    } else {
        AppMode::Install
    };

    let (w, h, title) = match mode {
        AppMode::Splash => (SPLASH_W, SPLASH_H, "Wex"),
        AppMode::Install => (INSTALL_W, INSTALL_H, "Установка Wex"),
    };

    let mut vp = egui::ViewportBuilder::default()
        .with_title(title)
        .with_inner_size([w, h])
        .with_resizable(false)
        .with_maximize_button(false)
        .with_decorations(false)
        .with_transparent(false);
    if let Some(ic) = load_icon() {
        vp = vp.with_icon(ic);
    }
    let opts = eframe::NativeOptions {
        viewport: vp,
        centered: true,
        renderer: eframe::Renderer::Glow,
        ..Default::default()
    };
    eframe::run_native(
        "WexBootstrap",
        opts,
        Box::new(move |cc| {
            Ok(Box::new(WexApp::new(
                cc,
                mode,
                installed,
                forward_args,
                preview_state,
            )))
        }),
    )
}
