<script lang="ts">
  import QuestDetail from './QuestDetail.svelte';
  import { app, questMaps, type QuestStatus } from '../lib/stores/app.svelte';
  import { href, router } from '../lib/stores/router.svelte';

  const questId = $derived(router.route.parts[1]);
  const task = $derived(questId ? app.tasksById.get(questId) : undefined);

  // List filters (kept in memory for the session; bookmarks can add URL filters later).
  let q = $state('');
  let status = $state<QuestStatus | 'tracked' | 'any'>('available');
  let trader = $state('');
  let map = $state('');
  let kappaOnly = $state(false);

  const traders = $derived([...new Set((app.data?.tasks ?? []).map((t) => t.trader.name))].sort());
  const maps = $derived(
    [...new Map((app.data?.maps ?? []).map((m) => [m.normalizedName, m.name])).entries()].sort((a, b) => a[1].localeCompare(b[1])),
  );

  const filtered = $derived.by(() => {
    const s = q.trim().toLowerCase();
    return (app.data?.tasks ?? [])
      .filter((t) => {
        const st = app.questStatus(t);
        if (status === 'tracked' ? !app.trackedSet.has(t.id) : status !== 'any' && st !== status) return false;
        if (trader && t.trader.name !== trader) return false;
        if (map && !questMaps(t).includes(map)) return false;
        if (kappaOnly && !t.kappaRequired) return false;
        if (s && !t.name.toLowerCase().includes(s)) return false;
        return true;
      })
      .sort((a, b) => (a.minPlayerLevel ?? 0) - (b.minPlayerLevel ?? 0) || a.name.localeCompare(b.name));
  });

  const STATUS_TAG: Record<QuestStatus, string> = {
    available: 'good',
    completed: '',
    locked: 'warn',
    'other-faction': 'bad',
  };
</script>

{#if task}
  {#key task.id}
    <QuestDetail {task} />
  {/key}
{:else if questId}
  <div class="scroll-page"><p>Quest not found in {app.mode === 'pve' ? 'PVE' : 'PVP'} data. <a href={href('quests')}>Back to quests</a></p></div>
{:else}
  <div class="scroll-page">
    <div class="filters">
      <input placeholder="Filter quests…" bind:value={q} />
      <select bind:value={status}>
        <option value="available">Available</option>
        <option value="tracked">Tracked</option>
        <option value="locked">Locked</option>
        <option value="completed">Completed</option>
        <option value="any">All</option>
      </select>
      <select bind:value={trader}>
        <option value="">All traders</option>
        {#each traders as t (t)}<option>{t}</option>{/each}
      </select>
      <select bind:value={map}>
        <option value="">All maps</option>
        {#each maps as [id, name] (id)}<option value={id}>{name}</option>{/each}
      </select>
      <label><input type="checkbox" bind:checked={kappaOnly} /> Kappa only</label>
      <span class="muted">{filtered.length} quests · level {app.progress.level}</span>
    </div>

    <table>
      <thead>
        <tr><th></th><th>Quest</th><th>Trader</th><th>Maps</th><th>Lvl</th><th>Status</th><th></th></tr>
      </thead>
      <tbody>
        {#each filtered as t (t.id)}
          {@const st = app.questStatus(t)}
          <tr>
            <td>
              <input
                type="checkbox"
                title="Completed"
                checked={st === 'completed'}
                onchange={(e) => app.setCompleted(t.id, e.currentTarget.checked)}
              />
            </td>
            <td>
              <a href={href('quests', t.id)}>{t.name}</a>
              {#if t.kappaRequired}<span class="tag">Kappa</span>{/if}
              {#if t.lightkeeperRequired}<span class="tag">LK</span>{/if}
            </td>
            <td class="muted">{t.trader.name}</td>
            <td class="muted">{questMaps(t).map((m) => app.mapsByName.get(m)?.name ?? m).join(', ') || 'Any'}</td>
            <td class="muted">{t.minPlayerLevel ?? ''}</td>
            <td><span class="tag {STATUS_TAG[st]}">{st}</span></td>
            <td>
              {#if st !== 'completed'}
                <button class="track" class:on={app.trackedSet.has(t.id)} onclick={() => app.toggleTracked(t.id)}>
                  {app.trackedSet.has(t.id) ? 'Tracked' : 'Track'}
                </button>
              {/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/if}

<style>
  .filters {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    align-items: center;
    margin-bottom: 12px;
  }
  table {
    width: 100%;
    border-collapse: collapse;
  }
  th {
    text-align: left;
    font-weight: 500;
    color: var(--muted);
    font-size: 0.8rem;
    border-bottom: 1px solid var(--line);
    padding: 6px;
  }
  td {
    padding: 5px 6px;
    border-bottom: 1px solid #1f211e;
  }
  tr:hover td {
    background: var(--panel);
  }
  td a {
    color: var(--text);
    text-decoration: none;
    margin-right: 6px;
  }
  td a:hover {
    color: var(--accent);
  }
  .track {
    padding: 2px 8px;
    font-size: 0.8rem;
  }
  .track.on {
    border-color: var(--good);
    color: var(--good);
  }
</style>
