<!--
  Servers (reference: V.servers). The server list from core (list_servers) with
  live players and ping (ping_server_details), «Зайти» starts the selected build
  connected to the server. Add, rename and remove go through add_server /
  edit_server / remove_server.
  HIG › Lists and tables; Buttons (blue on the first server — the main action);
  Text fields (name and address); Alerts (remove asks twice).
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { builds } from '../../shell/builds.svelte';
  import { launch } from '../../shell/launch.svelte';
  import { call } from '../../shell/ipc';
  import { toasts } from '../../shell/toast.svelte';
  import { formatError } from '../../design/errors';
  import { createIdleInterval } from '../../design/idleManager';
  import { t, tn } from '../../i18n';
  import Monogram from '../../shell/Monogram.svelte';

  interface Server {
    id?: string;
    name: string;
    address: string;
  }
  interface Ping {
    ok: boolean;
    motd?: string;
    online?: number;
    max?: number;
    ms?: number;
  }

  let list = $state<Server[] | null>(null);
  let pings = $state<Record<string, Ping>>({});
  let editing = $state<Server | 'new' | null>(null);
  let name = $state('');
  let address = $state('');
  let saving = $state(false);
  let removeArmed = $state(false);

  const version = $derived(builds.selectedId);

  async function load() {
    try {
      list = await call<Server[]>('list_servers', { version });
    } catch {
      list = [];
    }
    void pingAll();
  }

  async function pingAll() {
    const servers = list ?? [];
    await Promise.all(
      servers.map(async (s) => {
        try {
          const p = await call<{ success: boolean; latency_ms?: number | null; online?: number | null; max_players?: number | null; motd?: string | null }>('ping_server_details', {
            address: s.address,
            timeoutMs: null,
          });
          pings = { ...pings, [s.address]: p.success ? { ok: true, online: p.online ?? undefined, max: p.max_players ?? undefined, ms: p.latency_ms ?? undefined, motd: cleanMotd(p.motd) } : { ok: false } };
        } catch {
          pings = { ...pings, [s.address]: { ok: false } };
        }
      })
    );
  }

  onMount(() => {
    void load();
    return createIdleInterval(() => void pingAll(), 30_000);
  });

  /** Server description without Minecraft colour codes, on one line (reference: «Выживание и PvP, mc.auramc.net»). */
  function cleanMotd(m?: string | null): string | undefined {
    const text = (m ?? '').replace(/§./g, '').replace(/\s+/g, ' ').trim();
    return text || undefined;
  }

  function meter(p: Ping | undefined): string {
    if (!p) return t('servers2.pinging');
    if (!p.ok) return t('home.server_no_answer');
    const parts: string[] = [];
    if (p.online !== undefined && p.max !== undefined) parts.push(t('servers2.players', { on: p.online, max: p.max }));
    else if (p.online !== undefined) parts.push(tn('home.players_now', p.online));
    if (p.ms !== undefined) parts.push(t('home.ping_ms', { ms: p.ms }));
    return parts.join(', ');
  }

  function edit(s: Server | 'new') {
    editing = s;
    removeArmed = false;
    name = s === 'new' ? '' : s.name;
    address = s === 'new' ? '' : s.address;
  }

  const valid = $derived(name.trim().length > 0 && /^[A-Za-z0-9.-]+(:\d{1,5})?$/.test(address.trim()));

  async function save() {
    if (!valid || !editing) return;
    saving = true;
    try {
      if (editing === 'new') {
        await call('add_server', { version, name: name.trim(), address: address.trim() });
        toasts.show(t('servers2.added'));
      } else {
        await call('edit_server', { version, oldAddress: editing.address, name: name.trim(), newAddress: address.trim() });
        toasts.show(t('servers2.saved'));
      }
      editing = null;
      await load();
    } catch (e) {
      toasts.show(t('servers2.save_failed'), formatError(e, 'general').description);
    } finally {
      saving = false;
    }
  }

  async function remove() {
    if (!editing || editing === 'new') return;
    if (!removeArmed) {
      removeArmed = true;
      return;
    }
    try {
      await call('remove_server', { version, address: editing.address });
      toasts.show(t('servers2.removed'));
      editing = null;
      await load();
    } catch (e) {
      toasts.show(t('servers2.save_failed'), formatError(e, 'general').description);
    }
  }
</script>

<div class="book-col srv-left">
  <span class="book-eyebrow">Глава II</span>
  <div>
    <h1>{t('shell.nav_servers')}</h1>
    <p class="book-sub">{t('servers2.subtitle', { ver: version })}</p>
  </div>

  {#if !editing}
    <div class="srv-cta">
      <button type="button" class="btn blue big" onclick={() => edit('new')}>{t('servers2.add')}</button>
    </div>
  {:else}
    <hr class="book-rule" />
    <form class="editor" onsubmit={(e) => { e.preventDefault(); void save(); }}>
      <b class="ed-title">{editing === 'new' ? t('servers2.add') : t('servers2.edit_title')}</b>
      <div class="edit-grid">
        <label>
          <span>{t('servers2.name')}</span>
          <input class="field" bind:value={name} maxlength="64" autocomplete="off" />
        </label>
        <label>
          <span>{t('servers2.address')}</span>
          <input class="field" bind:value={address} placeholder={t('servers2.address_placeholder')} autocomplete="off" spellcheck="false" aria-invalid={address.length > 0 && !valid} />
        </label>
      </div>
      <div class="row">
        <button type="submit" class="btn blue" disabled={!valid || saving}>{editing === 'new' ? t('servers2.add_btn') : t('servers2.save_btn')}</button>
        <button type="button" class="btn" onclick={() => (editing = null)}>{t('servers2.cancel')}</button>
        {#if editing !== 'new'}
          <span class="grow"></span>
          <button type="button" class="btn danger" onclick={remove}>{removeArmed ? t('build.press_again') : t('servers2.remove')}</button>
        {/if}
      </div>
    </form>
  {/if}
</div>

<div class="book-col srv-right">
  <h2 class="srv-sec-title">{t('shell.nav_servers')}</h2>
  <div class="list">
    {#if list === null}
      <p class="empty" aria-busy="true">{t('build.loading')}</p>
    {:else if list.length}
      {#each list as s, i (s.address)}
        {@const p = pings[s.address]}
        <div class="lrow lrow-srv">
          <Monogram name={s.name} shape="square" tone={((i + 3) % 5) + 1} />
          <div>
            <b>{s.name}</b>
            <span>{[pings[s.address]?.motd, s.address].filter(Boolean).join(', ')}</span>
          </div>
          <div class="acts">
            <button type="button" class="mini" aria-label={t('servers2.edit_label', { name: s.name })} onclick={() => edit(s)}>{t('servers2.edit')}</button>
            <button type="button" class="btn" class:blue={i === 0} disabled={launch.busy} onclick={() => launch.start(s.address)}>{t('home.join')}</button>
          </div>
          <div class="meter">
            <span>{meter(p)}</span>
            {#if p?.ok && p.online !== undefined && p.max}
              <i style:--w={Math.min(1, p.online / p.max).toFixed(3)}></i>
            {/if}
          </div>
        </div>
      {/each}
    {:else}
      <div class="srv-empty">
        <span class="empty-ic" aria-hidden="true">
          <svg viewBox="0 0 16 16" shape-rendering="crispEdges"><path d="M2 2h12v5H2V2zm2 2v1h2V4H4zm4 0v1h4V4H8zM2 9h12v5H2V9zm2 2v1h2v-1H4zm4 0v1h4v-1H8z" fill="currentColor" /></svg>
        </span>
        <div>
          <b>{t('servers2.empty')}</b>
          <span>{t('servers2.empty_hint')}</span>
        </div>
      </div>
    {/if}
  </div>
</div>

<style>
  .srv-left {
    gap: 12px;
  }
  .srv-cta {
    display: flex;
    align-items: flex-start;
  }
  .srv-sec-title {
    margin: 0;
    font-size: 13px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: #6c4d2c;
    padding-bottom: 6px;
    border-bottom: 1px solid rgba(74, 48, 24, 0.22);
  }
  .srv-empty {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 14px 0 4px;
  }
  .empty-ic {
    width: 38px;
    height: 38px;
    border-radius: 4px;
    background: rgba(108, 72, 34, 0.10);
    border: 1px solid rgba(74, 48, 24, 0.24);
    color: #7c4d14;
    display: grid;
    place-items: center;
    flex: none;
  }
  .empty-ic svg {
    width: 18px;
    height: 18px;
    fill: currentColor;
  }
  .srv-empty b {
    display: block;
    font-size: 13.5px;
    font-weight: 700;
    color: #24160b;
  }
  .srv-empty span {
    font-size: 12px;
    color: #5c422a;
  }
  .edit-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 10px;
  }
  .ed-title {
    font-size: 13px;
    font-weight: 700;
    color: #24160b;
  }
  .lrow-srv {
    grid-template-columns: 34px minmax(0, 1fr) auto;
    gap: 5px 10px;
  }
  .lrow-srv .meter {
    grid-column: 2 / 4;
    font-size: 11px;
    gap: 4px;
  }
  .meter {
    display: grid;
    gap: 5px;
    font-size: 11px;
    color: #5c422a;
    min-width: 0;
  }
  .meter span {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .meter i {
    display: block;
    height: 4px;
    border-radius: 2px;
    background: rgba(74, 48, 24, 0.16);
    overflow: hidden;
  }
  .meter i::after {
    content: '';
    display: block;
    height: 100%;
    background: #3c7a26;
    transform: scaleX(var(--w));
    transform-origin: left;
  }
  .acts {
    display: flex;
    gap: 6px;
    align-items: center;
  }
  .editor {
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .editor label {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 11.5px;
    font-weight: 600;
    color: #5c422a;
  }
  .editor .row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .grow {
    flex: 1;
  }
</style>
