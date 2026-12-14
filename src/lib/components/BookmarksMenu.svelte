<script lang="ts">
  import { t as _ } from '../i18n/index.svelte';
  // Click-based bookmarks dropdown. Groups (kind, then sub-group) expand on click.
  // Typing in the search box flattens everything into matching results.
  import { bookmarks, type Bookmark } from '../stores/bookmarks.svelte';
  import { router } from '../stores/router.svelte';

  let { onclose }: { onclose: () => void } = $props();

  let q = $state('');
  let open = $state<Record<string, boolean>>({});

  const tree = $derived.by(() => {
    const kinds = new Map<string, Map<string, Bookmark[]>>();
    for (const b of bookmarks.list) {
      const groups = kinds.get(b.kind) ?? new Map<string, Bookmark[]>();
      kinds.set(b.kind, groups);
      const g = b.group ?? '';
      groups.set(g, [...(groups.get(g) ?? []), b]);
    }
    return [...kinds.entries()].map(([kind, groups]) => ({
      kind,
      count: [...groups.values()].reduce((n, l) => n + l.length, 0),
      groups: [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)),
    }));
  });

  const matches = $derived(
    q.trim()
      ? bookmarks.list.filter((b) => `${b.label} ${b.group ?? ''} ${b.kind}`.toLowerCase().includes(q.trim().toLowerCase()))
      : [],
  );

  function openBm(b: Bookmark) {
    router.go(b.route);
    onclose();
  }
  const toggle = (k: string) => (open[k] = !open[k]);
</script>

<div class="dropdown">
  <!-- svelte-ignore a11y_autofocus -->
  <input placeholder={_('Search bookmarks…')} bind:value={q} autofocus />
  {#if bookmarks.list.length === 0}
    <p class="muted empty">{_('No bookmarks yet.')}</p>
  {:else if q.trim()}
    {#each matches as b (b.id)}
      {@render row(b, true)}
    {:else}
      <p class="muted empty">{_('No match.')}</p>
    {/each}
  {:else}
    {#each tree as k (k.kind)}
      <button class="grp" onclick={() => toggle(k.kind)}>
        <span>{open[k.kind] ? '▾' : '▸'} {k.kind}</span><span class="muted">{k.count}</span>
      </button>
      {#if open[k.kind]}
        {#each k.groups as [g, items] (g)}
          {#if g}
            {@const key = `${k.kind}/${g}`}
            <button class="grp sub" onclick={() => toggle(key)}>
              <span>{open[key] ? '▾' : '▸'} {g}</span><span class="muted">{items.length}</span>
            </button>
            {#if open[key]}
              {#each items as b (b.id)}{@render row(b, false, true)}{/each}
            {/if}
          {:else}
            {#each items as b (b.id)}{@render row(b, false)}{/each}
          {/if}
        {/each}
      {/if}
    {/each}
  {/if}
</div>

{#snippet row(b: Bookmark, showPath: boolean, deep = false)}
  <div class="row" class:deep>
    <button class="link" onclick={() => openBm(b)}>
      {b.label}
      {#if showPath}<span class="muted"> · {b.kind}{b.group ? ` / ${b.group}` : ''}</span>{/if}
    </button>
    <button class="x" title={_('Remove bookmark')} onclick={() => bookmarks.remove(b.id)}>✕</button>
  </div>
{/snippet}

<style>
  .dropdown {
    position: absolute;
    right: 0;
    top: calc(100% + 6px);
    width: 320px;
    max-height: 70vh;
    overflow-y: auto;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 6px;
    padding: 8px;
    box-shadow: 0 8px 30px rgba(0, 0, 0, 0.6);
  }
  input {
    width: 100%;
    margin-bottom: 6px;
  }
  .empty {
    margin: 8px 4px;
  }
  .grp {
    display: flex;
    justify-content: space-between;
    width: 100%;
    border: none;
    background: none;
    padding: 6px 4px;
    font-weight: 600;
  }
  .grp.sub {
    padding-left: 18px;
    font-weight: 500;
  }
  .row {
    display: flex;
    align-items: center;
    padding-left: 18px;
  }
  .row.deep {
    padding-left: 32px;
  }
  .link {
    flex: 1;
    text-align: left;
    border: none;
    background: none;
    padding: 4px;
  }
  .link:hover {
    color: var(--accent);
  }
  .x {
    border: none;
    background: none;
    color: var(--muted);
    padding: 2px 6px;
  }
</style>
