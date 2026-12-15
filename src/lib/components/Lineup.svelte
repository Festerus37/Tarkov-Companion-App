<script lang="ts">
  // Squad line-up: five PMCs side by side, like the pre-raid screen, each in
  // their colour with level, quests, Kappa and the weekly screenshot stats.
  import { t as _ } from '../i18n/index.svelte';
  import { app } from '../stores/app.svelte';
  import { squad, type Member } from '../stores/squad.svelte';
  import { stats } from '../stats/stats.svelte';
  import type { PlayerStats } from '../stats/parse';

  let { slots }: { slots: { slot: number; hex: string; name: string; member?: Member }[] } = $props();

  const kappaIds = $derived((app.data?.tasks ?? []).filter((t) => t.kappaRequired).map((t) => t.id));
  const questTotal = $derived(app.data?.tasks.length ?? 0);

  interface Card {
    name: string;
    faction: string;
    level: number;
    prestige: number;
    quests: number;
    kappa: number;
    stats: PlayerStats | null;
    me: boolean;
  }
  function card(m: Member | undefined): Card | null {
    if (!m) return null;
    const me = m.id === squad.session?.memberId;
    if (me) {
      const p = app.progress;
      return { name: m.name, faction: p.faction, level: p.level, prestige: p.prestige, quests: p.completed.length, kappa: kappaIds.filter((id) => app.completedSet.has(id)).length, stats: stats.mine, me };
    }
    const d = m.data;
    if (!d) return { name: m.name, faction: '', level: 0, prestige: 0, quests: 0, kappa: 0, stats: null, me };
    return { name: m.name, faction: d.faction, level: d.level, prestige: d.prestige, quests: d.completed.length, kappa: kappaIds.filter((id) => m.completed.has(id)).length, stats: d.stats ?? null, me };
  }
  const fmt = (n: number | undefined, suffix = '') => (n === undefined ? '–' : `${n.toLocaleString('en-US').replace(/,/g, ' ')}${suffix}`);
  const okPhoto = (a: string | undefined): a is string => !!a && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(a);
  const date = (ms: number) => new Date(ms).toLocaleDateString([], { day: 'numeric', month: 'short' });
</script>

{#snippet info(c: Card)}
  <div class="info">
    <dl>
      <dt>{_('Quests')}</dt><dd>{c.quests}/{questTotal}</dd>
      <dt>Kappa</dt><dd>{c.kappa}/{kappaIds.length}</dd>
      <dt>{_('Raids')}</dt><dd>{fmt(c.stats?.raids)}</dd>
      <dt>{_('Survived')}</dt><dd>{fmt(c.stats?.survived)}</dd>
      <dt>{_('Survival rate')}</dt><dd>{fmt(c.stats?.survivalRate, '%')}</dd>
      <dt>{_('Survived in a row')}</dt><dd>{fmt(c.stats?.streak)}</dd>
      <dt>KIA</dt><dd>{fmt(c.stats?.kia)}</dd>
      <dt>MIA</dt><dd>{fmt(c.stats?.mia)}</dd>
      <dt>{_('Kills')}</dt><dd>{fmt(c.stats?.kills)}</dd>
      <dt>K/D</dt><dd class="big">{fmt(c.stats?.kd)}</dd>
      <dt>{_('Online (h)')}</dt><dd>{c.stats?.online !== undefined ? Math.round(c.stats.online) : '–'}</dd>
    </dl>
    <div class="foot">
      {#if c.stats}{_('Stats from')} {date(c.stats.at)}{:else}{_('No stats yet')}{/if}
      {#if c.me}<button class="link" onclick={() => (stats.open = true)}>{_('Update')}</button>{/if}
    </div>
  </div>
{/snippet}

<div class="lineup">
  {#each slots as sl (sl.slot)}
    {@const c = card(sl.member)}
    {@const photo = okPhoto(c?.stats?.avatar) ? c?.stats?.avatar : undefined}
    <div class="pmc" class:empty={!c} class:has-photo={!!photo} style="--c:{sl.hex}">
      {#if c && photo}
        <!-- the left panel of their weekly stats screenshot: level, faction, prestige, character -->
        <div class="shot">
          <img class="photo" src={photo} alt={c.name} />
          <div class="cover"></div>
          <div class="vname" title={c.name}>{c.name}</div>
        </div>
        {@render info(c)}
      {:else if c}
        <svg class="fig" viewBox="0 0 100 200" aria-hidden="true">
          <!-- our own silhouette: helmet, plate carrier, rifle -->
          <ellipse cx="50" cy="196" rx="34" ry="4" fill="#000" opacity="0.5" />
          <path d="M37 22c0-9 6-15 13-15s13 6 13 15v4H37z" />
          <rect x="40" y="25" width="20" height="16" rx="5" />
          <path d="M29 46c4-4 12-6 21-6s17 2 21 6l5 44-8 3-2-24-3 32H37l-3-32-2 24-8-3z" />
          <path d="M37 101h26l2 46 1 44h-10l-4-60-2 60H40l1-44z" />
          <path d="M18 70l46-16 3 6-46 16z" class="gun" />
        </svg>
        <div class="shade"></div>
        <header>
          <div class="side">{c.faction && c.faction !== 'Any' ? c.faction : ''}</div>
          <div class="name" title={c.name}>{c.name}</div>
          <div class="lvl"><b>{c.level || '–'}</b><span>{_('Level')}</span>{#if c.prestige}<i title={_('Prestige')}>P{c.prestige}</i>{/if}</div>
        </header>
        {@render info(c)}
      {:else}
        <div class="stamp" aria-hidden="true">
          <b>{_('Confidential')}</b>
          <span>{_('Establishing connection')}</span>
        </div>
      {/if}
    </div>
  {/each}
</div>

<style>
  /* Cards keep their size from the window height (as long as five fit side by side)
     and the gaps between them grow as the window widens. */
  .lineup {
    container-type: inline-size;
    display: grid;
    grid-template-columns: repeat(5, auto);
    justify-content: space-between;
    column-gap: 12px;
    margin: 8px 0 14px;
    --h: clamp(380px, calc(100vh - 270px), 880px);
  }
  /* Tall card, the character photo fills it, stats sit on top of the lower part. */
  .pmc {
    container-type: inline-size; /* text inside scales with the card */
    position: relative;
    overflow: hidden;
    height: min(var(--h), calc((100cqw - 48px) / 5 / 0.56));
    width: min(calc(var(--h) * 0.56), calc((100cqw - 48px) / 5));
    border-radius: 10px;
    border: 1px solid color-mix(in srgb, var(--c) 50%, var(--line));
    background: radial-gradient(ellipse at 50% 35%, color-mix(in srgb, var(--c) 22%, #15171a), #0c0d0f 75%);
    box-shadow: inset 0 3px 0 var(--c);
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .pmc.empty {
    background: #0d0e10;
    border-color: color-mix(in srgb, var(--c) 45%, #0d0e10);
  }
  /* Rubber stamp across an open slot. */
  .stamp {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%) rotate(-24deg);
    width: 118%;
    padding: 10px 0 9px;
    text-align: center;
    color: var(--accent);
    border-top: 3px double var(--accent);
    border-bottom: 3px double var(--accent);
    background: rgba(200, 185, 138, 0.06);
    opacity: 0.9;
    pointer-events: none;
    font-family: 'Courier New', ui-monospace, monospace;
    text-transform: uppercase;
    line-height: 1.15;
  }
  .stamp b {
    display: block;
    font-size: clamp(1.1rem, 10.5cqw, 2.6rem);
    letter-spacing: 0.22em;
    font-weight: 900;
  }
  .stamp span {
    display: block;
    font-size: clamp(0.6rem, 4.6cqw, 1.1rem);
    letter-spacing: 0.18em;
    font-weight: 700;
  }
  /* Photo cards: the screenshot panel on top at its own aspect, stats underneath. */
  .pmc.has-photo {
    background: #0b0d0f;
    justify-content: flex-start;
  }
  .shot {
    position: relative;
    width: 100%;
    flex: 1 1 auto;
    min-height: 0;
  }
  .photo {
    display: block;
    width: 100%;
    height: 100%;
    /* fills the card above the stats; the right edge (game's own stats, under the name) gives way first */
    object-fit: cover;
    object-position: 0 0;
    -webkit-mask-image: linear-gradient(180deg, #000 82%, #0000);
    mask-image: linear-gradient(180deg, #000 82%, #0000);
  }
  /* hides the game's own short stats (top right of the panel) under the name */
  .cover {
    position: absolute;
    top: 0;
    right: 0;
    width: 40%;
    height: 13%;
    background: linear-gradient(90deg, #12191e00, #12191e 22%);
  }
  .vname {
    position: absolute;
    top: 1.5%;
    right: 2%;
    max-height: 70%;
    writing-mode: vertical-rl;
    rotate: 180deg;
    font-size: clamp(1.85rem, 15.5cqw, 3.9rem);
    font-weight: 800;
    letter-spacing: 0.14em;
    line-height: 1;
    color: var(--c);
    text-shadow: 0 0 10px #000, 0 1px 3px #000;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /* stats in two columns under the photo */
  .has-photo .info {
    margin-top: auto;
    padding: 4px 10px 8px;
  }
  .has-photo dl {
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr) auto;
    gap: 2px 8px;
    font-size: clamp(0.72rem, 4.3cqw, 1.05rem);
  }
  .has-photo dt {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .fig {
    position: absolute;
    left: 50%;
    top: 12%;
    translate: -50% 0;
    height: 62%;
    fill: color-mix(in srgb, var(--c) 35%, #14161a);
    stroke: var(--c);
    stroke-width: 1.2;
    filter: drop-shadow(0 0 14px color-mix(in srgb, var(--c) 45%, transparent));
  }
  .fig .gun {
    fill: #222;
  }
  .fig ellipse {
    stroke: none;
  }
  .shade {
    position: absolute;
    inset: 0;
    background: linear-gradient(180deg, #000a 0%, #0000 20%, #0000 50%, #000a 68%, #000c 100%);
    pointer-events: none;
  }
  header,
  .info {
    position: relative;
    padding: 12px 14px;
  }
  /* faction top left, name centred, level top right */
  header {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 2.3fr) minmax(0, 1fr);
    align-items: center;
    align-items: start;
    gap: 4px;
    padding-bottom: 0;
  }
  .name {
    font-size: clamp(1.25rem, 9.5cqw, 2.4rem);
    font-weight: 800;
    text-align: center;
    line-height: 1.1;
    letter-spacing: 0.05em;
    color: var(--c);
    text-shadow: 0 1px 6px #000;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .side {
    font-size: clamp(0.65rem, 4cqw, 0.95rem);
    letter-spacing: 0.2em;
    font-weight: 700;
    padding-top: 0.6em;
    color: #ddd;
    text-shadow: 0 1px 4px #000;
  }
  .lvl {
    display: flex;
    justify-content: flex-end;
    align-items: baseline;
    flex-wrap: wrap;
    column-gap: 4px;
  }
  .lvl b {
    font-size: clamp(1.3rem, 9.5cqw, 2.4rem);
    line-height: 1;
    text-shadow: 0 1px 6px #000;
  }
  .lvl span {
    font-size: clamp(0.65rem, 4cqw, 0.95rem);
    color: #ccc;
    text-transform: uppercase;
  }
  .lvl i {
    font-style: normal;
    font-size: 0.75rem;
    padding: 0 5px;
    border-radius: 3px;
    border: 1px solid var(--accent);
    color: var(--accent);
  }
  dl {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 3px 10px;
    margin: 0;
    font-size: clamp(0.8rem, 5cqw, 1.2rem);
  }
  dl {
    text-shadow: 0 1px 3px #000, 0 0 8px #000;
  }
  dt {
    color: #bbb;
  }
  dd {
    margin: 0;
    text-align: right;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  dd.big {
    color: var(--c);
    font-size: 1.2em;
  }
  .foot {
    margin-top: 8px;
    font-size: clamp(0.68rem, 4cqw, 0.9rem);
    color: #aaa;
    display: flex;
    gap: 6px;
    align-items: center;
    justify-content: center;
  }
  .link {
    background: none;
    border: none;
    padding: 0;
    color: var(--accent);
    font-size: 0.72rem;
    text-decoration: underline;
  }
</style>
