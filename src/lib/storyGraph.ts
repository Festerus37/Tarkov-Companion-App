// The Story canvas: every chapter, fork and ending as a big, roomy graph that
// flows left to right (pan and zoom like a map). Positions are hand laid out
// in canvas pixels; node heights are measured at runtime for the connectors.
//
// Lanes (y): Savior top, Debtor, trunk, Fallen, Survivor bottom. Side chapters
// sit in a row above everything and feed their evidence into Kerman's
// evidence hand-in.

import type { EndingId } from './story';

export type NodeKind = 'start' | 'chapter' | 'step' | 'decision' | 'ending' | 'evidence';

export interface GNode {
  id: string;
  kind: NodeKind;
  x: number;
  y: number;
  w?: number;
  title: string;
  lines?: string[];
  sub?: string;
  chapter?: string;
  decision?: string;
  ending?: EndingId;
  /** Endings this node is on the way to (for fading). */
  leadsTo?: EndingId[];
  /** Only for one armored-case choice. */
  when?: 'case-kept' | 'case-handed';
}

export interface GEdge {
  from: string;
  to: string;
  label?: string;
  /** Picking this option is what takes this edge. */
  choice?: { decision: string; option: string | string[] };
  kind?: 'main' | 'evidence' | 'note';
}

const ALL: EndingId[] = ['savior', 'debtor', 'fallen', 'survivor'];
const ACC: EndingId[] = ['savior', 'debtor', 'fallen'];
const SD: EndingId[] = ['savior', 'debtor'];

// Columns
const C = (i: number) => 360 * i;
// Lanes
const Y = { side: -1500, savior: -900, debtor: -460, accept: -250, trunk: 0, fallen: 380, survivor: 820 };

export const NODES: GNode[] = [
  { id: 'start', kind: 'start', x: C(0), y: Y.trunk, w: 200, title: 'New PMC', sub: 'Every route starts here' },
  {
    id: 'tour',
    kind: 'chapter',
    chapter: 'tour',
    x: C(1) - 120,
    y: Y.trunk - 60,
    title: 'Tour',
    lines: ['Escape Ground Zero', 'Therapist, Ragman, Skier, Mechanic: recon raids on Interchange, Customs, Factory, Woods', 'Contact the Terminal garrison', 'Unlock Reserve, Lighthouse, The Lab'],
    leadsTo: ALL,
  },
  {
    id: 'falling',
    kind: 'chapter',
    chapter: 'falling-skies',
    x: C(2),
    y: Y.trunk - 50,
    title: 'Falling Skies',
    lines: ['Starts by asking Mechanic about the plane during Tour', 'Plane, G-Wagon flash drive, flight recorder', 'Batteries, circuit boards, toolsets for Prapor', 'Retrieve the armored case'],
    leadsTo: ALL,
  },
  { id: 'd-case', kind: 'decision', decision: 'case', x: C(3) + 40, y: Y.trunk - 20, title: 'The armored case', leadsTo: ALL },

  // Case branches inside The Ticket's opening
  { id: 'kept', kind: 'step', x: C(4) + 40, y: Y.trunk - 240, title: 'Kept the case', sub: 'Prapor −0.7 rep · achievement "Just Business"', when: 'case-kept', leadsTo: ALL },
  { id: 'gave', kind: 'step', x: C(4) + 40, y: Y.trunk + 150, title: 'Gave it to Prapor', sub: '1M ₽ · "pretend you found nothing" is the same route', when: 'case-handed', leadsTo: ALL },
  { id: 'ticket1', kind: 'chapter', chapter: 'the-ticket', x: C(5) + 40, y: Y.trunk - 60, title: 'The Ticket', lines: ['Intelligence Center level 1', 'Talk to Mr. Kerman, wait, talk to Prapor, talk to Kerman'], leadsTo: ALL },
  { id: 'lh-camp', kind: 'step', x: C(6) + 40, y: Y.trunk + 170, title: "Prapor's people on Lighthouse", sub: 'Find their camp and clues, report to Kerman', when: 'case-handed', leadsTo: ALL },
  { id: 'lk', kind: 'step', x: C(7) + 40, y: Y.trunk + 170, title: 'Work for Lightkeeper', sub: 'Gain access · 3 Blue Folders · yellow flare at ULTRA · 15 kills in one Interchange raid', when: 'case-handed', leadsTo: ALL },
  { id: 'jammer', kind: 'step', x: C(8) + 40, y: Y.trunk - 40, title: 'Open the case', sub: 'Mechanic LL2 · experimental signal jammer · get the "Ticket" (Kruglov\'s RFID card) · read the manual · contact Kerman', leadsTo: ALL },
  { id: 'd-kerman', kind: 'decision', decision: 'kerman', x: C(9) + 40, y: Y.trunk - 20, title: "Mr. Kerman's offer", leadsTo: ALL },

  // Accept branch
  { id: 'rfid', kind: 'step', x: C(10) + 40, y: Y.accept - 60, title: 'Activate the RFID card', sub: 'Labs master pass · RFID encryption device · Kruglov\'s apartment (Streets)', leadsTo: ACC },
  { id: 'btc', kind: 'step', x: C(11) + 40, y: Y.accept - 60, title: 'Pay Elektronik', sub: '40 Physical Bitcoins to Mechanic (Bitcoin Farm helps)', leadsTo: ACC },
  { id: 'd-evidence', kind: 'decision', decision: 'evidence', x: C(12) + 40, y: Y.accept - 40, title: 'Dig up evidence on TerraGroup', leadsTo: ACC },

  // Agree -> evidence
  { id: 'ic3', kind: 'step', x: C(13) + 40, y: Y.debtor - 230, title: 'Agree to find dirt for Kerman', sub: 'Intelligence Center level 3', leadsTo: SD },
  { id: 'd-handin', kind: 'decision', decision: 'handin', x: C(14) + 40, y: Y.debtor - 210, title: 'Hand major evidence to Kerman', sub: 'Kerman wants 8 of the 9 (★ from the side chapters above)', leadsTo: SD },

  // Savior lane
  { id: 'sv1', kind: 'step', x: C(15) + 40, y: Y.savior, title: 'Deliver all 8 major evidence', sub: 'Optional: the 36 minor pieces (achievement). Missed the They Are Already Here one? Kerman gives a second chance.', leadsTo: ['savior'] },
  { id: 'sv2', kind: 'step', x: C(16) + 40, y: Y.savior, title: "Kerman's contact: Fence", sub: 'Reach 4.0 with Fence, do his assignments, stay above 4.0', leadsTo: ['savior'] },
  { id: 'sv3', kind: 'step', x: C(17) + 40, y: Y.savior, title: 'Co-op extracts', sub: 'Friendship Bridge (Woods) and Scav Lands (Reserve). PvE: 5 PMC kills without Scav kills on Interchange and on Shoreline', leadsTo: ['savior'] },
  { id: 'sv4', kind: 'step', x: C(18) + 40, y: Y.savior, title: 'BTR Driver 0.4 · Solar Power 1', leadsTo: ['savior'] },

  // Debtor lane
  { id: 'db1', kind: 'step', x: C(15) + 40, y: Y.debtor, title: '2 major evidence or fewer', sub: 'Ask the traders how to leave Tarkov', leadsTo: ['debtor'] },
  { id: 'db2', kind: 'step', x: C(16) + 40, y: Y.debtor, title: 'Topographic intel for Lightkeeper', sub: 'Documents from Lighthouse, Woods, Customs, Ground Zero, Factory on a military flash drive', leadsTo: ['debtor'] },
  { id: 'db3', kind: 'step', x: C(17) + 40, y: Y.debtor, title: '30 PMCs on Woods · 100 PMC dogtags', leadsTo: ['debtor'] },
  { id: 'db4', kind: 'step', x: C(18) + 40, y: Y.debtor, title: "6 amulets to Lightkeeper's stash room", sub: 'Marked rooms: Customs, Streets ×2, Reserve ×3', leadsTo: ['debtor'] },

  // Fallen lane
  { id: 'fl1', kind: 'step', x: C(13) + 40, y: Y.fallen, title: 'Refuse to dig up evidence', sub: 'Talk to Kerman, ask the traders how to leave', leadsTo: ['fallen'] },
  { id: 'fl2', kind: 'step', x: C(14) + 40, y: Y.fallen + 190, title: "Prapor's tasks", sub: '50 military/advanced electronics · a Theta, Epsilon or Kappa container · 40 repair kits', when: 'case-kept', leadsTo: ['fallen'] },
  { id: 'fl3', kind: 'step', x: C(15) + 40, y: Y.fallen, title: 'Case with dangerous cargo', sub: 'Find it and hand it to Prapor', leadsTo: ['fallen'] },
  { id: 'fl4', kind: 'step', x: C(16) + 40, y: Y.fallen, title: '$1,000,000 to Prapor', leadsTo: ['fallen'] },
  { id: 'fl5', kind: 'step', x: C(17) + 40, y: Y.fallen, title: 'Updated hash codes · Solar Power 1', leadsTo: ['fallen'] },

  // Survivor lane
  { id: 'su1', kind: 'step', x: C(10) + 40, y: Y.survivor, title: 'Refuse Kerman', sub: 'Swipe the Ticket at the Terminal intercom, talk to Prapor', leadsTo: ['survivor'] },
  { id: 'su2a', kind: 'step', x: C(11) + 40, y: Y.survivor - 120, title: 'Pay Prapor 300,000,000 ₽', when: 'case-handed', leadsTo: ['survivor'] },
  { id: 'su2b', kind: 'step', x: C(11) + 40, y: Y.survivor + 120, title: 'Pay Prapor 500,000,000 ₽', when: 'case-kept', leadsTo: ['survivor'] },
  { id: 'su3', kind: 'step', x: C(12) + 40, y: Y.survivor, title: "Prapor's timed tasks", sub: 'Evidence folders to an SSD · 50 kills on Streets · 4 PMCs in one raid', leadsTo: ['survivor'] },
  { id: 'su4', kind: 'step', x: C(13) + 40, y: Y.survivor + 170, title: 'Out of time?', sub: 'Hand Prapor a Kappa container instead', leadsTo: ['survivor'] },
  { id: 'su5', kind: 'step', x: C(14) + 40, y: Y.survivor, title: 'Report to Prapor', leadsTo: ['survivor'] },

  // Finale per lane, then the ending
  ...(['savior', 'debtor', 'fallen', 'survivor'] as EndingId[]).flatMap((e): GNode[] => [
    { id: `fin-${e}`, kind: 'step', x: C(19) + 40, y: Y[e] + 10, title: 'Terminal', sub: 'Swipe your keycard · security check · escape (armory, Alpha-1, pumping station, pier are optional)', leadsTo: [e] },
    { id: `end-${e}`, kind: 'ending', ending: e, x: C(20) + 60, y: Y[e] - 20, w: 300, title: e, leadsTo: [e] },
  ]),

  // Side chapters (evidence)
  ...(
    [
      ['accidental-witness', 'Accidental Witness', 'Customs dorms: the scribbled-on car', 'Audio tape with incriminating evidence'],
      ['batya', 'Batya', 'BEAR squad spots: Customs, Reserve, Shoreline, Woods', 'Agent network deployment report'],
      ['blue-fire', 'Blue Fire', 'EMERCOM leaflet or Item #1156 note', 'Item #1156 specification'],
      ['the-unheard', 'The Unheard', 'Note about the Purification (Streets, Ground Zero)', 'Document mentioning the Warden · Fuel catalyst test report'],
      ['they-are-already-here', 'They Are Already Here', 'Note about the Eye of the World', 'ARRS system specifications'],
      ['boreas', 'Boreas', 'Paradigm Shipping poster or IC3 radio (depends on the armored case)', 'Icebreaker archive data'],
      ['the-labyrinth', 'The Labyrinth', 'Shoreline resort basement transit (Knossos key)', 'Labyrinth facility research report'],
    ] as const
  ).map(([id, title, start, ev], i): GNode => ({
    id: `side-${id}`,
    kind: 'chapter',
    chapter: id,
    x: C(6) + i * 380,
    y: Y.side,
    title,
    lines: [start],
    sub: `★ ${ev}`,
    leadsTo: SD,
  })),
  { id: 'ev-loose', kind: 'evidence', x: C(6) + 7 * 380, y: Y.side, w: 260, title: 'Not in a chapter', sub: '★ Transcript of conversation with Ms. A. · Streets, Cardinal apartment bedroom safe (black Labs keycard)', leadsTo: SD },
  { id: 'd-fragment', kind: 'decision', decision: 'fragment', x: C(6) + 2 * 380, y: Y.side + 300, w: 260, title: 'Item #1156 fragment', sub: "Doesn't change the ending" },
];

export const EDGES: GEdge[] = [
  { from: 'start', to: 'tour' },
  { from: 'tour', to: 'falling', label: 'ask Mechanic about the plane' },
  { from: 'falling', to: 'd-case' },
  { from: 'd-case', to: 'kept', label: 'Keep it', choice: { decision: 'case', option: 'keep' } },
  { from: 'd-case', to: 'gave', label: 'Hand over / pretend', choice: { decision: 'case', option: ['hand', 'pretend'] } },
  { from: 'kept', to: 'ticket1' },
  { from: 'gave', to: 'ticket1' },
  { from: 'ticket1', to: 'lh-camp', label: 'gave the case' },
  { from: 'lh-camp', to: 'lk' },
  { from: 'lk', to: 'jammer', label: 'case recovered' },
  { from: 'ticket1', to: 'jammer', label: 'kept the case' },
  { from: 'jammer', to: 'd-kerman' },
  { from: 'd-kerman', to: 'rfid', label: 'Accept', choice: { decision: 'kerman', option: 'accept' } },
  { from: 'd-kerman', to: 'su1', label: 'Refuse', choice: { decision: 'kerman', option: 'refuse' } },
  { from: 'rfid', to: 'btc' },
  { from: 'btc', to: 'd-evidence' },
  { from: 'd-evidence', to: 'ic3', label: 'Agree', choice: { decision: 'evidence', option: 'agree' } },
  { from: 'd-evidence', to: 'fl1', label: 'Refuse', choice: { decision: 'evidence', option: 'refuse' } },
  { from: 'ic3', to: 'd-handin' },
  { from: 'd-handin', to: 'sv1', label: 'All 8', choice: { decision: 'handin', option: 'all' } },
  { from: 'd-handin', to: 'db1', label: '2 or fewer', choice: { decision: 'handin', option: 'few' } },
  { from: 'sv1', to: 'sv2' },
  { from: 'sv2', to: 'sv3' },
  { from: 'sv3', to: 'sv4' },
  { from: 'sv4', to: 'fin-savior' },
  { from: 'db1', to: 'db2' },
  { from: 'db2', to: 'db3' },
  { from: 'db3', to: 'db4' },
  { from: 'db4', to: 'fin-debtor' },
  { from: 'fl1', to: 'fl2', label: 'kept the case' },
  { from: 'fl2', to: 'fl3' },
  { from: 'fl1', to: 'fl3', label: 'gave the case' },
  { from: 'fl3', to: 'fl4' },
  { from: 'fl4', to: 'fl5' },
  { from: 'fl5', to: 'fin-fallen' },
  { from: 'su1', to: 'su2a', label: 'gave the case' },
  { from: 'su1', to: 'su2b', label: 'kept the case' },
  { from: 'su2a', to: 'su3' },
  { from: 'su2b', to: 'su3' },
  { from: 'su3', to: 'su5', label: 'in time' },
  { from: 'su3', to: 'su4', label: 'too late' },
  { from: 'su4', to: 'su5' },
  { from: 'su5', to: 'fin-survivor' },
  ...(['savior', 'debtor', 'fallen', 'survivor'] as const).map((e): GEdge => ({ from: `fin-${e}`, to: `end-${e}` })),
  // Evidence flows into the hand-in
  ...['accidental-witness', 'batya', 'blue-fire', 'the-unheard', 'they-are-already-here', 'boreas', 'the-labyrinth'].map(
    (id): GEdge => ({ from: `side-${id}`, to: 'd-handin', kind: 'evidence' }),
  ),
  { from: 'ev-loose', to: 'd-handin', kind: 'evidence' },
  { from: 'side-blue-fire', to: 'd-fragment', kind: 'note' },
  // Falling Skies' case also changes Boreas
  { from: 'd-case', to: 'side-boreas', kind: 'note', label: 'changes Boreas steps' },
];
