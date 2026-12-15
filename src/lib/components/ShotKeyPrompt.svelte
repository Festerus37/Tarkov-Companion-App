<script lang="ts">
  // After the tutorial: Windows takes Print Screen for its own Snipping Tool,
  // so Tarkov's screenshot (pings, weekly stats) never happens on that key.
  import { t as _ } from '../i18n/index.svelte';
  import { eft } from '../stores/eft.svelte';
  import { inTauri } from '../eft/native';

  let { ondone, onlater }: { ondone: () => void; onlater: () => void } = $props();
</script>

<div class="back" role="presentation"></div>
<div class="modal" role="dialog" aria-label={_('Rebind the screenshot key')}>
  <h2>{_('Rebind the screenshot key')}</h2>
  <p>{_('Windows uses Print Screen for its own screenshot tool, so Tarkov never gets the key. Pings and weekly stats need Tarkov\'s own screenshots.')}</p>
  <ol>
    <li>{_('In the game, open Settings → Controls.')}</li>
    <li>{_('Set Screenshot to a key you never use, e.g. End, Scroll Lock or a numpad key.')}</li>
    <li>{_('Press it once in the game. Screenshots go to Documents\\Escape from Tarkov\\Screenshots.')}</li>
  </ol>
  {#if inTauri}
    {#if eft.shotsExist}
      <p class="ok small">✓ {_('Screenshots folder found')}: {eft.screenshotsPath}</p>
    {:else}
      <p class="muted small">{_('Screenshots folder not there yet. It appears after the first screenshot.')}</p>
    {/if}
  {/if}
  <div class="row">
    <button onclick={onlater}>{_('Later')}</button>
    <button class="primary" onclick={ondone}>{_('Done, it\'s rebound')}</button>
  </div>
</div>

<style>
  .back {
    position: fixed;
    inset: 0;
    background: #000b;
    z-index: 4000;
  }
  .modal {
    position: fixed;
    z-index: 4001;
    left: 50%;
    top: 50%;
    translate: -50% -50%;
    width: min(520px, 92vw);
    background: var(--panel);
    border: 1px solid var(--accent);
    border-radius: 10px;
    padding: 18px 22px 16px;
  }
  h2 {
    margin: 0 0 10px;
    color: var(--accent);
    text-transform: uppercase;
    letter-spacing: 0.08em;
    font-size: 1.1rem;
  }
  p {
    margin: 0 0 10px;
    line-height: 1.5;
  }
  ol {
    margin: 0 0 12px;
    padding-left: 20px;
    line-height: 1.6;
  }
  .row {
    display: flex;
    gap: 8px;
    margin-top: 14px;
    justify-content: flex-end;
  }
  .ok {
    color: var(--good, #7fbf6a);
    word-break: break-all;
  }
  .small {
    font-size: 0.82rem;
  }
</style>
