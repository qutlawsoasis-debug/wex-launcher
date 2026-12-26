<!--
  Home — flat monochrome bento workspace (zero gradients, zero glows).
  Uses 100% real data already loaded in builds, home, accounts, launch, and network stores.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { builds, type Build } from '../../shell/builds.svelte';
  import { accounts } from '../../shell/accounts.svelte';
  import { accountUi, openSignIn } from '../../shell/accountUi.svelte';
  import { router, buildRoute } from '../../shell/router.svelte';
  import { launch, readiness } from '../../shell/launch.svelte';
  import { network } from '../../design/network.svelte';
  import { createIdleInterval } from '../../design/idleManager';
  import { friendsIntent } from '../friends/friendsIntent.svelte';
  import { buildIntent } from '../build/build.svelte';
  import { friendsLive, type FriendItem } from '../../services/friendsLive';
  import { toasts } from '../../shell/toast.svelte';
  import { formatError } from '../../design/errors';
  import { call } from '../../shell/ipc';
  import { t, tn } from '../../i18n';
  import { home, type ServerPing } from './home.svelte';

  onMount(() => {
    void home.load(builds.list.map((b) => b.id));
    const stopFriends = home.watchFriends();
    const stopPing = createIdleInterval(() => void home.refreshPings(), 30_000);
    return () => {
      stopFriends();
      stopPing();
    };
  });

  const activeBuild = $derived(
    builds.list.find((b) => b.id === builds.selectedId) ?? builds.list[0] ?? null
  );
  const activeReady = $derived(activeBuild ? readiness(activeBuild) : null);
  const activeWorlds = $derived(activeBuild ? (home.recentWorlds[activeBuild.id] ?? []) : []);
  const worldCount = $derived(activeBuild ? (home.worlds[activeBuild.id] ?? 0) : 0);
  const ramGb = $derived(builds.ramMb ? Math.round((builds.ramMb / 1024) * 10) / 10 : null);
  const presetLabel = $derived.by(() => {
    const p = (builds.settings as { graphics_preset?: string } | null)?.graphics_preset;
    if (!p) return null;
    const map: Record<string, string> = { low: 'Низкая', medium: 'Средняя', high: 'Высокая', ultra: 'Ультра' };
    return map[p.toLowerCase()] ?? p;
  });

  const metaParts = $derived.by(() => {
    if (!activeBuild) return [] as string[];
    const parts: string[] = ['Fabric'];
    if (activeBuild.java !== null) parts.push(`Java ${activeBuild.java}`);
    if (activeBuild.installed && activeBuild.mods !== null) {
      parts.push(tn('shell.mods', activeBuild.mods));
    }
    if (activeBuild.installed && worldCount > 0) {
      parts.push(tn('home.worlds', worldCount));
    }
    return parts;
  });

  const canPlay = $derived.by(() => {
    if (launch.phase !== 'idle') return true;
    if (!builds.loaded) return false;
    if (!activeBuild) return true; // Retry
    if (!activeBuild.installed && !network.isOnline) return false;
    return true;
  });

  async function choose(b: Build) {
    if (launch.busy || b.id === builds.selectedId) return;
    try {
      await builds.select(b.id);
    } catch (e) {
      toasts.show(t('shell.select_failed'), formatError(e, 'settings').description);
    }
  }

  function primaryAction() {
    if (launch.phase === 'idle') {
      if (!activeBuild) {
        void builds.load();
        return;
      }
      void launch.start();
    } else if (launch.phase === 'launching') {
      void launch.cancel();
    } else {
      void launch.stop();
    }
  }

  async function openFolder(path?: string) {
    try {
      if (path) {
        await call('workshop_open_path', { path });
        return;
      }
      if (activeBuild?.installed) {
        await call('open_mods_dir', { version: activeBuild.id });
      } else {
        await call('open_data_dir');
      }
    } catch {
      try {
        await call('open_data_dir');
      } catch {}
    }
  }

  function openModsTab() {
    if (!activeBuild) return;
    buildIntent.tab = 'mods';
    router.go(buildRoute(activeBuild.id));
  }

  function openWorldsTab() {
    if (!activeBuild) return;
    buildIntent.tab = 'worlds';
    router.go(buildRoute(activeBuild.id));
  }

  function openGameSettings() {
    accountUi.settingsSection = 'game';
    router.go('options');
  }

  function openRooms() {
    friendsIntent.tab = 'rooms';
    router.go('friends');
  }

  function pingText(p: ServerPing | undefined): string {
    if (!p) return t('servers2.pinging');
    if (!p.ok) return t('home.server_no_answer');
    const parts: string[] = [];
    if (p.online !== undefined && p.max !== undefined) parts.push(t('servers2.players', { on: p.online, max: p.max }));
    else if (p.online !== undefined) parts.push(tn('home.players_now', p.online));
    if (p.ms !== undefined) parts.push(t('home.ping_ms', { ms: p.ms }));
    return parts.join(' · ');
  }

  function friendStatus(f: FriendItem): string {
    if (f.status === 'playing') return f.world_name ? t('home.friend_playing_in', { world: f.world_name }) : t('home.friend_playing');
    if (f.status === 'in_lobby') return t('home.friend_in_lobby');
    return t('home.friend_online');
  }

  function initials(name: string): string {
    return (name || '?').trim().slice(0, 2).toUpperCase();
  }

  function formatBytesShort(bytes?: number | null): string {
    if (!bytes || bytes <= 0) return '';
    const mb = bytes / (1024 * 1024);
    if (mb >= 1024) return `${(mb / 1024).toFixed(1)} ГБ`;
    if (mb >= 1) return `${mb.toFixed(0)} МБ`;
    return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
  }

  const friendCode = $derived(
    home.connection.state === 'signed_in' ? home.connection.friend_code : undefined
  );

  let retrying = $state(false);
  async function retryFriends() {
    retrying = true;
    try {
      await friendsLive.retry();
    } finally {
      retrying = false;
    }
  }

  async function joinFriend(f: FriendItem) {
    if (!f.lobby_code) return;
    try {
      await friendsLive.handleJoin(f.lobby_code);
    } catch (e) {
      const err = formatError(e, 'lobby');
      toasts.show(err.title, err.description);
    }
  }
</script>

<!-- TIER 1: LAUNCH DECK + 2x2 TELEMETRY -->
<div class="home-top">
  <section class="card launch-deck">
    <div class="deck-top">
      {#if builds.list.length > 0}
        <div class="ver-switch" role="tablist" aria-label={t('shell.builds')}>
          {#each builds.list as b (b.id)}
            <button
              type="button"
              role="tab"
              aria-selected={b.id === builds.selectedId}
              class:active={b.id === builds.selectedId}
              disabled={launch.busy}
              onclick={() => choose(b)}
            >
              <span class="mini-dot" class:ok={b.installed} aria-hidden="true"></span>
              <span>{b.id}</span>
            </button>
          {/each}
        </div>
      {/if}

      {#if activeReady}
        <span class="state-badge" class:warn={!activeReady.ok}>
          <span class="dot" class:warn={!activeReady.ok} aria-hidden="true"></span>
          <span>{activeBuild?.installed ? t('home.ready') : 'Не скачана'}</span>
        </span>
      {/if}
    </div>

    <div class="deck-title">
      <h1>{activeBuild ? t('shell.build_name', { ver: activeBuild.id }) : 'Wex'}</h1>
      {#if metaParts.length}
        <div class="hero-meta">
          {#each metaParts as part (part)}
            <span>{part}</span>
          {/each}
        </div>
      {/if}
    </div>

    {#if launch.phase !== 'idle'}
      <div class="launch-inline" role="status">
        <div class="li-row">
          <span class="li-stage">
            {#if launch.phase === 'running'}
              <span class="dot" aria-hidden="true"></span>
              {t('shell.build_name', { ver: launch.version ?? builds.selectedId })}
            {:else}
              {launch.stage || t('home.server_no_answer')}
            {/if}
          </span>
          {#if launch.phase === 'launching' && launch.percent !== null}
            <span class="mono">{Math.round(launch.percent)}%</span>
          {/if}
        </div>
        {#if launch.phase === 'launching'}
          <div class="li-track">
            <div
              class="li-fill"
              class:indeterminate={launch.percent === null}
              style={launch.percent !== null ? `width: ${Math.max(4, Math.min(100, launch.percent))}%` : undefined}
            ></div>
          </div>
        {/if}
      </div>
    {/if}

    <div class="deck-actions">
      <button
        type="button"
        class="btn-play"
        class:danger={launch.phase === 'running'}
        disabled={!canPlay}
        onclick={primaryAction}
      >
        {#if !activeBuild && builds.loaded}
          <span>{t('common.retry')}</span>
        {:else if launch.phase === 'idle'}
          <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 1v8l7-4z" /></svg>
          <span>{activeBuild && !activeBuild.installed ? 'Скачать и играть' : t('shell.play')}</span>
        {:else if launch.phase === 'launching'}
          <span>{t('shell.cancel')}</span>
        {:else}
          <span>{t('shell.stop')}</span>
        {/if}
      </button>

      {#if activeBuild}
        <button type="button" class="btn-ghost" onclick={() => router.go(buildRoute(activeBuild.id))}>
          {t('home.open_build')}
        </button>
        <button type="button" class="btn-ghost" onclick={() => openFolder()}>
          {t('settings.open_folder')}
        </button>
      {/if}
    </div>
  </section>

  <section class="stats-grid" aria-label={t('shell.builds')}>
    <button type="button" class="stat-tile" onclick={openModsTab}>
      <span class="stat-k">{t('shell.mods_label')}</span>
      <span class="stat-v">{activeBuild?.mods ?? '—'}</span>
      <span class="stat-s">{activeBuild?.installed ? 'Fabric' : '—'}</span>
    </button>

    <button type="button" class="stat-tile" onclick={openWorldsTab}>
      <span class="stat-k">{t('build.tab_worlds')}</span>
      <span class="stat-v">{worldCount}</span>
      <span class="stat-s">{activeWorlds[0]?.display_name ?? t('home.no_worlds')}</span>
    </button>

    <button type="button" class="stat-tile" onclick={openGameSettings}>
      <span class="stat-k">{t('settings.memory_title')}</span>
      <span class="stat-v">{ramGb !== null ? `${ramGb} ГБ` : '—'}</span>
      <span class="stat-s">{presetLabel ?? (activeBuild?.java ? `Java ${activeBuild.java}` : '—')}</span>
    </button>

    <button type="button" class="stat-tile" onclick={() => (accounts.list.length ? router.go('options') : openSignIn())}>
      <span class="stat-k">{t('acc.title')}</span>
      <span class="stat-v stat-text">{builds.playerName || t('acc.sign_in')}</span>
      <span class="stat-s">
        <span class="dot" class:off={!network.isOnline} aria-hidden="true"></span>
        <span>{network.isOnline ? t('shell.online') : t('shell.offline')}</span>
      </span>
    </button>
  </section>
</div>

<!-- TIER 2: 3-COLUMN WORKSPACE -->
<div class="home-grid">
  <!-- Column 1: Recent Worlds -->
  <section class="card panel-card">
    <div class="section-h">
      <h2>{t('build.tab_worlds')}</h2>
      <button type="button" onclick={openWorldsTab}>{t('common.open')} →</button>
    </div>

    <div class="rows">
      {#if activeWorlds.length}
        {#each activeWorlds.slice(0, 4) as w (w.folder_path)}
          <div class="hrow">
            <div class="hrow-left">
              <span class="sq" aria-hidden="true">{initials(w.display_name)}</span>
              <div class="hrow-text">
                <b>{w.display_name}</b>
                <span class="subline">
                  <span class="ellipsis">
                    {w.game_mode || 'Survival'}{w.size_bytes ? ` · ${formatBytesShort(w.size_bytes)}` : ''}
                  </span>
                </span>
              </div>
            </div>
            <button type="button" class="btn-sm" onclick={() => openFolder(w.folder_path)}>
              {t('common.open')}
            </button>
          </div>
        {/each}
      {:else}
        <p class="empty-line">{t('home.no_worlds')}</p>
      {/if}
    </div>
  </section>

  <!-- Column 2: Servers, LAN & Rooms -->
  <section class="card panel-card">
    <div class="section-h">
      <h2>{t('home.together')}</h2>
      <button type="button" onclick={() => router.go('servers')}>
        {home.serverCount > 0 ? t('home.all_servers', { n: home.serverCount }) : t('servers2.add')} →
      </button>
    </div>

    <div class="rows">
      {#each home.servers as s (s.address)}
        {@const p = home.pings[s.address]}
        <div class="hrow">
          <div class="hrow-left">
            <span class="sq" aria-hidden="true">{initials(s.name)}</span>
            <div class="hrow-text">
              <b>{s.name}</b>
              <span class="subline">
                {#if p?.ok}<span class="dot" aria-hidden="true"></span>{/if}
                <span class="ellipsis">{pingText(p)}</span>
              </span>
            </div>
          </div>
          <button type="button" class="btn-sm" disabled={launch.busy} onclick={() => launch.start(s.address)}>
            {t('home.join')}
          </button>
        </div>
      {/each}

      {#each home.lan as w (w.address + ':' + w.port)}
        <div class="hrow">
          <div class="hrow-left">
            <span class="sq" aria-hidden="true">LN</span>
            <div class="hrow-text">
              <b>{w.motd || t('home.lan_world')}</b>
              <span class="subline">
                <span class="dot" aria-hidden="true"></span>
                <span class="ellipsis">{t('home.lan_nearby')}</span>
              </span>
            </div>
          </div>
          <button type="button" class="btn-sm" disabled={launch.busy} onclick={() => launch.start(`${w.address}:${w.port}`)}>
            {t('home.join')}
          </button>
        </div>
      {/each}

      <div class="hrow">
        <div class="hrow-left">
          <span class="sq" aria-hidden="true">+</span>
          <div class="hrow-text">
            <b>{t('home.rooms')}</b>
            <span class="subline"><span class="ellipsis">P2P · {activeBuild?.id ?? '1.21.1'}</span></span>
          </div>
        </div>
        <button type="button" class="btn-sm" onclick={openRooms}>{t('common.open')}</button>
      </div>
    </div>
  </section>

  <!-- Column 3: Friends Online -->
  <section class="card panel-card">
    <div class="section-h">
      <h2>
        {t('home.friends_online')}
        {#if friendCode}
          <span class="code-chip mono">#{friendCode}</span>
        {/if}
      </h2>
      <button type="button" onclick={() => router.go('friends')}>{t('home.all_friends')} →</button>
    </div>

    <div class="rows">
      {#if !network.isOnline}
        <p class="empty-line">{t('shell.offline')}</p>
      {:else if home.connection.state === 'signed_out'}
        <div class="notice-line">
          <p class="empty-line">{t('acc.sign_in_d')}</p>
          <button type="button" class="btn-sm" onclick={openSignIn}>{t('acc.sign_in')}</button>
        </div>
      {:else if home.connection.state === 'unreachable' || home.connection.state === 'unusable'}
        <div class="notice-line" role="status">
          <p class="empty-line">{t('friends2.reason_other', { server: '' }).replace('  ', ' ')}</p>
          <button type="button" class="btn-sm" disabled={retrying} onclick={retryFriends}>
            {retrying ? t('friends2.retrying') : t('friends2.retry')}
          </button>
        </div>
      {:else if home.friendsOnline.length}
        {#each home.friendsOnline as f (f.id)}
          <div class="hrow">
            <div class="hrow-left">
              <span class="sq" aria-hidden="true">{initials(f.nick)}</span>
              <div class="hrow-text">
                <b>{f.nick}</b>
                <span class="subline">
                  {#if f.status === 'playing'}<span class="dot" aria-hidden="true"></span>{/if}
                  <span class="ellipsis">{friendStatus(f)}{#if f.game_version} · {f.game_version}{/if}</span>
                </span>
              </div>
            </div>
            {#if f.lobby_code}
              <button type="button" class="btn-sm" onclick={() => joinFriend(f)}>{t('home.join')}</button>
            {/if}
          </div>
        {/each}
      {:else if home.friendsKnown}
        <p class="empty-line">{t('home.friends_none_online')}</p>
      {:else}
        <p class="empty-line">{t('friends2.none_yet_home')}</p>
      {/if}
    </div>
  </section>
</div>

<!-- TIER 3: RELEASE NOTES -->
{#if home.news.length}
  <section class="card news-panel">
    <div class="section-h">
      <h2>{t('home.news')}</h2>
    </div>
    <div class="news-grid">
      {#each home.news.slice(0, 2) as n (n.version)}
        <article class="news-item">
          <div class="news-head">
            <span class="ver-tag mono">{n.version}</span>
            <time>{n.date}</time>
          </div>
          <b>{n.title}</b>
          {#if n.bullets.length}
            <ul>
              {#each n.bullets.slice(0, 3) as b}
                <li>{b}</li>
              {/each}
            </ul>
          {:else if n.text}
            <p>{n.text}</p>
          {/if}
        </article>
      {/each}
    </div>
  </section>
{/if}

<style>
  .card {
    background: var(--card);
    border: 1px solid var(--edge);
    border-radius: var(--r-l);
  }

  /* TIER 1 */
  .home-top {
    display: grid;
    grid-template-columns: minmax(0, 1.45fr) minmax(300px, 1fr);
    gap: 16px;
  }

  .launch-deck {
    padding: 22px 24px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 18px;
  }

  .deck-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }

  .ver-switch {
    display: inline-flex;
    padding: 3px;
    border: 1px solid var(--edge);
    border-radius: var(--r-s);
    background: var(--base);
  }

  .ver-switch button {
    height: 26px;
    padding: 0 11px;
    border: 0;
    border-radius: var(--r-xs);
    background: transparent;
    color: var(--label-2);
    font: inherit;
    font-size: var(--t-foot);
    font-weight: 500;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    transition: background-color var(--dur-micro), color var(--dur-micro);
  }
  .ver-switch button:hover:not(.active):not(:disabled) {
    color: var(--label);
  }
  .ver-switch button.active {
    background: var(--label);
    color: var(--base);
  }
  .ver-switch button:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .mini-dot {
    width: 6px;
    height: 6px;
    border-radius: 99px;
    background: var(--orange);
  }
  .mini-dot.ok {
    background: var(--green);
  }
  .ver-switch button.active .mini-dot.ok {
    background: var(--green);
  }

  .state-badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 26px;
    padding: 0 10px;
    border: 1px solid var(--edge);
    border-radius: 99px;
    background: var(--base);
    font-size: var(--t-foot);
    font-weight: 500;
    color: var(--label-2);
    white-space: nowrap;
  }

  h1 {
    margin: 0;
    font-size: var(--t-hero);
    font-weight: 700;
    letter-spacing: -0.03em;
    line-height: 1.08;
    color: var(--label);
  }

  .hero-meta {
    margin-top: 8px;
    font-size: var(--t-sub);
    color: var(--label-2);
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 18px;
    overflow-x: clip;
  }
  .hero-meta > span {
    position: relative;
    white-space: nowrap;
  }
  .hero-meta > span::before {
    content: '·';
    position: absolute;
    left: -11px;
    color: var(--label-3);
    pointer-events: none;
  }

  .dot {
    width: 6px;
    height: 6px;
    border-radius: 99px;
    background: var(--green);
    flex: none;
    display: inline-block;
  }
  .dot.warn {
    background: var(--orange);
  }
  .dot.off {
    background: var(--label-3);
  }

  .launch-inline {
    padding: 12px 14px;
    border: 1px solid var(--edge);
    border-radius: var(--r-s);
    background: var(--base);
  }
  .li-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    font-size: var(--t-foot);
    color: var(--label);
  }
  .li-stage {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    font-weight: 500;
  }
  .li-track {
    margin-top: 8px;
    height: 3px;
    border-radius: 99px;
    background: var(--fill);
    overflow: hidden;
  }
  .li-fill {
    height: 100%;
    border-radius: 99px;
    background: var(--label);
    transition: width 200ms linear;
  }
  .li-fill.indeterminate {
    width: 35%;
    animation: slide-ind 1.1s var(--ease) infinite;
  }
  @keyframes slide-ind {
    0% { transform: translateX(-100%); }
    100% { transform: translateX(320%); }
  }

  .deck-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }

  .btn-play {
    height: var(--control-h-big);
    padding: 0 22px;
    border: 0;
    border-radius: var(--r-s);
    background: var(--label);
    color: var(--base);
    font: inherit;
    font-size: var(--t-body);
    font-weight: 600;
    letter-spacing: -0.01em;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    cursor: pointer;
    white-space: nowrap;
    transition: opacity var(--dur-micro), transform var(--dur-micro) var(--ease);
  }
  .btn-play:hover:not(:disabled) {
    opacity: 0.88;
  }
  .btn-play:active:not(:disabled) {
    transform: scale(var(--press-scale));
  }
  .btn-play.danger {
    background: var(--red);
    color: #fff;
  }
  .btn-play:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .btn-play svg {
    width: 10px;
    height: 10px;
    fill: currentColor;
  }

  .btn-ghost {
    height: var(--control-h-big);
    padding: 0 16px;
    border: 1px solid var(--edge);
    border-radius: var(--r-s);
    background: transparent;
    color: var(--label-2);
    font: inherit;
    font-size: var(--t-sub);
    font-weight: 500;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    white-space: nowrap;
    transition: color var(--dur-micro), border-color var(--dur-micro), background-color var(--dur-micro), transform var(--dur-micro) var(--ease);
  }
  .btn-ghost:hover {
    color: var(--label);
    border-color: var(--edge-hi);
    background: var(--card-hover);
  }
  .btn-ghost:active {
    transform: scale(var(--press-scale));
  }

  /* 2x2 Stats Grid */
  .stats-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }

  .stat-tile {
    padding: 16px 18px;
    border: 1px solid var(--edge);
    border-radius: var(--r-l);
    background: var(--card);
    text-align: left;
    font: inherit;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 6px;
    min-width: 0;
    cursor: pointer;
    transition: border-color var(--dur-micro), background-color var(--dur-micro), transform var(--dur-micro) var(--ease);
  }
  .stat-tile:hover {
    border-color: var(--edge-hi);
    background: var(--card-hover);
  }
  .stat-tile:active {
    transform: scale(var(--press-scale));
  }
  .stat-k {
    font-size: var(--t-cap);
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--label-3);
  }
  .stat-v {
    font-size: 24px;
    font-weight: 700;
    letter-spacing: -0.025em;
    line-height: 1.15;
    color: var(--label);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .stat-v.stat-text {
    font-size: 18px;
  }
  .stat-s {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: var(--t-foot);
    color: var(--label-2);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* TIER 2: 3-COLUMN WORKSPACE */
  .home-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 1.1fr) minmax(0, 1fr);
    gap: 16px;
    align-items: stretch;
  }

  .panel-card {
    padding: 18px 20px;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .section-h {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--edge);
    margin-bottom: 2px;
  }
  .section-h h2 {
    margin: 0;
    font-size: var(--t-cap);
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--label-3);
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }
  .code-chip {
    text-transform: none;
    letter-spacing: 0;
    padding: 1px 6px;
    border: 1px solid var(--edge);
    border-radius: var(--r-xs);
    background: var(--base);
    color: var(--label-2);
  }
  .section-h button {
    border: 0;
    background: transparent;
    color: var(--label-2);
    font: inherit;
    font-size: var(--t-foot);
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
    transition: color var(--dur-micro);
  }
  .section-h button:hover {
    color: var(--label);
  }

  .rows {
    display: flex;
    flex-direction: column;
    flex: 1;
  }

  .hrow {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 58px;
    padding: 10px 0;
    border-bottom: 1px solid var(--edge);
  }
  .hrow:last-child {
    border-bottom: 0;
  }

  .hrow-left {
    display: flex;
    align-items: center;
    gap: 11px;
    min-width: 0;
    flex: 1;
  }
  .sq {
    width: 32px;
    height: 32px;
    border-radius: var(--r-s);
    border: 1px solid var(--edge);
    background: var(--base);
    color: var(--label-2);
    font-size: var(--t-cap);
    font-weight: 700;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
  }
  .hrow-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1;
  }
  .hrow-text b {
    font-size: var(--t-sub);
    font-weight: 500;
    line-height: 1.3;
    color: var(--label);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .subline {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: var(--t-foot);
    line-height: 1.3;
    color: var(--label-3);
    min-width: 0;
  }
  .ellipsis {
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .btn-sm {
    height: 30px;
    padding: 0 12px;
    border: 1px solid var(--edge);
    border-radius: var(--r-xs);
    background: transparent;
    color: var(--label-2);
    font: inherit;
    font-size: var(--t-foot);
    font-weight: 500;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    flex: none;
    white-space: nowrap;
    transition: color var(--dur-micro), border-color var(--dur-micro), background-color var(--dur-micro), transform var(--dur-micro) var(--ease);
  }
  .btn-sm:hover:not(:disabled) {
    color: var(--label);
    border-color: var(--edge-hi);
    background: var(--card-hover);
  }
  .btn-sm:active:not(:disabled) {
    transform: scale(var(--press-scale));
  }
  .btn-sm:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .empty-line {
    padding: 14px 0;
    font-size: var(--t-sub);
    color: var(--label-3);
  }
  .notice-line {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 0;
  }
  .notice-line .empty-line {
    padding: 0;
  }

  /* TIER 3: RELEASE NOTES */
  .news-panel {
    padding: 18px 20px;
  }
  .news-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 24px;
    padding-top: 14px;
  }
  .news-item {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }
  .news-head {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .ver-tag {
    padding: 2px 7px;
    border: 1px solid var(--edge);
    border-radius: var(--r-xs);
    background: var(--base);
    color: var(--label-2);
  }
  .news-head time {
    font-size: var(--t-foot);
    color: var(--label-3);
  }
  .news-item b {
    font-size: var(--t-body);
    font-weight: 600;
    color: var(--label);
  }
  .news-item ul {
    margin: 0;
    padding-left: 16px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: var(--t-sub);
    color: var(--label-2);
  }
  .news-item p {
    font-size: var(--t-sub);
    color: var(--label-2);
  }

  .mono {
    font-family: var(--font-mono);
    font-size: var(--t-foot);
    color: var(--label-2);
  }

  @media (max-width: 1120px) {
    .home-top {
      grid-template-columns: 1fr;
    }
    .home-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (max-width: 780px) {
    .home-grid,
    .news-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
