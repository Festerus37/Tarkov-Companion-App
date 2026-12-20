<script lang="ts">
  import { t as _ } from '../i18n/index.svelte';
  // Global search over quests and maps (items/loot join later).
  import { app } from '../stores/app.svelte';
  import { href, router } from '../stores/router.svelte';

  let q = $state('');
  let focused = $state(false);
  let active = $state(0);

  type Hit = { label: string; sub: string; route: string };

  const hits = $derived.by((): Hit[] => {
    const s = q.trim().toLowerCase();
    if (s.length < 2 || !app.data) return [];
    const out: Hit[] = [];
    for (const m of app.data.maps) {
      if (m.name.toLowerCase().includes(s) && !m.normalizedName.endsWith('-tutorial')) out.push({ label: m.name, sub: 'Map', route: href('maps', m.normalizedName) });
    }
    for (const t of app.data.tasks) {
      if (t.name.toLowerCase().includes(s)) out.push({ label: t.name, sub: `Quest · ${t.trader.name}`, route: href('quests', t.id) });
      if (out.length > 30) break;
    }
    return out.slice(0, 12);
  });

  function pick(h: Hit) {
    router.go(h.route);
    q = '';
    focused = false;
  }

  function onkey(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') active = Math.min(active + 1, hits.length - 1);
    else if (e.key === 'ArrowUp') active = Math.max(active - 1, 0);
    else if (e.key === 'Enter' && hits[active]) pick(hits[active]);
    else return;
    e.preventDefault();
  }
</script>

<div class="search">
  <input
    placeholder={_('Search quests, maps…')}
    bind:value={q}
    oninput={() => (active = 0)}
    onfocus={() => (focused = true)}
    onblur={() => setTimeout(() => (focused = false), 150)}
    onkeydown={onkey}
  />
  {#if focused && hits.length}
    <ul>
      {#each hits as h, i (h.route)}
        <li>
          <button class:active={i === active} onmousedown={() => pick(h)}>
            {h.label} <span class="muted">{h.sub}</span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .search {
    position: relative;
    /* Shrinks long before the header tabs do (see Header.svelte nav). */
    flex: 0 1000 240px;
    min-width: 110px;
  }
  input {
    width: 100%;
    box-sizing: border-box;
  }
  ul {
    position: absolute;
    top: calc(100% + 4px);
    left: 0;
    width: 340px;
    list-style: none;
    margin: 0;
    padding: 4px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 6px;
    box-shadow: 0 8px 30px rgba(0, 0, 0, 0.6);
  }
  button {
    display: block;
    width: 100%;
    text-align: left;
    border: none;
    background: none;
    padding: 5px 6px;
  }
  button.active,
  button:hover {
    background: var(--panel-2);
  }
</style>
