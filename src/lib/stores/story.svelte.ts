// Story progress, ticked by hand, kept per game mode (story:pve / story:regular).
// Steps are keyed by chapter + step text, so a wiki edit elsewhere in a
// chapter doesn't move your ticks.

import { app } from './app.svelte';
import { readJson, writeJson } from './persist';
import type { EndingId } from '../story';

export interface StoryProgress {
  steps: Record<string, true>;
  /** Chapters marked done as a whole. */
  chapters: Record<string, true>;
  /** decision id -> option id */
  choices: Record<string, string>;
  /** Endings reached (prestige lets you get all four). */
  endings: Partial<Record<EndingId, true>>;
}

const empty = (): StoryProgress => ({ steps: {}, chapters: {}, choices: {}, endings: {} });
const key = (mode: string) => `story:${mode}`;

class StoryStore {
  // Edits made this session, per mode; otherwise read from localStorage.
  #edits = $state<Record<string, StoryProgress>>({});
  p = $derived<StoryProgress>(this.#edits[app.mode] ?? { ...empty(), ...readJson<Partial<StoryProgress>>(key(app.mode), {}) });

  constructor() {
    addEventListener('storage', (e) => {
      const m = e.key?.startsWith('story:') ? e.key.slice(6) : null;
      if (m && e.newValue) this.#edits = { ...this.#edits, [m]: { ...empty(), ...JSON.parse(e.newValue) } };
    });
  }

  #set(next: StoryProgress) {
    this.#edits = { ...this.#edits, [app.mode]: next };
    writeJson(key(app.mode), next);
  }

  stepDone = (k: string) => !!this.p.steps[k];
  toggleStep(k: string) {
    const steps = { ...this.p.steps };
    if (steps[k]) delete steps[k];
    else steps[k] = true;
    this.#set({ ...this.p, steps });
  }
  chapterDone = (id: string) => !!this.p.chapters[id];
  toggleChapter(id: string) {
    const chapters = { ...this.p.chapters };
    if (chapters[id]) delete chapters[id];
    else chapters[id] = true;
    this.#set({ ...this.p, chapters });
  }
  choice = (id: string) => this.p.choices[id];
  choose(id: string, option: string | null) {
    const choices = { ...this.p.choices };
    if (!option || choices[id] === option) delete choices[id];
    else choices[id] = option;
    this.#set({ ...this.p, choices });
  }
  endingDone = (id: EndingId) => !!this.p.endings[id];
  toggleEnding(id: EndingId) {
    const endings = { ...this.p.endings };
    if (endings[id]) delete endings[id];
    else endings[id] = true;
    this.#set({ ...this.p, endings });
  }
  /** Start the story over (keeps reached endings, like a prestige). */
  resetRun() {
    this.#set({ ...empty(), endings: this.p.endings });
  }
}

export const story = new StoryStore();
