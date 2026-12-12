<script lang="ts">
  // Raid Planner entry: a full-window "Select location" chart in the spirit of
  // the in-game screen. Label positions follow Tomas's reference screenshot;
  // the background is our own drawing (RegionArt). Dotted lines are the
  // transits between maps, taken from the data. Scales with the window: the
  // labels keep their place on the chart and the chart grows or shrinks.
  import type { GameMap } from '../api/types';
  import { locationCard } from '../map/pictures';
  import { app } from '../stores/app.svelte';
  import RegionArt from './RegionArt.svelte';

  interface Props {
    maps: GameMap[];
    href: (m: GameMap) => string;
    count: (m: GameMap) => number;
  }
  let { maps, href, count }: Props = $props();

  /** Dot position in the 1357 x 1187 frame of the in-game screen. */
  const SPOTS: Record<string, [number, number]> = {
    'the-lab': [880, 217],
    'ground-zero': [943, 287],
    woods: [627, 366],
    'streets-of-tarkov': [848, 408],
    factory: [638, 523],
    customs: [722, 576],
    lighthouse: [268, 587],
    reserve: [521, 629],
    interchange: [838, 682],
    shoreline: [374, 745],
    'the-labyrinth': [452, 812],
    terminal: [440, 893],
    icebreaker: [150, 700],
  };
  // Transits tarkov.dev doesn't list from both ends.
  const EXTRA_LINKS: [string, string][] = [['shoreline', 'terminal']];

  const placed = $derived(maps.filter((m) => SPOTS[m.normalizedName]));
  const links = $derived.by(() => {
    const have = new Set(placed.map((m) => m.normalizedName));
    const seen = new Set<string>();
    const out: [number, number, number, number][] = [];
    const add = (a: string, b: string) => {
      const base = (n: string) => n.replace(/^night-|-21$/, '');
      a = base(a);
      b = base(b);
      const key = [a, b].sort().join('|');
      if (a === b || seen.has(key) || !have.has(a) || !have.has(b)) return;
      seen.add(key);
      out.push([...SPOTS[a], ...SPOTS[b]]);
    };
    for (const m of app.data?.maps ?? []) for (const t of m.transits ?? []) if (t.map) add(m.normalizedName, t.map.normalizedName);
    for (const [a, b] of EXTRA_LINKS) add(a, b);
    return out;
  });

  let hover = $state<GameMap | null>(null);
  const hoverCard = $derived(hover ? locationCard(hover.normalizedName) : null);
  const totalTracked = $derived(placed.reduce((n, m) => n + count(m), 0));
</script>

<div class="sel">
  <svg class="chart" viewBox="0 0 1357 1187" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Select location">
    <RegionArt id="planner" />

    <g class="links">
      {#each links as [x1, y1, x2, y2], i (i)}
        <line {x1} {y1} {x2} {y2} />
      {/each}
    </g>

    {#if hover && SPOTS[hover.normalizedName]}
      {@const [hx, hy] = SPOTS[hover.normalizedName]}
      <circle class="halo" cx={hx} cy={hy} r="70" />
    {/if}

    {#each placed as m (m.id)}
      {@const [x, y] = SPOTS[m.normalizedName]}
      {@const n = count(m)}
      <a href={href(m)} class="loc" class:has={n > 0} class:hot={hover?.id === m.id} onmouseenter={() => (hover = m)} onmouseleave={() => (hover = null)} onfocus={() => (hover = m)} onblur={() => (hover = null)}>
        {#if m.normalizedName === 'icebreaker'}
          <path class="ship" d="M{x - 26} {y + 16} h52 l-8 10 h-36Z M{x - 6} {y + 4} h14 v12 h-14Z" />
        {/if}
        <!-- generous invisible hit area so labels are easy to click -->
        <rect class="hit" x={x - 18} y={y - 24} width={m.name.length * 19 + 80} height="48" />
        <circle class="dot" cx={x} cy={y} r="8" />
        <text class="name" x={x + 20} y={y + 11}>{m.name.toUpperCase()}</text>
        {#if n > 0}
          <text class="count" x={x + 22} y={y + 34}>{n} TRACKED QUEST{n === 1 ? '' : 'S'}</text>
        {/if}
      </a>
    {/each}

    <text class="title" x="1290" y="78" text-anchor="end">SELECT LOCATION</text>
    <text class="sub" x="1290" y="112" text-anchor="end">{app.mode === 'pve' ? 'PVE ZONE' : 'PVP ZONE'} · RAID PLANNER</text>
  </svg>

  <div class="vignette"></div>

  <aside class="info" class:show={!!hover}>
    {#if hover}
      {#if hoverCard?.picture}<img src={hoverCard.picture} alt="" referrerpolicy="no-referrer" />{/if}
      <div class="ibody">
        <h3>{hover.name}</h3>
        <div class="stats">
          {#if hoverCard?.difficulty}<span>{hoverCard.difficulty}</span>{/if}
          {#if (app.mode === 'pve' ? hoverCard?.pveMinutes : null) ?? hover.raidDuration}<span>⏱ {(app.mode === 'pve' ? hoverCard?.pveMinutes : null) ?? hover.raidDuration} min</span>{/if}
          {#if (app.mode === 'pve' ? hoverCard?.pvePlayers : null) ?? hover.players}<span>👥 {(app.mode === 'pve' ? hoverCard?.pvePlayers : null) ?? hover.players}</span>{/if}
        </div>
        <p>{count(hover) > 0 ? `${count(hover)} tracked quest${count(hover) === 1 ? '' : 's'} here. Click to plan the route.` : 'No tracked quests here. You can still open it to look at spawns and exits.'}</p>
      </div>
    {:else}
      <div class="ibody"><p>{totalTracked > 0 ? 'Pick a location to plan a route through your tracked quests.' : 'No tracked quests yet. Track some on the Quests page.'}</p></div>
    {/if}
  </aside>
</div>

<style>
  .sel {
    position: relative;
    height: calc(100vh - var(--header-h));
    overflow: hidden;
    background: #0b1215;
  }
  .chart {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
    font-family: Bahnschrift, 'DIN Alternate', 'Segoe UI', system-ui, sans-serif;
  }
  .vignette {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: radial-gradient(ellipse at 50% 48%, transparent 55%, rgba(0, 0, 0, 0.65) 100%);
  }
  .links line {
    stroke: #c9d2c8;
    stroke-opacity: 0.55;
    stroke-width: 3;
    stroke-linecap: round;
    stroke-dasharray: 0.1 11;
  }
  .halo {
    fill: #e8c774;
    fill-opacity: 0.08;
    stroke: #e8c774;
    stroke-opacity: 0.35;
    stroke-width: 1.5;
    stroke-dasharray: 4 6;
    pointer-events: none;
  }
  .loc {
    cursor: pointer;
    outline: none;
  }
  .hit {
    fill: transparent;
  }
  .dot {
    fill: #b9bdb7;
    stroke: #0b1215;
    stroke-width: 3;
  }
  .name {
    fill: #d9dcd4;
    font-size: 31px;
    letter-spacing: 1.5px;
    paint-order: stroke;
    stroke: #0b1215;
    stroke-width: 6px;
    stroke-linejoin: round;
  }
  .count {
    fill: #e8b45a;
    font-size: 15px;
    font-weight: 700;
    letter-spacing: 1.5px;
    paint-order: stroke;
    stroke: #0b1215;
    stroke-width: 4px;
  }
  .loc:not(.has) .name {
    fill: #8d918b;
  }
  .loc:not(.has) .dot {
    fill: #6b6f6a;
  }
  .loc.hot .name {
    fill: #fff;
  }
  .loc.hot .dot,
  .loc.has .dot {
    fill: #e8c774;
  }
  .ship {
    fill: #2a3436;
    stroke: #6f7f78;
    stroke-width: 1.5;
  }
  .title {
    fill: #f2f2ee;
    font-size: 58px;
    letter-spacing: 2px;
  }
  .sub {
    fill: #a7ada6;
    font-size: 20px;
    letter-spacing: 3px;
  }
  .info {
    position: absolute;
    left: 18px;
    bottom: 18px;
    width: 300px;
    background: rgba(14, 16, 17, 0.88);
    border: 1px solid #3a3d36;
    border-radius: 6px;
    overflow: hidden;
    color: var(--text);
    backdrop-filter: blur(3px);
  }
  .info img {
    display: block;
    width: 100%;
    aspect-ratio: 16 / 8;
    object-fit: cover;
  }
  .ibody {
    padding: 10px 12px;
  }
  .ibody h3 {
    margin: 0 0 4px;
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }
  .ibody p {
    margin: 6px 0 0;
    font-size: 0.85rem;
    color: #c9c3b2;
  }
  .stats {
    display: flex;
    gap: 12px;
    font-size: 0.8rem;
    color: var(--muted);
  }
</style>
