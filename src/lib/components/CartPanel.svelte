<script lang="ts">
  import { t as _ } from '../i18n/index.svelte';
  // Cart: items collected from quests (and later hideout) to bring or find.
  import { cart } from '../stores/bookmarks.svelte';
  import { squad } from '../stores/squad.svelte';
  let { onclose, allMates = false }: { onclose: () => void; allMates?: boolean } = $props();
  // Squadmates' carts, shown under yours while the shared cart is on.
  const withItems = $derived(squad.session ? squad.others.filter((m) => m.data?.cart?.length) : []);
  // the raid overlay's cart window always shows the squad's carts
  const mates = $derived(allMates || squad.shareCart ? withItems : []);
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
          {#if c.item.iconLink}<img src={c.item.iconLink} alt="" width="32" height="32" loading="lazy" />{/if}
          <div class="txt">
            <div>{c.count}× {c.item.name} {#if c.foundInRaid}<span class="tag warn">{_('FIR')}</span>{/if}</div>
            <div class="muted small">{c.sources.join(', ')}</div>
          </div>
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
          {#if c.item.iconLink}<img src={c.item.iconLink} alt="" width="32" height="32" loading="lazy" />{/if}
          <div class="txt">
            <div>{c.count}× {c.item.name} {#if c.foundInRaid}<span class="tag warn">{_('FIR')}</span>{/if}</div>
            <div class="muted small">{c.sources.join(', ')}</div>
          </div>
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
