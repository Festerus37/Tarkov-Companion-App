<script lang="ts">
  // Cart: items collected from quests (and later hideout) to bring or find.
  import { cart } from '../stores/bookmarks.svelte';
  let { onclose }: { onclose: () => void } = $props();
</script>

<aside>
  <div class="head">
    <h3>Cart</h3>
    <button onclick={onclose}>Close</button>
  </div>
  {#if cart.items.length === 0}
    <p class="muted">Empty. Add needed items from a quest's detail panel.</p>
  {:else}
    <ul>
      {#each cart.items as c, i (c.item.id + c.foundInRaid)}
        <li>
          {#if c.item.iconLink}<img src={c.item.iconLink} alt="" width="32" height="32" loading="lazy" />{/if}
          <div class="txt">
            <div>{c.count}× {c.item.name} {#if c.foundInRaid}<span class="tag warn">FIR</span>{/if}</div>
            <div class="muted small">{c.sources.join(', ')}</div>
          </div>
          <button class="x" title="Remove" onclick={() => cart.remove(i)}>✕</button>
        </li>
      {/each}
    </ul>
    <button onclick={() => cart.clear()}>Clear cart</button>
  {/if}
</aside>

<style>
  aside {
    position: fixed;
    top: var(--header-h);
    right: 0;
    bottom: 0;
    width: 360px;
    background: var(--panel);
    border-left: 1px solid var(--line);
    z-index: 999;
    padding: 14px;
    overflow-y: auto;
    box-shadow: -8px 0 30px rgba(0, 0, 0, 0.5);
  }
  .head {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  ul {
    list-style: none;
    padding: 0;
  }
  li {
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 6px 0;
    border-bottom: 1px solid var(--line);
  }
  .txt {
    flex: 1;
  }
  .small {
    font-size: 0.8rem;
  }
  .x {
    border: none;
    background: none;
    color: var(--muted);
  }
</style>
