<script lang="ts">
  import Lineup from '../lib/components/Lineup.svelte';
  import { t as _ } from '../lib/i18n/index.svelte';
  // Squad: create or join by code, colours, members, shared cart switch, leader tools.
  import ConfirmButton from '../lib/components/ConfirmButton.svelte';
  import { app } from '../lib/stores/app.svelte';
  import { squad } from '../lib/stores/squad.svelte';
  import { SLOT_COLORS, slotColor } from '../lib/squad/colors';
  import { SquadError } from '../lib/squad/api';

  let player = $state(app.progress.name);
  let squadName = $state('');
  let code = $state('');
  let busy = $state(false);
  let err = $state('');
  let setupNeeded = $state(false);
  let copied = $state(false);
  let editing = $state<'me' | 'squad' | null>(null);
  let editText = $state('');

  async function run(fn: () => Promise<unknown>) {
    busy = true;
    err = '';
    try {
      await fn();
    } catch (e) {
      err = e instanceof Error ? e.message : String(e);
      setupNeeded = e instanceof SquadError && e.code === 'setup';
    } finally {
      busy = false;
    }
  }
  const create = () => run(() => squad.create(squadName, player));
  const join = () => run(() => squad.join(code, player));

  function copyCode() {
    if (!squad.session) return;
    void navigator.clipboard?.writeText(squad.session.code);
    copied = true;
    setTimeout(() => (copied = false), 1500);
  }
  function startEdit(what: 'me' | 'squad') {
    editing = what;
    editText = what === 'me' ? (squad.me?.name ?? '') : (squad.session?.name ?? '');
  }
  function saveEdit() {
    const what = editing;
    editing = null;
    if (!editText.trim()) return;
    void run(() => (what === 'me' ? squad.rename(editText) : squad.setSquadName(editText)));
  }

  const slots = $derived(SLOT_COLORS.map((c, i) => ({ ...c, slot: i, member: squad.members.find((m) => m.slot === i) })));
  const online = (iso: string, _t: number) => Date.now() - Date.parse(iso) < 60_000;
  function ago(iso: string, _t: number) {
    const s = (Date.now() - Date.parse(iso)) / 1000;
    if (s < 60) return 'online';
    if (s < 3600) return `${Math.round(s / 60)} min ago`;
    if (s < 86400) return `${Math.round(s / 3600)} h ago`;
    return `${Math.round(s / 86400)} d ago`;
  }
  const questTotal = $derived(app.data?.tasks.length ?? 0);
  // Re-render "last seen" now and then.
  let tick = $state(0);
  $effect(() => {
    const t = setInterval(() => tick++, 20_000);
    return () => clearInterval(t);
  });
</script>

<div class="scroll-page squad art" class:wide={!!squad.session} style="--art: url(/maps/woods.jpg)">
  {#if !squad.session}
    <h1>{_('Squad')}</h1>
    <div class="cards">
      <form class="card" onsubmit={(e) => (e.preventDefault(), create())}>
        <h2>{_('Create a squad')}</h2>
        <label>{_('Squad name')} <input bind:value={squadName} maxlength="32" placeholder={_('Squad')} /></label>
        <label>{_('Your name')} <input bind:value={player} maxlength="32" required /></label>
        <button class="primary" disabled={busy || !player.trim()}>{_('Create')}</button>
      </form>
      <form class="card" onsubmit={(e) => (e.preventDefault(), join())}>
        <h2>{_('Join a squad')}</h2>
        <label>{_('Squad code')} <input class="code" bind:value={code} maxlength="6" placeholder={_('ABC123')} required /></label>
        <label>{_('Your name')} <input bind:value={player} maxlength="32" required /></label>
        <button class="primary" disabled={busy || code.trim().length !== 6 || !player.trim()}>{_('Join')}</button>
      </form>
    </div>
    {#if err}<p class="err">{err}</p>{/if}
    {#if squad.error && !err}<p class="err">{squad.error}</p>{/if}
    {#if setupNeeded}
      <p class="muted">{_('One-time setup: open the Supabase dashboard → SQL Editor, paste')} <code>supabase/squad.sql</code> {_('from the repo and press Run.')}</p>
    {/if}
  {:else}
    {@const s = squad.session}
    <div class="top">
      <div>
        <div class="eyebrow">{_('Squad ·')} {app.mode === 'pve' ? 'PVE' : 'PVP'}</div>
        {#if editing === 'squad'}
          <form onsubmit={(e) => (e.preventDefault(), saveEdit())}><input class="title-in" bind:value={editText} maxlength="32" onblur={saveEdit} /></form>
        {:else}
          <h1>
            {s.name}
            {#if squad.isAdmin}<button class="link" onclick={() => startEdit('squad')}>{_('Rename')}</button>{/if}
          </h1>
        {/if}
      </div>
      <div class="codebox">
        <span class="eyebrow">{_('Join code')}</span>
        <button class="code big" onclick={copyCode} title={_('Copy')}>{s.code}</button>
        <span class="muted small">{copied ? _('Copied') : ''}</span>
        {#if squad.isAdmin}
          <ConfirmButton label={_('New code')} confirmLabel={_('Old code stops working. Sure?')} onconfirm={() => run(() => squad.newCode())} />
        {/if}
      </div>
      <span class="pill {squad.status}">{squad.status === 'ok' ? _('Synced') : squad.status === 'syncing' ? _('Syncing…') : squad.status === 'error' ? _('Offline') : ''}</span>
    </div>

    <Lineup {slots} />

    <div class="members">
      {#each slots as sl (sl.slot)}
        {@const m = sl.member}
        {@const mine = m?.id === s.memberId}
        <div class="member" class:empty={!m} class:mine style="--c:{sl.hex}">
          <span class="swatch"></span>
          {#if m}
            <div class="who">
              {#if mine && editing === 'me'}
                <form onsubmit={(e) => (e.preventDefault(), saveEdit())}><input bind:value={editText} maxlength="32" onblur={saveEdit} /></form>
              {:else}
                <strong>{m.name}</strong>
                {#if mine}<button class="link" onclick={() => startEdit('me')}>{_('Rename')}</button>{/if}
                {#if m.slot === 0}<span class="tag">{_('Leader')}</span>{/if}
              {/if}
              <span class="muted small">
                {#if m.data}{_('Lvl')} {m.data.level}{m.data.prestige ? ` · Prestige ${m.data.prestige}` : ''} · {m.data.completed.length}/{questTotal} {_('quests ·')} {m.data.tracked.length} {_('tracked')}{:else}{_('no')} {app.mode === 'pve' ? 'PVE' : 'PVP'} {_('data yet')}{/if}
              </span>
            </div>
            <span class="seen" class:on={online(m.lastSeen, tick)}>{ago(m.lastSeen, tick)}</span>
            {#if squad.isAdmin && !mine}
              <ConfirmButton label={_('Kick')} confirmLabel={_('Kick {name}?', { name: m.name })} onconfirm={() => run(() => squad.kick(m.id))} />
            {/if}
          {:else}
            <span class="muted">{_('Open ·')} {sl.name}</span>
            {#if !squad.isAdmin}<button class="link" disabled={busy} onclick={() => run(() => squad.setSlot(sl.slot))}>{_('Take this colour')}</button>{/if}
          {/if}
        </div>
      {/each}
    </div>

    <div class="row">
      <span class="spacer"></span>
      <ConfirmButton label={_('Leave squad')} confirmLabel={_('Leave {name}?', { name: s.name })} onconfirm={() => run(() => squad.leave())} />
    </div>
    {#if err || squad.error}<p class="err">{err || squad.error}</p>{/if}
    <p class="muted small">{_('Your colour:')} <span style="color:{slotColor(s.slot)}">■</span> {SLOT_COLORS[s.slot]?.name}</p>
  {/if}
</div>

<style>
  .squad {
    max-width: 880px;
  }
  .squad.wide {
    max-width: none;
  }
  .squad.wide h1 {
    font-size: clamp(2.4rem, 3vw, 3.6rem);
    margin-bottom: 8px;
  }
  h1 {
    margin: 0 0 14px;
    letter-spacing: 0.06em;
  }
  .eyebrow {
    font-size: 0.7rem;
    letter-spacing: 0.25em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .cards {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
  }
  .card {
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 16px 18px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .card h2 {
    margin: 0 0 4px;
    font-size: 1.05rem;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 0.8rem;
    color: var(--muted);
  }
  .code {
    font-family: ui-monospace, monospace;
    letter-spacing: 0.2em;
    text-transform: uppercase;
  }
  .primary {
    align-self: flex-start;
    background: var(--accent);
    color: #111;
    border-color: var(--accent);
  }
  .err {
    color: var(--bad);
  }
  .top {
    display: flex;
    align-items: flex-end;
    gap: 24px;
    margin-bottom: 18px;
  }
  .top > div:first-child {
    flex: 1;
  }
  .codebox {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .code.big {
    font-size: 1.4rem;
    padding: 4px 14px;
    background: var(--panel-2);
  }
  .title-in {
    font-size: 1.5rem;
  }
  .pill {
    font-size: 0.75rem;
    padding: 2px 8px;
    border-radius: 10px;
    border: 1px solid var(--line);
  }
  .pill.ok {
    color: var(--good);
    border-color: #2f5a2f;
  }
  .pill.error {
    color: var(--bad);
    border-color: #6a2b2a;
  }
  /* Compact roster under the line-up: one short line per slot. */
  /* One row under each card, exactly as wide as the card (same sizing as Lineup.svelte). */
  .members {
    container-type: inline-size;
    display: grid;
    grid-template-columns: repeat(5, auto);
    justify-content: space-between;
    column-gap: 12px;
    --h: clamp(380px, calc(100vh - 270px), 880px);
  }
  .member {
    width: min(calc(var(--h) * 0.56), calc((100cqw - 48px) / 5));
    min-width: 0;
    flex-wrap: wrap;
    display: flex;
    align-items: center;
    gap: 4px 8px;
    padding: 5px 8px;
    font-size: 0.88rem;
    background: var(--panel);
    border: 1px solid var(--line);
    border-left: 4px solid var(--c);
    border-radius: 6px;
  }
  .member.empty {
    opacity: 0.6;
    background: transparent;
    border-style: dashed;
    border-left-style: solid;
  }
  .member.mine {
    background: var(--panel-2);
  }
  .swatch {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--c);
    flex: none;
  }
  .who {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 10px;
  }
  .who .small {
    flex-basis: 100%;
    font-size: 0.75rem;
  }
  .member.empty .muted {
    flex: 1;
  }
  .seen {
    font-size: 0.78rem;
    color: var(--muted);
  }
  .seen.on {
    color: var(--good);
  }
  .link {
    background: none;
    border: none;
    padding: 0;
    color: var(--accent);
    font-size: 0.8rem;
    cursor: pointer;
  }
  .row {
    display: flex;
    align-items: center;
    margin: 16px 0 6px;
  }
  .spacer {
    flex: 1;
  }
  .small {
    font-size: 0.8rem;
  }
</style>
