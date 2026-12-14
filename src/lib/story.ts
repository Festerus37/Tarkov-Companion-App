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
