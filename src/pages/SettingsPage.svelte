<script lang="ts">
  // Settings: game folders (auto-found, with overrides) and what the app reads from them.
  import ConfirmButton from '../lib/components/ConfirmButton.svelte';
  import { inTauri, pickFolder } from '../lib/eft/native';
  import { eft } from '../lib/stores/eft.svelte';
  import { settings, type Settings } from '../lib/stores/settings.svelte';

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
  <h1>Settings</h1>

  <section>
    <h2>Game folders</h2>
    {#if !inTauri}<p class="muted">Only available in the desktop app.</p>{/if}
    <div class="folder">
      <span class="lbl">Logs</span>
      <code class:none={!eft.logsPath}>{eft.logsPath || 'Not found'}</code>
      {#if !settings.s.logsPath && eft.detected?.logs}<span class="tag good">auto</span>{/if}
      <button onclick={() => pick('logsPath', 'Escape from Tarkov Logs folder')} disabled={!inTauri}>Change…</button>
      {#if settings.s.logsPath}<button class="link" onclick={() => reset('logsPath')}>Use auto</button>{/if}
    </div>
    <div class="folder">
      <span class="lbl">Screenshots</span>
      <code class:none={!eft.screenshotsPath || !eft.shotsExist}>{eft.screenshotsPath || 'Not found'}</code>
      {#if !eft.shotsExist}<span class="tag warn" title="The game creates it with your first in-game screenshot">not created yet</span>{:else if !settings.s.screenshotsPath && eft.detected?.screenshots}<span class="tag good">auto</span>{/if}
      <button onclick={() => pick('screenshotsPath', 'Escape from Tarkov Screenshots folder')} disabled={!inTauri}>Change…</button>
      {#if settings.s.screenshotsPath}<button class="link" onclick={() => reset('screenshotsPath')}>Use auto</button>{/if}
    </div>
  </section>

  <section>
    <h2>Quest tracking from logs <span class="pill {eft.status}">{STATUS[eft.status]}</span></h2>
    <label><input type="checkbox" checked={settings.s.logReader} onchange={() => toggle('logReader', true)} /> Read the game's logs</label>
    <label><input type="checkbox" checked={settings.s.completePrereqs} onchange={() => toggle('completePrereqs')} /> Finishing a quest also ticks the quests it needed</label>
    <label><input type="checkbox" checked={settings.s.trackStarted} onchange={() => toggle('trackStarted')} /> Track quests when started in game</label>
    <label><input type="checkbox" checked={settings.s.autoMode} onchange={() => toggle('autoMode')} /> Switch PVE / PVP with the game</label>
    {#if eft.error}<p class="err">{eft.error}</p>{/if}
    {#each Object.entries(eft.resetAt) as [m, ts] (m)}
      <p class="muted small">{m === 'pve' ? 'PVE' : 'PVP'}: wipe/prestige found {ts.slice(0, 16)}; older logs ignored.</p>
    {/each}
    {#if eft.lastRead}<p class="muted small">Last read {when(eft.lastRead)}{eft.currentMap ? ` · in raid: ${eft.currentMap}` : ''}</p>{/if}
    {#if eft.activity.length}
      <ul class="activity">
        {#each eft.activity as a (a.at + a.text)}<li><span class="muted">{when(a.at)}</span> {a.text}</li>{/each}
      </ul>
    {/if}
    <ConfirmButton label="Read all logs again" confirmLabel="Re-read every log from the start?" onconfirm={() => eft.resetReader()} />
  </section>

  <section>
    <h2>Position pins <span class="pill {eft.shotStatus}">{STATUS[eft.shotStatus]}</span></h2>
    <label><input type="checkbox" checked={settings.s.screenshotPins} onchange={() => toggle('screenshotPins', true)} /> Screenshot in raid = "you are here" pin on the maps, shared with the squad</label>
    <label><input type="checkbox" checked={settings.s.deletePinShots} onchange={() => toggle('deletePinShots')} /> Delete ping screenshots after use</label>
    <div class="folder">
      <ConfirmButton
        label="Delete ping screenshots ({eft.pinShots.length})"
        confirmLabel="Permanently delete {eft.pinShots.length} screenshots?"
        onconfirm={async () => (deleted = await eft.deletePinShots())}
      />
      {#if deleted !== null}<span class="muted small">Deleted {deleted}.</span>{/if}
    </div>
  </section>
</div>

<style>
  .settings {
    max-width: 880px;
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
</style>
