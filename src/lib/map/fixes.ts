// Local corrections to tarkov.dev's map render config (maps.json).
//
// Icebreaker: upstream copied Factory's bounds and its transform doesn't match
// the deck images, so markers land off the ship. The transform below was
// calibrated by hand (2026-12-11) so the Heli extract, PMC spawns and loose
// loot sit on the hull, checked against a tarkov-market reference layout.
// The 16 upstream layers are grouped into the 14 decks players actually use
// (Tomas's list), and choosing a deck hides the others' artwork.

import type { MapLayerConfig, MapViewConfig } from '../api/tarkovdev';

const IB = 'https://assets.tarkov.dev/maps/icebreaker';
const deck = (name: string, height: [number, number], ...dirs: string[]): MapLayerConfig => ({
  name,
  tilePath: `${IB}/${dirs[0]}/{z}/{x}/{y}.png`,
  tilePaths: dirs.map((d) => `${IB}/${d}/{z}/{x}/{y}.png`),
  extents: [{ height }],
});

const FIXES: Record<string, Partial<MapViewConfig>> = {
  icebreaker: {
    transform: [1.305, 125, 1.305, 143],
    bounds: [[25, -100], [-30, 97]],
    groundLabel: '1. Main (Infirmary)',
    hideBaseOnFloor: true,
    layers: [
      deck('10. Bridge Roof', [43.8, 10000], '15_bridge_roof'),
      deck('9. Bridge', [40.7, 43.7], '14_bridge'),
      deck('8. Stairs (blocked)', [37.6, 40.6], '13_stairs_blocked'),
      deck("7. Officers' Deck", [34.5, 37.5], '12_officers_deck'),
      deck('6. Accommodation 3', [31.4, 34.4], '11_accommodation_upper'),
      deck('5. Accommodation 2', [28.3, 31.3], '10_accommodation_mid'),
      deck('4. Accommodation 1', [25.3, 28.2], '09_accommodation_lower'),
      deck('3. Gym / Canteen', [22.2, 25.2], '08_gym-canteen'),
      deck('2. Helipad', [19.57, 22.1], '07_helipad'),
      deck('0. Storage & Security', [15, 18.91], '05_storage_ecurity'),
      deck('-1. Fuel Pumps', [8.8, 14.9], '03_fuel_pumps_lower', '04_fuel_pumps'),
      deck('-2. Engine Room', [3.6, 8.7], '01_engine_room', '02_engine_room_upper'),
      deck('-3. Lower Automation', [-10000, 3.5], '00_control_room'),
    ],
  },
};

export function applyMapFixes(cfg: MapViewConfig): MapViewConfig {
  const fix = FIXES[cfg.key];
  return fix ? { ...cfg, ...fix } : cfg;
}
