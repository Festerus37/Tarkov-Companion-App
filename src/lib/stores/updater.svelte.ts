// Auto-update from GitHub Releases (Tauri updater, signed packages). Checks
// once on start and every 6 hours; installing restarts the app.
import { inTauri } from '../eft/native';

type Phase = 'idle' | 'checking' | 'none' | 'ready' | 'installing' | 'error';

class Updater {
  phase = $state<Phase>('idle');
  version = $state('');
  current = $state('');
  error = $state('');
  dismissed = $state(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  #update: any = null;

  async start() {
    if (!inTauri) return;
    try {
      const { getVersion } = await import('@tauri-apps/api/app');
      this.current = await getVersion();
    } catch {
      /* shown as blank */
    }
    void this.check();
    setInterval(() => this.phase !== 'ready' && this.phase !== 'installing' && void this.check(), 6 * 3600_000);
  }

  async check() {
    if (!inTauri || this.phase === 'checking' || this.phase === 'installing') return;
    this.phase = 'checking';
    this.error = '';
    try {
      const { check } = await import('@tauri-apps/plugin-updater');
      const u = await check();
      this.#update = u;
      if (u) {
        this.version = u.version;
        this.phase = 'ready';
      } else this.phase = 'none';
    } catch (e) {
      this.error = e instanceof Error ? e.message : String(e);
      this.phase = 'error';
    }
  }

  async install() {
    if (!this.#update) return;
    this.phase = 'installing';
    try {
      await this.#update.downloadAndInstall();
      const { relaunch } = await import('@tauri-apps/plugin-process');
      await relaunch();
    } catch (e) {
      this.error = e instanceof Error ? e.message : String(e);
      this.phase = 'error';
    }
  }
}
export const updater = new Updater();
