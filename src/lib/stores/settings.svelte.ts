// App settings (global, not per game mode).

import { readJson, writeJson } from './persist';

export interface Settings {
  /** Overrides for the auto-detected game folders ('' = auto). */
  logsPath: string;
  screenshotsPath: string;
  logReader: boolean;
  /** Switch PVE/PVP to match the game's session. */
  autoMode: boolean;
  /** Tick quests finished in game, including their prerequisites. */
  completePrereqs: boolean;
  /** Track quests when they're started in game. */
  trackStarted: boolean;
  /** Screenshot = "you are here" pin on the maps (shared with the squad). */
  screenshotPins: boolean;
  /** Delete a screenshot once it has been turned into a pin. */
  deletePinShots: boolean;
  /** A new ping of mine opens the Raid Planner on that map. */
  pingOpensPlanner: boolean;
  /** Global hotkey that shows/hides the raid overlay ('' = off), e.g. "Ctrl+KeyO". */
  overlayKey: string;
}

const DEFAULTS: Settings = {
  logsPath: '',
  screenshotsPath: '',
  logReader: true,
  autoMode: true,
  completePrereqs: true,
  trackStarted: false,
  screenshotPins: true,
  deletePinShots: false,
  pingOpensPlanner: true,
  overlayKey: '',
};

class SettingsStore {
  s = $state<Settings>({ ...DEFAULTS, ...readJson<Partial<Settings>>('settings', {}) });
  set<K extends keyof Settings>(k: K, v: Settings[K]) {
    this.s = { ...this.s, [k]: v };
    writeJson('settings', this.s);
  }
}

export const settings = new SettingsStore();
