# Installer look

The Windows installer (NSIS) is restyled to match the app: dark window and title bar,
khaki accents, Bahnschrift titles, dark buttons, a khaki progress bar and our own icons.

| File | What it is |
| --- | --- |
| `installer.nsi` | Tauri's stock NSIS template plus our theme. Every change is marked `TC THEME`. |
| `theme.nsh` | Colours, fonts and welcome/finish wording (defines only). |
| `theme-functions.nsh` | The code that paints the windows (colours, fonts, visual styles only). |
| `installer.ico`, `uninstaller.ico` | Supply crate icons (arrow down = install, red arrow up = uninstall). |
| `sidebar.bmp`, `header.bmp` | Welcome/finish sidebar and page header art. |

Icons and bitmaps are drawn by `scripts/gen-installer-art.py` (run from the repo root).

## Auto-updates

The theme only changes how windows look. It never aborts a page, waits, or touches install
logic, so the updater's passive install (`/P`) and silent installs (`/S`) work exactly as
with the stock template. In passive mode only the progress page is shown, now dark.

## Upgrading Tauri

`installer.nsi` was copied from the `tauri-bundler` crate that `@tauri-apps/cli` uses
(the exact versions are in its first lines). CI runs `scripts/check-nsis-template.mjs`,
which fails the build when `@tauri-apps/cli` changes version. To re-sync:

1. Find the `tauri-bundler` version in that CLI's `Cargo.toml` (crates.io, `tauri-cli` crate).
2. Copy `src/bundle/windows/nsis/installer.nsi` from that `tauri-bundler` crate over ours.
3. Re-apply the `TC THEME` lines (`git diff` against the old copy shows them) and update the
   version numbers in the header comment.
