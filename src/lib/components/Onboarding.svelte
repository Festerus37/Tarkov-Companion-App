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
        <img src="/flags/en.png" alt="" />
        <span>English</span>
      </button>
      <button class="flag" onclick={() => pick('sk')} aria-label="Slovenčina">
        <img src="/flags/sk.png" alt="" />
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
        <span>{_('Faction')}</span>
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
  .flag img {
    object-fit: cover;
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
