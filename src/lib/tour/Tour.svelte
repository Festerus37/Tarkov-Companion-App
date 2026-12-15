<script lang="ts">
  // Greys out the whole app except one element; the card next to it explains
  // what it is. Click steps continue when that element is clicked.
  import { t as _ } from '../i18n/index.svelte';
  import { STEPS, targetOf, tour } from './tourState.svelte';

  let rect = $state<{ x: number; y: number; w: number; h: number } | null>(null);
  let vw = $state(innerWidth);
  let vh = $state(innerHeight);

  $effect(() => {
    const step = tour.current;
    if (!step) return;
    let raf = 0;
    const tick = () => {
      const sel = targetOf(step);
      const el = sel ? document.querySelector(sel) : null;
      if (el) {
        const r = el.getBoundingClientRect();
        rect = r.width || r.height ? { x: r.left - 6, y: r.top - 6, w: r.width + 12, h: r.height + 12 } : null;
      } else rect = null;
      vw = innerWidth;
      vh = innerHeight;
      raf = requestAnimationFrame(tick);
    };
    tick();
    const onClick = (e: MouseEvent) => {
      if (step.advance !== 'click') return;
      const el = document.querySelector(targetOf(step));
      if (el && e.target instanceof Node && el.contains(e.target)) setTimeout(() => tour.next(), 60);
    };
    document.addEventListener('click', onClick, true);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('click', onClick, true);
    };
  });

  const CARD_W = 340;
  const cardW = $derived(tour.current?.image ? Math.min(980, vw - 40) : CARD_W);
  const card = $derived.by(() => {
    if (tour.current?.image) return { left: (vw - cardW) / 2, top: 20 };
    if (!rect) return { left: vw / 2 - CARD_W / 2, top: vh / 2 - 90 };
    const below = rect.y + rect.h + 12;
    const top = below + 190 < vh ? below : Math.max(12, rect.y - 202);
    const left = Math.min(vw - CARD_W - 12, Math.max(12, rect.x + rect.w / 2 - CARD_W / 2));
    return { left, top };
  });
</script>

{#if tour.current}
  {@const s = tour.current}
  <div class="tour" role="dialog" aria-label={_(s.title)}>
    {#if rect}
      <div class="shade" style="left:0;top:0;width:100vw;height:{Math.max(0, rect.y)}px"></div>
      <div class="shade" style="left:0;top:{rect.y + rect.h}px;width:100vw;bottom:0"></div>
      <div class="shade" style="left:0;top:{rect.y}px;width:{Math.max(0, rect.x)}px;height:{rect.h}px"></div>
      <div class="shade" style="left:{rect.x + rect.w}px;top:{rect.y}px;right:0;height:{rect.h}px"></div>
      <div class="ring" style="left:{rect.x}px;top:{rect.y}px;width:{rect.w}px;height:{rect.h}px"></div>
    {:else}
      <div class="shade" style="inset:0"></div>
    {/if}
    <div class="card" class:wide={!!s.image} style="left:{card.left}px;top:{card.top}px;width:{cardW}px">
      <div class="stepno">{tour.step + 1} / {STEPS.length}</div>
      <h3>{_(s.title)}</h3>
      <p>{_(s.text, s.vars?.())}</p>
      {#if s.image}
        <div class="pic">
          <img src={s.image.src} alt="" />
          {#each s.image.marks as [x, y], i (i)}<b class="mark" style="left:{x * 100}%;top:{y * 100}%">{i + 1}</b>{/each}
        </div>
        <ol class="legend">
          {#each s.image.legend as l, i (i)}<li><b class="mark inline">{i + 1}</b>{_(l)}</li>{/each}
        </ol>
      {/if}
      <div class="row">
        {#if s.advance === 'next' || !rect}
          <button class="next" onclick={() => tour.next()}>{tour.step + 1 === STEPS.length ? _('Finish') : _('Next')}</button>
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .tour {
    position: fixed;
    inset: 0;
    z-index: 5000;
    pointer-events: none;
  }
  .shade {
    position: fixed;
    background: rgba(0, 0, 0, 0.72);
    pointer-events: auto;
  }
  .ring {
    position: fixed;
    border: 2px solid var(--accent);
    border-radius: 6px;
    box-shadow: 0 0 0 4px rgba(200, 185, 138, 0.25), 0 0 24px rgba(200, 185, 138, 0.5);
    pointer-events: none;
    animation: pulse 1.6s ease-in-out infinite;
  }
  @keyframes pulse {
    50% {
      box-shadow: 0 0 0 7px rgba(200, 185, 138, 0.12), 0 0 30px rgba(200, 185, 138, 0.6);
    }
  }
  .card {
    position: fixed;
    pointer-events: auto;
    background: var(--panel);
    border: 1px solid var(--accent);
    border-radius: 8px;
    padding: 14px 16px 12px;
    box-shadow: 0 12px 40px #000c;
  }
  .stepno {
    font-size: 0.75rem;
    color: var(--muted);
  }
  h3 {
    margin: 2px 0 6px;
    color: var(--accent);
    font-size: 1.05rem;
  }
  p {
    margin: 0 0 12px;
    font-size: 0.9rem;
    line-height: 1.45;
  }
  .row {
    display: flex;
    justify-content: space-between;
    gap: 8px;
  }
  .card.wide {
    max-height: calc(100vh - 40px);
    overflow-y: auto;
  }
  .pic {
    position: relative;
    margin-bottom: 10px;
  }
  .pic img {
    display: block;
    width: 100%;
    border-radius: 6px;
    border: 1px solid var(--line);
  }
  .mark {
    position: absolute;
    translate: -50% -50%;
    width: 28px;
    height: 28px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: var(--accent);
    color: #111;
    font-weight: 800;
    box-shadow: 0 0 0 3px #000a, 0 0 16px #000;
  }
  .mark.inline {
    position: static;
    translate: none;
    display: inline-grid;
    width: 20px;
    height: 20px;
    font-size: 0.75rem;
    margin-right: 8px;
    box-shadow: none;
    flex: none;
  }
  .legend {
    list-style: none;
    margin: 0 0 12px;
    padding: 0;
    display: grid;
    gap: 6px;
    font-size: 0.88rem;
  }
  .legend li {
    display: flex;
    align-items: flex-start;
  }
  .next {
    border-color: var(--accent);
    color: var(--accent);
  }
</style>
