<script lang="ts">
  import { t as _ } from '../lib/i18n/index.svelte';
  import SquadLegend from '../lib/components/SquadLegend.svelte';
  import QuestDetail from './QuestDetail.svelte';
  import QuestInfo from './QuestInfo.svelte';
  import { app, questLoyalty, questMaps, STATUS_LABEL, type QuestStatus } from '../lib/stores/app.svelte';
  import { href, router } from '../lib/stores/router.svelte';
  import type { Task } from '../lib/api/types';
  import { questDots, questNeededBy, squad } from '../lib/stores/squad.svelte';

  const questId = $derived(router.route.parts[1]);
  // #/quests/<id> is the info page, #/quests/<id>/map the full map view.
  const mapView = $derived(router.route.parts[2] === 'map');
  const task = $derived(questId ? app.tasksById.get(questId) : undefined);

  // List filters (kept in memory for the session; bookmarks can add URL filters later).
  let q = $state('');
  // Started quests first; before any are known (new install), everything.
  let status = $state<'started' | 'completed' | 'tracked' | 'shared' | 'any'>(app.progress.started?.length ? 'started' : 'any');
  let trader = $state('');
  let map = $state('');
  let kappaOnly = $state(false);

  // Traders in the game's own order (as on the Traders screen), unknown ones after, A–Z.
  const TRADER_ORDER = ['Prapor', 'Therapist', 'Fence', 'Skier', 'Peacekeeper', 'Mechanic', 'Ragman', 'Jaeger', 'Ref', 'Lightkeeper', 'BTR Driver'];
  const traderRank = (n: string) => {
    const i = TRADER_ORDER.indexOf(n);
    return i < 0 ? TRADER_ORDER.length : i;
  };
  const byTrader = (a: string, b: string) => traderRank(a) - traderRank(b) || a.localeCompare(b);
  const traders = $derived([...new Set((app.data?.tasks ?? []).map((t) => t.trader.name))].sort(byTrader));
  const maps = $derived(
    [...new Map((app.data?.maps ?? []).map((m) => [m.normalizedName, m.name])).entries()].sort((a, b) => a[1].localeCompare(b[1])),
  );

  const filtered = $derived.by(() => {
    const s = q.trim().toLowerCase();
    return (app.data?.tasks ?? [])
      .filter((t) => {
        const st = app.questStatus(t);
        if (status === 'shared') {
          if (questNeededBy(t.id).length < 2) return false;
        } else if (status === 'tracked' ? !app.trackedSet.has(t.id) : status !== 'any' && st !== status) return false;
        if (status === 'any' && st === 'other-faction') return false;
        if (trader && t.trader.name !== trader) return false;
        if (map && !questMaps(t).includes(map)) return false;
        if (kappaOnly && !t.kappaRequired) return false;
        if (s && !t.name.toLowerCase().includes(s)) return false;
        return true;
      })
      .sort((a, b) => byTrader(a.trader.name, b.trader.name) || a.name.localeCompare(b.name));
  });

  /** "LL2" for the quest's own trader, "Prapor LL2" when another trader's loyalty is needed. */
  function loyalty(t: Task) {
    const l = questLoyalty(t);
    return [l.level > 1 ? `LL${l.level}` : '', ...l.others.map((r) => `${r.trader} LL${r.level}`)].filter(Boolean).join(', ');
  }

  const STATUS_TAG: Record<QuestStatus, string> = {
    started: 'warn',
    available: 'good',
    completed: '',
    locked: 'warn',
    'other-faction': 'bad',
  };
  // Tutorial: highlight Track on the first listed quest that happens on a map, so the planner has something to show.
  const tourTrackId = $derived(filtered.find((t) => questMaps(t).length > 0)?.id);
</script>

{#if task}
  {#key task.id + mapView}
    {#if mapView}<QuestDetail {task} />{:else}<QuestInfo {task} />{/if}
  {/key}
{:else if questId}
  <div class="scroll-page"><p>{_('Quest not found in')} {app.mode === 'pve' ? 'PVE' : 'PVP'} {_('data.')} <a href={href('quests')}>{_('Back to quests')}</a></p></div>
{:else}
  <div class="scroll-page">
    <div class="filters">
      <input placeholder={_('Filter quests…')} bind:value={q} />
      <select bind:value={status}>
        <option value="started">{_('Started')}</option>
        <option value="completed">{_('Finished')}</option>
        <option value="any">{_('All')}</option>
        <option value="tracked">{_('Tracked')}</option>
        {#if squad.session}<option value="shared">{_('Shared with squad')}</option>{/if}
      </select>
      <select bind:value={trader}>
        <option value="">{_('All traders')}</option>
        {#each traders as t (t)}<option>{t}</option>{/each}
      </select>
      <select bind:value={map}>
        <option value="">{_('All maps')}</option>
        {#each maps as [id, name] (id)}<option value={id}>{name}</option>{/each}
      </select>
      <label><input type="checkbox" bind:checked={kappaOnly} /> {_('Kappa only')}</label>
      <span class="muted">{filtered.length} {_('quests · level')} {app.progress.level}</span>
      <span style="flex:1"></span>
      <SquadLegend />
    </div>

    <table>
      <thead>
        <tr><th>{_('Quest')}</th><th>{_('Trader')}</th><th title={_('Trader loyalty level needed to get the quest')}>{_('Loyalty')}</th><th>{_('Maps')}</th><th>{_('Status')}</th>{#if squad.session}<th>{_('Squad')}</th>{/if}<th></th></tr>
      </thead>
      <tbody>
        {#each filtered as t (t.id)}
          {@const st = app.questStatus(t)}
          <tr>
            <td>
              <a href={href('quests', t.id)}>{t.name}</a>
              {#if t.kappaRequired}<span class="tag">{_('Kappa')}</span>{/if}
              {#if t.lightkeeperRequired}<span class="tag">{_('LK')}</span>{/if}
            </td>
            <td class="muted">{t.trader.name}</td>
            <td class="muted">{loyalty(t) || '–'}</td>
            <td class="muted">{questMaps(t).map((m) => app.mapsByName.get(m)?.name ?? m).join(', ') || 'Any'}</td>
            <td>{#if STATUS_LABEL[st]}<span class="tag {STATUS_TAG[st]}">{_(STATUS_LABEL[st])}</span>{/if}</td>
            {#if squad.session}
              <td class="dots">
                {#each questDots(t.id) as d (d.name + d.color)}
                  <i class:done={d.done} style="--c:{d.color}" title="{d.name}: {d.done ? 'completed' : 'tracking'}"></i>
                {/each}
              </td>
            {/if}
            <td class="actions">
              {#if st !== 'completed'}
                <button class="track" data-tour={t.id === tourTrackId ? 'track' : undefined} class:on={app.trackedSet.has(t.id)} onclick={() => app.toggleTracked(t.id)}>
                  {app.trackedSet.has(t.id) ? _('Tracked') : _('Track')}
                </button>
                <button class="track done" onclick={() => app.setCompleted(t.id, true)}>{_('Complete')}</button>
              {:else}
                <button class="track" title={_('Mark as not completed')} onclick={() => app.setCompleted(t.id, false)}>{_('Undo complete')}</button>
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
  .dots {
    white-space: nowrap;
  }
  .dots i {
    display: inline-block;
    width: 11px;
    height: 11px;
    margin-right: 3px;
    border-radius: 50%;
    border: 2px solid var(--c);
    box-sizing: border-box;
    vertical-align: middle;
  }
  .dots i.done {
    background: var(--c);
  }
  .actions {
    white-space: nowrap;
  }
  .actions button + button {
    margin-left: 4px;
  }
  .track.done:hover {
    border-color: var(--good);
    color: var(--good);
  }
  .track.on {
    border-color: var(--good);
    color: var(--good);
  }
</style>
