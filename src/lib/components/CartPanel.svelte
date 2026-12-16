<script lang="ts">
  import { t as _ } from '../i18n/index.svelte';
  // Cart: items collected from quests (and later hideout) to bring or find.
  import { cart } from '../stores/bookmarks.svelte';
  import { squad } from '../stores/squad.svelte';
  import type { CartItem } from '../stores/bookmarks.svelte';
  import { isCartWindow } from '../overlay';
  let { onclose, allMates = false }: { onclose: () => void; allMates?: boolean } = $props();
  // Squadmates' carts, shown under yours while the shared cart is on.
  const withItems = $derived(squad.session ? squad.others.filter((m) => m.data?.cart?.length) : []);
  // the raid overlay's cart window always shows the squad's carts
  const mates = $derived(allMates || squad.shareCart ? withItems : []);

  // Item page; "any item from a category" entries open Loot filtered to that objective.
  const routeOf = (c: CartItem) =>
    c.item.id.startsWith('cat:') ? `#/loot?obj=${encodeURIComponent(c.item.id.slice(4))}` : `#/loot/${encodeURIComponent(c.item.id)}`;
  async function open(c: CartItem) {
    const route = routeOf(c);
    if (!isCartWindow()) {
      location.hash = route;
      onclose();
      return;
    }
    // raid cart window: show the page in the main window
    const { emitTo } = await import('@tauri-apps/api/event');
    const { WebviewWindow } = await import('@tauri-apps/api/webviewWindow');
    await emitTo('main', 'open-route', route);
    const main = await WebviewWindow.getByLabel('main');
    if (main) {
      await main.unminimize().catch(() => {});
      await main.show();
      await main.setFocus();
    }
  }
  // typed amount is applied on Enter / leaving the field
  function commit(i: number, el: HTMLInputElement) {
    cart.setCount(i, Number(el.value));
    el.value = String(cart.items[i]?.count ?? el.value);
  }
</script>

<aside>
  <div class="head">
    <h3>{_('Cart')}</h3>
    {#if withItems.length && !allMates}
      <label class="share"><input type="checkbox" checked={squad.shareCart} onchange={(e) => squad.setShareCart(e.currentTarget.checked)} /> {_('Shared cart')}</label>
    {/if}
    <button onclick={onclose}>{_('Close')}</button>
  </div>
  {#if mates.length && cart.items.length}<h4 style="--c:{squad.color}"><i></i>{_('You')}</h4>{/if}
  {#if cart.items.length === 0}
    {#if !mates.length}<p class="muted">{_('Empty.')}</p>{/if}
  {:else}
    <ul>
      {#each cart.items as c, i (c.item.id + c.foundInRaid)}
        <li>
          <button class="open" onclick={() => open(c)}>
            {#if c.item.iconLink}<img src={c.item.iconLink} alt="" width="32" height="32" loading="lazy" />{/if}
            <span class="txt">
              <span class="name">{c.item.name} {#if c.foundInRaid}<span class="tag warn">{_('FIR')}</span>{/if}</span>
              <span class="muted small">{c.sources.join(', ')}</span>
            </span>
          </button>
          <span class="qty">
            <button class="step" aria-label="−1" disabled={c.count <= 1} onclick={() => cart.setCount(i, c.count - 1)}>−</button>
            <input
              type="number"
              min="1"
              max="9999"
              value={c.count}
              aria-label={_('Amount')}
              onchange={(e) => commit(i, e.currentTarget)}
              onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            />
            <button class="step" aria-label="+1" onclick={() => cart.setCount(i, c.count + 1)}>+</button>
          </span>
          <button class="x" title={_('Remove')} onclick={() => cart.remove(i)}>✕</button>
        </li>
      {/each}
    </ul>
    <button onclick={() => cart.clear()}>{_('Clear cart')}</button>
  {/if}
  {#each mates as m (m.id)}
    <h4 style="--c:{m.color}"><i></i>{m.name}</h4>
    <ul>
      {#each m.data?.cart ?? [] as c (c.item.id + c.foundInRaid)}
        <li>
          <button class="open" onclick={() => open(c)}>
            {#if c.item.iconLink}<img src={c.item.iconLink} alt="" width="32" height="32" loading="lazy" />{/if}
            <span class="txt">
              <span class="name">{c.count}× {c.item.name} {#if c.foundInRaid}<span class="tag warn">{_('FIR')}</span>{/if}</span>
              <span class="muted small">{c.sources.join(', ')}</span>
            </span>
          </button>
        </li>
      {/each}
    </ul>
  {/each}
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
    gap: 10px;
  }
  .head h3 {
    flex: 1;
  }
  .share {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 0.85rem;
  }
  h4 {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 16px 0 2px;
    color: var(--c);
    font-size: 0.9rem;
  }
  h4 i {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--c);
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
  .open {
    flex: 1;
    min-width: 0;
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 2px 4px;
    margin: -2px -4px;
    border: none;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
    border-radius: 3px;
  }
  .open:hover {
    background: rgba(255, 255, 255, 0.05);
  }
  .open:hover .name {
    text-decoration: underline;
  }
  .open img {
    flex: none;
  }
  .txt {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .qty {
    display: flex;
    align-items: center;
    flex: none;
  }
  .qty input {
    width: 44px;
    padding: 3px 2px;
    text-align: center;
    -moz-appearance: textfield;
    appearance: textfield;
  }
  .qty input::-webkit-outer-spin-button,
  .qty input::-webkit-inner-spin-button {
    -webkit-appearance: none;
    margin: 0;
  }
  .step {
    width: 22px;
    height: 24px;
    padding: 0;
    line-height: 1;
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
