//! The open-design app: a window around the editor server that it runs.
//!
//! The window shows the start page (ui/index.html), which lists recent folders, while no folder is open. Otherwise it
//! shows the server's page, which has a tab for each open folder.

mod server;
#[cfg(target_os = "macos")]
mod terminal_command;
mod update;

use std::fs;
use std::path::{Path, PathBuf};

use server::{first_open_folder, open_folder_in_server, start_server, stop_server, FolderTab, Server, SERVER_URL};
#[cfg(target_os = "macos")]
use server::start_stopped_server;
use tauri::menu::{Menu, MenuItemBuilder, SubmenuBuilder, HELP_SUBMENU_ID};
use tauri::{AppHandle, Manager, RunEvent, Url};
use tauri_plugin_dialog::{DialogExt, MessageDialogBuilder};
use update::{check_for_update, UpdateCheck, UpdateMenuItem};

const MAX_RECENT: usize = 8;

/// `SHOW_FOLDER_EVENT` and `CLOSE_SHOWN_FOLDER_EVENT` in src/core/protocol.ts.
const SHOW_FOLDER_EVENT: &str = "open-design-show-folder";
const CLOSE_SHOWN_FOLDER_EVENT: &str = "open-design-close-shown-folder";

/// The address that Tauri gives ui/index.html. The Chromium runtime cannot report it at launch.
const START_PAGE_URL: &str = "http://tauri.localhost/";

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

/// Follows a change of the open folders, which comes from the page, this app or a terminal.
fn follow_open_folders(app: &AppHandle, previous_folders: &[FolderTab], folders: &[FolderTab]) {
    for folder in folders.iter().filter(|folder| !previous_folders.contains(folder)) {
        remember(app, &folder.path);
    }
    match (previous_folders, folders) {
        ([], [first, ..]) => show_tab(app, first),
        ([_, ..], []) => load_page(app, START_PAGE_URL),
        // The page follows the other changes by itself, and a new load would lose its undo steps.
        _ => {}
    }
}

fn show_tab(app: &AppHandle, folder: &FolderTab) {
    load_page(app, &format!("{SERVER_URL}/{}/", folder.name));
}

/// The folder can come from a terminal while the window is behind others.
pub fn show_opened_folder(app: &AppHandle, folder_name: &str) {
    send_to_tabs_page(app, SHOW_FOLDER_EVENT, folder_name);
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn load_page(app: &AppHandle, page_url: &str) {
    if let (Some(window), Ok(page_url)) = (app.get_webview_window("main"), Url::parse(page_url)) {
        let _ = window.navigate(page_url);
    }
}

/// The start page calls this when it loads. A terminal can open a folder during the launch, and the start page then
/// loads over its tab.
#[tauri::command]
fn show_tab_if_folder_open(app: AppHandle) {
    if let Some(folder) = first_open_folder(&app) {
        show_tab(&app, &folder);
    }
}

fn send_to_tabs_page(app: &AppHandle, event_name: &str, detail: &str) {
    let detail = serde_json::json!({ "detail": detail });
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.eval(format!("window.dispatchEvent(new CustomEvent('{event_name}', {detail}))"));
    }
}

/// The folders opened before, most recent first.
#[tauri::command]
fn recent_folders(app: AppHandle) -> Vec<String> {
    read_recent(&app)
}

/// Opens `path`, or a folder the user picks when `path` is None. Resolves false when the user cancels.
#[tauri::command]
async fn open_folder(app: AppHandle, path: Option<String>) -> Result<bool, String> {
    let folder = match path {
        Some(path) => PathBuf::from(path),
        None => match app.dialog().file().set_title("Open a design folder").blocking_pick_folder() {
            Some(picked) => picked.into_path().map_err(|error| error.to_string())?,
            None => return Ok(false),
        },
    };
    open_folder_in_server(&app, &folder).await?;
    Ok(true)
}

pub fn pick_and_open_folder(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(error) = open_folder(app.clone(), None).await {
            tell(&app, "Could not open the folder", error);
        }
    });
}

fn tell(app: &AppHandle, title: &str, message: String) {
    dialog_on_window(app, message).title(title).blocking_show();
}

/// Without a parent window, macOS draws the dialog as a system alert apart from the app.
fn dialog_on_window(app: &AppHandle, message: String) -> MessageDialogBuilder<tauri::DynRuntime> {
    let dialog = app.dialog().message(message);
    match app.get_webview_window("main") {
        Some(window) => dialog.parent(&window),
        None => dialog,
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // The app has no cookies or passwords to protect. With the system keychain, macOS asks for the user's password after
    // each update, because an ad-hoc signed app gets a new signature.
    #[cfg(target_os = "macos")]
    let runtime = tauri_runtime_cef::Cef::default().secret_storage(tauri_runtime_cef::SecretStorage::Mock);
    #[cfg(not(target_os = "macos"))]
    let runtime = tauri_runtime_wry::Wry::default();
    let app = tauri::Builder::default()
        .runtime(runtime)
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(Server::new())
        .invoke_handler(tauri::generate_handler![recent_folders, open_folder, show_tab_if_folder_open])
        .setup(|app| {
            start_server(app.handle());
            let open = MenuItemBuilder::with_id("open-folder", "Open Folder…").accelerator("CmdOrCtrl+O").build(app)?;
            let close = MenuItemBuilder::with_id("close-folder", "Close Folder").accelerator("CmdOrCtrl+Shift+W").build(app)?;
            let folder_menu = SubmenuBuilder::new(app, "Folder").item(&open).item(&close).build()?;
            let menu = Menu::default(app.handle())?;
            menu.insert(&folder_menu, 1)?;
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
            #[cfg(target_os = "macos")]
            if let Some(app_menu) = menu.items()?.first().and_then(|item| item.as_submenu()) {
                let install = MenuItemBuilder::with_id("install-terminal-command", "Install Terminal Command…").build(app)?;
                app_menu.insert(&install, 2)?;
            }
            app.manage(UpdateMenuItem(update));
            // A development run has no installed app for an update to replace.
            if !tauri::is_dev() {
                check_for_update(app.handle(), UpdateCheck::Launch);
            }
            app.set_menu(menu)?;
            Ok(())
        })
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open-folder" => pick_and_open_folder(app),
            "close-folder" => send_to_tabs_page(app, CLOSE_SHOWN_FOLDER_EVENT, ""),
            #[cfg(target_os = "macos")]
            "install-terminal-command" => terminal_command::install_terminal_command(app),
            "check-for-update" => check_for_update(app, UpdateCheck::Menu),
            _ => {}
        })
        .build(tauri::generate_context!())
        .expect("error while building open-design");

    app.run(|app, event| match event {
        RunEvent::Exit => stop_server(app),
        // `open-design open` sends this to the running app when the server does not answer.
        #[cfg(target_os = "macos")]
        RunEvent::Reopen { .. } => start_stopped_server(app),
        _ => {}
    });
}
