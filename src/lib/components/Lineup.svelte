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
  const date = (ms: number) => new Date(ms).toLocaleDateString([], { day: 'numeric', month: 'short' });
</script>

<div class="lineup">
  {#each slots as sl (sl.slot)}
    {@const c = card(sl.member)}
    <div class="pmc" class:empty={!c} style="--c:{sl.hex}">
      {#if c?.stats?.avatar && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(c.stats.avatar)}
        <!-- their own character, cut from their weekly stats screenshot -->
        <img class="photo" src={c.stats.avatar} alt={c.name} />
      {:else}
      <svg class="fig" viewBox="0 0 100 200" aria-hidden="true">
        <!-- our own silhouette: helmet, plate carrier, rifle -->
        <ellipse cx="50" cy="196" rx="34" ry="4" fill="#000" opacity="0.5" />
        <path d="M37 22c0-9 6-15 13-15s13 6 13 15v4H37z" />
        <rect x="40" y="25" width="20" height="16" rx="5" />
        <path d="M29 46c4-4 12-6 21-6s17 2 21 6l5 44-8 3-2-24-3 32H37l-3-32-2 24-8-3z" />
        <path d="M37 101h26l2 46 1 44h-10l-4-60-2 60H40l1-44z" />
        <path d="M18 70l46-16 3 6-46 16z" class="gun" />
      </svg>
      {/if}
      {#if c}
        <div class="name">{c.name}</div>
        <div class="side">{c.faction && c.faction !== 'Any' ? c.faction : ''}</div>
        <div class="lvl"><b>{c.level || '–'}</b><span>{_('Level')}</span>{#if c.prestige}<i title={_('Prestige')}>P{c.prestige}</i>{/if}</div>
        <dl>
          <dt>{_('Quests')}</dt><dd>{c.quests}/{questTotal}</dd>
          <dt>Kappa</dt><dd>{c.kappa}/{kappaIds.length}</dd>
          <dt>{_('Raids')}</dt><dd>{fmt(c.stats?.raids)}</dd>
          <dt>{_('Survival rate')}</dt><dd>{fmt(c.stats?.survivalRate, '%')}</dd>
          <dt>{_('Kills')}</dt><dd>{fmt(c.stats?.kills)}</dd>
          <dt>K/D</dt><dd>{fmt(c.stats?.kd)}</dd>
        </dl>
        <div class="foot">
          {#if c.stats}{_('Stats from')} {date(c.stats.at)}{:else}{_('No stats yet')}{/if}
          {#if c.me}<button class="link" onclick={() => (stats.open = true)}>{_('Update')}</button>{/if}
        </div>
      {:else}
        <div class="name muted">{_('Open')}</div>
        <div class="side">{sl.name}</div>
      {/if}
    </div>
  {/each}
</div>

<style>
  .lineup {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 10px;
    margin: 6px 0 16px;
  }
  .pmc {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 10px 10px 8px;
    border-radius: 8px;
    border: 1px solid color-mix(in srgb, var(--c) 45%, var(--line));
    background: linear-gradient(180deg, color-mix(in srgb, var(--c) 18%, transparent), var(--panel) 55%);
    box-shadow: inset 0 3px 0 var(--c);
    min-width: 0;
  }
  .pmc.empty {
    opacity: 0.45;
    border-style: dashed;
  }
  .fig {
    width: 64%;
    max-height: 150px;
    fill: color-mix(in srgb, var(--c) 35%, #14161a);
    stroke: var(--c);
    stroke-width: 1.4;
    filter: drop-shadow(0 0 10px color-mix(in srgb, var(--c) 45%, transparent));
  }
  .photo {
    height: 150px;
    max-width: 70%;
    object-fit: contain;
    border-radius: 6px;
    filter: drop-shadow(0 0 10px color-mix(in srgb, var(--c) 45%, transparent));
  }
  .fig .gun {
    fill: #222;
  }
  .fig ellipse {
    stroke: none;
  }
  .name {
    margin-top: 4px;
    font-weight: 800;
    letter-spacing: 0.04em;
    color: var(--c);
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .side {
    font-size: 0.72rem;
    letter-spacing: 0.2em;
    color: var(--muted);
    min-height: 1em;
  }
  .lvl {
    display: flex;
    align-items: baseline;
    gap: 5px;
    margin: 4px 0 6px;
  }
  .lvl b {
    font-size: 1.5rem;
  }
  .lvl span {
    font-size: 0.72rem;
    color: var(--muted);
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
    gap: 2px 8px;
    margin: 0;
    width: 100%;
    font-size: 0.8rem;
  }
  dt {
    color: var(--muted);
  }
  dd {
    margin: 0;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .foot {
    margin-top: 6px;
    font-size: 0.72rem;
    color: var(--muted);
    display: flex;
    gap: 6px;
    align-items: center;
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
