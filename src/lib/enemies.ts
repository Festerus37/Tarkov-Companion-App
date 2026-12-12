// The Enemies page: one dossier per boss or named guard, built from
// tarkov.dev's map data (spawn chance per map, guards, HP, pictures).
// The order and the threat rating are ours; everything else is data.

import type { GameData } from './api/types';

export interface EnemyDef {
  /** tarkov.dev mob ids; the first one is the main record. */
  ids: string[];
  name: string;
  /** Short line under the name on the card. */
  role: string;
  /** 1-5, our own rough rating. */
  threat: number;
  /** Wiki page title. */
  wiki: string;
  /** Mobs this one comes along with (Big Pipe goes with Knight). */
  with?: string;
}

export const ENEMIES: EnemyDef[] = [
  { ids: ['bossKilla'], name: 'Killa', role: 'Interchange heavy, LMG and armor', threat: 4, wiki: 'Killa' },
  { ids: ['bossTagilla'], name: 'Tagilla', role: 'Sledgehammer, rushes on sight', threat: 4, wiki: 'Tagilla' },
  { ids: ['bossBully'], name: 'Reshala', role: 'Customs gang leader', threat: 2, wiki: 'Reshala' },
  { ids: ['bossKojaniy'], name: 'Shturman', role: 'Sawmill marksman', threat: 3, wiki: 'Shturman' },
  { ids: ['bossSanitar'], name: 'Sanitar', role: 'Resort medic, stims and heals', threat: 3, wiki: 'Sanitar' },
  { ids: ['bossGluhar'], name: 'Glukhar', role: 'Reserve commander, big squad', threat: 4, wiki: 'Glukhar' },
  { ids: ['bossKnight'], name: 'Knight', role: 'Leader of the Goons', threat: 5, wiki: 'Knight' },
  { ids: ['followerBigPipe'], name: 'Big Pipe', role: 'Goons, grenade launcher', threat: 4, wiki: 'Big Pipe', with: 'bossKnight' },
  { ids: ['followerBirdEye'], name: 'Birdeye', role: 'Goons, sniper', threat: 4, wiki: 'Birdeye', with: 'bossKnight' },
  { ids: ['bossZryachiy'], name: 'Zryachiy', role: 'Lighthouse island sniper', threat: 5, wiki: 'Zryachiy' },
  { ids: ['bossBoar'], name: 'Kaban', role: 'Streets car dealer, fortified', threat: 5, wiki: 'Kaban' },
  { ids: ['bossKolontay'], name: 'Kollontay', role: 'Ex-police, baton and shield', threat: 4, wiki: 'Kollontay' },
  { ids: ['bossPartisan'], name: 'Partisan', role: 'Hunts players who kill scavs', threat: 4, wiki: 'Partisan' },
  { ids: ['bossWedge', 'bossWedgeLab'], name: 'The Wedge', role: 'Icebreaker and Lab', threat: 4, wiki: 'The Wedge' },
  { ids: ['bossTagillaAgro'], name: 'Shadow of Tagilla', role: 'Labyrinth', threat: 5, wiki: 'Shadow of Tagilla' },
  { ids: ['bossKillaAgro'], name: 'Vengeful Killa', role: 'Labyrinth, with Shadow of Tagilla', threat: 5, wiki: 'Vengeful Killa', with: 'bossTagillaAgro' },
];

export interface EnemyIntel extends EnemyDef {
  portrait?: string;
  poster?: string;
  health?: number;
  /** Maps where it can spawn, highest chance first. Chance 0-1. */
  maps: { map: string; mapName: string; chance: number }[];
  /** "Reshala Guard ×2-4" */
  guards: string[];
}

const VARIANT = /^(night-|infected-)|-21$|-tutorial$/;
const BASE: Record<string, string> = { 'the-lab-dark': 'the-lab' };

export function enemyIntel(data: GameData | null): EnemyIntel[] {
  if (!data) return [];
  return ENEMIES.map((def) => {
    const mob = data.mobs?.[def.ids[0]];
    const maps = new Map<string, { map: string; mapName: string; chance: number }>();
    const guards = new Map<string, number[]>();
    for (const m of data.maps) {
      if (VARIANT.test(m.normalizedName)) continue;
      const key = BASE[m.normalizedName] ?? m.normalizedName;
      const name = data.maps.find((x) => x.normalizedName === key)?.name ?? m.name;
      for (const b of m.bosses ?? []) {
        const mine = def.ids.includes(b.boss.id);
        const along = b.escorts?.some((e) => def.ids.includes(e.id));
        if (!mine && !along) continue;
        const prev = maps.get(key);
        if (!prev || b.spawnChance > prev.chance) maps.set(key, { map: key, mapName: name, chance: b.spawnChance });
        if (mine) {
          for (const e of b.escorts ?? []) {
            if (def.ids.includes(e.id)) continue;
            guards.set(e.name, [...(guards.get(e.name) ?? []), ...e.counts]);
          }
        }
      }
    }
    return {
      ...def,
      portrait: mob?.portrait,
      poster: mob?.poster,
      health: mob?.health,
      maps: [...maps.values()].sort((a, b) => b.chance - a.chance),
      guards: [...guards].map(([n, counts]) => {
        const lo = Math.min(...counts);
        const hi = Math.max(...counts);
        return counts.length ? `${n} ×${lo === hi ? lo : `${lo}-${hi}`}` : n;
      }),
    };
  });
}
