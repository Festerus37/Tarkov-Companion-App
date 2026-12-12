// Hand-placed quest objective positions for objectives tarkov.dev has no
// position for (found by scripts/quest-crosscheck.mjs). Positions are game
// coordinates (x, y, z), placed from reference maps and screenshots Tomas
// checked, so they're approximate (about ±10 m).
//
// A fix is only used while tarkov.dev still has no position for that
// objective: once they add one, theirs wins and the fix goes quiet.

import type { GameData, Pos, Zone } from './types';

const LIGHTHOUSE = { id: '5704e4dad2720bb55b8b4567', normalizedName: 'lighthouse', name: 'Lighthouse' };
const ICEBREAKER = { id: '69af492a4819ea4ba10a69c5', normalizedName: 'icebreaker', name: 'Icebreaker' };

interface Fix {
  map: { id: string; normalizedName: string; name: string };
  /** One entry per possible spot (any one of them completes the objective). */
  spots: Pos[];
}

const P = (x: number, y: number, z: number): Pos => ({ x, y, z });

export const QUEST_FIXES: Record<string, Fix> = {
  // Scope the Clearing (Skier): Wi-Fi cameras. Which platform spot is "first"
  // and which "second" is a guess; both are on the smuggler train platform.
  '6a763f75f576e81b8e6b8f67': { map: LIGHTHOUSE, spots: [P(8.5, 12, -895.3)] },
  '6a763f7f1ededcaf200ca692': { map: LIGHTHOUSE, spots: [P(7.3, 12, -868.3)] },
  '6a763f8ad239ab959b01b406': { map: LIGHTHOUSE, spots: [P(103, 12, -946.1)] },

  // Ease the Move (Peacekeeper): Rogue stashes. Tomas's map: first stash is
  // one of 1.1 / 1.2 / 1.3, second one of 2.1 / 2.2, third at the grotto.
  '6a7644d7cd5859d2bae67b94': { map: LIGHTHOUSE, spots: [P(-43.6, 8, -369.7), P(-166.3, 8, -369.9), P(-315.8, 8, -204.1)] },
  '6a7644e7e4bd2d87892d3cfb': { map: LIGHTHOUSE, spots: [P(-428.6, 8, -265.7), P(-443.9, 8, -319.6)] },
  '6a7644f49281c8eb4d773659': { map: LIGHTHOUSE, spots: [P(177.2, 1, -473.6)] },

  // Wiring the Vessel (Peacekeeper), from the re3mr deck plan via the wiki.
  // Wiki: the game swaps the "near the storage room" and "under the engine
  // room" objectives, so repairing one ticks the other.
  '69e5593e3f425636f1d762d9': { map: ICEBREAKER, spots: [P(-13, 16.5, 9.1)] }, // deck 0, leads to engine room
  '69e5594c6dd4d9e12fa3de0d': { map: ICEBREAKER, spots: [P(0, 1, -23.5)] }, // deck -3, code from the overseer cabin
  '69e559525afcf4e746e98e33': { map: ICEBREAKER, spots: [P(13.3, 16.5, 3.7)] }, // deck 0, near storage
  '69e559bf4b53b554a2779130': { map: ICEBREAKER, spots: [P(0.5, 16.5, 29.1)] }, // deck 0, central control station
};

export function applyQuestFixes(data: GameData): GameData {
  for (const t of data.tasks) {
    for (const o of t.objectives) {
      const fix = o && QUEST_FIXES[o.id];
      if (!fix) continue;
      const hasPos = o.zones?.some((z) => z?.position) || o.possibleLocations?.some((l) => l?.positions?.length);
      if (hasPos) continue;
      o.zones = fix.spots.map(
        (pos, i): Zone => ({ id: `fix:${o.id}:${i}`, map: fix.map, position: pos, outline: null, top: null, bottom: null }),
      );
      if (!o.maps?.some((m) => m.id === fix.map.id)) o.maps = [...(o.maps ?? []), fix.map];
    }
  }
  return data;
}
