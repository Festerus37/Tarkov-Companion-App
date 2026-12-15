<script lang="ts">
  import { t as _ } from '../lib/i18n/index.svelte';
  // Settings: game folders (auto-found, with overrides) and what the app reads from them.
  import ConfirmButton from '../lib/components/ConfirmButton.svelte';
  import { inTauri, pickFolder } from '../lib/eft/native';
  import { eft } from '../lib/stores/eft.svelte';
  import { settings, type Settings } from '../lib/stores/settings.svelte';
  import { i18n, type Lang } from '../lib/i18n/index.svelte';
  import { app } from '../lib/stores/app.svelte';
  import { tour } from '../lib/tour/tourState.svelte';
  import { updater } from '../lib/stores/updater.svelte';
  import { accelFromEvent, accelLabel, hotkeyState, setOverlayHotkey, toggleOverlay } from '../lib/overlay';

  // Raid overlay hotkey: click the box, press the key (Esc cancels).
  let capturing = $state(false);
  let keyErr = $state(hotkeyState.error);
  async function onKey(e: KeyboardEvent) {
    if (!capturing) return;
    e.preventDefault();
    if (e.key === 'Escape') return void (capturing = false);
    const a = accelFromEvent(e);
    if (!a) return;
    capturing = false;
    keyErr = (await setOverlayHotkey(a)) ?? '';
    if (!keyErr) settings.set('overlayKey', a);
  }
  async function clearKey() {
    await setOverlayHotkey('');
    settings.set('overlayKey', '');
    keyErr = '';
  }
  function setLang(l: Lang) {
    if (l === i18n.lang) return;
    i18n.set(l);
    void app.load();
  }

  async function pick(key: 'logsPath' | 'screenshotsPath', title: string) {
    const dir = await pickFolder(title);
    if (dir) {
      settings.set(key, dir);
      eft.restart();
    }
  }
  function reset(key: 'logsPath' | 'screenshotsPath') {
    settings.set(key, '');
    eft.restart();
  }
  function toggle(key: keyof Settings, restart = false) {
    settings.set(key, !settings.s[key] as never);
    if (restart) eft.restart();
  }
  let deleted = $state<number | null>(null);
  const when = (ms: number) => new Date(ms).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const STATUS: Record<string, string> = { off: 'Off', reading: 'Reading…', ok: 'Watching', error: 'Error' };
</script>

<div class="scroll-page settings">
  <h1>{_('Settings')}</h1>

  {#if inTauri}
    <section>
      <h2>{_('Version')} {updater.current}</h2>
      <div class="langs">
        {#if updater.phase === 'ready'}
          <button class="primary" onclick={() => updater.install()}>{_('Update to')} {updater.version}</button>
        {:else if updater.phase === 'installing'}
          <span>{_('Updating to')} {updater.version}…</span>
        {:else}
          <button disabled={updater.phase === 'checking'} onclick={() => updater.check()}>{_('Check for updates')}</button>
          {#if updater.phase === 'none'}<span class="muted">{_('Up to date')}</span>{/if}
          {#if updater.phase === 'error'}<span class="bad">{updater.error}</span>{/if}
        {/if}
      </div>
    </section>
  {/if}

  <section>
    <h2>{_('Language')}</h2>
    <div class="langs">
      <button class:on={i18n.lang === 'en'} onclick={() => setLang('en')}>English</button>
      <button class:on={i18n.lang === 'sk'} onclick={() => setLang('sk')}>Slovenčina</button>
      <span class="grow"></span>
      <button onclick={() => tour.start()}>{_('Show the tutorial again')}</button>
    </div>
  </section>

  <section>
    <h2>{_('Game folders')}</h2>
    {#if !inTauri}<p class="muted">{_('Only available in the desktop app.')}</p>{/if}
    <div class="folder">
      <span class="lbl">{_('Logs')}</span>
      <code class:none={!eft.logsPath}>{eft.logsPath || _('Not found')}</code>
      {#if !settings.s.logsPath && eft.detected?.logs}<span class="tag good">{_('auto')}</span>{/if}
      <button onclick={() => pick('logsPath', 'Escape from Tarkov Logs folder')} disabled={!inTauri}>{_('Change…')}</button>
      {#if settings.s.logsPath}<button class="link" onclick={() => reset('logsPath')}>{_('Use auto')}</button>{/if}
    </div>
    <div class="folder">
      <span class="lbl">{_('Screenshots')}</span>
      <code class:none={!eft.screenshotsPath || !eft.shotsExist}>{eft.screenshotsPath || _('Not found')}</code>
      {#if !eft.shotsExist}<span class="tag warn" title={_('The game creates it with your first in-game screenshot')}>{_('not created yet')}</span>{:else if !settings.s.screenshotsPath && eft.detected?.screenshots}<span class="tag good">{_('auto')}</span>{/if}
      <button onclick={() => pick('screenshotsPath', 'Escape from Tarkov Screenshots folder')} disabled={!inTauri}>{_('Change…')}</button>
      {#if settings.s.screenshotsPath}<button class="link" onclick={() => reset('screenshotsPath')}>{_('Use auto')}</button>{/if}
    </div>
  </section>

  <section>
    <h2>{_('Quest tracking from logs')} <span class="pill {eft.status}">{STATUS[eft.status]}</span></h2>
    <label><input type="checkbox" checked={settings.s.logReader} onchange={() => toggle('logReader', true)} /> {_('Read the game\'s logs')}</label>
    <label><input type="checkbox" checked={settings.s.completePrereqs} onchange={() => toggle('completePrereqs')} /> {_('Finishing a quest also ticks the quests it needed')}</label>
    <label><input type="checkbox" checked={settings.s.trackStarted} onchange={() => toggle('trackStarted')} /> {_('Track quests when started in game')}</label>
    <label><input type="checkbox" checked={settings.s.autoMode} onchange={() => toggle('autoMode')} /> {_('Switch PVE / PVP with the game')}</label>
    {#if eft.error}<p class="err">{eft.error}</p>{/if}
    {#each Object.entries(eft.resetAt) as [m, ts] (m)}
      <p class="muted small">{m === 'pve' ? 'PVE' : 'PVP'}{_(': wipe/prestige found')} {ts.slice(0, 16)}{_('; older logs ignored.')}</p>
    {/each}
    {#if eft.lastRead}<p class="muted small">{_('Last read')} {when(eft.lastRead)}{eft.currentMap ? ` · in raid: ${eft.currentMap}` : ''}</p>{/if}
    {#if eft.activity.length}
      <ul class="activity">
        {#each eft.activity as a (a.at + a.text)}<li><span class="muted">{when(a.at)}</span> {a.text}</li>{/each}
      </ul>
    {/if}
    <ConfirmButton label={_('Read all logs again')} confirmLabel={_('Re-read every log from the start?')} onconfirm={() => eft.resetReader()} />
  </section>

  <section>
    <h2>{_('Position pins')} <span class="pill {eft.shotStatus}">{_(STATUS[eft.shotStatus])}</span></h2>
    <label><input type="checkbox" checked={settings.s.screenshotPins} onchange={() => toggle('screenshotPins', true)} /> {_('Screenshot in raid = "you are here" pin on the planner, shared with the squad')}</label>
    <label><input type="checkbox" checked={settings.s.pingOpensPlanner} onchange={() => toggle('pingOpensPlanner')} /> {_('Open the Raid Planner on that map when I ping')}</label>
    <label><input type="checkbox" checked={settings.s.deletePinShots} onchange={() => toggle('deletePinShots')} /> {_('Delete ping screenshots after use')}</label>
    <div class="folder">
      <ConfirmButton
        label={_('Delete ping screenshots ({n})', { n: eft.pinShots.length })}
        confirmLabel={_('Permanently delete {n} screenshots?', { n: eft.pinShots.length })}
        onconfirm={async () => (deleted = await eft.deletePinShots())}
      />
      {#if deleted !== null}<span class="muted small">{_('Deleted')} {deleted}.</span>{/if}
    </div>
  </section>

  <section>
    <h2>{_('Raid overlay')}</h2>
    <p class="muted small">{_('One key shows the Raid Planner of the current raid in the top-left corner, the same key hides it. Works over the game in Borderless or Windowed mode, not in exclusive Fullscreen. Pick a key the game doesn\'t use: the game won\'t receive it.')}</p>
    <div class="folder">
      <button class="keybox" class:on={capturing} onclick={() => ((capturing = true), (keyErr = ''))} onkeydown={onKey} onblur={() => (capturing = false)}>
        {capturing ? _('Press a key…') : settings.s.overlayKey ? accelLabel(settings.s.overlayKey) : _('Not set')}
      </button>
      {#if settings.s.overlayKey}<button class="link" onclick={clearKey}>{_('Remove')}</button>{/if}
      <button onclick={() => toggleOverlay()} disabled={!inTauri}>{_('Show / hide now')}</button>
    </div>
    {#if keyErr}<p class="bad small">{_('Windows refused that key (another app may use it):')} {keyErr}</p>{/if}
  </section>
</div>

<style>
  .settings {
    max-width: 880px;
  }
  .langs {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .langs button.on {
    border-color: var(--accent);
    color: var(--accent);
  }
  .grow {
    flex: 1;
  }
  h1 {
    margin: 0 0 16px;
  }
  section {
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 14px 18px;
    margin-bottom: 14px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  h2 {
    margin: 0 0 4px;
    font-size: 1rem;
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .folder {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .lbl {
    width: 100px;
    color: var(--muted);
    font-size: 0.85rem;
  }
  code {
    flex: 1;
    background: var(--panel-2);
    padding: 4px 8px;
    border-radius: 4px;
    font-size: 0.8rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  code.none {
    color: var(--warn);
  }
  label {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .link {
    background: none;
    border: none;
    color: var(--accent);
    font-size: 0.8rem;
    padding: 0;
  }
  .pill {
    font-size: 0.7rem;
    font-weight: 400;
    padding: 1px 8px;
    border-radius: 10px;
    border: 1px solid var(--line);
    color: var(--muted);
  }
  .pill.ok {
    color: var(--good);
    border-color: #2f5a2f;
  }
  .pill.error {
    color: var(--bad);
    border-color: #6a2b2a;
  }
  .err {
    color: var(--bad);
  }
  .activity {
    list-style: none;
    margin: 4px 0;
    padding: 8px 10px;
    max-height: 220px;
    overflow-y: auto;
    background: var(--panel-2);
    border-radius: 4px;
    font-size: 0.85rem;
  }
  .activity li {
    padding: 2px 0;
  }
  .small {
    font-size: 0.8rem;
  }
  .bad {
    color: var(--bad);
  }
  .keybox {
    min-width: 140px;
    font-family: ui-monospace, monospace;
    letter-spacing: 0.05em;
  }
  .keybox.on {
    border-color: var(--accent);
    color: var(--accent);
  }
</style>
