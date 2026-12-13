<script lang="ts">
  import { t as _ } from '../i18n/index.svelte';
  // Items an objective asks for. Long "any item from a category" lists
  // (Building Foundations…) collapse to one line that opens Loot filtered.
  import type { ItemRef, Objective, Task } from '../api/types';
  import { cart } from '../stores/bookmarks.svelte';
  import { isCategoryObjective, loot } from '../stores/loot.svelte';
  import { href } from '../stores/router.svelte';

  let { o, task }: { o: Objective; task: Task } = $props();

  const items = $derived.by((): ItemRef[] => {
    if (o.__typename === 'TaskObjectiveItem') return o.items ?? [];
    if (o.__typename === 'TaskObjectiveMark' && o.markerItem) return [o.markerItem];
    if (o.__typename === 'TaskObjectiveUseItem') return o.useAny ?? [];
    return [];
  });
  const isCat = $derived(isCategoryObjective(o));
  $effect(() => {
    if (isCat) loot.ensure();
  });
  const catId = $derived(isCat ? loot.commonCategory(items.map((i) => i.id)) : null);
  const catLabel = $derived(catId ? loot.catName.get(catId) : null);
  const count = $derived(o.__typename === 'TaskObjectiveItem' ? (o.count ?? 1) : 1);
  const lootLink = $derived(href('loot') + `?obj=${o.id}` + (catId ? `&cat=${catId}` : ''));

  const add = (item: ItemRef) => cart.add(item, count, !!o.foundInRaid, `Quest: ${task.name}`);
  const addCat = () =>
    add({ id: `cat:${o.id}`, name: catLabel ? `item from ${catLabel} category` : `item from ${items.length} allowed items`, shortName: catLabel ?? undefined });
</script>

{#if isCat}
  <div class="item">
    <span>
      {count}{_('× item from')} <a href={lootLink}>{catLabel ? `${catLabel} category` : `${items.length} allowed items`}</a>
    </span>
    {#if o.foundInRaid}<span class="tag warn">{_('FIR')}</span>{/if}
    <button class="mini" title={_('Add to cart')} onclick={addCat}>{_('+ Cart')}</button>
  </div>
{:else}
  {#each items as item, i (i)}
    <div class="item">
      {#if item.iconLink}<img src={item.iconLink} alt="" width="28" height="28" loading="lazy" />{/if}
      <span>{o.count && o.__typename === 'TaskObjectiveItem' ? `${o.count}× ` : ''}{item.name}</span>
      {#if o.foundInRaid}<span class="tag warn">{_('FIR')}</span>{/if}
      <button class="mini" title={_('Add to cart')} onclick={() => add(item)}>{_('+ Cart')}</button>
    </div>
  {/each}
{/if}

<style>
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
</style>
