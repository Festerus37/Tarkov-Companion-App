<script lang="ts">
  import { app } from '../stores/app.svelte';
  import { bookmarks, cart } from '../stores/bookmarks.svelte';
  import { router, href } from '../stores/router.svelte';
  import BookmarksMenu from './BookmarksMenu.svelte';
  import SearchBox from './SearchBox.svelte';
  import CartPanel from './CartPanel.svelte';

  const NAV = [
    { id: 'quests', label: 'Quests' },
    { id: 'maps', label: 'Maps' },
    { id: 'planner', label: 'Raid Planner' },
    { id: 'loot', label: 'Loot' },
    { id: 'hideout', label: 'Hideout' },
    { id: 'enemies', label: 'Enemies' },
  ];

  let menu = $state<'bookmarks' | 'cart' | null>(null);
  const section = $derived(router.route.parts[0] ?? '');
</script>

<header>
  <a class="brand" href="#/">TARKOV<span>COMPANION</span></a>

  <nav>
    {#each NAV as n (n.id)}
      <a href={href(n.id)} class:active={section === n.id}>{n.label}</a>
    {/each}
  </nav>

  <div class="spacer"></div>

  <SearchBox />

  <div class="mode" role="group" aria-label="Game mode">
    <button class:on={app.mode === 'pve'} onclick={() => app.setMode('pve')}>PVE</button>
    <button class:on={app.mode === 'regular'} onclick={() => app.setMode('regular')}>PVP</button>
  </div>

  <div class="menu-anchor">
    <button onclick={() => (menu = menu === 'bookmarks' ? null : 'bookmarks')} class:open={menu === 'bookmarks'}>
      ★ Bookmarks{bookmarks.list.length ? ` (${bookmarks.list.length})` : ''}
    </button>
    {#if menu === 'bookmarks'}
      <BookmarksMenu onclose={() => (menu = null)} />
    {/if}
  </div>

  <button onclick={() => (menu = menu === 'cart' ? null : 'cart')} class:open={menu === 'cart'}>
    Cart{cart.totalCount ? ` (${cart.totalCount})` : ''}
  </button>
</header>

{#if menu === 'cart'}
  <CartPanel onclose={() => (menu = null)} />
{/if}

<svelte:window onkeydown={(e) => e.key === 'Escape' && (menu = null)} />

<style>
  header {
    height: var(--header-h);
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 12px;
    background: #121314;
    border-bottom: 1px solid var(--line);
    position: relative;
    z-index: 1000;
  }
  .brand {
    font-weight: 800;
    letter-spacing: 0.12em;
    color: var(--accent);
    text-decoration: none;
    font-size: 0.95rem;
    white-space: nowrap;
  }
  .brand span {
    color: var(--muted);
    font-weight: 500;
    margin-left: 4px;
  }
  nav {
    display: flex;
    gap: 2px;
    margin-left: 12px;
  }
  nav a {
    color: var(--muted);
    text-decoration: none;
    padding: 6px 10px;
    border-radius: 4px;
    white-space: nowrap;
  }
  nav a:hover {
    color: var(--text);
  }
  nav a.active {
    color: var(--text);
    background: var(--panel-2);
    box-shadow: inset 0 -2px 0 var(--accent);
  }
  .spacer {
    flex: 1;
  }
  .mode {
    display: flex;
  }
  .mode button {
    border-radius: 0;
    padding: 5px 12px;
    font-weight: 600;
  }
  .mode button:first-child {
    border-radius: 4px 0 0 4px;
  }
  .mode button:last-child {
    border-radius: 0 4px 4px 0;
    margin-left: -1px;
  }
  .mode button.on {
    background: var(--accent);
    color: #111;
    border-color: var(--accent);
  }
  .menu-anchor {
    position: relative;
  }
  button.open {
    border-color: var(--accent);
  }
</style>
