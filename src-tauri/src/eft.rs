// Read-only access to Escape from Tarkov's own files: the Logs folder (quest
// finished/started notifications, session mode, map) and the Screenshots folder
// (file names carry your position). Never touches the game process or memory.

use serde::Serialize;
use std::fs;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

#[derive(Serialize, Default)]
pub struct EftPaths {
    pub logs: Option<String>,
    pub screenshots: Option<String>,
    /// The game only creates the Screenshots folder on the first in-game screenshot.
    pub screenshots_exists: bool,
    /// Where the logs folder was found (registry, steam, default).
    pub logs_source: Option<String>,
}

#[derive(Serialize)]
pub struct FileEntry {
    pub path: String,
    pub name: String,
    pub size: u64,
    pub modified_ms: u64,
}

#[derive(Serialize)]
pub struct FileChunk {
    pub text: String,
    /// File size when read; pass it back as the next offset.
    pub size: u64,
}

const MAX_CHUNK: u64 = 16 * 1024 * 1024;

fn logs_in(install: &Path) -> Option<PathBuf> {
    [install.join("Logs"), install.join("build").join("Logs")].into_iter().find(|p| p.is_dir())
}

#[cfg(windows)]
fn registry_installs() -> Vec<(PathBuf, &'static str)> {
    use winreg::enums::*;
    use winreg::RegKey;
    const KEYS: &[&str] = &[
        r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\EscapeFromTarkov",
        r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\EscapeFromTarkov",
        r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\Steam App 3932890",
        r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\Steam App 3932890",
    ];
    let mut out = Vec::new();
    for hive in [HKEY_LOCAL_MACHINE, HKEY_CURRENT_USER] {
        let root = RegKey::predef(hive);
        for key in KEYS {
            for flags in [KEY_READ, KEY_READ | KEY_WOW64_32KEY, KEY_READ | KEY_WOW64_64KEY] {
                if let Ok(k) = root.open_subkey_with_flags(key, flags) {
                    if let Ok(loc) = k.get_value::<String, _>("InstallLocation") {
                        let p = PathBuf::from(loc.trim().trim_matches('"'));
                        if !out.iter().any(|(q, _)| q == &p) {
                            out.push((p, "registry"));
                        }
                    }
                }
            }
        }
    }
    // Steam version: Steam's library list, then the game's folder name.
    if let Ok(k) = RegKey::predef(HKEY_CURRENT_USER).open_subkey(r"Software\Valve\Steam") {
        if let Ok(steam) = k.get_value::<String, _>("SteamPath") {
            for p in steam_installs(Path::new(&steam)) {
                out.push((p, "steam"));
            }
        }
    }
    out
}

#[cfg(not(windows))]
fn registry_installs() -> Vec<(PathBuf, &'static str)> {
    Vec::new()
}

/// Libraries listed in Steam's libraryfolders.vdf that hold app 3932890.
#[allow(dead_code)]
fn steam_installs(steam: &Path) -> Vec<PathBuf> {
    let mut libs = vec![steam.to_path_buf()];
    if let Ok(vdf) = fs::read_to_string(steam.join("steamapps").join("libraryfolders.vdf")) {
        for line in vdf.lines() {
            let t = line.trim();
            if let Some(rest) = t.strip_prefix("\"path\"") {
                let v = rest.trim().trim_matches('"').replace("\\\\", "\\");
                libs.push(PathBuf::from(v));
            }
        }
    }
    let mut out = Vec::new();
    for lib in libs {
        let apps = lib.join("steamapps");
        if let Ok(acf) = fs::read_to_string(apps.join("appmanifest_3932890.acf")) {
            for line in acf.lines() {
                if let Some(rest) = line.trim().strip_prefix("\"installdir\"") {
                    out.push(apps.join("common").join(rest.trim().trim_matches('"')));
                }
            }
        }
    }
    out
}

pub fn find_paths(documents: Option<PathBuf>) -> EftPaths {
    let mut res = EftPaths::default();
    let mut candidates = registry_installs();
    for d in ["C", "D", "E"] {
        for sub in [r"Battlestate Games\Escape from Tarkov", r"Battlestate Games\EFT"] {
            candidates.push((PathBuf::from(format!(r"{d}:\{sub}")), "default"));
        }
    }
    for (install, source) in candidates {
        if let Some(l) = logs_in(&install) {
            res.logs = Some(l.to_string_lossy().into_owned());
            res.logs_source = Some(source.to_string());
            break;
        }
    }
    if let Some(docs) = documents {
        let shots = docs.join("Escape from Tarkov").join("Screenshots");
        res.screenshots_exists = shots.is_dir();
        res.screenshots = Some(shots.to_string_lossy().into_owned());
    }
    res
}

fn modified_ms(m: &fs::Metadata) -> u64 {
    m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// Files with the extension under `dir` (one level of subfolders), changed at or after `since_ms`.
pub fn list_files(dir: &str, ext: &str, since_ms: u64) -> Result<Vec<FileEntry>, String> {
    let root = Path::new(dir);
    if !root.is_dir() {
        // Not created yet (screenshots) or gone: nothing to list.
        return Ok(Vec::new());
    }
    let ext = ext.to_ascii_lowercase();
    let mut out = Vec::new();
    let mut visit = |p: &Path| {
        if let Ok(rd) = fs::read_dir(p) {
            for e in rd.flatten() {
                let path = e.path();
                let Ok(meta) = e.metadata() else { continue };
                if !meta.is_file() {
                    continue;
                }
                let ok = path.extension().map(|x| x.to_string_lossy().to_ascii_lowercase() == ext).unwrap_or(false);
                if !ok {
                    continue;
                }
                // While the game has a log open, Windows' folder listing reports
                // it as 0 bytes with its creation time; only an open handle
                // gives the real size and write time.
                let (size, ms) = match fs::File::open(&path).and_then(|f| f.metadata()) {
                    Ok(m) => (m.len().max(meta.len()), modified_ms(&m).max(modified_ms(&meta))),
                    Err(_) => (meta.len(), modified_ms(&meta)),
                };
                if ms >= since_ms {
                    out.push(FileEntry {
                        path: path.to_string_lossy().into_owned(),
                        name: e.file_name().to_string_lossy().into_owned(),
                        size,
                        modified_ms: ms,
                    });
                }
            }
        }
    };
    visit(root);
    if let Ok(rd) = fs::read_dir(root) {
        let mut subs: Vec<PathBuf> = rd.flatten().map(|e| e.path()).filter(|p| p.is_dir()).collect();
        subs.sort();
        for s in subs {
            // Skip whole session folders older than the cut-off.
            if let Ok(m) = fs::metadata(&s) {
                if since_ms > 0 && modified_ms(&m) + 86_400_000 < since_ms {
                    continue;
                }
            }
            visit(&s);
        }
    }
    Ok(out)
}

/// The text of a .log file from byte `offset` to its end.
pub fn read_from(path: &str, offset: u64) -> Result<FileChunk, String> {
    let p = Path::new(path);
    if p.extension().map(|x| x.to_string_lossy().to_ascii_lowercase()) != Some("log".into()) {
        return Err("only .log files can be read".into());
    }
    let mut f = fs::File::open(p).map_err(|e| format!("{path}: {e}"))?;
    let size = f.metadata().map(|m| m.len()).unwrap_or(0);
    // A smaller file than before means the game started it over.
    let mut start = if offset > size { 0 } else { offset };
    if size - start > MAX_CHUNK {
        start = size - MAX_CHUNK;
    }
    f.seek(SeekFrom::Start(start)).map_err(|e| e.to_string())?;
    let mut buf = Vec::with_capacity((size - start) as usize);
    f.take(size - start).read_to_end(&mut buf).map_err(|e| e.to_string())?;
    Ok(FileChunk { text: String::from_utf8_lossy(&buf).into_owned(), size })
}

/// Deletes screenshots the app used for position pins. Only .png files whose
/// name carries a position (the game's screenshot naming) are accepted.
pub fn delete_shots(paths: &[String]) -> u32 {
    let mut n = 0;
    for p in paths {
        let path = Path::new(p);
        let name = path.file_name().map(|x| x.to_string_lossy().into_owned()).unwrap_or_default();
        let lower = name.to_ascii_lowercase();
        let is_shot = (lower.ends_with(".png") || lower.ends_with(".jpg")) && name.contains('[') && name.contains(", ") && name.contains('_');
        if is_shot && fs::remove_file(path).is_ok() {
            n += 1;
        }
    }
    n
}

fn is_image(p: &Path) -> bool {
    matches!(
        p.extension().map(|x| x.to_string_lossy().to_ascii_lowercase()).as_deref(),
        Some("png" | "jpg" | "jpeg" | "bmp")
    )
}

/// True if `file` sits directly in `dir`.
fn directly_in(file: &Path, dir: &str) -> bool {
    match (file.parent().and_then(|p| p.canonicalize().ok()), Path::new(dir).canonicalize().ok()) {
        (Some(a), Some(b)) => a == b,
        _ => false,
    }
}

/// Bytes of a screenshot in the screenshots folder (the stats reader).
pub fn read_image(path: &str, dir: &str) -> Result<Vec<u8>, String> {
    let p = Path::new(path);
    if !is_image(p) || !directly_in(p, dir) {
        return Err("only screenshots in the screenshots folder can be read".into());
    }
    let len = fs::metadata(p).map_err(|e| e.to_string())?.len();
    if len > 40 * 1024 * 1024 {
        return Err("image too large".into());
    }
    fs::read(p).map_err(|e| e.to_string())
}

/// Deletes one screenshot from the screenshots folder (after its stats were read).
pub fn delete_image(path: &str, dir: &str) -> bool {
    let p = Path::new(path);
    is_image(p) && directly_in(p, dir) && fs::remove_file(p).is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn images_only_from_the_folder() {
        let dir = std::env::temp_dir().join("eft_img_test");
        let _ = fs::create_dir_all(&dir);
        let f = dir.join("stats.png");
        fs::write(&f, b"png").unwrap();
        let d = dir.to_string_lossy().into_owned();
        assert_eq!(read_image(&f.to_string_lossy(), &d).unwrap(), b"png");
        assert!(read_image(&f.to_string_lossy(), &std::env::temp_dir().to_string_lossy()).is_err());
        let txt = dir.join("x.txt");
        fs::write(&txt, b"x").unwrap();
        assert!(read_image(&txt.to_string_lossy(), &d).is_err());
        assert!(delete_image(&f.to_string_lossy(), &d));
        assert!(!f.exists());
    }

    #[test]
    fn lists_and_reads_logs() {
        let dir = std::env::temp_dir().join("eft-test-logs");
        let sess = dir.join("log_2026.12.13_10-00-00_1.0.0");
        fs::create_dir_all(&sess).unwrap();
        fs::write(sess.join("x notifications.log"), "hello\nworld\n").unwrap();
        fs::write(sess.join("x.txt"), "no").unwrap();
        let files = list_files(dir.to_str().unwrap(), "log", 0).unwrap();
        assert_eq!(files.len(), 1);
        let c = read_from(&files[0].path, 6).unwrap();
        assert_eq!(c.text, "world\n");
        assert_eq!(c.size, 12);
        assert!(read_from(sess.join("x.txt").to_str().unwrap(), 0).is_err());
    }
}
