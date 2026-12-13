// Tauri commands for reading the game's files (src-tauri/src/eft.rs).
import { invoke } from '@tauri-apps/api/core';

export const inTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export interface EftPaths {
  logs: string | null;
  screenshots: string | null;
  screenshots_exists: boolean;
  logs_source: string | null;
}
export interface FileEntry {
  path: string;
  name: string;
  size: number;
  modified_ms: number;
}

export const eftPaths = () => invoke<EftPaths>('eft_paths');
export const pathExists = (path: string) => invoke<boolean>('eft_path_exists', { path });
export const listFiles = (dir: string, ext: string, sinceMs: number) => invoke<FileEntry[]>('eft_list_files', { dir, ext, sinceMs });
export const readLog = (path: string, offset: number) => invoke<{ text: string; size: number }>('eft_read_log', { path, offset });

export const deleteShots = (paths: string[]) => invoke<number>('eft_delete_shots', { paths });

export async function pickFolder(title: string): Promise<string | null> {
  const { open } = await import('@tauri-apps/plugin-dialog');
  const r = await open({ directory: true, multiple: false, title });
  return typeof r === 'string' ? r : null;
}

/** Raw bytes of a screenshot in the screenshots folder. */
export const readImage = (path: string, dir: string) => invoke<ArrayBuffer>('eft_read_image', { path, dir });
export const deleteImage = (path: string, dir: string) => invoke<boolean>('eft_delete_image', { path, dir });
