// One colour per squad slot (Tarkov squads max out at 5). Slot 0 is the squad
// creator (Tomas: navy blue). Picked to stay apart from each other and from the
// map layers on the dark map background.
export const SLOT_COLORS = [
  { name: 'Navy', hex: '#3a62d9' },
  { name: 'Orange', hex: '#f2902e' },
  { name: 'Green', hex: '#3fc27a' },
  { name: 'Yellow', hex: '#ecd23f' },
  { name: 'Silver', hex: '#cfd6e0' },
] as const;

export const MAX_SQUAD = SLOT_COLORS.length;
export const slotColor = (slot: number) => SLOT_COLORS[slot]?.hex ?? '#888';
