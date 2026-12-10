// Native side of the app. Kept minimal for now: the UI does its own HTTP and
// caching. Planned native pieces (all read-only, never game memory/network):
//   - log reader: watch the Tarkov "Logs" folder for quest/raid events
//   - squad sync client (Supabase)

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .run(tauri::generate_context!())
        .expect("error while running Tarkov Companion");
}
