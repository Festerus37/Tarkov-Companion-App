<script lang="ts">
  import { t as _ } from '../i18n/index.svelte';
  import { app } from '../stores/app.svelte';
  import { bookmarks, cart } from '../stores/bookmarks.svelte';
  import { router, href } from '../stores/router.svelte';
  import BookmarksMenu from './BookmarksMenu.svelte';
  import SearchBox from './SearchBox.svelte';
  import CartPanel from './CartPanel.svelte';
  import { squad } from '../stores/squad.svelte';

  const NAV = [
    { id: 'quests', label: 'Quests' },
    { id: 'story', label: 'Story' },
    { id: 'maps', label: 'Maps' },
    { id: 'planner', label: 'Raid Planner' },
    { id: 'loot', label: 'Loot' },
    { id: 'hideout', label: 'Hideout' },
    { id: 'enemies', label: 'Enemies' },
  ];

  let menu = $state<'bookmarks' | 'cart' | 'bell' | null>(null);
  function openBell() {
    menu = menu === 'bell' ? null : 'bell';
    if (menu === 'bell') squad.markSeen();
  }
  const when = (iso: string) => new Date(iso).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  const cartEvents = $derived(squad.events.filter((e) => e.kind === 'cart' && e.memberId !== squad.session?.memberId).slice().reverse());

  // The app draws its own title bar (tauri.conf.json: decorations false), so
  // this header doubles as it: drag on empty space, window buttons on the right.
  const inTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
  let maximized = $state(false);
  async function win() {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    return getCurrentWindow();
  }
  if (inTauri) {
    void win().then(async (w) => {
      maximized = await w.isMaximized();
      await w.onResized(async () => (maximized = await w.isMaximized()));
    });
  }
  const minimize = async () => (await win()).minimize();
  const toggleMax = async () => (await win()).toggleMaximize();
  const close = async () => (await win()).close();
  const section = $derived(router.route.parts[0] ?? '');
  // Back arrow to the planner you came from (see router.plannerReturn).
  const plannerBack = $derived.by(() => {
    const r = router.plannerReturn;
    if (!r || section === 'planner') return null;
    const [path, qs = ''] = r.replace(/^#\/?/, '').split('?');
    const name = decodeURIComponent(path.split('/')[1] ?? '');
    const chain = new URLSearchParams(qs).get('chain')?.split(',') ?? [];
    const label = (n: string) => app.mapsByName.get(n)?.name ?? n;
    return { href: r, map: label(name), chain: chain.length > 1 ? chain.map(label).join(' → ') : '' };
  });
  // Switching tabs closes the cart / bookmarks / alerts dropdowns.
  $effect(() => {
    void section;
    menu = null;
  });
</script>

<header data-tauri-drag-region>
  <a class="brand" href="#/">TARKOV<span>COMPANION</span></a>

  <nav>
    {#each NAV as n (n.id)}
      <a href={href(n.id)} class:active={section === n.id} data-tour="tab-{n.id}">{_(n.label)}</a>
    {/each}
  </nav>

  {#if plannerBack}
    <a class="planner-back" href={plannerBack.href} title={`${_('Back to Raid Planner')}: ${plannerBack.chain || plannerBack.map}`}>← {_('Planner')}<span class="where">: {plannerBack.map}</span></a>
  {/if}

  <div class="spacer" data-tauri-drag-region></div>

  <SearchBox />

  <div class="mode" role="group" aria-label={_('Game mode')}>
    <button class:on={app.mode === 'pve'} onclick={() => app.setMode('pve')}>{_('PVE')}</button>
    <button class:on={app.mode === 'regular'} onclick={() => app.setMode('regular')}>{_('PVP')}</button>
  </div>

  <div class="menu-anchor">
    <button onclick={() => (menu = menu === 'bookmarks' ? null : 'bookmarks')} class:open={menu === 'bookmarks'}>
      ★<span class="lbl">{_('Bookmarks')}</span>{bookmarks.list.length ? ` (${bookmarks.list.length})` : ''}
    </button>
    {#if menu === 'bookmarks'}
      <BookmarksMenu onclose={() => (menu = null)} />
    {/if}
  </div>

  <a class="squadbtn" data-tour="squad" class:active={section === 'squad'} href={href('squad')} title={_('Squad')}>
    {#if squad.session}
      {#each squad.members as m (m.id)}<i style="background:{m.color}" class:me={m.id === squad.session.memberId}></i>{/each}
      {#if !squad.members.length}<i style="background:{squad.color}" class="me"></i>{/if}
    {:else}{_('Squad')}{/if}
  </a>

  {#if squad.session}
    <div class="menu-anchor">
      <button class="bell" class:open={menu === 'bell'} onclick={openBell} title={_('Squad cart alerts')} aria-label={_('Squad cart alerts')}>
        <svg viewBox="0 0 16 16"><path d="M8 1.5a4 4 0 0 0-4 4v3L2.5 11h11L12 8.5v-3a4 4 0 0 0-4-4ZM6.5 13a1.5 1.5 0 0 0 3 0" /></svg>
        {#if squad.unread}<b>{squad.unread}</b>{/if}
      </button>
      {#if menu === 'bell'}
        <div class="bellmenu">
          {#each cartEvents as e (e.id)}
            {@const m = squad.memberById(e.memberId)}
            <div class="ev">
              <i style="background:{m?.color ?? '#666'}"></i>
              <div><strong>{m?.name ?? _('Someone')}</strong> {_('added')} {e.body}<small>{when(e.at)}</small></div>
            </div>
          {:else}
            <p class="muted">{_('Nothing yet.')}</p>
          {/each}
        </div>
      {/if}
    </div>
  {/if}

  <button data-tour="cart" onclick={() => (menu = menu === 'cart' ? null : 'cart')} class:open={menu === 'cart'}>
    {_('Cart')}{cart.totalCount ? ` (${cart.totalCount})` : ''}
  </button>

  <a class="gear" data-tour="settings" class:active={section === 'settings'} href={href('settings')} title={_('Settings')} aria-label={_('Settings')}>
    <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="2.2" /><path d="M8 1.2v2M8 12.8v2M1.2 8h2M12.8 8h2M3.2 3.2l1.4 1.4M11.4 11.4l1.4 1.4M3.2 12.8l1.4-1.4M11.4 4.6l1.4-1.4" /></svg>
  </a>

  {#if inTauri}
    <div class="winctl">
      <button title={_('Minimize')} aria-label={_('Minimize')} onclick={minimize}>
        <svg viewBox="0 0 10 10"><path d="M1 5.5h8" /></svg>
      </button>
      <button title={maximized ? _('Restore') : _('Maximize')} aria-label={_('Maximize')} onclick={toggleMax}>
        {#if maximized}
          <svg viewBox="0 0 10 10"><path d="M2.5 3.5h5v5h-5zM3.5 3.5v-2h5v5h-1" /></svg>
        {:else}
          <svg viewBox="0 0 10 10"><path d="M1.5 1.5h7v7h-7z" /></svg>
        {/if}
      </button>
      <button class="close" title={_('Close')} aria-label={_('Close')} onclick={close}>
        <svg viewBox="0 0 10 10"><path d="m1.5 1.5 7 7m0-7-7 7" /></svg>
      </button>
    </div>
  {/if}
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
  /* Everything keeps its size on one line; only the search box shrinks. */
  header > :global(*) {
    flex-shrink: 0;
    white-space: nowrap;
  }
  header > .spacer {
    flex-shrink: 1;
  }
  header button {
    height: 30px;
    white-space: nowrap;
  }
  .lbl {
    margin-left: 5px;
  }
  @media (max-width: 1250px) {
    .lbl,
    .planner-back .where,
    .brand span {
      display: none;
    }
    nav a {
      padding: 6px 7px;
    }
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
  /* Same orange as the planner's route line. */
  header > .planner-back {
    padding: 5px 10px;
    border-radius: 4px;
    color: #f0a030;
    border: 1px solid color-mix(in srgb, #f0a030 55%, transparent);
    background: color-mix(in srgb, #f0a030 12%, transparent);
    text-decoration: none;
    font-weight: 600;
  }
  header > .planner-back:hover {
    background: color-mix(in srgb, #f0a030 22%, transparent);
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
  .squadbtn {
    display: flex;
    align-items: center;
    gap: 3px;
    height: 30px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: 4px;
    color: var(--text);
    text-decoration: none;
    background: var(--panel-2);
  }
  .squadbtn.active {
    border-color: var(--accent);
  }
  .squadbtn i,
  .ev i {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex: none;
  }
  .squadbtn i.me {
    box-shadow: 0 0 0 2px #121314, 0 0 0 3px var(--text);
    margin: 0 3px;
  }
  .gear {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border: 1px solid var(--line);
    border-radius: 4px;
    color: var(--muted);
    background: var(--panel-2);
  }
  .gear:hover,
  .gear.active {
    color: var(--text);
    border-color: var(--accent);
  }
  .gear svg {
    width: 15px;
    height: 15px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.4;
    stroke-linecap: round;
  }
  .bell {
    position: relative;
    display: grid;
    place-items: center;
    width: 34px;
    height: 30px;
    padding: 0;
  }
  .bell svg {
    width: 15px;
    height: 15px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.3;
    stroke-linejoin: round;
  }
  .bell b {
    position: absolute;
    top: -6px;
    right: -6px;
    min-width: 16px;
    height: 16px;
    border-radius: 8px;
    background: var(--bad);
    color: #fff;
    font-size: 0.65rem;
    display: grid;
    place-items: center;
    padding: 0 3px;
  }
  .bellmenu {
    position: absolute;
    right: 0;
    top: 38px;
    width: 340px;
    max-height: 420px;
    overflow-y: auto;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 6px;
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5);
    padding: 6px;
  }
  .bellmenu p {
    margin: 8px;
  }
  .ev {
    display: flex;
    gap: 10px;
    align-items: flex-start;
    padding: 7px 8px;
    border-bottom: 1px solid var(--line);
    font-size: 0.85rem;
  }
  .ev:last-child {
    border-bottom: none;
  }
  .ev i {
    margin-top: 4px;
  }
  .ev small {
    display: block;
    color: var(--muted);
    font-size: 0.72rem;
  }
  .winctl {
    display: flex;
    align-self: stretch;
    margin: 0 -12px 0 6px;
  }
  .winctl button {
    width: 46px;
    border: none;
    border-radius: 0;
    background: transparent;
    color: var(--muted);
    display: grid;
    place-items: center;
    padding: 0;
  }
  .winctl button:hover {
    background: var(--panel-2);
    color: var(--text);
  }
  .winctl button.close:hover {
    background: #c42b1c;
    color: #fff;
  }
  .winctl svg {
    width: 10px;
    height: 10px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1;
  }
</style>
