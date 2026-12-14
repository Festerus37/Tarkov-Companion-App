<script lang="ts">
  import { t as _ } from '../i18n/index.svelte';
  // Slide-in panel with everything about one extract (or transit): the
  // restrictions and prerequisites, where it is, pictures. Facts come from the
  // map's wiki page (loaded on first open, cached a week) plus tarkov.dev.
  import { fly } from 'svelte/transition';
  import type { GameMap } from '../api/types';
  import type { WikiImage } from '../api/wiki';
  import { findWikiExtract, loadWikiExtracts, mapWikiPage, type WikiMapExtracts } from '../api/wikiExtracts';
  import type { MarkerSpec } from '../map/markers';

  let { map, marker, onClose }: { map: GameMap; marker: MarkerSpec; onClose: () => void } = $props();

  const isTransit = $derived(marker.id.startsWith('tr:'));
  const baseId = $derived(marker.id.split('~')[0]);
  const extract = $derived(marker.id.startsWith('ex:') ? map.extracts?.find((e) => `ex:${e.id}` === baseId && (e.faction ?? '').toLowerCase() === (marker.layer === 'extract-scav' ? 'scav' : (e.faction ?? '').toLowerCase())) ?? map.extracts?.find((e) => `ex:${e.id}` === baseId) : undefined);
  const transit = $derived(isTransit ? map.transits?.find((t) => `tr:${t.id}` === marker.id.split('~')[0]) : undefined);
  const page = $derived(mapWikiPage(map.wiki));

  let wiki = $state<WikiMapExtracts | null>(null);
  let error = $state<string | null>(null);
  let loading = $state(false);
  $effect(() => {
    const p = page;
    wiki = null;
    error = null;
    if (!p || isTransit) return;
    loading = true;
    let alive = true;
    loadWikiExtracts(p)
      .then((w) => alive && (wiki = w))
      .catch((e) => alive && (error = String(e?.message ?? e)))
      .finally(() => alive && (loading = false));
    return () => (alive = false);
  });

  const info = $derived(wiki ? findWikiExtract(wiki.extracts, extract?.name ?? marker.title) : undefined);
  const name = $derived(extract?.name ?? info?.name ?? marker.title);
  const faction = $derived.by(() => {
    const f = info?.faction ?? extract?.faction ?? null;
    return !f || /^(all|shared|any)$/i.test(f) ? 'PMC & Scav' : f;
  });

  // Short warning chips pulled out of the wiki's requirement text.
  const flags = $derived.by(() => {
    if (!info) return [] as { text: string; kind: 'bad' | 'warn' | 'info' }[];
    const req = info.requirements.join(' \n ');
    const all = `${req} \n ${info.name} \n ${info.notes.join(' ')}`;
    const out: { text: string; kind: 'bad' | 'warn' | 'info' }[] = [];
    if (/no\s+(backpack|bag)/i.test(req)) out.push({ text: 'No backpack', kind: 'bad' });
    if (/no\s+(armou?r|body armou?r|armou?r vest)/i.test(req)) out.push({ text: 'No armor vest', kind: 'bad' });
    if (/roubles|dollars|euros|₽|\$|fee|per player/i.test(req)) out.push({ text: 'Paid', kind: 'warn' });
    if (/flare/i.test(all)) out.push({ text: 'Flare', kind: 'warn' });
    if (/power|lever|switch|button|generator|activate|open the gate|water level|urinal/i.test(req)) out.push({ text: 'Needs activation', kind: 'warn' });
    if (/co-?op|scav \+ pmc/i.test(all)) out.push({ text: 'Co-op with a Scav', kind: 'warn' });
    if (info.reqItems.length) out.push({ text: `Bring: ${info.reqItems.join(', ')}`, kind: 'warn' });
    else if (/ice pick|paracord|\bkey|keycard|red rebel/i.test(req)) out.push({ text: 'Needs items', kind: 'warn' });
    return out;
  });

  let picture = $state<WikiImage | null>(null);
  const yn = (v: boolean | string | undefined) => (v === true ? 'Yes' : v === false ? 'No' : (v ?? '?'));
</script>

{#snippet pic(img: WikiImage)}
  <button class="pic" title={_('Click to enlarge')} onclick={() => (picture = img)}>
    <img src={img.thumb} alt={img.caption} loading="lazy" />
    {#if img.caption}<span class="pcap">{img.caption.replace(/_/g, ' ').replace(/([a-z])([A-Z0-9])/g, '$1 $2')}</span>{/if}
  </button>
{/snippet}

<aside class="xpanel" transition:fly={{ x: 380, duration: 220 }} aria-label={_('Extract details')}>
  <header>
    <div>
      <div class="kicker">{isTransit ? 'Transit' : `${faction} extract`}</div>
      <h2>{isTransit ? (transit?.description ?? marker.title) : name}</h2>
    </div>
    <button class="x" title={_('Close (Esc)')} onclick={onClose}>✕</button>
  </header>

  {#if isTransit}
    {#if transit?.map}<p>{_('Takes you to')} <b>{transit.map.name}</b>.</p>{/if}
    <h3>{_('Conditions')}</h3>
    <p>{transit?.conditions && !/^[A-Za-z0-9_]+$/.test(transit.conditions) ? transit.conditions : _('None listed.')}</p>
  {:else if loading}
    <p class="muted">{_('Loading from the wiki…')}</p>
  {:else if error}
    <p class="muted">{_('Couldn\'t load the wiki:')} {error}</p>
  {:else if wiki && !info}
    <p class="muted">{_('The wiki\'s extraction table has no entry called “')}{name}{_('”. It\'s usually a Scav-only extract, or one that was removed or renamed and tarkov.dev still lists.')}</p>
    <a class="small" href={wiki.url} target="_blank" rel="noreferrer">{_('Open')} {wiki.page} {_('on the wiki ↗')}</a>
  {:else if info}
    {#if flags.length}
      <div class="flags">
        {#each flags as f (f.text)}<span class="flag {f.kind}">{f.text.startsWith("Bring: ") ? _("Bring:") + f.text.slice(6) : _(f.text)}</span>{/each}
      </div>
    {/if}
    {#each info.nameNotes as n (n)}<p class="warnline">{n}</p>{/each}

    {#if info.images.length}
      <div class="pics">
        {#each info.images as img (img.full)}{@render pic(img)}{/each}
      </div>
    {/if}

    <dl class="facts">
      <dt>{_('Always available')}</dt>
      <dd class:no={info.alwaysAvailable === false}>{yn(info.alwaysAvailable)}</dd>
      <dt>{_('Single use')}</dt>
      <dd class:no={info.singleUse === true}>{yn(info.singleUse)}</dd>
      {#if info.announcement}<dt>{_('Announcement')}</dt><dd>{info.announcement}</dd>{/if}
    </dl>

    <h3>{_('Requirements')}</h3>
    {#if info.requirements.length}
      <ul>{#each info.requirements as r, i (i)}<li>{r}</li>{/each}</ul>
    {:else}
      <p class="muted">{_('None. Just walk in.')}</p>
    {/if}
    {#if info.reqImages.length}
      <div class="pics">
        {#each info.reqImages as img (img.full)}{@render pic(img)}{/each}
      </div>
    {/if}

    {#if info.notes.length || info.noteImages.length}
      <h3>{_('Notes')}</h3>
      <ul>{#each info.notes as n, i (i)}<li>{n}</li>{/each}</ul>
      {#if info.noteImages.length}
        <div class="pics">
          {#each info.noteImages as img (img.full)}{@render pic(img)}{/each}
        </div>
      {/if}
    {/if}

    <p class="credit">
      {_('From the')} <a href={wiki?.url} target="_blank" rel="noreferrer">{_('Escape from Tarkov Wiki')}</a> {_('(CC BY-SA). Check it if something looks out of date.')}
    </p>
  {:else if !page}
    <p class="muted">{_('This map has no wiki page linked, so there are no details.')}</p>
  {/if}
</aside>

{#if picture}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="lightbox" onclick={() => (picture = null)}>
    <img src={picture.full} alt={picture.caption} />
    {#if picture.caption}<div class="cap">{picture.caption}</div>{/if}
  </div>
{/if}
<svelte:window onkeydown={(e) => e.key === 'Escape' && (picture ? (picture = null) : onClose())} />

<style>
  .xpanel {
    position: absolute;
    top: 0;
    right: 380px;
    bottom: 0;
    width: 360px;
    max-width: calc(100% - 380px);
    z-index: 1200;
    background: var(--panel);
    border-left: 1px solid var(--accent);
    box-shadow: -12px 0 30px rgba(0, 0, 0, 0.5);
    overflow-y: auto;
    padding: 14px 16px 20px;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 8px;
    margin-bottom: 10px;
  }
  .kicker {
    color: var(--muted);
    text-transform: uppercase;
    font-size: 0.7rem;
    letter-spacing: 0.1em;
  }
  h2 {
    margin: 2px 0 0;
    font-size: 1.25rem;
    color: var(--accent);
  }
  h3 {
    margin: 16px 0 6px;
    color: var(--accent);
    text-transform: uppercase;
    font-size: 0.75rem;
    letter-spacing: 0.08em;
  }
  .x {
    border: none;
    background: none;
    color: var(--muted);
    font-size: 1.1rem;
    padding: 0 4px;
  }
  .x:hover {
    color: var(--text);
  }
  .flags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 10px;
  }
  .flag {
    font-size: 0.78rem;
    padding: 2px 8px;
    border-radius: 999px;
    border: 1px solid;
    font-weight: 600;
  }
  .flag.bad {
    color: var(--bad);
    border-color: var(--bad);
    background: color-mix(in srgb, var(--bad) 14%, transparent);
  }
  .flag.warn {
    color: var(--warn);
    border-color: var(--warn);
    background: color-mix(in srgb, var(--warn) 12%, transparent);
  }
  .flag.info {
    color: var(--muted);
    border-color: var(--line);
  }
  .warnline {
    color: var(--warn);
    margin: 4px 0;
  }
  .pics {
    display: grid;
    gap: 6px;
    margin: 8px 0;
  }
  .pic {
    padding: 0;
    border: 1px solid var(--line);
    background: #000;
    cursor: zoom-in;
    line-height: 0;
  }
  .pcap {
    display: block;
    line-height: 1.3;
    padding: 4px 6px;
    font-size: 0.75rem;
    color: var(--muted);
    background: var(--panel-2);
    text-align: left;
  }
  .pic:hover {
    border-color: var(--accent);
  }
  .pic img {
    width: 100%;
    height: auto;
    display: block;
  }
  .facts {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 4px 12px;
    margin: 10px 0 0;
  }
  .facts dt {
    color: var(--muted);
  }
  .facts dd {
    margin: 0;
  }
  .facts dd.no {
    color: var(--warn);
  }
  ul {
    margin: 0;
    padding-left: 18px;
  }
  li {
    margin: 3px 0;
  }
  .credit {
    margin-top: 18px;
    font-size: 0.78rem;
    color: var(--muted);
  }
  .small {
    font-size: 0.8rem;
  }
  .lightbox {
    position: fixed;
    inset: 0;
    z-index: 3000;
    background: rgba(0, 0, 0, 0.88);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    cursor: zoom-out;
  }
  .lightbox img {
    max-width: 92vw;
    max-height: 85vh;
  }
  .cap {
    color: var(--text);
  }
</style>
