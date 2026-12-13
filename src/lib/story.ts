// The Story page: Escape from Tarkov's story chapters, their forks and the
// four endings. The structure (order, how a chapter starts, which choices
// matter and what they lead to) is curated here from the Escape from Tarkov
// Wiki (CC BY-SA). The step-by-step objectives are loaded from the wiki at
// runtime (src/lib/api/wikiStory.ts), so they stay current.
//
// tarkov.dev has no story chapters and the game logs aren't read yet, so all
// progress here is ticked by hand.

export type EndingId = 'savior' | 'debtor' | 'survivor' | 'fallen';

export interface Ending {
  id: EndingId;
  name: string;
  /** The game's subtitle for the ending. */
  subtitle: string;
  /** How you get there, in one line. */
  path: string;
  color: string;
}

export const ENDINGS: Ending[] = [
  { id: 'savior', name: 'Savior', subtitle: 'For Humanity', path: "Accept Kerman's offer, find evidence on TerraGroup and deliver 8 major pieces.", color: '#d9c27a' },
  { id: 'debtor', name: 'Debtor', subtitle: "But didn't escape from yourself", path: "Accept Kerman's offer and agree to find evidence, but hand in 2 major pieces or fewer. Leave with Lightkeeper's help.", color: '#7aa3d9' },
  { id: 'survivor', name: 'Survivor', subtitle: 'And survived', path: "Refuse Kerman's offer. Buy your way out through Prapor.", color: '#9bbf7a' },
  { id: 'fallen', name: 'Fallen', subtitle: 'To fall in the darkness', path: "Accept Kerman's offer but refuse to dig up evidence. Prapor gets you out with a dangerous cargo.", color: '#c45a4a' },
];

export interface Option {
  id: string;
  label: string;
  /** What it changes later. */
  effect: string;
  endings?: EndingId[];
}

export interface Decision {
  id: string;
  /** Chapter the choice is made in. */
  chapter: string;
  question: string;
  options: Option[];
  /** Shown only after this decision has this option picked. */
  after?: { decision: string; option: string };
}

export const DECISIONS: Decision[] = [
  {
    id: 'case',
    chapter: 'falling-skies',
    question: 'The armored case from the plane',
    options: [
      { id: 'keep', label: 'Keep it', effect: 'Prapor −0.7 rep. Prapor charges 500M to get you out (Survivor) and gives extra tasks on the Fallen route.' },
      { id: 'hand', label: 'Hand it to Prapor', effect: '1M roubles. In The Ticket you first track Prapor\'s people on Lighthouse and work with Lightkeeper to get the case back.' },
      { id: 'pretend', label: 'Pretend you found nothing, still hand it over', effect: 'Same rewards and story as handing it over.' },
    ],
  },
  {
    id: 'fragment',
    chapter: 'blue-fire',
    question: 'The fragment of Item #1156',
    options: [
      { id: 'keep', label: 'Keep it', effect: 'Achievement "Better Served".' },
      { id: 'hand', label: 'Hand it to Mechanic', effect: '1.5M roubles.' },
    ],
  },
  {
    id: 'kerman',
    chapter: 'the-ticket',
    question: "Mr. Kerman's offer",
    options: [
      { id: 'accept', label: 'Accept', effect: 'Opens Savior, Debtor and Fallen.', endings: ['savior', 'debtor', 'fallen'] },
      { id: 'refuse', label: 'Refuse', effect: 'Locks you into Survivor.', endings: ['survivor'] },
    ],
  },
  {
    id: 'evidence',
    chapter: 'the-ticket',
    question: 'Dig up evidence on TerraGroup',
    after: { decision: 'kerman', option: 'accept' },
    options: [
      { id: 'agree', label: 'Agree', effect: 'Savior or Debtor, depending on how much major evidence you hand in.', endings: ['savior', 'debtor'] },
      { id: 'refuse', label: 'Refuse', effect: 'Fallen.', endings: ['fallen'] },
    ],
  },
  {
    id: 'handin',
    chapter: 'the-ticket',
    question: 'Major evidence handed to Kerman',
    after: { decision: 'evidence', option: 'agree' },
    options: [
      { id: 'all', label: 'All 8', effect: 'Savior.', endings: ['savior'] },
      { id: 'few', label: '2 or fewer', effect: 'Debtor.', endings: ['debtor'] },
    ],
  },
];

export interface Chapter {
  id: string;
  title: string;
  wiki: string;
  /** Main line chapters lead to the endings; side chapters feed evidence. */
  kind: 'main' | 'side';
  /** How the chapter starts. */
  start: string;
  /** Major TerraGroup evidence found in this chapter (for Savior). */
  evidence?: string[];
  /** Other chapters whose outcome changes steps here. */
  dependsOn?: string;
}

export const CHAPTERS: Chapter[] = [
  { id: 'tour', title: 'Tour', wiki: 'Tour', kind: 'main', start: 'Added automatically when you start the game.' },
  { id: 'falling-skies', title: 'Falling Skies', wiki: 'Falling Skies', kind: 'main', start: 'Ask Mechanic about the downed plane during Tour.' },
  { id: 'the-ticket', title: 'The Ticket', wiki: 'The Ticket', kind: 'main', start: 'Build Intelligence Center level 1 and talk to Mr. Kerman.', dependsOn: 'Falling Skies (armored case)' },
  { id: 'accidental-witness', title: 'Accidental Witness', wiki: 'Accidental Witness', kind: 'side', start: 'Find the white scribbled-on car in the Customs dorms courtyard.', evidence: ['Audio tape with incriminating evidence'] },
  { id: 'batya', title: 'Batya', wiki: 'Batya', kind: 'side', start: 'Visit a BEAR squad spot: Customs Scav base mattress, Reserve radome, Shoreline bunker or the Woods USEC camp rock.', evidence: ['Agent network deployment report'] },
  { id: 'blue-fire', title: 'Blue Fire', wiki: 'Blue Fire', kind: 'side', start: 'Read an EMERCOM leaflet or the Item #1156 note (Woods Scav base, Interchange tents or ULTRA medical unit, Labyrinth).', evidence: ['Item #1156 specification'] },
  { id: 'the-unheard', title: 'The Unheard', wiki: 'The Unheard', kind: 'side', start: 'Read the note about the Purification (Streets TerraGroup security post or office, Ground Zero 21+ science office).', evidence: ['Document mentioning the Warden', 'Fuel catalyst test report'] },
  { id: 'they-are-already-here', title: 'They Are Already Here', wiki: 'They Are Already Here', kind: 'side', start: 'Read the note about the Eye of the World (Customs or Reserve marked rooms, Woods village circle, Shoreline island house).', evidence: ['ARRS system specifications'] },
  { id: 'boreas', title: 'Boreas', wiki: 'Boreas', kind: 'side', start: 'Get a Paradigm Shipping poster or check the distress signal on the Intelligence Center level 3 radio.', evidence: ['Icebreaker archive data'], dependsOn: 'Falling Skies (armored case)' },
  { id: 'the-labyrinth', title: 'The Labyrinth', wiki: 'The Labyrinth (story chapter)', kind: 'side', start: 'Find the Labyrinth transit in the Shoreline resort west wing basement (Knossos LLC facility key).', evidence: ['Labyrinth facility research report'] },
];

/** The ninth major piece isn't tied to a chapter. */
export const LOOSE_EVIDENCE = 'Transcript of conversation with Ms. A. (Streets, Cardinal apartment bedroom safe, needs the black Labs keycard)';

export const decisionById = new Map(DECISIONS.map((d) => [d.id, d]));
export const chapterById = new Map(CHAPTERS.map((c) => [c.id, c]));

/** Endings still reachable with the choices made so far. */
export function reachable(choices: Record<string, string>): Set<EndingId> {
  let set = new Set<EndingId>(ENDINGS.map((e) => e.id));
  for (const d of DECISIONS) {
    const pick = choices[d.id];
    if (!pick || (d.after && choices[d.after.decision] !== d.after.option)) continue;
    const opt = d.options.find((o) => o.id === pick);
    if (opt?.endings) set = new Set([...set].filter((e) => opt.endings!.includes(e)));
  }
  return set;
}

// ---- Flowchart: every route from Tour to each ending ----------------------

/** One box in the flowchart. `when` limits it to an armored-case choice. */
export interface FlowStep {
  text: string;
  /** Chapter to open when clicked. */
  chapter?: string;
  when?: 'case-kept' | 'case-handed';
  /** Small print under the step. */
  sub?: string;
}

/** Shared trunk, top to bottom, before the endings split. */
export const TRUNK: { title: string; chapter?: string; steps: FlowStep[]; decision?: string }[] = [
  {
    title: 'Tour',
    chapter: 'tour',
    steps: [
      { text: 'Escape Ground Zero, then visit Interchange, Customs, Factory, Woods, Shoreline for the traders' },
      { text: 'Contact the Terminal garrison and learn how to leave Tarkov' },
      { text: 'Unlock Reserve, Lighthouse and The Lab' },
    ],
  },
  {
    title: 'Falling Skies',
    chapter: 'falling-skies',
    steps: [
      { text: 'Find the plane, the G-Wagon flash drive and the flight recorder for Prapor' },
      { text: 'Retrieve the armored case' },
    ],
    decision: 'case',
  },
  {
    title: 'The Ticket: get the case open',
    chapter: 'the-ticket',
    steps: [
      { text: 'Intelligence Center 1, talk to Kerman and Prapor' },
      { text: "Track Prapor's people on Lighthouse, then work for Lightkeeper to get the case back", when: 'case-handed', sub: '3 Blue Folders, yellow flare at ULTRA, 15 kills in one Interchange raid' },
      { text: 'Mechanic LL2: his signal jammer unlocks the case and gives you the "Ticket" (Kruglov\'s RFID card)' },
      { text: 'Contact Kerman' },
    ],
    decision: 'kerman',
  },
];

export interface Lane {
  ending: EndingId;
  /** Choices that lead here, in order. */
  via: { decision: string; option: string }[];
  steps: FlowStep[];
}

/** Steps shared by Savior, Debtor and Fallen after accepting Kerman's offer. */
export const ACCEPT_STEPS: FlowStep[] = [
  { text: 'Activate the RFID card: Labs master pass + RFID encryption device', chapter: 'the-ticket' },
  { text: 'Pay Mechanic 40 Physical Bitcoins for Elektronik', chapter: 'the-ticket' },
];

export const LANES: Lane[] = [
  {
    ending: 'savior',
    via: [{ decision: 'kerman', option: 'accept' }, { decision: 'evidence', option: 'agree' }, { decision: 'handin', option: 'all' }],
    steps: [
      { text: 'Intelligence Center 3', chapter: 'the-ticket' },
      { text: 'Deliver 8 major TerraGroup evidence to Kerman', chapter: 'the-ticket', sub: 'From the side chapters below (★). Missed the They Are Already Here one? Kerman gives a second chance.' },
      { text: 'Fence: reach 4.0 and do his assignments', chapter: 'the-ticket' },
      { text: 'Co-op extracts on Woods and Reserve', chapter: 'the-ticket', sub: 'PvE: 5 PMC kills without Scav kills on Interchange and on Shoreline' },
      { text: 'BTR Driver 0.4, Solar Power 1', chapter: 'the-ticket' },
    ],
  },
  {
    ending: 'debtor',
    via: [{ decision: 'kerman', option: 'accept' }, { decision: 'evidence', option: 'agree' }, { decision: 'handin', option: 'few' }],
    steps: [
      { text: 'Hand in 2 major evidence or fewer, ask the traders how to leave', chapter: 'the-ticket' },
      { text: 'Military flash drive with topographic intel (Lighthouse, Woods, Customs, GZ, Factory) to Lightkeeper', chapter: 'the-ticket' },
      { text: '30 PMC kills on Woods, 100 PMC dogtags', chapter: 'the-ticket' },
      { text: "6 amulets from the marked rooms into Lightkeeper's stash room", chapter: 'the-ticket', sub: 'Customs, Streets ×2, Reserve ×3' },
    ],
  },
  {
    ending: 'fallen',
    via: [{ decision: 'kerman', option: 'accept' }, { decision: 'evidence', option: 'refuse' }],
    steps: [
      { text: 'Refuse to dig up evidence, ask the traders how to leave', chapter: 'the-ticket' },
      { text: "Prapor's tasks: 50 military electronics, a Theta/Epsilon/Kappa container, 40 repair kits", chapter: 'the-ticket', when: 'case-kept' },
      { text: 'Case with dangerous cargo and $1,000,000 to Prapor', chapter: 'the-ticket' },
      { text: 'Updated hash codes from Prapor, Solar Power 1', chapter: 'the-ticket' },
    ],
  },
  {
    ending: 'survivor',
    via: [{ decision: 'kerman', option: 'refuse' }],
    steps: [
      { text: 'Refuse Kerman, swipe the Ticket at the Terminal intercom, talk to Prapor', chapter: 'the-ticket' },
      { text: 'Pay Prapor 300,000,000 ₽', chapter: 'the-ticket', when: 'case-handed' },
      { text: 'Pay Prapor 500,000,000 ₽', chapter: 'the-ticket', when: 'case-kept' },
      { text: "Prapor's timed tasks: evidence folders to an SSD, 50 kills on Streets, 4 PMCs in one raid", chapter: 'the-ticket', sub: 'Run out of time: hand over a Kappa container instead' },
    ],
  },
];

/** The common finale. */
export const FINALE: FlowStep[] = [
  { text: 'Terminal: swipe your keycard, pass the security check', chapter: 'the-ticket' },
  { text: 'Escape from Tarkov', chapter: 'the-ticket', sub: 'Optional: armory, Alpha-1 container, pumping station, pier' },
];
