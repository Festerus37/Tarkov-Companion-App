<script lang="ts">
  // Story: every story chapter, the choices that fork it and the four endings.
  // Top: the road to the endings (main line + The Ticket's decision tree).
  // Below: the side chapters that hold the evidence Savior needs. Clicking a
  // chapter opens its full step list from the wiki, with ticks.
  import { fly } from 'svelte/transition';
  import ConfirmButton from '../lib/components/ConfirmButton.svelte';
  import { loadBanners, loadWikiChapter, type StoryLine, type WikiChapter } from '../lib/api/wikiStory';
  import { app } from '../lib/stores/app.svelte';
  import { href, router } from '../lib/stores/router.svelte';
  import { story } from '../lib/stores/story.svelte';
  import {
    ACCEPT_STEPS,
    CHAPTERS,
    DECISIONS,
    FINALE,
    LANES,
    TRUNK,
    ENDINGS,
    LOOSE_EVIDENCE,
    chapterById,
    decisionById,
    reachable,
    type Chapter,
    type Decision,
    type EndingId,
    type FlowStep,
  } from '../lib/story';

  const main = CHAPTERS.filter((c) => c.kind === 'main');
  const side = CHAPTERS.filter((c) => c.kind === 'side');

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
  function progress(c: Chapter): { done: number; total: number; pct: number } {
    const steps = (wiki[c.id]?.lines ?? []).filter((l) => l.kind === 'step' && !l.optional && !dimmedKeys(c.id).has(l.key));
    const total = steps.length;
    if (story.chapterDone(c.id)) return { done: total, total, pct: 100 };
    const done = steps.filter((l) => l.kind === 'step' && story.stepDone(l.key)).length;
    return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
  }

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
  const tree = {
    kerman: decisionById.get('kerman')!,
    evidence: decisionById.get('evidence')!,
    handin: decisionById.get('handin')!,
  };
  const pick = (d: Decision, o: string) => story.choose(d.id, o);
  const isPicked = (d: Decision, o: string) => choices[d.id] === o;
  const chaptersDone = $derived(CHAPTERS.filter((c) => progress(c).pct === 100).length);
  const endingsDone = $derived(ENDINGS.filter((e) => story.endingDone(e.id)).length);
</script>

<svelte:window onkeydown={onKey} />

{#snippet endingChip(id: EndingId)}
  {@const e = endingById.get(id)!}
  <span class="echip" class:off={!canReach.has(id)} class:got={story.endingDone(id)} style="--c:{e.color}">{e.name}</span>
{/snippet}

{#snippet chapterCard(c: Chapter)}
  {@const pr = progress(c)}
  <a class="chap" class:done={pr.pct === 100} class:sel={openId === c.id} href={href('story', c.id)}>
    {#if banners[c.wiki]}<img src={banners[c.wiki]} alt="" referrerpolicy="no-referrer" loading="lazy" />{/if}
    <div class="chap-body">
      <b>{c.title}</b>
      {#each decisionsOf(c.id).filter(active) as d (d.id)}
        <span class="pickline">{d.question}: <i>{optLabel(d) ?? 'not decided'}</i></span>
      {/each}
      <span class="bar"><i style="width:{pr.pct}%"></i></span>
      <span class="count">{pr.pct === 100 ? 'Complete' : pr.total ? `${pr.done}/${pr.total} steps` : wikiErr[c.id] ? 'Steps unavailable offline' : 'Loading steps…'}</span>
    </div>
  </a>
{/snippet}

<div class="room">
  <header class="head">
    <div>
      <div class="kicker">Escape from Tarkov · {app.mode === 'pve' ? 'PVE' : 'PVP'}</div>
      <h1>Story</h1>
    </div>
    <div class="sum">
      <span><b>{chaptersDone}</b>/{CHAPTERS.length} chapters</span>
      <span><b>{endingsDone}</b>/4 endings</span>
      <ConfirmButton class="reset" label="New run" confirmLabel="Clear chapters and choices?" onconfirm={() => story.resetRun()} />
    </div>
  </header>

  <section class="flow">
    <h3>Every route to the four endings</h3>

    {#snippet stepBox(st: FlowStep)}
      {@const off = (st.when === 'case-kept' && caseChoice && caseChoice !== 'keep') || (st.when === 'case-handed' && caseChoice === 'keep')}
      <li class="fs" class:off>
        {#if st.when}<span class="cv">{st.when === 'case-kept' ? 'Kept the case' : 'Gave the case'}</span>{/if}
        {st.text}
        {#if st.sub}<small>{st.sub}</small>{/if}
      </li>
    {/snippet}
    {#snippet decisionBox(d: Decision)}
      <div class="dnode" class:inactive={!active(d)}>
        <span class="dq">◆ {d.question}</span>
        <div class="opts">
          {#each d.options as o (o.id)}
            <button class:on={isPicked(d, o.id)} onclick={() => pick(d, o.id)} disabled={!active(d)} title={o.effect}>{o.label}</button>
          {/each}
        </div>
      </div>
    {/snippet}

    <div class="trunk">
      {#each TRUNK as stage, i (stage.title)}
        {#if i}<div class="down"></div>{/if}
        <div class="stage">
          <a class="stitle" href={href('story', stage.chapter ?? '')}>{stage.title}{#if stage.chapter && progress(chapterById.get(stage.chapter)!).pct === 100} ✓{/if}</a>
          <ul>{#each stage.steps as st (st.text)}{@render stepBox(st)}{/each}</ul>
          {#if stage.decision}{@render decisionBox(decisionById.get(stage.decision)!)}{/if}
        </div>
      {/each}
      <div class="down"></div>
    </div>

    <div class="lanes">
      <!-- Accept (Savior, Debtor, Fallen) vs Refuse (Survivor) -->
      <div class="fork" style="grid-column: 1 / 4" class:off={choices.kerman === 'refuse'}>
        <span class="via">Accept Kerman's offer</span>
        <ul>{#each ACCEPT_STEPS as st (st.text)}{@render stepBox(st)}{/each}</ul>
        {@render decisionBox(tree.evidence)}
      </div>
      <div class="fork" style="grid-column: 4" class:off={choices.kerman === 'accept'}>
        <span class="via">Refuse Kerman's offer</span>
      </div>

      <div class="fork" style="grid-column: 1 / 3" class:off={choices.evidence === 'refuse' || choices.kerman === 'refuse'}>
        <span class="via">Agree to find evidence</span>
        {@render decisionBox(tree.handin)}
      </div>
      <div class="fork" style="grid-column: 3" class:off={choices.evidence === 'agree' || choices.kerman === 'refuse'}>
        <span class="via">Refuse to find evidence</span>
      </div>
      <div class="fork blank" style="grid-column: 4"></div>

      {#each LANES as lane, i (lane.ending)}
        {@const e = endingById.get(lane.ending)!}
        <div class="lane" class:off={!canReach.has(lane.ending)} style="grid-column: {i + 1}; --c:{e.color}">
          {#if lane.ending === 'savior'}<span class="via">All 8 major evidence</span>{:else if lane.ending === 'debtor'}<span class="via">2 major evidence or fewer</span>{/if}
          <ul>{#each lane.steps as st (st.text)}{@render stepBox(st)}{/each}</ul>
          {#if lane.ending === 'savior'}
            <ul class="evlist">
              {#each side.filter((c) => c.evidence) as c (c.id)}
                {#each c.evidence ?? [] as ev (ev)}<li><a href={href('story', c.id)}>{c.title}</a>: {ev}</li>{/each}
              {/each}
              <li>{LOOSE_EVIDENCE}</li>
            </ul>
          {/if}
        </div>
      {/each}

      <div class="finale" style="grid-column: 1 / 5">
        <span class="via">All routes</span>
        <ul class="row">{#each FINALE as st (st.text)}{@render stepBox(st)}{/each}</ul>
      </div>

      {#each ENDINGS.slice().sort((a, b) => LANES.findIndex((l) => l.ending === a.id) - LANES.findIndex((l) => l.ending === b.id)) as e, i (e.id)}
        <div class="ending" class:off={!canReach.has(e.id)} class:got={story.endingDone(e.id)} style="grid-column: {i + 1}; --c:{e.color}">
          <div class="etop">
            <b>{e.name}</b>
            <label><input type="checkbox" checked={story.endingDone(e.id)} onchange={() => story.toggleEnding(e.id)} /> Reached</label>
          </div>
          <i>{e.subtitle}</i>
        </div>
      {/each}
    </div>
    <p class="hint">The only other fork, Blue Fire's Item #1156 fragment (keep it for an achievement, or give it to Mechanic for 1.5M ₽), doesn't change the ending.</p>
  </section>

  <section>
    <h3 class="sect">Main line</h3>
    <div class="sides">
      {#each main as c (c.id)}<div class="sidewrap">{@render chapterCard(c)}</div>{/each}
    </div>
  </section>

  <section>
    <h3 class="sect">Side chapters · ★ major evidence for Savior</h3>
    <div class="sides">
      {#each side as c (c.id)}
        <div class="sidewrap">
          {@render chapterCard(c)}
          {#if c.evidence}<ul class="evid">{#each c.evidence as ev (ev)}<li>★ {ev}</li>{/each}</ul>{/if}
        </div>
      {/each}
    </div>
    <p class="loose">★ Not tied to a chapter: {LOOSE_EVIDENCE}. Kerman needs 8 of the 9.</p>
  </section>

  <p class="credit">
    Chapters, steps and choices: <a href="https://escapefromtarkov.fandom.com/wiki/Story_chapters" target="_blank" rel="noreferrer">Escape from Tarkov Wiki</a> (CC BY-SA).
    Ticked by hand: the game doesn't write story progress anywhere this app can read yet.
  </p>
</div>

{#if open}
  <button class="scrim" aria-label="Close chapter" onclick={() => router.go(closeHref)}></button>
  {#key open.id}
    <aside class="panel" transition:fly={{ x: 600, duration: 220 }} aria-label="Chapter">
      <header>
        <div>
          <div class="kicker">{open.kind === 'main' ? 'Main line' : 'Side chapter'}</div>
          <h2>{open.title}</h2>
        </div>
        <a class="x" href={closeHref} title="Close (Esc)">✕</a>
      </header>
      {#if banners[open.wiki]}<img class="banner" src={banners[open.wiki]} alt="" referrerpolicy="no-referrer" />{/if}
      <div class="facts">
        <div><span>Starts</span><b>{open.start}</b></div>
        {#if open.dependsOn}<div><span>Depends on</span><b>{open.dependsOn}</b></div>{/if}
        {#if open.evidence}<div><span>Evidence</span><b>{open.evidence.join(', ')}</b></div>{/if}
      </div>
      <label class="whole"><input type="checkbox" checked={story.chapterDone(open.id)} onchange={() => story.toggleChapter(open.id)} /> Whole chapter completed</label>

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

      <h4>Steps</h4>
      {#if openWiki}
        <ul class="steps">
          {#each openWiki.lines as l, i (i)}
            {#if l.kind === 'step'}
              <li class="step" class:dim={openDim[i]} class:opt={l.optional} style="--d:{l.depth}">
                <label>
                  <input type="checkbox" checked={story.chapterDone(open.id) || story.stepDone(l.key)} disabled={story.chapterDone(open.id)} onchange={() => story.toggleStep(l.key)} />
                  <span>{#if l.optional}<em>Optional</em> {/if}{l.text}</span>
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
        <p class="src"><a href={openWiki.url} target="_blank" rel="noreferrer">Full guide on the Escape from Tarkov Wiki</a> (CC BY-SA)</p>
      {:else if wikiErr[open.id]}
        <p class="muted">Couldn't load the steps from the wiki: {wikiErr[open.id]}</p>
      {:else}
        <p class="muted">Loading steps…</p>
      {/if}
    </aside>
  {/key}
{/if}

<style>
  .room {
    height: calc(100vh - var(--header-h));
    overflow-y: auto;
    padding: 22px 28px 30px;
    background:
      radial-gradient(ellipse at 50% -10%, rgba(150, 190, 255, 0.08), transparent 55%),
      repeating-linear-gradient(90deg, rgba(0, 0, 0, 0.22) 0 2px, transparent 2px 240px),
      linear-gradient(#1d1f21, #141516);
  }
  .head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 20px;
    flex-wrap: wrap;
    margin-bottom: 18px;
  }
  .kicker {
    font-size: 0.72rem;
    letter-spacing: 0.4em;
    text-transform: uppercase;
    color: var(--accent);
  }
  h1 {
    margin: 2px 0 0;
    font-family: Bahnschrift, 'DIN Alternate', system-ui, sans-serif;
    font-size: 2.1rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .sum {
    display: flex;
    align-items: center;
    gap: 16px;
    color: var(--muted);
  }
  .sum b {
    color: var(--text);
    font-size: 1.15rem;
  }
  .sum :global(.reset) {
    font-size: 0.8rem;
  }
  h3 {
    margin: 0 0 10px;
    font-size: 0.78rem;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: var(--accent);
  }
  .sect {
    margin-top: 26px;
  }
  /* Chapter card: banner strip on top, progress below. */
  .chap {
    display: block;
    position: relative;
    overflow: hidden;
    border: 1px solid #34363a;
    border-radius: 4px;
    background: #1b1d20;
    color: var(--text);
    text-decoration: none;
    transition: border-color 0.15s, transform 0.15s;
  }
  .chap:hover,
  .chap.sel {
    border-color: var(--accent);
    transform: translateY(-2px);
  }
  .chap img {
    display: block;
    width: 100%;
    height: 64px;
    object-fit: cover;
    filter: saturate(0.85) brightness(0.85);
  }
  .chap.done img {
    filter: grayscale(0.2) brightness(0.6);
  }
  .chap-body {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px 10px 9px;
  }
  .chap-body b {
    font-size: 0.98rem;
    letter-spacing: 0.04em;
  }
  .chap.done .chap-body b::after {
    content: ' ✓';
    color: #8fc46a;
  }
  .pickline {
    font-size: 0.76rem;
    color: var(--muted);
  }
  .pickline i {
    color: var(--text);
    font-style: normal;
  }
  .bar {
    display: block;
    height: 4px;
    background: #2c2e31;
    border-radius: 2px;
    overflow: hidden;
  }
  .bar i {
    display: block;
    height: 100%;
    background: var(--accent);
  }
  .chap.done .bar i {
    background: #8fc46a;
  }
  .count {
    font-size: 0.74rem;
    color: var(--muted);
  }
  /* Flowchart */
  .flow {
    background: rgba(0, 0, 0, 0.2);
    border: 1px solid #2c2e31;
    border-radius: 8px;
    padding: 14px 16px 16px;
  }
  .trunk {
    max-width: 640px;
    margin: 0 auto;
  }
  .stage,
  .fork,
  .lane,
  .finale {
    background: #1e2024;
    border: 1px solid #383b40;
    border-radius: 5px;
    padding: 8px 10px;
    transition: opacity 0.2s;
  }
  .stitle {
    display: inline-block;
    color: var(--accent);
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    text-decoration: none;
    font-size: 0.86rem;
    margin-bottom: 4px;
  }
  .stitle:hover {
    text-decoration: underline;
  }
  .flow ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .fs {
    position: relative;
    padding: 3px 0 3px 14px;
    font-size: 0.84rem;
    line-height: 1.35;
  }
  .fs::before {
    content: '';
    position: absolute;
    left: 2px;
    top: 10px;
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: #6c7077;
  }
  .fs small {
    display: block;
    color: var(--muted);
    font-size: 0.74rem;
  }
  .fs.off {
    opacity: 0.3;
  }
  .cv {
    display: inline-block;
    margin-right: 5px;
    padding: 0 5px;
    border: 1px solid #6a5a35;
    border-radius: 2px;
    color: #d9c27a;
    font-size: 0.66rem;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .down {
    width: 2px;
    height: 16px;
    margin: 0 auto;
    background: #4a4e55;
  }
  .dnode {
    margin-top: 8px;
    padding: 7px 9px;
    border: 1px solid #6a5a35;
    border-radius: 4px;
    background: rgba(201, 182, 120, 0.07);
  }
  .dnode.inactive {
    opacity: 0.45;
  }
  .dq {
    display: block;
    font-size: 0.82rem;
    color: #d9c27a;
    margin-bottom: 6px;
  }
  .opts {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }
  .opts button {
    padding: 3px 10px;
    font-size: 0.8rem;
    border: 1px solid #45484e;
    border-radius: 3px;
    background: #1a1c1f;
    color: #cfd2d6;
  }
  .opts button.on {
    border-color: var(--accent);
    background: rgba(201, 182, 120, 0.22);
    color: #fff;
  }
  .lanes {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 10px;
    align-items: stretch;
  }
  .fork.blank {
    background: none;
    border: 0;
  }
  .via {
    display: block;
    font-size: 0.7rem;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--muted);
    margin-bottom: 4px;
  }
  .lane {
    border-top: 3px solid var(--c);
  }
  .fork.off,
  .lane.off {
    opacity: 0.3;
  }
  .evlist {
    margin-top: 6px !important;
    padding-top: 6px !important;
    border-top: 1px dashed #3a3d42;
  }
  .evlist li {
    font-size: 0.74rem;
    color: #d9c27a;
    padding: 1px 0;
  }
  .evlist li::before {
    content: '★ ';
  }
  .evlist a {
    color: #e8d9a8;
  }
  .finale .row {
    display: flex;
    gap: 26px;
    flex-wrap: wrap;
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
  }
  .echip.off {
    opacity: 0.4;
  }
  .echip.got {
    background: var(--c);
    color: #111;
  }
  .hint {
    margin: 12px 0 0;
    font-size: 0.76rem;
    color: var(--muted);
  }
  /* Endings */
  .ending {
    border: 1px solid #34363a;
    border-bottom: 4px solid var(--c);
    border-radius: 4px;
    background: #1b1d20;
    padding: 8px 10px;
    transition: opacity 0.2s;
  }
  .ending.off {
    opacity: 0.4;
  }
  .ending.got {
    background: color-mix(in srgb, var(--c) 14%, #1b1d20);
  }
  .etop {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .etop b {
    color: var(--c);
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }
  .etop label {
    font-size: 0.76rem;
    color: var(--muted);
    display: flex;
    gap: 4px;
    align-items: center;
  }
  .ending i {
    font-size: 0.78rem;
    color: var(--muted);
  }
  /* Side chapters */
  .sides {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 16px;
  }
  .evid {
    list-style: none;
    margin: 6px 2px 0;
    padding: 0;
    font-size: 0.76rem;
    color: #d9c27a;
  }
  .loose {
    font-size: 0.78rem;
    color: #d9c27a;
    margin: 12px 0 0;
  }
  .credit {
    margin-top: 26px;
    font-size: 0.74rem;
    color: var(--muted);
  }
  .credit a,
  .src a {
    color: var(--accent);
  }
  /* Chapter panel */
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

</style>
