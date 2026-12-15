// Our NSIS installer template (src-tauri/installer/installer.nsi) is Tauri's stock
// template plus a dark theme. It must match the Tauri CLI that builds it, so this
// fails the build when @tauri-apps/cli moves to a version the template wasn't made for.
// To update: copy the new stock installer.nsi from the tauri-bundler crate and re-apply
// the lines marked "TC THEME" (see src-tauri/installer/README.md).
import { readFileSync } from 'node:fs';

const cli = JSON.parse(readFileSync('node_modules/@tauri-apps/cli/package.json', 'utf8')).version;
const nsi = readFileSync('src-tauri/installer/installer.nsi', 'utf8');
const made = nsi.match(/@tauri-apps\/cli (\d+\.\d+\.\d+)/)?.[1];
if (cli !== made) {
  console.error(`Installer template was made for @tauri-apps/cli ${made}, but ${cli} is installed.`);
  console.error('Re-sync src-tauri/installer/installer.nsi with the new stock template (see src-tauri/installer/README.md).');
  process.exit(1);
}
console.log(`Installer template matches @tauri-apps/cli ${cli}.`);
