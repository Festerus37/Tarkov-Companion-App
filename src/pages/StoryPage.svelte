<script lang="ts">
  import { t as _ } from '../lib/i18n/index.svelte';
  import SquadLegend from '../lib/components/SquadLegend.svelte';
  import { squad } from '../lib/stores/squad.svelte';
  import type { StoryProgress } from '../lib/stores/story.svelte';
  // Story: every chapter, fork and ending on one big canvas that pans and
  // zooms like the maps (layout in src/lib/storyGraph.ts). Clicking a chapter
  // opens its full step list from the wiki, with ticks.
  import { fly } from 'svelte/transition';
  import ConfirmButton from '../lib/components/ConfirmButton.svelte';
  import { loadBanners, loadWikiChapter, type StoryLine, type WikiChapter } from '../lib/api/wikiStory';
  import { app } from '../lib/stores/app.svelte';
  import { href, router } from '../lib/stores/router.svelte';
  import { story } from '../lib/stores/story.svelte';
  import { EDGES, NODES, type GEdge, type GNode } from '../lib/storyGraph';
  import {
    CHAPTERS,
    DECISIONS,
    ENDINGS,
    chapterById,
    decisionById,
    reachable,
    type Chapter,
    type Decision,
    type EndingId,
  } from '../lib/story';


  // Wiki data for every chapter (cached a week), so cards can show progress.
  let wiki = $state<Record<string, WikiChapter>>({});
  let wikiErr = $state<Record<string, string>>({});
  let banners = $state<Record<string, string>>({});
  $effect(() => {
    let alive = true;
    loadBanners().then((b) => alive && (banners = b)).catch(() => {});
    for (const c of CHAPTERS) {
      loadWikiChapter(c.id, c.wiki)
        .then((w) => alive && (wiki = { ...wiki, [c.id]: w }))
        .catch((e) => alive && (wikiErr = { ...wikiErr, [c.id]: String(e?.message ?? e) }));
    }
    return () => (alive = false);
  });

  const choices = $derived(story.p.choices);
  const canReach = $derived(reachable(choices));
  const caseChoice = $derived(choices.case);

  /** A decision only counts once the one it follows is answered that way. */
  const active = (d: Decision) => !d.after || choices[d.after.decision] === d.after.option;

  // Progress = ticked required steps / required steps (whole chapter if marked done).
  function progress(c: Chapter, sp: StoryProgress = story.p): { done: number; total: number; pct: number } {
    const steps = (wiki[c.id]?.lines ?? []).filter((l) => l.kind === 'step' && !l.optional && !dimmedKeys(c.id).has(l.key));
    const total = steps.length;
    if (sp.chapters[c.id]) return { done: total, total, pct: 100 };
    const done = steps.filter((l) => l.kind === 'step' && sp.steps[l.key]).length;
    return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
  }

  // Squadmates' story progress, as coloured dots on the boxes.
  const mates = $derived(squad.others.filter((m) => m.data?.story).map((m) => ({ name: m.name, color: m.color, p: m.data!.story! })));
  const chapterDots = (c: Chapter) =>
    mates.map((m) => ({ ...m, pct: progress(c, m.p).pct })).filter((m) => m.pct > 0);

  // Which lines don't apply to the choices made (shown faded, left out of progress).
  function dimmed(lines: StoryLine[]): boolean[] {
    const out: boolean[] = [];
    let branchOff = false;
    let condOff = false;
    for (const l of lines) {
      if (l.kind === 'branch') {
        branchOff = l.endings.length > 0 && !l.endings.some((e) => canReach.has(e));
        condOff = false;
      } else if (l.kind === 'cond') {
        const t = l.text.toLowerCase();
        condOff = false;
        if (caseChoice && /armored case/.test(t)) {
          const gave = /\b(gave|given)\b/.test(t);
          const kept = /\bkept\b/.test(t);
          const notDone = /not completed/.test(t);
          if (notDone) condOff = true;
          else if (gave && !kept) condOff = caseChoice === 'keep';
          else if (kept && !gave) condOff = caseChoice !== 'keep';
        }
      } else if (l.kind === 'sep') {
        condOff = false;
      }
      out.push(branchOff || condOff);
    }
    return out;
  }
  function dimmedKeys(id: string): Set<string> {
    const lines = wiki[id]?.lines ?? [];
    const d = dimmed(lines);
    return new Set(lines.flatMap((l, i) => (l.kind === 'step' && d[i] ? [l.key] : [])));
  }

  const openId = $derived(router.route.parts[1] ?? null);
  const open = $derived(openId ? (chapterById.get(openId) ?? null) : null);
  const openWiki = $derived(open ? wiki[open.id] : undefined);
  const openDim = $derived(openWiki ? dimmed(openWiki.lines) : []);
  const closeHref = href('story');
  function onKey(ev: KeyboardEvent) {
    if (ev.key === 'Escape' && open) router.go(closeHref);
  }

  const decisionsOf = (id: string) => DECISIONS.filter((d) => d.chapter === id);
  const optLabel = (d: Decision) => d.options.find((o) => o.id === choices[d.id])?.label;
  const endingById = new Map(ENDINGS.map((e) => [e.id, e]));
  const pick = (d: Decision, o: string) => story.choose(d.id, o);
  const isPicked = (d: Decision, o: string) => choices[d.id] === o;
  const chaptersDone = $derived(CHAPTERS.filter((c) => progress(c).pct === 100).length);
  const endingsDone = $derived(ENDINGS.filter((e) => story.endingDone(e.id)).length);

  // ---- canvas: pan with left-drag, zoom with the wheel (like the maps) ----
  let view = $state<HTMLDivElement>();
  let tx = $state(40);
  let ty = $state(0);
  let k = $state(0.5);
  let heights = $state<Record<string, number>>({});
  const W = (n: GNode) => n.w ?? (n.kind === 'decision' ? 250 : n.kind === 'start' ? 200 : 290);
  const H = (n: GNode) => heights[n.id] ?? 90;
  const byId = new Map(NODES.map((n) => [n.id, n]));

  function measure(el: HTMLElement, id: string) {
    const ro = new ResizeObserver(() => (heights = { ...heights, [id]: el.offsetHeight }));
    ro.observe(el);
    return { destroy: () => ro.disconnect() };
  }

  const bounds = () => {
    const xs = NODES.flatMap((n) => [n.x, n.x + W(n)]);
    const ys = NODES.flatMap((n) => [n.y, n.y + H(n)]);
    return { x0: Math.min(...xs) - 60, x1: Math.max(...xs) + 60, y0: Math.min(...ys) - 60, y1: Math.max(...ys) + 60 };
  };
  function fit() {
    if (!view) return;
    const b = bounds();
    const r = view.getBoundingClientRect();
    k = Math.min(r.width / (b.x1 - b.x0), r.height / (b.y1 - b.y0));
    tx = -b.x0 * k + (r.width - (b.x1 - b.x0) * k) / 2;
    ty = -b.y0 * k + (r.height - (b.y1 - b.y0) * k) / 2;
  }
  // Opening view: readable zoom, parked on the start of the main line.
  function home() {
    if (!view) return;
    const r = view.getBoundingClientRect();
    const b = bounds();
    k = Math.max(0.55, Math.min(0.8, r.height / 1100));
    tx = -b.x0 * k + 20;
    ty = r.height / 2 - 40 * k;
  }
  function zoomAt(f: number, cx: number, cy: number) {
    const nk = Math.min(2, Math.max(0.12, k * f));
    tx = cx - ((cx - tx) * nk) / k;
    ty = cy - ((cy - ty) * nk) / k;
    k = nk;
  }
  function zoomBtn(f: number) {
    const r = view!.getBoundingClientRect();
    zoomAt(f, r.width / 2, r.height / 2);
  }
  function onWheel(e: WheelEvent) {
    e.preventDefault();
    const r = view!.getBoundingClientRect();
    zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
  }
  let drag = $state<{ x: number; y: number; tx: number; ty: number; moved: boolean; id: number } | null>(null);
  let suppressClick = false;
  function onDown(e: PointerEvent) {
    if (e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY, tx, ty, moved: false, id: e.pointerId };
  }
  function onMove(e: PointerEvent) {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) > 4) {
      drag.moved = true;
      view?.setPointerCapture(drag.id);
    }
    if (drag.moved) {
      tx = drag.tx + dx;
      ty = drag.ty + dy;
    }
  }
  function onUp() {
    if (drag?.moved) suppressClick = true;
    drag = null;
  }
  function onClickCapture(e: MouseEvent) {
    if (suppressClick) {
      e.preventDefault();
      e.stopPropagation();
      suppressClick = false;
    }
  }
  let fitted = false;
  $effect(() => {
    // Fit once the nodes have been measured.
    if (!fitted && view && Object.keys(heights).length >= NODES.length) {
      fitted = true;
      home();
    }
  });

  // ---- fading what your choices rule out ----
  const caseKept = $derived(caseChoice === 'keep');
  const caseHanded = $derived(caseChoice === 'hand' || caseChoice === 'pretend');
  function nodeOff(n: GNode): boolean {
    if (n.when === 'case-kept' && caseHanded) return true;
    if (n.when === 'case-handed' && caseKept) return true;
    if (n.leadsTo && !n.leadsTo.some((e) => canReach.has(e))) return true;
    return false;
  }
  function edgeOff(e: GEdge): boolean {
    const a = byId.get(e.from)!;
    const b = byId.get(e.to)!;
    if (nodeOff(a) || nodeOff(b)) return true;
    if (e.choice) {
      const pickNow = choices[e.choice.decision];
      const opts = Array.isArray(e.choice.option) ? e.choice.option : [e.choice.option];
      if (pickNow && !opts.includes(pickNow)) return true;
    }
    if (e.label === 'kept the case' && caseHanded) return true;
    if ((e.label === 'gave the case' || e.label === 'case recovered') && caseKept) return true;
    return false;
  }
  const edgeOn = (e: GEdge) => {
    if (!e.choice) return false;
    const opts = Array.isArray(e.choice.option) ? e.choice.option : [e.choice.option];
    return opts.includes(choices[e.choice.decision]);
  };

  function path(e: GEdge): { d: string; mx: number; my: number } {
    const a = byId.get(e.from)!;
    const b = byId.get(e.to)!;
    if (e.kind === 'evidence' || e.kind === 'note') {
      const below = b.y > a.y + H(a);
      const x1 = a.x + W(a) / 2;
      const y1 = below ? a.y + H(a) : a.y;
      const x2 = b.x + W(b) / 2;
      const y2 = below ? b.y : b.y + H(b);
      const c = Math.max(80, Math.abs(y2 - y1) / 2) * (below ? 1 : -1);
      return { d: `M${x1},${y1} C${x1},${y1 + c} ${x2},${y2 - c} ${x2},${y2}`, mx: (x1 + x2) / 2, my: (y1 + y2) / 2 };
    }
    const x1 = a.x + W(a);
    const y1 = a.y + H(a) / 2;
    const x2 = b.x;
    const y2 = b.y + H(b) / 2;
    const c = Math.max(60, (x2 - x1) / 2);
    return { d: `M${x1},${y1} C${x1 + c},${y1} ${x2 - c},${y2} ${x2},${y2}`, mx: (x1 + x2) / 2, my: (y1 + y2) / 2 };
  }
  function choose(e: GEdge) {
    if (!e.choice) return;
    const opt = Array.isArray(e.choice.option) ? e.choice.option[0] : e.choice.option;
    story.choose(e.choice.decision, opt);
  }
  const sideCount = CHAPTERS.length;
</script>

<svelte:window onkeydown={onKey} />

{#snippet endingChip(id: EndingId)}
  {@const e = endingById.get(id)!}
  <span class="echip" class:off={!canReach.has(id)} class:got={story.endingDone(id)} style="--c:{e.color}">{e.name}</span>
{/snippet}

<div class="story">
  <header class="bar-top">
    <div>
      <div class="kicker">{_('Escape from Tarkov ·')} {app.mode === 'pve' ? 'PVE' : 'PVP'}</div>
      <h1>{_('Story')}</h1>
    </div>
    <div class="sum">
      <span><b>{chaptersDone}</b>/{sideCount} {_('chapters')}</span>
      <span><b>{endingsDone}</b>{_('/4 endings')}</span>
      <span class="reach">{#each ENDINGS as e (e.id)}{@render endingChip(e.id)}{/each}</span>
      <ConfirmButton class="reset" label="New run" confirmLabel="Clear chapters and choices?" onconfirm={() => story.resetRun()} />
    </div>
  </header>

  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="view"
    bind:this={view}
    onwheel={onWheel}
    onpointerdown={onDown}
    onpointermove={onMove}
    onpointerup={onUp}
    onpointercancel={onUp}
    onclickcapture={onClickCapture}
    class:grabbing={drag?.moved}
  >
    <div class="world" style="transform: translate({tx}px, {ty}px) scale({k})">
      <svg class="wires" style="left:-4000px;top:-4000px" width="16000" height="10000" viewBox="-4000 -4000 16000 10000">
        <defs>
          <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#8a8f98" /></marker>
          <marker id="arr-on" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#d9c27a" /></marker>
        </defs>
        {#each EDGES as e (e.from + e.to)}
          {@const p = path(e)}
          <path d={p.d} class="wire {e.kind ?? 'main'}" class:off={edgeOff(e)} class:on={edgeOn(e)} marker-end={edgeOn(e) ? 'url(#arr-on)' : 'url(#arr)'} />
        {/each}
      </svg>

      {#each EDGES.filter((e) => e.label) as e (e.from + e.to)}
        {@const p = path(e)}
        {#if e.choice}
          <button class="elabel pick" class:on={edgeOn(e)} class:off={edgeOff(e)} style="left:{p.mx}px;top:{p.my}px" onclick={() => choose(e)}>{e.label}</button>
        {:else}
          <span class="elabel" class:off={edgeOff(e)} style="left:{p.mx}px;top:{p.my}px">{e.label}</span>
        {/if}
      {/each}

      {#each NODES as n (n.id)}
        {@const off = nodeOff(n)}
        {#if n.kind === 'chapter' && n.chapter}
          {@const c = chapterById.get(n.chapter)!}
          {@const pr = progress(c)}
          <a class="node chapter" class:off class:done={pr.pct === 100} class:sel={openId === c.id} href={href('story', c.id)} style="left:{n.x}px;top:{n.y}px;width:{W(n)}px" use:measure={n.id}>
            {#if banners[c.wiki]}<img src={banners[c.wiki]} alt="" referrerpolicy="no-referrer" draggable="false" />{/if}
            <div class="nb">
              <b>{n.title}</b>
              {#each n.lines ?? [] as l (l)}<span class="ln">{l}</span>{/each}
              {#if n.sub}<span class="ev">{n.sub}</span>{/if}
              <span class="bar"><i style="width:{pr.pct}%"></i></span>
              <span class="count">{pr.pct === 100 ? _('Complete') : pr.total ? `${pr.done}/${pr.total} steps · open` : _('Open chapter')}</span>
              {#if mates.length}
                <span class="sqd">{#each chapterDots(c) as m (m.name)}<i class:done={m.pct === 100} style="--c:{m.color}" title="{m.name}: {m.pct}%"></i>{/each}</span>
              {/if}
            </div>
          </a>
        {:else if n.kind === 'decision' && n.decision}
          {@const d = decisionById.get(n.decision)!}
          <div class="node decision" class:off style="left:{n.x}px;top:{n.y}px;width:{W(n)}px" use:measure={n.id}>
            <span class="dq">◆ {n.title}</span>
            {#if n.sub}<small>{n.sub}</small>{/if}
            <div class="opts">
              {#each d.options as o (o.id)}
                <button class:on={isPicked(d, o.id)} onclick={() => pick(d, o.id)} disabled={!active(d)} title={o.effect}>
                  {o.label}{#each mates.filter((m) => m.p.choices[d.id] === o.id) as m (m.name)}<i class="pd" style="background:{m.color}" title={m.name}></i>{/each}
                </button>
              {/each}
            </div>
          </div>
        {:else if n.kind === 'ending' && n.ending}
          {@const e = endingById.get(n.ending)!}
          <div class="node ending" class:off class:got={story.endingDone(e.id)} style="left:{n.x}px;top:{n.y}px;width:{W(n)}px;--c:{e.color}" use:measure={n.id}>
            <b>{e.name}</b>
            <i>{e.subtitle}</i>
            <label><input type="checkbox" checked={story.endingDone(e.id)} onchange={() => story.toggleEnding(e.id)} /> {_('Reached')}</label>
            {#if mates.some((m) => m.p.endings[e.id])}
              <span class="sqd">{#each mates.filter((m) => m.p.endings[e.id]) as m (m.name)}<i class="done" style="--c:{m.color}" title="{m.name} reached it"></i>{/each}</span>
            {/if}
          </div>
        {:else}
          <div class="node {n.kind}" class:off style="left:{n.x}px;top:{n.y}px;width:{W(n)}px" use:measure={n.id}>
            {#if n.when}<span class="cv">{n.when === 'case-kept' ? _('Kept the case') : _('Gave the case')}</span>{/if}
            <b>{n.title}</b>
            {#if n.sub}<small>{n.sub}</small>{/if}
          </div>
        {/if}
      {/each}
    </div>

    <div class="legendbox"><SquadLegend /></div>
    <div class="tools">
      <button onclick={() => zoomBtn(1.25)} title={_('Zoom in')}>+</button>
      <button onclick={() => zoomBtn(0.8)} title={_('Zoom out')}>−</button>
      <button onclick={fit} title={_('Show everything')}>{_('Fit')}</button>
      <button onclick={home} title={_('Back to the start')}>{_('Start')}</button>
    </div>
    <p class="credit">
      {_('Chapters and steps:')} <a href="https://escapefromtarkov.fandom.com/wiki/Story_chapters" target="_blank" rel="noreferrer">{_('Escape from Tarkov Wiki')}</a> {_('(CC BY-SA). Ticked by hand.')}
    </p>
  </div>
</div>

{#if open}
  <button class="scrim" aria-label={_('Close chapter')} onclick={() => router.go(closeHref)}></button>
  {#key open.id}
    <aside class="panel" transition:fly={{ x: 600, duration: 220 }} aria-label={_('Chapter')}>
      <header>
        <div>
          <div class="kicker">{open.kind === 'main' ? _('Main line') : _('Side chapter')}</div>
          <h2>{open.title}</h2>
        </div>
        <a class="x" href={closeHref} title={_('Close (Esc)')}>✕</a>
      </header>
      {#if banners[open.wiki]}<img class="banner" src={banners[open.wiki]} alt="" referrerpolicy="no-referrer" />{/if}
      <div class="facts">
        <div><span>{_('Starts')}</span><b>{open.start}</b></div>
        {#if open.dependsOn}<div><span>{_('Depends on')}</span><b>{open.dependsOn}</b></div>{/if}
        {#if open.evidence}<div><span>{_('Evidence')}</span><b>{open.evidence.join(', ')}</b></div>{/if}
      </div>
      <label class="whole"><input type="checkbox" checked={story.chapterDone(open.id)} onchange={() => story.toggleChapter(open.id)} /> {_('Whole chapter completed')}</label>

      {#each decisionsOf(open.id) as d (d.id)}
        <div class="dec" class:inactive={!active(d)}>
          <div class="q">{d.question}</div>
          {#each d.options as o (o.id)}
            <button class="choice" class:on={isPicked(d, o.id)} onclick={() => pick(d, o.id)} disabled={!active(d)}>
              <b>{o.label}</b><span>{o.effect}</span>
            </button>
          {/each}
        </div>
      {/each}

      <h4>{_('Steps')}</h4>
      {#if openWiki}
        <ul class="steps">
          {#each openWiki.lines as l, i (i)}
            {#if l.kind === 'step'}
              <li class="step" class:dim={openDim[i]} class:opt={l.optional} style="--d:{l.depth}">
                <label>
                  <input type="checkbox" checked={story.chapterDone(open.id) || story.stepDone(l.key)} disabled={story.chapterDone(open.id)} onchange={() => story.toggleStep(l.key)} />
                  <span>{#if l.optional}<em>{_('Optional')}</em> {/if}{l.text}</span>
                </label>
              </li>
            {:else if l.kind === 'branch'}
              <li class="branch" class:dim={openDim[i]}>
                <span>{l.text}</span>
                {#each l.endings as e (e)}{@render endingChip(e)}{/each}
              </li>
            {:else if l.kind === 'cond'}
              <li class="cond" class:dim={openDim[i]}>{l.text}</li>
            {:else if l.kind === 'note'}
              <li class="note" class:dim={openDim[i]}>{l.text}</li>
            {:else}
              <li class="sep"></li>
            {/if}
          {/each}
        </ul>
        <p class="src"><a href={openWiki.url} target="_blank" rel="noreferrer">{_('Full guide on the Escape from Tarkov Wiki')}</a> {_('(CC BY-SA)')}</p>
      {:else if wikiErr[open.id]}
        <p class="muted">{_('Couldn\'t load the steps from the wiki:')} {wikiErr[open.id]}</p>
      {:else}
        <p class="muted">{_('Loading steps…')}</p>
      {/if}
    </aside>
  {/key}
{/if}

<style>
  .legendbox {
    position: absolute;
    left: 12px;
    top: 10px;
    z-index: 5;
    padding: 4px 8px;
    background: rgba(0, 0, 0, 0.55);
    border-radius: 4px;
  }
  .legendbox:empty {
    display: none;
  }
  .story {
    position: relative;
    height: calc(100vh - var(--header-h));
    display: flex;
    flex-direction: column;
    background: #121314;
  }
  .bar-top {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px;
    padding: 12px 22px 10px;
    border-bottom: 1px solid #2a2c30;
    background: #17181a;
    z-index: 2;
  }
  h1 {
    margin: 0;
    font-family: Bahnschrift, 'DIN Alternate', system-ui, sans-serif;
    font-size: 1.6rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .sum {
    display: flex;
    align-items: center;
    gap: 14px;
    color: var(--muted);
  }
  .sum b {
    color: var(--text);
    font-size: 1.1rem;
  }
  .reach {
    display: flex;
    gap: 5px;
  }
  .sum :global(.reset) {
    font-size: 0.8rem;
  }
  .view {
    position: relative;
    flex: 1;
    overflow: hidden;
    cursor: grab;
    touch-action: none;
    user-select: none;
    background:
      radial-gradient(circle, rgba(255, 255, 255, 0.05) 1px, transparent 1.5px) 0 0 / 28px 28px,
      radial-gradient(ellipse at 50% 30%, #1b1d21, #101112);
  }
  .view.grabbing {
    cursor: grabbing;
  }
  .world {
    position: absolute;
    left: 0;
    top: 0;
    transform-origin: 0 0;
  }
  .wires {
    position: absolute;
    overflow: visible;
    pointer-events: none;
  }
  .wire {
    fill: none;
    stroke: #6c717a;
    stroke-width: 2.5;
    transition: opacity 0.2s, stroke 0.2s;
  }
  .wire.on {
    stroke: #d9c27a;
    stroke-width: 3.5;
  }
  .wire.evidence {
    stroke: #b59a4a;
    stroke-dasharray: 2 7;
    stroke-linecap: round;
    stroke-width: 2.5;
  }
  .wire.note {
    stroke: #5a5f68;
    stroke-dasharray: 8 8;
  }
  .wire.off {
    opacity: 0.18;
  }
  .elabel {
    position: absolute;
    translate: -50% -50%;
    padding: 2px 8px;
    border-radius: 10px;
    background: #17191c;
    border: 1px solid #3a3d42;
    color: #b8bcc2;
    font-size: 0.78rem;
    white-space: nowrap;
  }
  .elabel.pick {
    cursor: pointer;
    border-color: #6a5a35;
    color: #e3d3a0;
  }
  .elabel.on {
    background: #d9c27a;
    color: #111;
    font-weight: 700;
  }
  .elabel.off {
    opacity: 0.25;
  }
  .node {
    position: absolute;
    box-sizing: border-box;
    border-radius: 6px;
    border: 1px solid #3a3d42;
    background: #1f2125;
    color: var(--text);
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
    transition: opacity 0.2s, border-color 0.15s;
    padding: 9px 11px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .node.off {
    opacity: 0.25;
  }
  .node b {
    font-size: 0.98rem;
  }
  .node small {
    color: var(--muted);
    font-size: 0.8rem;
    line-height: 1.35;
  }
  .node.start {
    border-radius: 30px;
    text-align: center;
    background: #262a30;
    border-color: #5a6170;
  }
  .node.chapter {
    padding: 0;
    overflow: hidden;
    text-decoration: none;
    border-color: #4a4e56;
  }
  .node.chapter:hover,
  .node.chapter.sel {
    border-color: var(--accent);
  }
  .node.chapter img {
    display: block;
    width: 100%;
    height: 70px;
    object-fit: cover;
    filter: brightness(0.85);
    pointer-events: none;
  }
  .nb {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px 11px 10px;
  }
  .nb b {
    color: var(--accent);
    letter-spacing: 0.05em;
    text-transform: uppercase;
    font-size: 0.92rem;
  }
  .node.chapter.done .nb b::after {
    content: ' ✓';
    color: #8fc46a;
  }
  .ln {
    font-size: 0.8rem;
    line-height: 1.35;
    color: #c9ccd1;
  }
  .ev {
    font-size: 0.78rem;
    color: #d9c27a;
  }
  .count {
    font-size: 0.72rem;
    color: var(--muted);
  }
  .node.chapter.done .bar i {
    background: #8fc46a;
  }
  .node.step {
    padding: 9px 11px;
    font-size: inherit;
    border-left: 3px solid #5a6170;
  }
  .node.evidence {
    border-style: dashed;
    border-color: #6a5a35;
  }
  .node.evidence small {
    color: #d9c27a;
  }
  .cv {
    align-self: flex-start;
    padding: 0 6px;
    border: 1px solid #6a5a35;
    border-radius: 2px;
    color: #d9c27a;
    font-size: 0.66rem;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .node.decision {
    border: 1px solid #8a7440;
    background: linear-gradient(#2a2619, #201d15);
  }
  .dq {
    color: #e3d3a0;
    font-size: 0.9rem;
    font-weight: 600;
  }
  .opts {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    margin-top: 3px;
  }
  .opts button {
    padding: 3px 9px;
    font-size: 0.78rem;
    border: 1px solid #55503f;
    border-radius: 3px;
    background: #17181a;
    color: #d7d2c2;
  }
  .opts button.on {
    border-color: #d9c27a;
    background: #d9c27a;
    color: #111;
    font-weight: 700;
  }
  .node.ending {
    border: 2px solid var(--c);
    background: color-mix(in srgb, var(--c) 10%, #1b1d20);
    padding: 12px 14px;
  }
  .node.ending b {
    color: var(--c);
    font-size: 1.4rem;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .node.ending i {
    color: var(--muted);
    font-size: 0.82rem;
  }
  .node.ending label {
    display: flex;
    gap: 6px;
    align-items: center;
    font-size: 0.82rem;
  }
  .node.ending.got {
    background: color-mix(in srgb, var(--c) 30%, #1b1d20);
  }
  .tools {
    position: absolute;
    right: 14px;
    top: 14px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .tools button {
    min-width: 36px;
    padding: 5px 8px;
    background: #1f2125;
    border: 1px solid #3a3d42;
    color: var(--text);
  }
  .credit {
    position: absolute;
    left: 14px;
    bottom: 8px;
    margin: 0;
    font-size: 0.72rem;
    color: var(--muted);
    pointer-events: auto;
  }
  .credit a,
  .src a {
    color: var(--accent);
  }
  .echip {
    display: inline-block;
    padding: 3px 10px;
    border: 2px solid var(--c);
    border-radius: 3px;
    color: var(--c);
    font-weight: 700;
    font-size: 0.82rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    background: rgba(0, 0, 0, 0.3);
  }  .echip.off {
    opacity: 0.4;
  }  .echip.got {
    background: var(--c);
    color: #111;
  }  .kicker {
    font-size: 0.72rem;
    letter-spacing: 0.4em;
    text-transform: uppercase;
    color: var(--accent);
  }  .bar {
    display: block;
    height: 4px;
    background: #2c2e31;
    border-radius: 2px;
    overflow: hidden;
  }  .bar i {
    display: block;
    height: 100%;
    background: var(--accent);
  }  /* Chapter panel */
  .scrim {
    position: fixed;
    inset: var(--header-h) 0 0 0;
    z-index: 1199;
    border: 0;
    padding: 0;
    background: rgba(0, 0, 0, 0.35);
    cursor: default;
  }
  .panel {
    position: fixed;
    top: var(--header-h);
    right: 0;
    bottom: 0;
    width: max(460px, 50vw);
    overflow-y: auto;
    background: #141516;
    border-left: 1px solid #34363a;
    padding: 14px 18px 22px;
    z-index: 1200;
    box-shadow: -10px 0 30px rgba(0, 0, 0, 0.5);
  }
  .panel header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
  }
  .panel h2 {
    margin: 0;
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }
  .x {
    color: var(--text);
    text-decoration: none;
    font-size: 1.1rem;
    padding: 2px 6px;
  }
  .banner {
    display: block;
    width: 100%;
    max-height: 200px;
    object-fit: cover;
    margin: 10px 0;
    border: 1px solid #34363a;
  }
  .facts div {
    display: flex;
    gap: 10px;
    padding: 4px 0;
    border-bottom: 1px solid #25272a;
    font-size: 0.86rem;
  }
  .facts span {
    width: 90px;
    flex: none;
    color: var(--muted);
  }
  .facts b {
    font-weight: 500;
  }
  .whole {
    display: flex;
    gap: 6px;
    align-items: center;
    margin: 10px 0;
    font-size: 0.88rem;
  }
  .dec {
    margin: 12px 0;
    padding: 10px;
    border: 1px solid #4a4130;
    border-radius: 4px;
    background: rgba(201, 182, 120, 0.06);
  }
  .dec.inactive {
    opacity: 0.45;
  }
  .choice {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    width: 100%;
    text-align: left;
    margin-top: 6px;
    padding: 6px 9px;
    border: 1px solid #3a3d42;
    border-radius: 3px;
    background: #1a1c1f;
    color: var(--text);
  }
  .choice span {
    font-size: 0.78rem;
    color: var(--muted);
  }
  .choice.on {
    border-color: var(--accent);
    background: rgba(201, 182, 120, 0.16);
  }
  .panel h4 {
    margin: 18px 0 6px;
    color: var(--accent);
    font-size: 0.78rem;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .steps {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .step {
    padding: 3px 0 3px calc(var(--d) * 22px);
    font-size: 0.88rem;
  }
  .step label {
    display: flex;
    gap: 8px;
    align-items: flex-start;
    cursor: pointer;
  }
  .step input {
    margin-top: 3px;
  }
  .step.opt {
    color: #b9bcc0;
  }
  .step em {
    font-style: normal;
    font-size: 0.7rem;
    color: var(--muted);
    border: 1px solid #3a3d42;
    border-radius: 2px;
    padding: 0 4px;
    margin-right: 4px;
  }
  .branch {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    margin: 16px 0 6px;
    padding: 6px 8px;
    background: #202327;
    border-left: 3px solid var(--accent);
    font-weight: 600;
    font-size: 0.88rem;
  }
  .cond {
    margin: 10px 0 4px;
    font-size: 0.8rem;
    font-style: italic;
    color: #d9c27a;
  }
  .note {
    font-size: 0.78rem;
    color: var(--muted);
    padding-left: 30px;
  }
  .sep {
    border-top: 1px dashed #34363a;
    margin: 10px 0;
  }
  .dim {
    opacity: 0.35;
  }
  .src {
    margin-top: 14px;
    font-size: 0.76rem;
    color: var(--muted);
  }

  .sqd {
    display: flex;
    gap: 3px;
    margin-top: 4px;
  }
  .sqd i {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    border: 2px solid var(--c);
    box-sizing: border-box;
  }
  .sqd i.done {
    background: var(--c);
  }
  .pd {
    display: inline-block;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    margin-left: 4px;
    vertical-align: middle;
  }
</style>
