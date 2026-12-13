//! Updates the app from the latest GitHub release.

use tauri::menu::MenuItem;
use tauri::window::{ProgressBarState, ProgressBarStatus};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::{DialogExt, MessageDialogBuilder, MessageDialogButtons};
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::show_start_page;

/// Disabled while an update runs, so that a second one cannot start.
pub struct UpdateMenuItem(pub MenuItem<tauri::DynRuntime>);

/// The check at launch speaks only when there is an update. The check from the menu always answers.
#[derive(Clone, Copy, PartialEq)]
pub enum UpdateCheck {
    Launch,
    Menu,
}

pub fn check_for_update(app: &AppHandle, check: UpdateCheck) {
    let app = app.clone();
    let _ = app.state::<UpdateMenuItem>().0.set_enabled(false);
    tauri::async_runtime::spawn(async move {
        offer_update(&app, check).await;
        let _ = app.state::<UpdateMenuItem>().0.set_enabled(true);
    });
}

async fn offer_update(app: &AppHandle, check: UpdateCheck) {
    // The Windows installer cannot replace the open-design executable while the server runs.
    let app_handle = app.clone();
    let updater = app.updater_builder().on_before_exit(move || show_start_page(&app_handle)).build();
    let found = match updater {
        Ok(updater) => updater.check().await,
        Err(error) => Err(error),
    };
    let current_version = &app.package_info().version;
    match found {
        Ok(Some(update)) => {
            let question = format!("open-design {} is available. You have {current_version}.", update.version);
            if ask(app, question, "Install") {
                install_update(app, update).await;
            }
        }
        Ok(None) if check == UpdateCheck::Menu => {
            tell(app, "You're up to date", format!("open-design {current_version} is the latest version."));
        }
        Err(_) if check == UpdateCheck::Menu => {
            let message = "Could not get the latest release from GitHub. Check your connection, or try again later.";
            tell(app, "Could not check for updates", message.to_string());
        }
        _ => {}
    }
}

async fn install_update(app: &AppHandle, update: Update) {
    let mut downloaded_bytes = 0;
    let download = update
        .download(
            |chunk_bytes, total_bytes| {
                downloaded_bytes += chunk_bytes as u64;
                let percent = total_bytes.map(|total_bytes| downloaded_bytes * 100 / total_bytes);
                show_download_progress(app, ProgressBarStatus::Normal, percent);
            },
            || {},
        )
        .await;
    show_download_progress(app, ProgressBarStatus::None, None);
    let package = match download {
        Ok(package) => package,
        Err(error) => return tell_install_failure(app, error),
    };
    // The Windows installer closes the app and opens it again, so the question comes before the install.
    if cfg!(windows) {
        let question = format!("open-design {} is downloaded. Restart to install it.", update.version);
        if ask(app, question, "Restart") {
            if let Err(error) = update.install(package) {
                tell_install_failure(app, error);
            }
        }
        return;
    }
    if let Err(error) = update.install(package) {
        return tell_install_failure(app, error);
    }
    let question = format!("open-design {} is installed. Restart to use it.", update.version);
    if ask(app, question, "Restart") {
        app.request_restart();
    }
}

fn show_download_progress(app: &AppHandle, status: ProgressBarStatus, progress: Option<u64>) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.set_progress_bar(ProgressBarState { status: Some(status), progress });
    }
}

fn tell_install_failure(app: &AppHandle, error: tauri_plugin_updater::Error) {
    let message = format!("Download it from the GitHub releases page instead.\n\n{error}");
    tell(app, "Could not install the update", message);
}

fn ask(app: &AppHandle, question: String, yes: &str) -> bool {
    let buttons = MessageDialogButtons::OkCancelCustom(yes.to_string(), "Later".to_string());
    dialog_on_window(app, question).buttons(buttons).blocking_show()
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
