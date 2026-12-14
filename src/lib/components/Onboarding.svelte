<script lang="ts">
  // First launch: language (flags), then name / side / level and a short intro.
  import { i18n, t as _, type Lang } from '../i18n/index.svelte';
  import { app, type Faction } from '../stores/app.svelte';
  import { readJson, writeJson } from '../stores/persist';
  import { tour } from '../tour/tourState.svelte';

  let { ondone }: { ondone: () => void } = $props();

  let step = $state<'lang' | 'welcome'>('lang');
  let name = $state(app.progress.name ?? '');
  // Nothing preselected: Continue unlocks once name, side and level are in.
  let faction = $state<Faction | null>(app.progress.faction === 'BEAR' || app.progress.faction === 'USEC' ? app.progress.faction : null);
  let level = $state<number | null>(null);
  const ready = $derived(!!name.trim() && !!faction && !!level && level >= 1 && level <= 79);

  function pick(l: Lang) {
    if (l !== i18n.lang) {
      i18n.set(l);
      void app.load();
    }
    step = 'welcome';
  }

  function finish() {
    if (!ready || !faction || !level) return;
    app.setName(name);
    app.setFaction(faction);
    app.setLevel(level);
    // Same character details for the other game mode.
    const other = app.mode === 'pve' ? 'regular' : 'pve';
    const key = `progress:${other}`;
    writeJson(key, { ...readJson<Record<string, unknown>>(key, {}), name: name.trim().slice(0, 32), faction, level });
    writeJson('onboarded', true);
    ondone();
    setTimeout(() => tour.start(), 300);
  }
</script>

<div class="ob">
  {#if step === 'lang'}
    <div class="flags">
      <button class="flag" onclick={() => pick('en')} aria-label="English">
        <svg viewBox="0 0 60 30">
          <clipPath id="uk-c"><path d="M0 0v30h60V0z" /></clipPath>
          <clipPath id="uk-t"><path d="M30 15h30v15zv15H0zH0V0zV0h30z" /></clipPath>
          <g clip-path="url(#uk-c)">
            <path d="M0 0v30h60V0z" fill="#012169" />
            <path d="M0 0l60 30m0-30L0 30" stroke="#fff" stroke-width="6" />
            <path d="M0 0l60 30m0-30L0 30" clip-path="url(#uk-t)" stroke="#C8102E" stroke-width="4" />
            <path d="M30 0v30M0 15h60" stroke="#fff" stroke-width="10" />
            <path d="M30 0v30M0 15h60" stroke="#C8102E" stroke-width="6" />
          </g>
        </svg>
        <span>English</span>
      </button>
      <button class="flag" onclick={() => pick('sk')} aria-label="Slovenčina">
        <svg viewBox="0 0 90 60">
          <rect width="90" height="20" fill="#fff" />
          <rect y="20" width="90" height="20" fill="#0b4ea2" />
          <rect y="40" width="90" height="20" fill="#ee1c25" />
          <!-- coat of arms: red shield, white double cross on blue hills -->
          <path d="M21 13h24v20c0 8-6 12-12 15-6-3-12-7-12-15z" fill="#ee1c25" stroke="#fff" stroke-width="1.6" />
          <path d="M31.6 17h2.8v22h-2.8z M27 21.5h12v2.6H27z M28.4 26.5h9.2v2.6h-9.2z" fill="#fff" />
          <path d="M22.4 39c2-3 4.2-3.6 6-2.4 1.3-2.4 6-2.4 7.2 0 1.8-1.2 4-0.6 6 2.4-2 3.4-5.2 5.6-8.6 7.4-3.4-1.8-6.6-4-8.6-7.4z" fill="#0b4ea2" />
        </svg>
        <span>Slovenčina</span>
      </button>
    </div>
  {:else}
    <div class="welcome">
      {#if i18n.lang === 'sk'}
        <div class="letter">
          <p>Zdravičko Warius, myslel som si, že si vyberieš túto možnosť. Aj tak ma veľmi teší, že si sa rozhodol skúsiť túto aplikáciu, verím, že bude nápomocná.</p>
          <p>PS. Čaká ťa tutoriál a nedá sa skipnúť, lebo viem, že by to bola prvá vec, čo by si spravil. Je to pre tvoje aj naše dobro.</p>
          <p class="sig">Fester</p>
        </div>
      {:else}
        <div class="letter">
          <p>Greetings adventurer... I mean Chosen One... I mean PMC. Hope you find this app useful in your oncoming raids with your beloved squad that has more of your dogtags than the enemy. Good luck in escaping Tarkov.</p>
        </div>
      {/if}
      <label>
        <span>{_('Your name')}</span>
        <input bind:value={name} maxlength="32" placeholder={_('In-game name')} />
      </label>
      <div class="side">
        <span>{_('Side')}</span>
        <div class="seg">
          {#each ['USEC', 'BEAR'] as const as f (f)}
            <button class:on={faction === f} onclick={() => (faction = f)}>{f}</button>
          {/each}
        </div>
      </div>
      <label>
        <span>{_('Level')}</span>
        <input type="number" min="1" max="79" bind:value={level} placeholder="1–79" />
      </label>
      <div class="go">
        <button class="primary" disabled={!ready} onclick={finish}>{_('Continue')}</button>
      </div>
      <button class="back" onclick={() => (step = 'lang')}>← {_('Language')}</button>
    </div>
  {/if}
</div>

<style>
  .ob {
    position: fixed;
    inset: 0;
    z-index: 6000;
    background: radial-gradient(ellipse at 50% 30%, #1d2022, var(--bg) 70%);
    display: grid;
    place-items: center;
  }
  .flags {
    display: flex;
    gap: 60px;
  }
  .flag {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 14px;
    background: none;
    border: 2px solid transparent;
    padding: 18px;
    border-radius: 10px;
    font-size: 1.1rem;
    letter-spacing: 0.05em;
  }
  .flag:hover {
    border-color: var(--accent);
    background: #ffffff08;
  }
  .flag svg {
    width: 240px;
    height: 160px;
    border-radius: 4px;
    box-shadow: 0 8px 30px #000a;
  }
  .welcome {
    width: min(560px, 92vw);
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 26px 30px 20px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .letter {
    border-left: 3px solid var(--accent);
    padding: 2px 0 2px 14px;
    line-height: 1.55;
  }
  .letter p {
    margin: 0 0 8px;
  }
  .letter .sig {
    text-align: right;
    color: var(--accent);
    font-style: italic;
    margin: 0;
  }
  label,
  .side {
    display: grid;
    grid-template-columns: 90px 1fr;
    align-items: center;
    gap: 10px;
  }
  .seg {
    display: flex;
    gap: 6px;
  }
  .seg button {
    flex: 1;
    padding: 8px;
    font-weight: 700;
    letter-spacing: 0.08em;
  }
  .seg button.on {
    border-color: var(--accent);
    color: var(--accent);
  }
  .go {
    display: flex;
    gap: 10px;
    margin-top: 6px;
  }
  .go button {
    flex: 1;
    padding: 10px;
  }
  .primary {
    font-weight: 700;
  }
  .primary:disabled {
    background: transparent;
    color: var(--muted);
    border-color: var(--line);
    cursor: not-allowed;
  }
  .back {
    align-self: flex-start;
    background: none;
    border: none;
    color: var(--muted);
    padding: 0;
    font-size: 0.85rem;
  }
</style>
