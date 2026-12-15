<script lang="ts">
  // Weekly stats update: the player screenshots the in-game stats screen with
  // the game's own screenshot key; we read the numbers from the saved file,
  // let them fix anything OCR got wrong, then delete the screenshot.
  import { t as _ } from '../i18n/index.svelte';
  import { deleteImage, inTauri, listFiles, readImage, type FileEntry } from '../eft/native';
  import { eft } from '../stores/eft.svelte';
  import { parseScreenshotName } from '../eft/logParse';
  import { STAT_FIELDS, type PlayerStats } from './parse';
  import { stats } from './stats.svelte';

  let phase = $state<'wait' | 'reading' | 'review'>('wait');
  let err = $state('');
  let draft = $state<Record<string, string>>({});
  let avatar = $state<string | undefined>(undefined);
  let shot = $state<FileEntry | null>(null);
  const since = Date.now() - 5_000;
  const tried = new Set<string>();

  $effect(() => {
    if (phase !== 'wait' || !inTauri || !eft.screenshotsPath) return;
    const dir = eft.screenshotsPath;
    const t = setInterval(async () => {
      try {
        const files = [...(await listFiles(dir, 'png', since)), ...(await listFiles(dir, 'jpg', since))].filter((f) => f.modified_ms >= since);
        // Position pins (in raid) carry coordinates in the name; skip those.
        const f = files.filter((x) => !parseScreenshotName(x.name) && !tried.has(x.path)).sort((a, b) => b.modified_ms - a.modified_ms)[0];
        if (f && phase === 'wait') void read(f, dir);
      } catch (e) {
        err = e instanceof Error ? e.message : String(e);
      }
    }, 2000);
    return () => clearInterval(t);
  });

  async function read(f: FileEntry, dir: string) {
    phase = 'reading';
    shot = f;
    tried.add(f.path);
    try {
      // The game may still be writing it.
      await new Promise((r) => setTimeout(r, 1500));
      const bytes = await readImage(f.path, dir);
      const { ocrStats } = await import('./ocr');
      const s = await ocrStats(bytes);
      draft = Object.fromEntries(STAT_FIELDS.map((x) => [x.key, s[x.key] !== undefined ? String(s[x.key]) : '']));
      avatar = s.avatar ?? stats.mine?.avatar;
      void deleteImage(f.path, dir).catch(() => {});
      phase = 'review';
    } catch (e) {
      err = e instanceof Error ? e.message : String(e);
      phase = 'wait';
    }
  }

  function byHand() {
    draft = Object.fromEntries(STAT_FIELDS.map((x) => [x.key, stats.mine?.[x.key] !== undefined ? String(stats.mine[x.key]) : '']));
    avatar = stats.mine?.avatar;
    phase = 'review';
  }

  function save() {
    const s: PlayerStats = { at: Date.now(), avatar };
    for (const f of STAT_FIELDS) {
      const n = Number((draft[f.key] ?? '').replace(',', '.').replace(/[^\d.]/g, ''));
      if (draft[f.key]?.trim() && Number.isFinite(n)) s[f.key] = n;
    }
    if (s.kills !== undefined && s.kia) s.kd = Math.round((s.kills / s.kia) * 100) / 100;
    stats.save(s);
    stats.open = false;
  }
</script>

<div class="back" role="presentation"></div>
<div class="modal" role="dialog" aria-label={_('Weekly stats')}>
  <h2>{_('Weekly stats')}</h2>
  {#if phase === 'wait'}
    <ol>
      <li>{_('In the game, open Character → Overall (the stats screen).')}</li>
      <li>{_('Press the game\'s screenshot key (the one you set instead of Print Screen).')}</li>
      <li>{_('The app reads the numbers from that screenshot and deletes it.')}</li>
    </ol>
    {#if !inTauri}
      <p class="muted small">{_('Only available in the desktop app.')}</p>
    {:else if !eft.screenshotsPath}
      <p class="bad small">{_('Screenshots folder not found. Set it in Settings.')}</p>
    {:else}
      <p class="wait"><span class="spin"></span>{_('Waiting for the screenshot…')}</p>
    {/if}
    {#if err}<p class="bad small">{err}</p>{/if}
  {:else if phase === 'reading'}
    <p class="wait"><span class="spin"></span>{_('Reading the numbers…')}</p>
  {:else}
    <p class="muted small">{_('Check the numbers; fix anything that was misread.')}</p>
    <div class="review">
    {#if avatar}<img class="avatar" src={avatar} alt="" />{/if}
    <div class="fields">
      {#each STAT_FIELDS as f (f.key)}
        <label><span>{_(f.label)}</span><input bind:value={draft[f.key]} inputmode="decimal" /></label>
      {/each}
    </div>
    </div>
  {/if}
  <div class="row">
    {#if phase === 'review'}
      <button onclick={() => (phase = 'wait')}>{_('Take it again')}</button>
      <span class="grow"></span>
      <button class="primary" onclick={save}>{_('Save')}</button>
    {:else}
      <button onclick={() => stats.later()}>{_('Later')}</button>
      <button onclick={byHand}>{_('Type them in')}</button>
    {/if}
  </div>
  {#if shot && phase === 'review'}<p class="muted small">{_('Screenshot deleted.')}</p>{/if}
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
    width: min(480px, 92vw);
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
  ol {
    margin: 0 0 12px;
    padding-left: 20px;
    line-height: 1.6;
  }
  .wait {
    display: flex;
    align-items: center;
    gap: 10px;
    color: var(--accent);
  }
  .spin {
    width: 14px;
    height: 14px;
    border: 2px solid var(--accent);
    border-right-color: transparent;
    border-radius: 50%;
    animation: spin 0.9s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  .review {
    display: flex;
    gap: 14px;
    align-items: flex-start;
  }
  .avatar {
    width: 96px;
    border-radius: 6px;
    border: 1px solid var(--line);
    background: #000;
  }
  .fields {
    flex: 1;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px 14px;
  }
  .fields label {
    display: grid;
    gap: 2px;
    font-size: 0.82rem;
    color: var(--muted);
  }
  .row {
    display: flex;
    gap: 8px;
    margin-top: 14px;
    justify-content: flex-end;
  }
  .grow {
    flex: 1;
  }
  .bad {
    color: var(--bad);
  }
  .small {
    font-size: 0.82rem;
  }
</style>
