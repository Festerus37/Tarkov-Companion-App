// Interface language. English strings are the keys; Slovak lives in sk.ts.
// Game data (items, map names, legends) stays as the game/tarkov.dev spell it.
import { readJson, writeJson } from '../stores/persist';
import { SK } from './sk';

export type Lang = 'en' | 'sk';

class I18n {
  lang = $state<Lang>(readJson<Lang>('lang', 'en'));
  constructor() {
    addEventListener('storage', (e) => {
      if (e.key === 'lang' && e.newValue) this.lang = JSON.parse(e.newValue);
    });
  }
  set(l: Lang) {
    this.lang = l;
    writeJson('lang', l);
    document.documentElement.lang = l;
  }
}
export const i18n = new I18n();

/** Translate an English UI string. `{name}` placeholders are filled from vars. */
export function t(en: string, vars?: Record<string, string | number>): string {
  let s = i18n.lang === 'sk' ? (SK[en] ?? en) : en;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

/** tarkov.dev language code for game texts (quests, objectives). */
export const dataLang = () => (i18n.lang === 'sk' ? 'sk' : 'en');
