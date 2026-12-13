<script lang="ts">
  import { t as _ } from '../i18n/index.svelte';
  // Big picture cards for choosing a location, 4 per row, styled after the
  // in-game raid screen: location shot, name, then raid time and players.
  import type { GameMap } from '../api/types';
  import { locationCard, PICTURE_CREDIT, PICTURE_CREDIT_LINK } from '../map/pictures';
  import { app } from '../stores/app.svelte';

  interface Props {
    maps: GameMap[];
    href: (m: GameMap) => string;
    /** Extra line under the stats, e.g. "3 tracked quests". */
    note?: (m: GameMap) => string;
    /** Dim a card (e.g. no tracked quests there). */
    dim?: (m: GameMap) => boolean;
  }
  let { maps, href, note, dim }: Props = $props();
  let broken = $state<Record<string, boolean>>({});
</script>

<div class="grid">
  {#each maps as m (m.id)}
    {@const card = locationCard(m.normalizedName)}
    {@const src = card.picture}
    {@const minutes = app.mode === 'pve' ? (card.pveMinutes ?? m.raidDuration) : m.raidDuration}
    {@const players = app.mode === 'pve' ? (card.pvePlayers ?? m.players) : m.players}
    <a class="card" class:dim={dim?.(m)} href={href(m)}>
      <div class="pic">
        {#if src && !broken[m.id]}
          <img {src} alt="" loading="lazy" referrerpolicy="no-referrer" onerror={() => (broken = { ...broken, [m.id]: true })} />
        {/if}
        <h3>{m.name}</h3>
      </div>
      <div class="stats">
        {#if minutes}<span title={_('Raid time')}>⏱ {minutes} {_('min')}</span>{/if}
        {#if card.difficulty}<span title={_('Difficulty')} class="diff {card.difficulty.toLowerCase()}">{card.difficulty}</span>{/if}
        {#if players}<span title={_('Players')}>👥 {players}</span>{/if}
      </div>
      {#if note}<div class="note">{note(m)}</div>{/if}
    </a>
  {/each}
</div>
<p class="credit"><a href={PICTURE_CREDIT_LINK} target="_blank" rel="noreferrer">{PICTURE_CREDIT}</a></p>

<style>
  .grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 14px;
  }
  @media (max-width: 900px) {
    .grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  .card {
    display: block;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 6px;
    overflow: hidden;
    color: var(--text);
    text-decoration: none;
    transition: border-color 0.1s, transform 0.1s;
  }
  .card:hover {
    border-color: var(--accent);
    transform: translateY(-2px);
  }
  .card.dim {
    opacity: 0.55;
  }
  .card.dim:hover {
    opacity: 1;
  }
  .pic {
    position: relative;
    aspect-ratio: 16 / 9;
    background: linear-gradient(135deg, #23282b, #121416);
  }
  .pic img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .pic::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(to top, rgba(0, 0, 0, 0.85), transparent 55%);
  }
  h3 {
    position: absolute;
    left: 12px;
    bottom: 8px;
    margin: 0;
    z-index: 1;
    font-size: 1.5rem;
    font-weight: 400;
    color: #f0ead6;
    text-shadow: 0 1px 4px #000;
  }
  .stats {
    display: flex;
    gap: 16px;
    padding: 8px 12px 0;
    color: var(--muted);
    font-size: 0.85rem;
  }
  .diff {
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .diff.breeze,
  .diff.normal {
    color: var(--good);
  }
  .diff.hard {
    color: var(--warn);
  }
  .diff.insane {
    color: var(--bad);
  }
  .note {
    padding: 4px 12px 10px;
    font-size: 0.85rem;
  }
  .stats:last-child {
    padding-bottom: 10px;
  }
  .credit {
    margin-top: 14px;
    font-size: 0.75rem;
  }
  .credit a {
    color: var(--muted);
  }
</style>
