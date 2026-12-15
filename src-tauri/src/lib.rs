// Native side of the app.
//
// All network requests go through `http_request` here instead of the webview's
// fetch(): the webview is subject to CORS and CSP rules (which broke data
// loading in v0.1), Rust is not. Only a fixed list of hosts is allowed.
//
// Other native pieces (read-only, never game memory/network):
//   - eft.rs: reads Tarkov's Logs and Screenshots folders (read-only)

use std::time::Duration;
use tauri::Manager;

mod eft;

const ALLOWED_HOSTS: &[&str] = &[
    "json.tarkov.dev",
    "api.tarkov.dev",
    "assets.tarkov.dev",
    "raw.githubusercontent.com",
    "escapefromtarkov.fandom.com",
    // Squad sync (Supabase, public "publishable" key only).
    "yimfbtjzbzhvmokfppeb.supabase.co",
];
/// Request headers the webview may set (Supabase needs its public key in `apikey`).
const ALLOWED_HEADERS: &[&str] = &["apikey"];

fn client() -> &'static reqwest::Client {
    static CLIENT: std::sync::OnceLock<reqwest::Client> = std::sync::OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .user_agent(concat!("tarkov-companion/", env!("CARGO_PKG_VERSION")))
            .connect_timeout(Duration::from_secs(15))
            .timeout(Duration::from_secs(90))
            .build()
            .expect("failed to build HTTP client")
    })
}

/// GET (no body) or POST (JSON body) a URL on an allowed host; returns the response text.
#[tauri::command]
async fn http_request(
    url: String,
    body: Option<String>,
    headers: Option<std::collections::HashMap<String, String>>,
) -> Result<String, String> {
    let parsed = reqwest::Url::parse(&url).map_err(|e| format!("bad URL {url}: {e}"))?;
    let host = parsed.host_str().unwrap_or_default().to_string();
    if parsed.scheme() != "https" || !ALLOWED_HOSTS.contains(&host.as_str()) {
        return Err(format!("host not allowed: {host}"));
    }

    let mut req = match body {
        Some(b) => client()
            .post(parsed)
            .header("Content-Type", "application/json")
            .header("Accept", "application/json")
            .body(b),
        None => client().get(parsed),
    };
    for (k, v) in headers.unwrap_or_default() {
        if ALLOWED_HEADERS.contains(&k.to_ascii_lowercase().as_str()) {
            req = req.header(k, v);
        }
    }
    let res = req.send().await.map_err(|e| format!("{host}: {}", describe(&e)))?;
    let status = res.status();
    let text = res.text().await.map_err(|e| format!("{host}: reading response failed: {e}"))?;
    if !status.is_success() {
        // Include the start of the body: GraphQL servers explain what was wrong there.
        let snippet: String = text.chars().take(600).collect();
        return Err(format!("{host} returned HTTP {status}: {}", snippet.trim()));
    }
    Ok(text)
}

fn describe(e: &reqwest::Error) -> String {
    use std::error::Error;
    // Walk the source chain so the UI shows the real cause (DNS, TLS, timeout...).
    let mut msg = e.to_string();
    let mut src = e.source();
    while let Some(s) = src {
        msg.push_str(": ");
        msg.push_str(&s.to_string());
        src = s.source();
    }
    msg
}

#[tauri::command]
fn eft_paths(app: tauri::AppHandle) -> eft::EftPaths {
    eft::find_paths(app.path().document_dir().ok())
}

#[tauri::command]
async fn eft_list_files(dir: String, ext: String, since_ms: u64) -> Result<Vec<eft::FileEntry>, String> {
    tauri::async_runtime::spawn_blocking(move || eft::list_files(&dir, &ext, since_ms)).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn eft_read_log(path: String, offset: u64) -> Result<eft::FileChunk, String> {
    tauri::async_runtime::spawn_blocking(move || eft::read_from(&path, offset)).await.map_err(|e| e.to_string())?
}

#[tauri::command]
fn eft_path_exists(path: String) -> bool {
    std::path::Path::new(&path).is_dir()
}

#[tauri::command]
fn eft_delete_shots(paths: Vec<String>) -> u32 {
    eft::delete_shots(&paths)
}

#[tauri::command]
async fn eft_read_image(path: String, dir: String) -> Result<tauri::ipc::Response, String> {
    let bytes = tauri::async_runtime::spawn_blocking(move || eft::read_image(&path, &dir)).await.map_err(|e| e.to_string())??;
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
fn eft_delete_image(path: String, dir: String) -> bool {
    eft::delete_image(&path, &dir)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        // Closing the main window quits the whole app. Without this the hidden raid
        // windows (hotkey overlay) kept the process alive in the background, still
        // holding the hotkey, so the next start couldn't register it.
        .on_window_event(|window, event| {
            if window.label() == "main" && matches!(event, tauri::WindowEvent::Destroyed) {
                window.app_handle().exit(0);
            }
        })
        .invoke_handler(tauri::generate_handler![http_request, eft_paths, eft_list_files, eft_read_log, eft_delete_shots, eft_path_exists, eft_read_image, eft_delete_image])
        .run(tauri::generate_context!())
        .expect("error while running Tarkov Companion");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_other_hosts() {
        let r = tauri::async_runtime::block_on(http_request("https://example.com/".into(), None, None));
        assert!(r.unwrap_err().contains("not allowed"));
    }

    // Needs network: cargo test -- --ignored
    #[test]
    #[ignore]
    fn fetches_map_config() {
        let r = tauri::async_runtime::block_on(http_request(
            "https://raw.githubusercontent.com/the-hideout/tarkov-dev/main/src/data/maps.json".into(),
            None,
            None,
        ));
        assert!(r.unwrap().contains("svgPath"));
    }
}
