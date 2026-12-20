//! The open-design app: a window around the `open-design dev` editor server.
//!
//! The window starts on the start page (ui/index.html), which lists recent folders. Opening a design (its `.opd`
//! file, or its folder from the recent list) starts the bundled `open-design` executable on the folder, on a free
//! port, and points the window at it. Only one folder is open at a time.

mod update;

use std::fs;
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use tauri::menu::{Menu, MenuItemBuilder, SubmenuBuilder, HELP_SUBMENU_ID};
use tauri::{AppHandle, Manager, RunEvent, Url};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;
use update::{check_for_update, UpdateCheck, UpdateMenuItem};

const MAX_RECENT: usize = 8;
const DESIGN_FILE_EXTENSION: &str = "opd";
const READY_LINE: &str = "open-design:";
const START_TIMEOUT: Duration = Duration::from_secs(60);

/// The running `open-design dev` server, and the URL of the start page to come back to.
struct Editor {
    server: Mutex<Option<CommandChild>>,
    start_url: Mutex<Option<Url>>,
}

fn recent_file(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|dir| dir.join("recent.json"))
}

fn read_recent(app: &AppHandle) -> Vec<String> {
    recent_file(app)
        .and_then(|file| fs::read_to_string(file).ok())
        .and_then(|text| serde_json::from_str::<Vec<String>>(&text).ok())
        .unwrap_or_default()
        .into_iter()
        .filter(|folder| Path::new(folder).is_dir())
        .collect()
}

fn remember(app: &AppHandle, folder: &str) {
    let mut folders = read_recent(app);
    folders.retain(|known| known != folder);
    folders.insert(0, folder.to_string());
    folders.truncate(MAX_RECENT);
    if let Some(file) = recent_file(app) {
        if let Some(dir) = file.parent() {
            let _ = fs::create_dir_all(dir);
        }
        let _ = fs::write(file, serde_json::to_string_pretty(&folders).unwrap_or_default());
    }
}

fn free_port() -> Result<u16, String> {
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|error| error.to_string())?;
    let port = listener.local_addr().map_err(|error| error.to_string())?.port();
    Ok(port)
}

fn stop_server(app: &AppHandle) {
    if let Some(child) = app.state::<Editor>().server.lock().unwrap().take() {
        let _ = child.kill();
    }
}

fn show_start_page(app: &AppHandle) {
    stop_server(app);
    let Some(window) = app.get_webview_window("main") else { return };
    if let Some(url) = app.state::<Editor>().start_url.lock().unwrap().clone() {
        let _ = window.navigate(url);
    }
    let _ = window.set_title("open-design");
}

/// The folders opened before, most recent first.
#[tauri::command]
fn recent_folders(app: AppHandle) -> Vec<String> {
    read_recent(&app)
}

fn is_design_file(path: &Path) -> bool {
    path.extension().is_some_and(|extension| extension == DESIGN_FILE_EXTENSION)
}

fn find_design_file(folder: &Path) -> Result<Option<PathBuf>, String> {
    let entries = fs::read_dir(folder).map_err(|error| error.to_string())?;
    Ok(entries.filter_map(|entry| entry.ok()).map(|entry| entry.path()).find(|path| is_design_file(path)))
}

/// Opens the design at `path`, an `.opd` file or a design folder, or an `.opd` file the user picks when `path` is
/// None. Resolves false when the user cancels.
#[tauri::command]
async fn open_design(app: AppHandle, path: Option<String>) -> Result<bool, String> {
    let path = match path {
        Some(path) => PathBuf::from(path),
        None => {
            let dialog = app.dialog().file().set_title("Open a design").add_filter("open-design", &[DESIGN_FILE_EXTENSION]);
            match dialog.blocking_pick_file() {
                Some(picked) => picked.into_path().map_err(|error| error.to_string())?,
                None => return Ok(false),
            }
        }
    };
    let folder = if is_design_file(&path) { path.parent().map(Path::to_path_buf).unwrap_or_default() } else { path };
    start_editor(&app, folder).await
}

/// Writes an empty `.opd` file where the user picks, and opens its folder. Resolves false when the user cancels.
#[tauri::command]
async fn new_design(app: AppHandle) -> Result<bool, String> {
    let dialog = app
        .dialog()
        .file()
        .set_title("New design")
        .add_filter("open-design", &[DESIGN_FILE_EXTENSION])
        .set_file_name(format!("untitled.{DESIGN_FILE_EXTENSION}"));
    let Some(picked) = dialog.blocking_save_file() else { return Ok(false) };
    let design_file = picked.into_path().map_err(|error| error.to_string())?;
    let folder = design_file.parent().map(Path::to_path_buf).unwrap_or_default();
    // An existing .opd file stays as it is, because replacing it would lose its css setting.
    if !design_file.exists() {
        if let Some(other_design_file) = find_design_file(&folder)? {
            return Err(format!("{} already has a design: {}", folder.display(), other_design_file.display()));
        }
        fs::write(&design_file, "{}\n").map_err(|error| error.to_string())?;
    }
    start_editor(&app, folder).await
}

async fn start_editor(app: &AppHandle, folder: PathBuf) -> Result<bool, String> {
    if !folder.is_dir() {
        return Err(format!("{} is not a folder", folder.display()));
    }
    let folder_text = folder.to_string_lossy().to_string();

    stop_server(app);
    let port = free_port()?;
    let (mut events, child) = app
        .shell()
        .sidecar("open-design-cli")
        .map_err(|error| error.to_string())?
        .args(["dev", folder_text.as_str(), "--port", port.to_string().as_str()])
        .spawn()
        .map_err(|error| format!("could not start open-design: {error}"))?;
    let pid = child.pid();
    *app.state::<Editor>().server.lock().unwrap() = Some(child);

    // Wait for the line that says the server listens, and keep its error output in case it exits first.
    let mut output = String::new();
    let ready = tokio::time::timeout(START_TIMEOUT, async {
        while let Some(event) = events.recv().await {
            match event {
                CommandEvent::Stdout(line) | CommandEvent::Stderr(line) => {
                    let text = String::from_utf8_lossy(&line).to_string();
                    if text.contains(READY_LINE) {
                        return true;
                    }
                    output.push_str(&text);
                }
                CommandEvent::Terminated(_) | CommandEvent::Error(_) => return false,
                _ => {}
            }
        }
        false
    })
    .await
    .unwrap_or(false);
    if !ready {
        stop_server(app);
        let detail = output.trim();
        return Err(if detail.is_empty() { "open-design did not start".to_string() } else { detail.to_string() });
    }

    // Keep reading the server's output so that it never blocks on a full pipe, and come back to the start page
    // if it exits on its own (not when another folder replaced it).
    let watcher = app.clone();
    tauri::async_runtime::spawn(async move {
        while let Some(event) = events.recv().await {
            if let CommandEvent::Terminated(_) = event {
                let current = watcher.state::<Editor>().server.lock().unwrap().as_ref().map(|child| child.pid());
                if current == Some(pid) {
                    show_start_page(&watcher);
                }
                break;
            }
        }
    });

    remember(app, &folder_text);
    let window = app.get_webview_window("main").ok_or("no window")?;
    let name = folder.file_name().map(|name| name.to_string_lossy().to_string()).unwrap_or(folder_text.clone());
    let _ = window.set_title(&format!("{name} — open-design"));
    let url = Url::parse(&format!("http://localhost:{port}/")).map_err(|error| error.to_string())?;
    window.navigate(url).map_err(|error| error.to_string())?;
    Ok(true)
}

/// Opens the design at `path`, or the one the user picks when `path` is None, and shows an error in a dialog.
fn open_design_in_background(app: &AppHandle, path: Option<String>) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(error) = open_design(app.clone(), path).await {
            app.dialog().message(error).title("Could not open the design").blocking_show();
        }
    });
}

fn new_design_in_background(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(error) = new_design(app.clone()).await {
            app.dialog().message(error).title("Could not create the design").blocking_show();
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "macos")]
    let runtime = tauri_runtime_cef::Cef::default();
    #[cfg(not(target_os = "macos"))]
    let runtime = tauri_runtime_wry::Wry::default();
    let app = tauri::Builder::default()
        .runtime(runtime)
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(Editor { server: Mutex::new(None), start_url: Mutex::new(None) })
        .invoke_handler(tauri::generate_handler![recent_folders, open_design, new_design])
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                *app.state::<Editor>().start_url.lock().unwrap() = window.url().ok();
            }
            let new = MenuItemBuilder::with_id("new-design", "New Design…").accelerator("CmdOrCtrl+N").build(app)?;
            let open = MenuItemBuilder::with_id("open-design", "Open Design…").accelerator("CmdOrCtrl+O").build(app)?;
            let close = MenuItemBuilder::with_id("close-design", "Close Design").accelerator("CmdOrCtrl+Shift+W").build(app)?;
            let design_menu = SubmenuBuilder::new(app, "Design").item(&new).item(&open).item(&close).build()?;
            let menu = Menu::default(app.handle())?;
            menu.insert(&design_menu, 1)?;
            let update = MenuItemBuilder::with_id("check-for-update", "Check for Updates…").build(app)?;
            // macOS has it below About in the app menu, the first one. Windows has no app menu, so it goes in Help.
            let (update_menu, position) = if cfg!(target_os = "macos") {
                (menu.items()?.into_iter().next(), 1)
            } else {
                (menu.get(HELP_SUBMENU_ID), 0)
            };
            if let Some(update_menu) = update_menu.as_ref().and_then(|item| item.as_submenu()) {
                update_menu.insert(&update, position)?;
            }
            app.manage(UpdateMenuItem(update));
            // A development run has no installed app for an update to replace.
            if !tauri::is_dev() {
                check_for_update(app.handle(), UpdateCheck::Launch);
            }
            app.set_menu(menu)?;
            // Windows starts the app with the path of a double-clicked .opd file. macOS sends RunEvent::Opened.
            if let Some(design_file) = std::env::args().skip(1).find(|argument| is_design_file(Path::new(argument))) {
                open_design_in_background(app.handle(), Some(design_file));
            }
            Ok(())
        })
        .on_menu_event(|app, event| match event.id().as_ref() {
            "new-design" => new_design_in_background(app),
            "open-design" => open_design_in_background(app, None),
            "close-design" => show_start_page(app),
            "check-for-update" => check_for_update(app, UpdateCheck::Menu),
            _ => {}
        })
        .build(tauri::generate_context!())
        .expect("error while building open-design");

    app.run(|app, event| match event {
        RunEvent::Exit => stop_server(app),
        RunEvent::Opened { urls } => {
            let design_file = urls.iter().filter_map(|url| url.to_file_path().ok()).find(|path| is_design_file(path));
            if let Some(design_file) = design_file {
                open_design_in_background(app, Some(design_file.to_string_lossy().to_string()));
            }
        }
        _ => {}
    });
}
