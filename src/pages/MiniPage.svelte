<script lang="ts">
  import { t as _ } from '../lib/i18n/index.svelte';
  // Always-on-top mini window: the raid's tracked objectives as a tick list.
  // Map = the raid you're in (from the logs), else the one picked here.
  import { app, isHiddenMap } from '../lib/stores/app.svelte';
  import { eft } from '../lib/stores/eft.svelte';
  import { questRelevantOn } from '../lib/planner/groups';
  import { readJson, writeJson } from '../lib/stores/persist';
  import type { Task } from '../lib/api/types';
  import { inTauri } from '../lib/eft/native';

  let picked = $state<string>(readJson('mini:map', ''));
  const maps = $derived((app.data?.maps ?? []).filter((m) => !isHiddenMap(m.normalizedName) && !/^(night-|infected-)|-dark$/.test(m.normalizedName)).sort((a, b) => a.name.localeCompare(b.name)));
  // With the raid overlay up, the quest list follows the map shown in the overlay planner
  // and hides itself when that map has none of your tracked quests.
  let overlayOpen = $state(readJson('overlay:open', false));
  let overlayMap = $state<string | null>(readJson('overlay:map', null));
  const poll = setInterval(() => {
    overlayOpen = readJson('overlay:open', false);
    overlayMap = readJson('overlay:map', null);
  }, 1000);
  $effect(() => () => clearInterval(poll));
  const mapName = $derived(overlayOpen && overlayMap ? overlayMap : (eft.currentMap ?? picked));
  const gameMap = $derived(mapName ? app.mapsByName.get(mapName) : undefined);
  const quests = $derived(
    (app.progress.tracked.map((id) => app.tasksById.get(id)).filter(Boolean) as Task[]).filter(
      (t) => app.questStatus(t) !== 'completed' && (!gameMap || questRelevantOn(t, gameMap)),
    ),
  );
  $effect(() => {
    if (!inTauri || !overlayOpen) return;
    const show = quests.length > 0;
    void import('@tauri-apps/api/window').then(({ getCurrentWindow }) => {
      const w = getCurrentWindow();
      void (show ? w.show() : w.hide());
    });
  });
  function pick(v: string) {
    picked = v;
    writeJson('mini:map', v);
  }
  const close = async () => {
    if (!inTauri) return window.close();
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().close();
  };
</script>

<div class="mini">
  <header data-tauri-drag-region>
    {#if eft.currentMap}
      <span class="live" data-tauri-drag-region>● {gameMap?.name ?? eft.currentMap}</span>
    {:else}
      <select value={picked} onchange={(e) => pick(e.currentTarget.value)}>
        <option value="">{_('All maps')}</option>
        {#each maps as m (m.id)}<option value={m.normalizedName}>{m.name}</option>{/each}
      </select>
    {/if}
    <span class="sp" data-tauri-drag-region></span>
    <span class="mode" data-tauri-drag-region>{app.mode === 'pve' ? 'PVE' : 'PVP'}</span>
    <button class="x" onclick={close} aria-label={_('Close')}>✕</button>
  </header>

  <div class="list">
    {#if !app.data}
      <p class="muted">{_('Loading…')}</p>
    {:else if !quests.length}
      <p class="muted">{_('No tracked quests')}{gameMap ? ` on ${gameMap.name}` : ''}.</p>
    {/if}
    {#each quests as t (t.id)}
      <section>
        <h3>{t.name}</h3>
        {#each t.objectives.filter(Boolean) as o (o.id)}
          {@const done = app.objectiveSet.has(o.id)}
          <label class:done>
            <input type="checkbox" checked={done} onchange={() => app.toggleObjective(o.id)} />
            <span>{o.description}{o.optional ? ' (optional)' : ''}</span>
          </label>
        {/each}
        <button class="complete" onclick={() => app.setCompleted(t.id, true)}>{_('Quest done')}</button>
      </section>
    {/each}
  </div>
</div>

<style>
  .mini {
    height: 100vh;
    display: flex;
    flex-direction: column;
    background: var(--bg);
    border: 1px solid var(--line);
    box-sizing: border-box;
  }
  header {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    background: #121314;
    border-bottom: 1px solid var(--line);
  }
  header select {
    max-width: 60%;
    font-size: 0.85rem;
  }
  .live {
    color: var(--good);
    font-weight: 600;
    font-size: 0.9rem;
  }
  .sp {
    flex: 1;
    align-self: stretch;
  }
  .mode {
    font-size: 0.75rem;
    color: var(--accent);
    letter-spacing: 0.1em;
  }
  .x {
    border: none;
    background: none;
    color: var(--muted);
    padding: 2px 6px;
  }
  .list {
    flex: 1;
    overflow-y: auto;
    padding: 6px 10px 12px;
  }
  section {
    padding: 8px 0;
    border-bottom: 1px solid var(--line);
  }
  h3 {
    margin: 0 0 6px;
    font-size: 0.92rem;
    color: var(--accent);
  }
  label {
    display: flex;
    gap: 8px;
    align-items: flex-start;
    font-size: 0.85rem;
    padding: 3px 0;
    cursor: pointer;
  }
  label input {
    margin-top: 2px;
  }
  label.done span {
    color: var(--muted);
    text-decoration: line-through;
  }
  .complete {
    margin-top: 6px;
    font-size: 0.75rem;
    padding: 2px 8px;
  }
</style>
