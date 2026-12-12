// Hand-placed quest objective positions for objectives tarkov.dev has no
// position for (found by scripts/quest-crosscheck.mjs). Positions are game
// coordinates (x, y, z), placed from reference maps and screenshots Tomas
// checked, so they're approximate (about ±10 m).
//
// A fix is only used while tarkov.dev still has no position for that
// objective: once they add one, theirs wins and the fix goes quiet.

import type { GameData, Pos, Zone } from './types';

const LIGHTHOUSE = { id: '5704e4dad2720bb55b8b4567', normalizedName: 'lighthouse', name: 'Lighthouse' };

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
