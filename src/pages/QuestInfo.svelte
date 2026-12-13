<script lang="ts">
  import SquadDots from '../lib/components/SquadDots.svelte';
  import { squad } from '../lib/stores/squad.svelte';
  // Quest info page (wiki-style): objectives, rewards, dialogue and guide.
  // Quest data comes from tarkov.dev; dialogue, guide text and pictures from
  // the EFT wiki (loaded on demand). The full map view is at #/quests/<id>/map.
  import { findMapConfig } from '../lib/api/tarkovdev';
  import type { ItemRef, Objective, Rewards, Task } from '../lib/api/types';
  import { loadWikiQuest, wikiTitle, type WikiImage, type WikiQuest } from '../lib/api/wiki';
  import GameMapView from '../lib/map/GameMapView.svelte';
  import { objectivePositions, questMarkers, type LayerId } from '../lib/map/markers';
  import { app, questLoyalty, questMaps, questMapsAll, wikiFacts } from '../lib/stores/app.svelte';
  import { bookmarks, cart } from '../lib/stores/bookmarks.svelte';
  import { href } from '../lib/stores/router.svelte';

  let { task }: { task: Task } = $props();

  const status = $derived(app.questStatus(task));
  const tracked = $derived(app.trackedSet.has(task.id));
  const maps = $derived(questMaps(task).map((n) => app.mapsByName.get(n)).filter((m) => !!m));
  // Same list the full map view uses (wiki maps plus tarkov.dev's), so ?m= indexes match.
  const allMaps = $derived(questMapsAll(task).map((n) => app.mapsByName.get(n)).filter((m) => !!m));

  // Maps on which this quest has something to draw. Only those get a mini-map.
  const markerMaps = $derived(
    allMaps.filter((m) => task.objectives.some((o) => o && objectivePositions(o, m.id).length)),
  );
  let miniIdx = $state(0);
  const miniMap = $derived(markerMaps[miniIdx] ?? markerMaps[0]);
  const miniConfig = $derived(miniMap ? findMapConfig(app.mapConfigs, miniMap.normalizedName) : undefined);
  const miniMarkers = $derived(miniMap ? questMarkers([task], miniMap, app.objectiveSet) : []);
  const miniVisible = new Set<LayerId>(['quest']);
  const mapHref = (objectiveId?: string) =>
    `${href('quests', task.id, 'map')}?m=${miniMap ? allMaps.indexOf(miniMap) : 0}${objectiveId ? `&o=${objectiveId}` : ''}`;

  const hasSpot = (o: Objective) => allMaps.some((m) => objectivePositions(o, m.id).length);

  // Wiki: dialogue, guide, pictures. Optional; the page works without it.
  let wiki = $state<WikiQuest | null>(null);
  let wikiError = $state<string | null>(null);
  let wikiLoading = $state(false);
  $effect(() => {
    const title = wikiTitle(task.wikiLink);
    wiki = null;
    wikiError = null;
    if (!title) return;
    wikiLoading = true;
    let cancelled = false;
    loadWikiQuest(title)
      .then((w) => !cancelled && (wiki = w))
      .catch((e) => !cancelled && (wikiError = e instanceof Error ? e.message : String(e)))
      .finally(() => !cancelled && (wikiLoading = false));
    return () => {
      cancelled = true;
    };
  });

  let picture = $state<WikiImage | null>(null);
  let bannerFailed = $state(false);
  const banner = $derived(
    !bannerFailed && task.taskImageLink ? task.taskImageLink : (wiki?.banner?.thumb ?? null),
  );

  // Loyalty: the wiki's level when known, else tarkov.dev's (none means LL1).
  const loyalty = $derived(questLoyalty(task));

  // Objectives: the wiki's list reads better; when it differs from tarkov.dev's
  // we show it first and keep tarkov.dev's steps (the ones the map, planner and
  // ticks use) underneath.
  const wikiObjectives = $derived(wikiFacts(task)?.objectives ?? wiki?.objectives ?? []);
  const devObjectives = $derived(task.objectives.filter(Boolean));
  const useWikiList = $derived(wikiObjectives.length > 0 && wikiObjectives.length !== devObjectives.length);

  const prereqs = $derived(
    task.taskRequirements.filter((r) => r.task).map((r) => ({ req: r, t: app.tasksById.get(r.task!.id) })),
  );
  const unlocks = $derived(
    (app.data?.tasks ?? []).filter((t) => t.taskRequirements.some((r) => r.task?.id === task.id)),
  );
  const keys = $derived.by(() => {
    const out = new Map<string, ItemRef>();
    for (const o of task.objectives) for (const alt of o?.requiredKeys ?? []) for (const k of alt ?? []) out.set(k.id, k);
    for (const nk of task.neededKeys ?? []) for (const k of nk.keys) out.set(k.id, k);
    return [...out.values()];
  });

  const route = $derived(href('quests', task.id));
  const bm = $derived(bookmarks.list.find((b) => b.route === route));
  function toggleBookmark() {
    if (bm) bookmarks.remove(bm.id);
    else bookmarks.add({ kind: 'Quests', group: task.trader.name, label: task.name, route });
  }

  function objectiveItems(o: Objective): ItemRef[] {
    if (o.__typename === 'TaskObjectiveItem') return o.items ?? [];
    if (o.__typename === 'TaskObjectiveMark' && o.markerItem) return [o.markerItem];
    if (o.__typename === 'TaskObjectiveUseItem') return o.useAny ?? [];
    return [];
  }
  const addToCart = (o: Objective, item: ItemRef) =>
    cart.add(item, o.__typename === 'TaskObjectiveItem' ? (o.count ?? 1) : 1, !!o.foundInRaid, `Quest: ${task.name}`);

  const num = (n: number) => n.toLocaleString('en-US');
  const sign = (n: number) => (n > 0 ? `+${n}` : `${n}`);
  const hasRewards = (r: Rewards | undefined) => !!r;
</script>

{#snippet rewardList(r: Rewards)}
  <ul class="rewards">
    {#each r.traderStanding as s, i (i)}
      <li><span class="ico">⇧</span>{s.trader} rep <b class:good={s.standing > 0} class:bad={s.standing < 0}>{sign(s.standing)}</b></li>
    {/each}
    {#each r.items as it, i (i)}
      <li>
        <img src={it.item.iconLink} alt="" width="32" height="32" loading="lazy" />
        {it.count > 1 ? `${num(it.count)} ` : ''}{it.item.name}
      </li>
    {/each}
    {#each r.offerUnlock as o, i (i)}
      <li>
        <img src={o.item.iconLink} alt="" width="32" height="32" loading="lazy" />
        <span>Unlocks purchase: {o.item.name} <span class="muted">at {o.trader} LL{o.level}</span></span>
      </li>
    {/each}
    {#each r.craftUnlock as o, i (i)}
      <li>
        <img src={o.item.iconLink} alt="" width="32" height="32" loading="lazy" />
        <span>Unlocks craft: {o.count > 1 ? `${o.count}× ` : ''}{o.item.name} <span class="muted">at {o.station} level {o.level}</span></span>
      </li>
    {/each}
    {#each r.skillLevelReward as s, i (i)}
      <li><span class="ico">★</span>{s.skill} skill <b class="good">+{s.level}</b></li>
    {/each}
    {#each r.traderUnlock as t, i (i)}
      <li><span class="ico">⚑</span>Unlocks trader: {t}</li>
    {/each}
    {#each r.other as t, i (i)}
      <li><span class="ico">◆</span>{t}</li>
    {/each}
  </ul>
{/snippet}

<div class="scroll-page">
  <div class="page">
    <article>
      <a class="back" href={href('quests')}>← Quests</a>
      <h1>{task.name}</h1>
      <p class="lead muted">
        Quest from <b>{task.trader.name}</b>{maps.length ? ` on ${maps.map((m) => m.name).join(', ')}` : ''}.
      </p>

      {#if wiki?.startQuote}
        <blockquote>{wiki.startQuote}</blockquote>
      {:else if wikiLoading}
        <p class="muted small">Loading dialogue and guide from the wiki…</p>
      {/if}

      <h2>Objectives</h2>
      {#if useWikiList}
        <ul class="wiki-list">
          {#each wikiObjectives as w, i (i)}<li>{w}</li>{/each}
        </ul>
        <details class="steps">
          <summary>Trackable steps ({devObjectives.length}): tick these, they drive the map and Raid Planner</summary>
      <ol class="objectives">
        {#each devObjectives as o (o.id)}
          {@const done = app.objectiveSet.has(o.id)}
          <li class:done>
            <input type="checkbox" checked={done} onchange={() => app.toggleObjective(o.id)} title="Objective done" />
            <div class="obj">
              <span class="desc">{o.description}{o.optional ? ' (optional)' : ''}</span><SquadDots taskId={task.id} objectiveId={o.id} />
              {#if hasSpot(o)}<a class="pin" href={mapHref(o.id)} title="Show on map">⌖ map</a>{/if}
              {#if o.__typename === 'TaskObjectiveQuestItem' && o.questItem}
                <div class="muted small">Quest item: {o.questItem.name}</div>
              {/if}
              {#each objectiveItems(o) as item, i (i)}
                <div class="item">
                  {#if item.iconLink}<img src={item.iconLink} alt="" width="28" height="28" loading="lazy" />{/if}
                  <span>{o.count && o.__typename === 'TaskObjectiveItem' ? `${o.count}× ` : ''}{item.name}</span>
                  {#if o.foundInRaid}<span class="tag warn">FIR</span>{/if}
                  <button class="mini" title="Add to cart" onclick={() => addToCart(o, item)}>+ Cart</button>
                </div>
              {/each}
              {#if o.requiredKeys?.length}
                <div class="muted small">
                  Keys: {o.requiredKeys.map((alt) => (alt ?? []).map((k) => k.shortName ?? k.name).join(' or ')).join(', ')}
                </div>
              {/if}
            </div>
          </li>
        {/each}
      </ol>
        </details>
      {:else}
      <ol class="objectives">
        {#each devObjectives as o (o.id)}
          {@const done = app.objectiveSet.has(o.id)}
          <li class:done>
            <input type="checkbox" checked={done} onchange={() => app.toggleObjective(o.id)} title="Objective done" />
            <div class="obj">
              <span class="desc">{o.description}{o.optional ? ' (optional)' : ''}</span><SquadDots taskId={task.id} objectiveId={o.id} />
              {#if hasSpot(o)}<a class="pin" href={mapHref(o.id)} title="Show on map">⌖ map</a>{/if}
              {#if o.__typename === 'TaskObjectiveQuestItem' && o.questItem}
                <div class="muted small">Quest item: {o.questItem.name}</div>
              {/if}
              {#each objectiveItems(o) as item, i (i)}
                <div class="item">
                  {#if item.iconLink}<img src={item.iconLink} alt="" width="28" height="28" loading="lazy" />{/if}
                  <span>{o.count && o.__typename === 'TaskObjectiveItem' ? `${o.count}× ` : ''}{item.name}</span>
                  {#if o.foundInRaid}<span class="tag warn">FIR</span>{/if}
                  <button class="mini" title="Add to cart" onclick={() => addToCart(o, item)}>+ Cart</button>
                </div>
              {/each}
              {#if o.requiredKeys?.length}
                <div class="muted small">
                  Keys: {o.requiredKeys.map((alt) => (alt ?? []).map((k) => k.shortName ?? k.name).join(' or ')).join(', ')}
                </div>
              {/if}
            </div>
          </li>
        {/each}
      </ol>
      {/if}

      <h2>Rewards</h2>
      <ul class="rewards">
        {#if task.experience}<li><span class="ico">✚</span><b>+{num(task.experience)}</b>&nbsp;EXP</li>{/if}
      </ul>
      {#if task.finishRewards}{@render rewardList(task.finishRewards)}{/if}
      {#if hasRewards(task.startRewards)}
        <h3>Given when you accept it</h3>
        {@render rewardList(task.startRewards!)}
      {/if}
      {#if wiki?.finishQuote}<blockquote>{wiki.finishQuote}</blockquote>{/if}

      {#each wiki?.sections ?? [] as s, si (si)}
        <h2>{s.title}</h2>
        {#each [...s.lines, null] as line, i (i)}
          {@const pics = s.images.filter((img) => (img.at ?? s.lines.length) === i)}
          {#if pics.length}
            <div class="gallery">
              {#each pics as img, k (k)}
                <button class="pic" onclick={() => (picture = img)} title={img.caption}>
                  <img src={img.thumb} alt={img.caption} loading="lazy" />
                  {#if img.caption}<span>{img.caption}</span>{/if}
                </button>
              {/each}
            </div>
          {/if}
          {#if line !== null}
            <p class:li={line.startsWith('•')} class:sub={line.startsWith('  ◦')} class:h3={line.startsWith('### ')}>{line.replace(/^(\s*[•◦]\s*|### )/, '')}</p>
          {/if}
        {/each}
      {/each}

      {#if keys.length}
        <h2>Keys needed</h2>
        <ul class="rewards">
          {#each keys as k (k.id)}
            <li>
              {#if k.iconLink}<img src={k.iconLink} alt="" width="32" height="32" loading="lazy" />{/if}
              {k.name}
              <button class="mini" onclick={() => cart.add(k, 1, false, `Quest: ${task.name}`)}>+ Cart</button>
            </li>
          {/each}
        </ul>
      {/if}

      {#if prereqs.length || unlocks.length}
        <div class="chain">
          {#if prereqs.length}
            <div>
              <h3>Comes after</h3>
              {#each prereqs as p, i (i)}
                <div>
                  <a href={href('quests', p.req.task!.id)}>{p.req.task!.name}</a>
                  {#if p.t}<span class="tag" class:good={app.questStatus(p.t) === 'completed'}>{app.questStatus(p.t)}</span>{/if}
                </div>
              {/each}
            </div>
          {/if}
          {#if unlocks.length}
            <div>
              <h3>Leads to</h3>
              {#each unlocks as u (u.id)}
                <div><a href={href('quests', u.id)}>{u.name}</a> <span class="muted small">{u.trader.name}</span></div>
              {/each}
            </div>
          {/if}
        </div>
      {/if}

      <p class="credit muted small">
        {#if wiki}
          Dialogue, guide and pictures: <a href={wiki.url} target="_blank" rel="noreferrer">Escape from Tarkov Wiki</a> (CC BY-SA 3.0).
        {:else if wikiError}
          Couldn't load the wiki page ({wikiError}).
          {#if task.wikiLink}<a href={task.wikiLink} target="_blank" rel="noreferrer">Open it in the browser</a>.{/if}
        {/if}
        Quest data: tarkov.dev.
      </p>
    </article>

    <aside>
      <div class="box">
        <div class="box-title">{task.name}</div>
        {#if banner}
          <img class="banner" src={banner} alt="" onerror={() => (bannerFailed = true)} />
        {/if}
        <div class="box-head">Quest data</div>
        <dl>
          <dt>Given by</dt>
          <dd class="trader">
            {#if task.trader.imageLink}<img src={task.trader.imageLink} alt="" width="22" height="22" />{/if}
            {task.trader.name}
          </dd>
          <dt>Location</dt>
          <dd>{maps.map((m) => m.name).join(', ') || 'Any'}</dd>
          {#if task.factionName && task.factionName !== 'Any'}<dt>Faction</dt><dd>{task.factionName} only</dd>{/if}
        </dl>
        <div class="box-head">Requirements</div>
        <dl>
          <dt>Level</dt>
          <dd>{task.minPlayerLevel ?? 1}</dd>
          <dt>Loyalty level</dt>
          <dd>
            {task.trader.name} LL{loyalty.level}
            {#each loyalty.others as r, i (i)}<br />{r.trader} LL{r.level}{/each}
            {#if loyalty.level !== loyalty.devLevel}
              <br /><span class="muted small" title="The wiki and tarkov.dev disagree; the wiki's value is shown">tarkov.dev says LL{loyalty.devLevel}</span>
            {/if}
          </dd>
          {#if squad.others.length}
            <dt>Squad</dt>
            <dd class="sq">
              {#each squad.others as m (m.id)}
                <span style="color:{m.color}">● {m.name}</span>
                <span class="muted small">{m.completed.has(task.id) ? 'done' : m.tracked.has(task.id) ? 'tracking' : '–'}</span><br />
              {/each}
            </dd>
          {/if}
          {#if task.kappaRequired || task.lightkeeperRequired}
            <dt>Needed for</dt>
            <dd>{[task.kappaRequired && 'Kappa', task.lightkeeperRequired && 'Lightkeeper'].filter(Boolean).join(', ')}</dd>
          {/if}
        </dl>

        <div class="actions">
          <span class="tag" class:good={status === 'available'} class:warn={status === 'locked'}>{status}</span>
          {#if status !== 'completed'}
            <button class:on={tracked} onclick={() => app.toggleTracked(task.id)}>{tracked ? 'Tracked' : 'Track'}</button>
            <button class="primary" onclick={() => app.setCompleted(task.id, true)}>Complete</button>
          {:else}
            <button onclick={() => app.setCompleted(task.id, false)}>Undo complete</button>
          {/if}
          <button title="Bookmark" onclick={toggleBookmark}>{bm ? '★' : '☆'}</button>
          {#if task.wikiLink}<a href={task.wikiLink} target="_blank" rel="noreferrer">Wiki ↗</a>{/if}
        </div>
      </div>

      {#if miniMap}
        <div class="box minibox">
          {#if markerMaps.length > 1}
            <div class="maptabs">
              {#each markerMaps as m, i (m.id)}
                <button class:on={m === miniMap} onclick={() => (miniIdx = i)}>{m.name}</button>
              {/each}
            </div>
          {/if}
          <a class="mini-map" href={mapHref()} title="Open on the map">
            {#key miniMap.id}
              <GameMapView map={miniMap} config={miniConfig} markers={miniMarkers} visible={miniVisible} compact />
            {/key}
            <span class="open">Open on map ↗</span>
          </a>
        </div>
      {:else if maps.length}
        <p class="muted small nomap">No map positions for this quest's objectives, so there's nothing to show on the map.</p>
      {/if}
    </aside>
  </div>
</div>

{#if picture}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="lightbox" onclick={() => (picture = null)}>
    <img src={picture.full} alt={picture.caption} />
    {#if picture.caption}<div class="cap">{picture.caption}</div>{/if}
  </div>
{/if}
<svelte:window onkeydown={(e) => e.key === 'Escape' && (picture = null)} />

<style>
  .page {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 340px;
    gap: 28px;
    max-width: 1280px;
    margin: 0 auto;
  }
  @media (max-width: 900px) {
    .page {
      grid-template-columns: 1fr;
    }
    aside {
      order: -1;
    }
  }
  .back {
    font-size: 0.85rem;
    text-decoration: none;
  }
  h1 {
    margin: 6px 0 4px;
    font-size: 2rem;
  }
  .lead {
    margin: 0 0 14px;
  }
  h2 {
    margin: 26px 0 8px;
    padding-bottom: 4px;
    border-bottom: 1px solid var(--line);
    font-size: 1.3rem;
    font-weight: 500;
  }
  h3 {
    margin: 14px 0 6px;
    font-size: 0.8rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--accent);
  }
  blockquote {
    position: relative;
    margin: 12px 0;
    padding: 10px 16px 10px 34px;
    background: var(--panel);
    border-left: 3px solid var(--accent);
    font-style: italic;
    line-height: 1.5;
  }
  blockquote::before {
    content: '“';
    position: absolute;
    left: 10px;
    top: 2px;
    font-size: 2rem;
    color: var(--accent);
  }
  .objectives {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .objectives li {
    display: flex;
    gap: 8px;
    padding: 6px 0;
    border-bottom: 1px solid var(--line);
  }
  .objectives li.done .desc {
    color: var(--muted);
    text-decoration: line-through;
  }
  .obj {
    flex: 1;
  }
  .pin {
    margin-left: 8px;
    font-size: 0.8rem;
    text-decoration: none;
    white-space: nowrap;
  }
  .item {
    display: flex;
    gap: 6px;
    align-items: center;
    margin-top: 4px;
  }
  .mini {
    padding: 1px 6px;
    font-size: 0.75rem;
    margin-left: auto;
  }
  .wiki-list {
    margin: 0 0 6px;
    padding-left: 20px;
    line-height: 1.6;
  }
  .steps {
    margin-top: 6px;
    font-size: 0.9rem;
  }
  .steps summary {
    color: var(--muted);
    cursor: pointer;
    margin-bottom: 4px;
  }
  p.h3 {
    margin: 14px 0 4px;
    font-weight: 600;
    color: var(--accent);
  }
  .rewards {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .rewards li {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 3px 0;
  }
  .rewards img {
    background: var(--panel-2);
    border-radius: 3px;
  }
  .ico {
    width: 32px;
    text-align: center;
    color: var(--accent);
  }
  .good {
    color: var(--good);
  }
  .bad {
    color: var(--bad);
  }
  p {
    line-height: 1.55;
    margin: 6px 0;
  }
  p.li {
    padding-left: 16px;
    position: relative;
    margin: 3px 0;
  }
  p.li::before {
    content: '•';
    position: absolute;
    left: 2px;
    color: var(--accent);
  }
  p.sub {
    padding-left: 34px;
    margin: 2px 0;
    color: var(--muted);
  }
  .gallery {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: 10px;
    margin-top: 10px;
  }
  .pic {
    padding: 0;
    border: 1px solid var(--line);
    background: var(--panel);
    display: flex;
    flex-direction: column;
    text-align: left;
    overflow: hidden;
  }
  .pic img {
    width: 100%;
    aspect-ratio: 16 / 10;
    object-fit: cover;
    display: block;
  }
  .pic span {
    padding: 5px 7px;
    font-size: 0.8rem;
    color: var(--muted);
  }
  .pic:hover {
    border-color: var(--accent);
  }
  .chain {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
    margin-top: 18px;
  }
  .chain div div {
    padding: 2px 0;
  }
  .credit {
    margin-top: 30px;
    border-top: 1px solid var(--line);
    padding-top: 8px;
  }
  .small {
    font-size: 0.8rem;
  }
  aside {
    display: flex;
    flex-direction: column;
    gap: 14px;
    align-self: start;
    position: sticky;
    top: 0;
  }
  .box {
    border: 1px solid var(--accent);
    background: var(--panel);
    padding: 4px;
  }
  .box-title {
    text-align: center;
    font-weight: 600;
    padding: 6px;
    border: 1px solid var(--line);
  }
  .banner {
    width: 100%;
    display: block;
    margin-top: 4px;
    aspect-ratio: 16 / 9;
    object-fit: cover;
  }
  .box-head {
    text-align: center;
    font-size: 0.8rem;
    font-weight: 600;
    padding: 3px;
    margin-top: 4px;
    border: 1px solid var(--line);
    background: var(--panel-2);
  }
  dl {
    display: grid;
    grid-template-columns: 110px 1fr;
    margin: 0;
    font-size: 0.85rem;
  }
  dt {
    font-weight: 600;
    text-align: right;
    padding: 4px 8px;
    border-bottom: 1px solid var(--line);
  }
  dd {
    margin: 0;
    padding: 4px 8px;
    border-bottom: 1px solid var(--line);
  }
  .trader {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .trader img {
    border-radius: 3px;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding: 8px 4px 4px;
  }
  .actions button.on {
    border-color: var(--accent);
    color: var(--accent);
  }
  .maptabs {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-bottom: 4px;
  }
  .maptabs button {
    font-size: 0.75rem;
    padding: 2px 6px;
  }
  .maptabs button.on {
    border-color: var(--accent);
    color: var(--accent);
  }
  .mini-map {
    position: relative;
    display: block;
    height: 230px;
  }
  .mini-map :global(.map-wrap) {
    pointer-events: none;
  }
  .open {
    position: absolute;
    right: 6px;
    bottom: 6px;
    z-index: 1000;
    background: rgba(0, 0, 0, 0.75);
    color: var(--accent);
    padding: 3px 8px;
    border-radius: 4px;
    font-size: 0.8rem;
  }
  .mini-map:hover .open {
    background: var(--accent);
    color: #000;
  }
  .nomap {
    margin: 0;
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
