//! The server inside the app: the bundled `open-design-cli app-server`, which has a tab for each open folder.
//!
//! The app starts it at launch on a fixed port, so that `open-design open` in a terminal finds it.

use std::path::Path;
use std::sync::Mutex;

use serde::Deserialize;
use tauri::{AppHandle, Manager};
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;
use tokio::sync::watch;

use crate::{follow_open_folders, pick_and_open_folder, show_opened_folder};

pub const CLI_NAME: &str = "open-design-cli";

/// `APP_PORT` in src/server/server.ts.
pub const SERVER_URL: &str = "http://127.0.0.1:4400";

#[derive(Clone, Deserialize, PartialEq)]
pub struct FolderTab {
    pub name: String,
    pub path: String,
}

/// `OpenFolderResponse` in src/core/protocol.ts.
#[derive(Deserialize)]
struct OpenFolderResponse {
    error: Option<String>,
}

/// `AppServerMessage` in src/core/protocol.ts.
#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "kebab-case")]
enum AppServerMessage {
    Folders { folders: Vec<FolderTab> },
    FolderOpened { name: String },
    PickFolder,
}

#[derive(Clone)]
enum ServerStatus {
    Starting,
    Running,
    Stopped { reason: String },
}

pub struct Server {
    process: Mutex<Option<CommandChild>>,
    folders: Mutex<Vec<FolderTab>>,
    status: watch::Sender<ServerStatus>,
}

impl Server {
    pub fn new() -> Self {
        let (status, _) = watch::channel(ServerStatus::Stopped { reason: String::new() });
        Self { process: Mutex::new(None), folders: Mutex::new(Vec::new()), status }
    }
}

pub fn start_server(app: &AppHandle) {
    let server = app.state::<Server>();
    server.status.send_replace(ServerStatus::Starting);
    let started = app.shell().sidecar(CLI_NAME).and_then(|command| command.arg("app-server").spawn());
    let (mut events, process) = match started {
        Ok(started) => started,
        Err(error) => {
            server.status.send_replace(ServerStatus::Stopped { reason: format!("Could not start open-design: {error}") });
            return;
        }
    };
    *server.process.lock().unwrap() = Some(process);

    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let server = app.state::<Server>();
        let mut error_output = String::new();
        while let Some(event) = events.recv().await {
            match event {
                CommandEvent::Stdout(line) => {
                    let Ok(message) = serde_json::from_slice::<AppServerMessage>(&line) else { continue };
                    match message {
                        AppServerMessage::Folders { folders } => {
                            server.status.send_replace(ServerStatus::Running);
                            let previous_folders = server.folders.lock().unwrap().clone();
                            *server.folders.lock().unwrap() = folders.clone();
                            follow_open_folders(&app, &previous_folders, &folders);
                        }
                        AppServerMessage::FolderOpened { name } => show_opened_folder(&app, &name),
                        AppServerMessage::PickFolder => pick_and_open_folder(&app),
                    }
                }
                CommandEvent::Stderr(line) => error_output.push_str(&String::from_utf8_lossy(&line)),
                CommandEvent::Terminated(_) => break,
                _ => {}
            }
        }
        server.process.lock().unwrap().take();
        let reason = match error_output.trim() {
            "" => "The open-design server stopped. Open the folder again.".to_string(),
            error_output => error_output.to_string(),
        };
        server.status.send_replace(ServerStatus::Stopped { reason });
        let previous_folders = std::mem::take(&mut *server.folders.lock().unwrap());
        follow_open_folders(&app, &previous_folders, &[]);
    });
}

pub fn stop_server(app: &AppHandle) {
    if let Some(process) = app.state::<Server>().process.lock().unwrap().take() {
        let _ = process.kill();
    }
}

pub fn first_open_folder(app: &AppHandle) -> Option<FolderTab> {
    app.state::<Server>().folders.lock().unwrap().first().cloned()
}

pub async fn open_folder_in_server(app: &AppHandle, folder: &Path) -> Result<(), String> {
    start_stopped_server(app);
    wait_for_server(app).await?;
    let body = serde_json::json!({ "path": folder }).to_string();
    let request = reqwest::Client::new().post(format!("{SERVER_URL}/folders")).body(body);
    let response = request.send().await.map_err(|error| error.to_string())?;
    let response_body = response.bytes().await.map_err(|error| error.to_string())?;
    let response: OpenFolderResponse = serde_json::from_slice(&response_body).map_err(|error| error.to_string())?;
    response.error.map_or(Ok(()), Err)
}

/// The server can stop while the app runs, for example because another program had its port.
pub fn start_stopped_server(app: &AppHandle) {
    let was_stopped = app.state::<Server>().status.send_if_modified(|status| {
        let is_stopped = matches!(status, ServerStatus::Stopped { .. });
        if is_stopped {
            *status = ServerStatus::Starting;
        }
        is_stopped
    });
    if was_stopped {
        start_server(app);
    }
}

async fn wait_for_server(app: &AppHandle) -> Result<(), String> {
    let mut status = app.state::<Server>().status.subscribe();
    let settled = status.wait_for(|status| !matches!(status, ServerStatus::Starting)).await;
    match settled.map_err(|error| error.to_string())?.clone() {
        ServerStatus::Stopped { reason } => Err(reason),
        _ => Ok(()),
    }
}
