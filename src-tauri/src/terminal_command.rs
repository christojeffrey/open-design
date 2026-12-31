//! Installs the `open-design` terminal command, a link to the executable inside the app, so an app update updates both.

use std::path::Path;
use std::process::Command;

use tauri::AppHandle;

use crate::server::CLI_NAME;
use crate::tell;

const COMMAND_FOLDER: &str = "/usr/local/bin";
const COMMAND_PATH: &str = "/usr/local/bin/open-design";

pub fn install_terminal_command(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || match link_terminal_command() {
        Ok(true) => tell(&app, "Terminal command installed", "Try it in a new terminal window:\n\nopen-design open <folder>".to_string()),
        Ok(false) => {}
        Err(error) => tell(&app, "Could not install the terminal command", error),
    });
}

/// False when the user cancels the password question.
fn link_terminal_command() -> Result<bool, String> {
    let app_executable = std::env::current_exe().map_err(|error| error.to_string())?;
    let cli_executable = app_executable.with_file_name(CLI_NAME);
    // macOS runs a downloaded app from a temporary place until the user moves it, and a disk image goes away.
    if cli_executable.starts_with("/Volumes") || cli_executable.components().any(|part| part.as_os_str() == "AppTranslocation") {
        return Err("Move open-design to the Applications folder and open it from there. Then try again.".to_string());
    }
    let link = Path::new(COMMAND_PATH);
    let is_own_link = link.read_link().is_ok_and(|target| target.ends_with(CLI_NAME));
    if link.symlink_metadata().is_ok() && !is_own_link {
        return Err(format!("{COMMAND_PATH} is another program. Remove it, then try again."));
    }

    let quoted_cli = shell_quote(&cli_executable.to_string_lossy());
    let shell_script = format!("mkdir -p {COMMAND_FOLDER} && ln -sfn {quoted_cli} {COMMAND_PATH}");
    let linked = Command::new("/bin/sh").args(["-c", &shell_script]).output().map_err(|error| error.to_string())?;
    if linked.status.success() {
        return Ok(true);
    }
    // The folder belongs to the administrator on most Macs.
    let apple_script = "on run argv\ndo shell script (item 1 of argv) with administrator privileges\nend run";
    let linked = Command::new("/usr/bin/osascript").args(["-e", apple_script, &shell_script]).output().map_err(|error| error.to_string())?;
    if linked.status.success() {
        return Ok(true);
    }
    let error = String::from_utf8_lossy(&linked.stderr);
    const USER_CANCELED: &str = "-128";
    if error.contains(USER_CANCELED) { Ok(false) } else { Err(error.trim().to_string()) }
}

fn shell_quote(text: &str) -> String {
    format!("'{}'", text.replace('\'', r"'\''"))
}
