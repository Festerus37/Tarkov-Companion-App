<script lang="ts">
  // Cultist Circle calculator: 5 slots, a target base value, and the cheapest
  // way to fill the rest from own items (given up at their sell value) or bought ones.
  import { t as _ } from '../lib/i18n/index.svelte';
  import { loot, type LootItem } from '../lib/stores/loot.svelte';
  import { cart } from '../lib/stores/bookmarks.svelte';
  import { href } from '../lib/stores/router.svelte';
  import { circle, TARGETS, sacrificable, sellValue, buyCost, iconOf } from '../lib/circle/circle.svelte';
  import { AMULET, SLOTS, bandOf, cheapest, type Candidate, type Combo } from '../lib/circle/optimize';

  $effect(() => loot.ensure());

  const s = $derived(circle.s);
  const mult = $derived(s.amulet ? AMULET : 1);
  const item = (id: string) => loot.byId.get(id);
  const rub = (n: number) => `${Math.round(n).toLocaleString('en-US').replace(/,/g, ' ')} ₽`;

  // ---- the circle
  const slotItems = $derived(s.slots.map((id) => item(id)));
  const raw = $derived(slotItems.reduce((a, it) => a + (it?.basePrice ?? 0), 0));
  const total = $derived(Math.floor(raw * mult));
  const pct = $derived(s.target ? Math.min(100, (total / s.target) * 100) : 0);
  const band = $derived(bandOf(total));
  const reached = $derived(s.target > 0 && total >= s.target);

  // ---- suggestions for the free slots
  const usedOwn = $derived(s.slots.reduce<Record<string, number>>((m, id) => ((m[id] = (m[id] ?? 0) + 1), m), {}));
  const free = $derived(SLOTS - s.slots.length);
  const need = $derived(Math.max(0, Math.ceil(s.target / mult) - raw));
  const candidates = $derived.by(() => {
    const out: Candidate[] = [];
    if (!loot.data) return out;
    for (const [id, n] of Object.entries(s.own)) {
      const it = item(id);
      const left = n - (usedOwn[id] ?? 0);
      if (it && sacrificable(it) && left > 0) out.push({ id, value: it.basePrice, cost: sellValue(it), max: left, src: 'own' });
    }
    if (s.buy)
      for (const it of loot.data.items) {
        if (!sacrificable(it)) continue;
        const b = buyCost(it);
        if (b) out.push({ id: it.id, value: it.basePrice, cost: b.price, max: SLOTS, src: 'buy' });
      }
    return out;
  });
  const combos = $derived(reached || !free ? [] : cheapest(candidates, need, free, 3));

  function use(c: Combo) {
    circle.setSlots([...s.slots, ...c.picks.flatMap((p) => Array(p.n).fill(p.c.id))]);
  }
  function sacrificed() {
    for (const [id, n] of Object.entries(usedOwn)) if (s.own[id]) circle.setOwn(id, s.own[id] - n);
    circle.setSlots([]);
  }
  function buyToCart(c: Combo) {
    for (const p of c.picks) {
      const it = item(p.c.id);
      if (p.c.src === 'buy' && it) cart.add({ id: it.id, name: it.name, shortName: it.shortName, iconLink: iconOf(it.id) }, p.n, false, 'Cultist Circle');
    }
  }

  // ---- own items picker
  let q = $state('');
  let searchEl = $state<HTMLInputElement | null>(null);
  const results = $derived.by(() => {
    const t = q.trim().toLowerCase();
    if (t.length < 2 || !loot.data) return [];
    return loot.data.items
      .filter((it) => sacrificable(it) && (it.name.toLowerCase().includes(t) || it.shortName.toLowerCase().includes(t)))
      .sort((a, b) => b.basePrice - a.basePrice)
      .slice(0, 30);
  });
  function addOwn(it: LootItem) {
    circle.setOwn(it.id, (s.own[it.id] ?? 0) + 1);
  }
  const ownList = $derived(
    Object.entries(s.own)
      .map(([id, n]) => ({ it: item(id), n }))
      .filter((x): x is { it: LootItem; n: number } => !!x.it)
      .sort((a, b) => b.it.basePrice - a.it.basePrice),
  );
  const ownValue = $derived(ownList.reduce((a, x) => a + x.it.basePrice * x.n, 0));
  const customTarget = $derived(!TARGETS.includes(s.target));
</script>

<div class="circle-page art" style="--art: url(/maps/reserve.jpg)">
  <div class="bar">
    <a href={href('hideout')}>← {_('Hideout')}</a>
    <h2>{_('Cultist Circle')}</h2>
    <span class="grow"></span>
    <div class="targets" role="group" aria-label={_('Target value')}>
      {#each TARGETS as t (t)}
        <button class:on={s.target === t} onclick={() => circle.setTarget(t)}>{rub(t)}</button>
      {/each}
      <label class="custom" class:on={customTarget}>
        <input type="number" min="0" step="1000" value={customTarget ? s.target : ''} placeholder={_('Custom')} onchange={(e) => e.currentTarget.value && circle.setTarget(+e.currentTarget.value)} aria-label={_('Custom target')} />
        ₽
      </label>
    </div>
    <label class="chk"><input type="checkbox" checked={s.amulet} onchange={(e) => circle.setAmulet(e.currentTarget.checked)} /> {_('Sacred Amulet')} <span class="muted">+15%</span></label>
    <label class="chk"><input type="checkbox" checked={s.buy} onchange={(e) => circle.setBuy(e.currentTarget.checked)} /> {_('Suggest items to buy')}</label>
  </div>

  {#if !loot.data}
    <p class="muted pad">{loot.err ? `${_('Couldn\'t load item prices:')} ${loot.err}` : _('Loading item prices…')}</p>
  {:else}
    <div class="cols">
      <section class="ritual">
        <div class="slots">
          {#each Array(SLOTS) as _x, i (i)}
            {@const it = slotItems[i]}
            <div class="slot" class:filled={!!it}>
              {#if it}
                <img src={iconOf(it.id)} alt="" loading="lazy" />
                <a class="nm" href={href('loot', it.id)} title={it.name}>{it.shortName || it.name}</a>
                <span class="val">{rub(it.basePrice)}</span>
                <button class="x" onclick={() => circle.removeSlot(i)} aria-label={_('Remove')}>✕</button>
              {/if}
            </div>
          {/each}
        </div>
        <div class="sum">
          <div class="nums">
            <b class:good={reached}>{rub(total)}</b>
            <span class="muted">/ {rub(s.target)}</span>
            {#if s.amulet && raw}<span class="muted small">({rub(raw)} × 1.15)</span>{/if}
          </div>
          <div class="meter"><i style="width:{pct}%" class:good={reached}></i></div>
          <div class="band">
            {#if band}
              <span class="tag" class:good={band.min >= 350_001}>{_(band.label)}</span>
              {#if band.timer}<span class="muted">{band.timer}</span>{/if}
            {/if}
            {#if !reached && s.target}<span class="muted">{_('Missing')} {rub(s.target - total)}</span>{/if}
            <span class="grow"></span>
            {#if s.slots.some((id) => s.own[id])}<button class="mini" onclick={sacrificed} title={_('Takes these items off My items')}>{_('Sacrificed')}</button>{/if}
            {#if s.slots.length}<button class="mini" onclick={() => circle.setSlots([])}>{_('Clear')}</button>{/if}
          </div>
        </div>

        <h3>{s.slots.length ? _('Cheapest way to finish') : _('Cheapest sets')}</h3>
        {#if reached}
          <p class="muted">{_('Target reached.')}</p>
        {:else if !free}
          <p class="muted">{_('All 5 slots are full.')}</p>
        {:else if !combos.length}
          <p class="muted">{_('No set of your items reaches the target.')}{s.buy ? '' : ` ${_('Turn on buying to see more.')}`}</p>
        {:else}
          {#each combos as c, ci (ci)}
            {@const buys = c.picks.filter((p) => p.c.src === 'buy')}
            <article class="combo" class:best={ci === 0}>
              <ul>
                {#each c.picks as p, pi (pi)}
                  {@const it = item(p.c.id)}
                  {#if it}
                    <li>
                      <img src={iconOf(it.id)} alt="" width="28" height="28" loading="lazy" />
                      <span class="n">{p.n}×</span>
                      <a href={href('loot', it.id)}>{it.name}</a>
                      <span class="tag" class:good={p.c.src === 'own'}>{p.c.src === 'own' ? _('yours') : (buyCost(it)?.where ?? '')}</span>
                      <span class="grow"></span>
                      <span class="muted small">{rub(it.basePrice * p.n)}</span>
                    </li>
                  {/if}
                {/each}
              </ul>
              <div class="cfoot">
                <span>{_('Value')} <b>{rub(Math.floor((raw + c.value) * mult))}</b></span>
                <span>{_('Costs you')} <b class="cost">{rub(c.cost)}</b></span>
                <span class="grow"></span>
                {#if buys.length}<button class="mini" onclick={() => buyToCart(c)}>{_('+ Cart')}</button>{/if}
                <button class="mini primary" onclick={() => use(c)}>{_('Put in circle')}</button>
              </div>
            </article>
          {/each}
        {/if}
      </section>

      <aside class="own">
        <h3>{_('My items')} {#if ownList.length}<span class="muted small">{rub(ownValue)}</span>{/if}</h3>
        <div class="search">
          <input bind:this={searchEl} bind:value={q} placeholder={_('Add item…')} onkeydown={(e) => e.key === 'Escape' && (q = '')} />
          {#if q}<button class="clr" onclick={() => { q = ''; searchEl?.focus(); }} aria-label={_('Clear')}>✕</button>{/if}
          {#if results.length}
            <ul class="results">
              {#each results as it (it.id)}
                <li>
                  <button class="pick" onclick={() => addOwn(it)}>
                    <img src={iconOf(it.id)} alt="" width="26" height="26" loading="lazy" />
                    <span class="nm">{it.name}</span>
                    <span class="muted small">{rub(it.basePrice)}</span>
                    {#if s.own[it.id]}<span class="tag good">{s.own[it.id]}</span>{/if}
                  </button>
                  <button class="mini" disabled={s.slots.length >= SLOTS} onclick={() => circle.addSlot(it.id)} title={_('Put in circle')}>◎</button>
                </li>
              {/each}
            </ul>
          {/if}
        </div>
        <ul class="mine">
          {#each ownList as { it, n } (it.id)}
            <li>
              <img src={iconOf(it.id)} alt="" width="28" height="28" loading="lazy" />
              <div class="info">
                <a href={href('loot', it.id)} title={it.name}>{it.name}</a>
                <span class="muted small">{rub(it.basePrice)} · {_('sells for')} {rub(sellValue(it))}</span>
              </div>
              <div class="qty">
                <button class="mini" onclick={() => circle.setOwn(it.id, n - 1)} aria-label="−">−</button>
                <input type="number" min="0" value={n} onchange={(e) => circle.setOwn(it.id, +e.currentTarget.value)} />
                <button class="mini" onclick={() => circle.setOwn(it.id, n + 1)} aria-label="+">+</button>
              </div>
              <button class="mini" disabled={s.slots.length >= SLOTS} onclick={() => circle.addSlot(it.id)} title={_('Put in circle')}>◎</button>
            </li>
          {/each}
        </ul>
      </aside>
    </div>
  {/if}
</div>

<style>
  .circle-page {
    display: flex;
    flex-direction: column;
    height: 100%;
    overflow: hidden;
  }
  .bar {
    display: flex;
    gap: 14px;
    align-items: center;
    padding: 10px 16px;
    border-bottom: 1px solid var(--line);
    flex-wrap: wrap;
  }
  .bar h2 {
    margin: 0;
    font-size: 1.15rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--accent);
  }
  .grow {
    flex: 1;
  }
  .pad {
    padding: 16px;
  }
  .small {
    font-size: 0.8rem;
  }
  .mini {
    padding: 1px 8px;
    font-size: 0.8rem;
  }
  .targets {
    display: flex;
    gap: 4px;
    align-items: center;
  }
  .targets button.on,
  .custom.on input {
    border-color: var(--accent);
    color: var(--accent);
  }
  .custom input {
    width: 110px;
  }
  .chk {
    display: flex;
    gap: 5px;
    align-items: center;
    white-space: nowrap;
  }
  .cols {
    flex: 1;
    display: grid;
    grid-template-columns: 1fr 380px;
    min-height: 0;
  }
  .ritual {
    overflow-y: auto;
    padding: 18px 22px;
  }
  .slots {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 10px;
    max-width: 760px;
  }
  .slot {
    position: relative;
    aspect-ratio: 1;
    border: 1px dashed var(--line);
    border-radius: 50%;
    background: color-mix(in srgb, #7a1d1d 10%, var(--panel));
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    padding: 10px;
    text-align: center;
  }
  .slot.filled {
    border: 1px solid color-mix(in srgb, var(--bad) 55%, var(--line));
    box-shadow: inset 0 0 22px #7a1d1d66;
  }
  .slot img {
    max-width: 56%;
    max-height: 45%;
    object-fit: contain;
  }
  .slot .nm {
    color: var(--text);
    font-size: 0.8rem;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .slot .val {
    font-size: 0.75rem;
    color: var(--accent);
  }
  .slot .x {
    position: absolute;
    top: 6%;
    right: 6%;
    padding: 0 5px;
    font-size: 0.7rem;
    border-radius: 50%;
  }
  .sum {
    max-width: 760px;
    margin: 16px 0 22px;
  }
  .nums {
    display: flex;
    gap: 8px;
    align-items: baseline;
  }
  .nums b {
    font-size: 1.7rem;
  }
  .good {
    color: var(--good);
  }
  .meter {
    height: 8px;
    border-radius: 4px;
    background: var(--panel-2);
    border: 1px solid var(--line);
    overflow: hidden;
    margin: 6px 0;
  }
  .meter i {
    display: block;
    height: 100%;
    background: var(--accent);
  }
  .meter i.good {
    background: var(--good);
  }
  .band {
    display: flex;
    gap: 10px;
    align-items: center;
  }
  h3 {
    font-size: 0.95rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--accent);
  }
  .combo {
    max-width: 760px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--panel);
    padding: 8px 10px;
    margin-bottom: 10px;
  }
  .combo.best {
    border-color: var(--accent);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .combo li,
  .mine li {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 3px 0;
  }
  .combo li a,
  .mine a {
    color: var(--text);
  }
  .n {
    color: var(--accent);
    min-width: 24px;
  }
  .cfoot {
    display: flex;
    gap: 14px;
    align-items: center;
    border-top: 1px solid var(--line);
    margin-top: 6px;
    padding-top: 6px;
  }
  .cost {
    color: var(--warn);
  }
  .own {
    border-left: 1px solid var(--line);
    background: var(--panel);
    overflow-y: auto;
    padding: 14px;
  }
  .search {
    position: relative;
    margin-bottom: 10px;
  }
  .search input {
    width: 100%;
    padding-right: 30px;
  }
  .clr {
    position: absolute;
    right: 3px;
    top: 3px;
    padding: 1px 7px;
    border: none;
    background: none;
  }
  .results {
    position: absolute;
    z-index: 5;
    left: 0;
    right: 0;
    top: calc(100% + 3px);
    max-height: 60vh;
    overflow-y: auto;
    background: var(--panel-2);
    border: 1px solid var(--line);
    border-radius: 5px;
    box-shadow: 0 8px 30px #000a;
  }
  .results li {
    display: flex;
    align-items: center;
    gap: 4px;
    padding-right: 6px;
  }
  .pick {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 7px;
    border: none;
    background: none;
    text-align: left;
    min-width: 0;
  }
  .pick:hover {
    background: var(--panel);
  }
  .pick .nm {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .mine .info {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .mine .info a {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .qty {
    display: flex;
    gap: 2px;
    align-items: center;
  }
  .qty input {
    width: 46px;
    padding: 2px 4px;
    text-align: center;
  }
</style>
