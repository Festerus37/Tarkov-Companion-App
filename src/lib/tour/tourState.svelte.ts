// First-launch tutorial: one highlighted spot at a time, everything else greyed.
import { writeJson } from '../stores/persist';
import { app, questMaps } from '../stores/app.svelte';

/** The map of the quest tracked in the tutorial (whatever quest the list showed first). */
function tourMap(): string {
  const t = app.tasksById.get(app.progress.tracked.at(-1) ?? '');
  const maps = t ? questMaps(t) : [];
  return maps.find((m) => document.querySelector(`[data-tour="loc-${m}"]`)) ?? maps[0] ?? 'customs';
}
export const targetOf = (s: TourStep) => (typeof s.target === 'function' ? s.target() : s.target);

export interface TourStep {
  /** CSS selector of the element to highlight (a function when it depends on what the player did). */
  target: string | (() => string);
  /** Values for {placeholders} in the text. */
  vars?: () => Record<string, string>;
  title: string;
  text: string;
  /** 'click': the user clicks the highlighted element to continue. */
  advance: 'click' | 'next';
  /** Go here first (hash route). */
  route?: string;
  /** A picture shown big in the card instead of highlighting something, with
   *  numbered markers at [x, y] fractions of the picture. */
  image?: { src: string; marks: [number, number][]; legend: string[] };
}

export const STEPS: TourStep[] = [
  { target: '[data-tour="tab-quests"]', title: 'Quests', text: 'Every quest for your faction and level, with objectives, needed items and guides. Click Quests.', advance: 'click', route: '#/' },
  { target: '[data-tour="track"]', title: 'Track a quest', text: 'Track the quests you are doing now. Tracked quests are what the Raid Planner routes you through. Click Track.', advance: 'click' },
  { target: '[data-tour="tab-planner"]', title: 'Raid Planner', text: 'Plans a raid through your tracked quests. Click Raid Planner.', advance: 'click' },
  {
    target: () => `[data-tour="loc-${tourMap()}"]`,
    title: 'Pick a map',
    text: 'Maps with tracked quests are marked. Click {map}.',
    vars: () => ({ map: app.mapsByName.get(tourMap())?.name ?? 'Customs' }),
    advance: 'click',
  },
  { target: '[data-tour="planner-side"]', title: 'Your route', text: 'Pick your spawn and exfil; the route goes through every objective. Tick objectives as you do them, the route updates.', advance: 'next' },
  { target: '[data-tour="settings"]', title: 'Pings', text: 'In raid, press the game\'s screenshot key: your position shows up on the Planner as a dot in your colour, for your whole squad. The app finds the game folders by itself; Settings is where to change them.', advance: 'next' },
  {
    target: '',
    title: 'Raid overlay',
    text: 'No second monitor? Set a key in Settings, Raid overlay. In game (Borderless or Windowed) that key brings up the windows below over the game, and hides them again. Drag and resize them: they stay where you put them.',
    advance: 'next',
    image: {
      src: '/tour/overlay.jpg',
      marks: [[0.2, 0.2], [0.05, 0.46], [0.47, 0.15]],
      legend: [
        'The Raid Planner of your raid: map, route and pings. Outside a raid it shows what the main Planner shows; in raid you can look at other maps. Any ping in your squad jumps it to that map.',
        'Your tracked quests on the map the overlay shows (hidden when there are none).',
        'Your cart (only when it has something in it).',
      ],
    },
  },
  { target: '[data-tour="cart"]', title: 'Cart', text: 'Every "+ Cart" button (quests, hideout, loot) collects items here, so you know what to bring or look for. Click Cart.', advance: 'click' },
  { target: '[data-tour="squad"]', title: 'Squad', text: 'Create a squad or join one with a 6-letter code. Your friends see your quests, route, pings and cart in your colour. Click Squad.', advance: 'click' },
];

class Tour {
  step = $state(-1);
  get active() {
    return this.step >= 0 && this.step < STEPS.length;
  }
  get current(): TourStep | null {
    return this.active ? STEPS[this.step] : null;
  }
  start() {
    this.step = 0;
    const r = STEPS[0].route;
    if (r) location.hash = r;
  }
  next() {
    this.step++;
    if (!this.active) this.stop();
    else if (STEPS[this.step].route) location.hash = STEPS[this.step].route!;
  }
  /** Tutorial finished: back to the main page, where the screenshot-key prompt follows. */
  stop() {
    this.step = -1;
    writeJson('tourDone', true);
    location.hash = '#/';
  }
}
export const tour = new Tour();
