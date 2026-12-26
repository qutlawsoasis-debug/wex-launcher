<!--
  Home — pure monochrome open layout (Vercel / Linear inspired).
  Hero with version switcher + single Play CTA, inline launch progress when active,
  two open hairline columns (Servers & LAN / Friends online), and a minimal changelog strip.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { builds, type Build } from '../../shell/builds.svelte';
  import { router, buildRoute } from '../../shell/router.svelte';
  import { launch, readiness } from '../../shell/launch.svelte';
  import { createIdleInterval } from '../../design/idleManager';
  import { friendsIntent } from '../friends/friendsIntent.svelte';
  import { friendsLive, type FriendItem } from '../../services/friendsLive';
  import { describeConnection } from '../friends/friendsState';
  import { toasts } from '../../shell/toast.svelte';
  import { formatError } from '../../design/errors';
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

  function summary(b: Build): string {
    const parts: string[] = [];
    if (b.mods !== null) parts.push(tn('shell.mods', b.mods));
    parts.push('Fabric');
    if (b.java !== null) parts.push(`Java ${b.java}`);
    const w = home.worlds[b.id];
    if (w !== undefined) parts.push(w > 0 ? tn('home.worlds', w) : t('home.no_worlds'));
    return parts.join(' · ');
  }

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
      void launch.start();
    } else if (launch.phase === 'launching') {
      void launch.cancel();
    } else {
      void launch.stop();
    }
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

  function openRooms() {
    friendsIntent.tab = 'rooms';
    router.go('friends');
  }

  function friendStatus(f: FriendItem): string {
    if (f.status === 'playing') return f.world_name ? t('home.friend_playing_in', { world: f.world_name }) : t('home.friend_playing');
    if (f.status === 'in_lobby') return t('home.friend_in_lobby');
    return t('home.friend_online');
  }

  function initials(name: string): string {
    const clean = (name || '?').trim();
    return clean.slice(0, 2).toUpperCase();
  }

  const friendsNotice = $derived(describeConnection(home.connection));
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

<!-- HERO -->
<section class="hero">
  <div class="hero-left">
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
            {b.id}
          </button>
        {/each}
      </div>
    {/if}

    <h1>{activeBuild ? t('shell.build_name', { ver: activeBuild.id }) : 'Wex'}</h1>

    {#if activeBuild}
      <div class="hero-meta">
        {#if activeReady}
          <span class="ready-pill">
            <span class="dot" class:warn={!activeReady.ok} aria-hidden="true"></span>
            {activeReady.text}
          </span>
          <span class="sep" aria-hidden="true"></span>
        {/if}
        <span>{summary(activeBuild)}</span>
      </div>
    {/if}
  </div>

  <div class="hero-actions">
    {#if activeBuild}
      <button
        type="button"
        class="btn-ghost"
        onclick={() => router.go(buildRoute(activeBuild.id))}
      >
        {t('home.open_build')}
      </button>
    {/if}
    <button
      type="button"
      class="btn-play"
      class:danger={launch.phase === 'running'}
      disabled={launch.phase === 'idle' && !builds.loaded}
      onclick={primaryAction}
    >
      {#if launch.phase === 'idle'}
        <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 1v8l7-4z" /></svg>
        <span>{t('shell.play')}</span>
      {:else if launch.phase === 'launching'}
        <span>{t('shell.cancel')}</span>
      {:else}
        <span>{t('shell.stop')}</span>
      {/if}
    </button>
  </div>
</section>

<!-- INLINE LAUNCH / RUNNING STRIP -->
{#if launch.phase !== 'idle'}
  <div class="launch-strip" role="status">
    <div class="ls-info">
      <div class="ls-top">
        <b>
          {#if launch.phase === 'running'}
            <span class="dot" aria-hidden="true"></span>
            Minecraft {launch.version ?? builds.selectedId} запущен
          {:else}
            {launch.stage || 'Запуск…'}
          {/if}
        </b>
        {#if launch.phase === 'launching' && launch.percent !== null}
          <span class="mono">{Math.round(launch.percent)}%</span>
        {/if}
      </div>
      {#if launch.phase === 'launching'}
        <div class="ls-track">
          <div
            class="ls-fill"
            class:indeterminate={launch.percent === null}
            style={launch.percent !== null ? `width: ${Math.max(4, Math.min(100, launch.percent))}%` : undefined}
          ></div>
        </div>
      {/if}
    </div>
    <button type="button" class="btn-sm" onclick={primaryAction}>
      {launch.phase === 'launching' ? t('shell.cancel') : t('shell.stop')}
    </button>
  </div>
{/if}

<!-- OPEN TWO-COLUMN HAIRLINE GRID -->
<div class="home-grid">
  <section>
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
              <span>{#if p?.ok}<span class="dot" aria-hidden="true"></span>{/if}{pingText(p)}</span>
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
              <span><span class="dot" aria-hidden="true"></span>{t('home.lan_nearby')}</span>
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
            <span>Подключение по коду без проброса портов</span>
          </div>
        </div>
        <button type="button" class="btn-sm" onclick={openRooms}>Открыть</button>
      </div>
    </div>
  </section>

  <section>
    <div class="section-h">
      <h2>{t('home.friends_online')}</h2>
      <button type="button" onclick={() => router.go('friends')}>{t('home.all_friends')} →</button>
    </div>

    <div class="rows">
      {#if home.friendsOnline.length}
        {#each home.friendsOnline as f (f.id)}
          <div class="hrow">
            <div class="hrow-left">
              <span class="sq" aria-hidden="true">{initials(f.nick)}</span>
              <div class="hrow-text">
                <b>{f.nick}</b>
                <span>
                  {#if f.status === 'playing'}<span class="dot" aria-hidden="true"></span>{/if}
                  {friendStatus(f)}{#if f.game_version} · {f.game_version}{/if}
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
      {:else if friendsNotice}
        <div class="notice-line" role="status" aria-busy={friendsNotice.busy}>
          <p class="empty-line"><b>{friendsNotice.title}</b> {friendsNotice.text}</p>
          {#if friendsNotice.retry}
            <button type="button" class="btn-sm" disabled={retrying} onclick={retryFriends}>
              {retrying ? t('friends2.retrying') : t('friends2.retry')}
            </button>
          {/if}
        </div>
      {:else}
        <p class="empty-line">{t('friends2.none_yet_home')}</p>
      {/if}
    </div>
  </section>
</div>

<!-- CHANGELOG STRIP -->
{#if home.news.length}
  {@const latest = home.news[0]}
  <div class="changelog-strip">
    <div class="cl-left">
      <span class="ver-tag">{latest.version}</span>
      <span>{latest.title}</span>
    </div>
    <span class="cl-date">{latest.date}</span>
  </div>
{/if}

<style>
  .hero {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 32px;
    padding-bottom: 32px;
    border-bottom: 1px solid var(--edge);
  }

  .hero-left {
    min-width: 0;
  }

  .ver-switch {
    display: inline-flex;
    padding: 3px;
    border: 1px solid var(--edge);
    border-radius: 8px;
    background: var(--card);
    margin-bottom: 16px;
  }

  .ver-switch button {
    height: 26px;
    padding: 0 11px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--label-2);
    font: inherit;
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    transition: background-color var(--dur-micro), color var(--dur-micro);
  }

  .ver-switch button:hover:not(.active):not(:disabled) {
    color: var(--label);
  }

  .ver-switch button.active {
    background: var(--label);
    color: var(--base);
    font-weight: 600;
  }

  .ver-switch button:disabled {
    opacity: 0.5;
    cursor: default;
  }

  h1 {
    margin: 0;
    font-size: var(--t-hero);
    font-weight: 700;
    letter-spacing: -0.04em;
    line-height: 1.04;
    color: var(--label);
  }

  .hero-meta {
    margin-top: 10px;
    font-size: 13.5px;
    color: var(--label-2);
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 9px;
  }

  .ready-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--label);
    font-weight: 500;
  }

  .sep {
    width: 3px;
    height: 3px;
    border-radius: 99px;
    background: var(--label-3);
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

  .hero-actions {
    display: flex;
    align-items: center;
    gap: 10px;
    flex: none;
  }

  .btn-play {
    height: 42px;
    padding: 0 24px;
    border: 0;
    border-radius: 8px;
    background: var(--label);
    color: var(--base);
    font: inherit;
    font-size: 14px;
    font-weight: 600;
    letter-spacing: -0.01em;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    cursor: pointer;
    white-space: nowrap;
    transition: opacity var(--dur-micro), transform var(--dur-micro) var(--ease);
  }
  .btn-play:hover:not(:disabled) {
    opacity: 0.88;
  }
  .btn-play:active:not(:disabled) {
    transform: scale(0.98);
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
    height: 42px;
    padding: 0 15px;
    border: 1px solid var(--edge);
    border-radius: 8px;
    background: transparent;
    color: var(--label-2);
    font: inherit;
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
    transition: color var(--dur-micro), border-color var(--dur-micro), background-color var(--dur-micro);
  }
  .btn-ghost:hover {
    color: var(--label);
    border-color: var(--edge-hi);
    background: var(--card);
  }

  /* Inline launch strip */
  .launch-strip {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 18px;
    padding: 14px 16px;
    border: 1px solid var(--edge);
    border-radius: 9px;
    background: var(--card);
  }
  .ls-info {
    flex: 1;
    min-width: 0;
  }
  .ls-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    font-size: 12.5px;
  }
  .ls-top b {
    font-weight: 600;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    color: var(--label);
  }
  .ls-track {
    margin-top: 8px;
    height: 3px;
    border-radius: 99px;
    background: var(--fill);
    overflow: hidden;
  }
  .ls-fill {
    height: 100%;
    border-radius: 99px;
    background: var(--label);
    transition: width 200ms linear;
  }
  .ls-fill.indeterminate {
    width: 35%;
    animation: slide-ind 1.1s var(--ease) infinite;
  }
  @keyframes slide-ind {
    0% { transform: translateX(-100%); }
    100% { transform: translateX(320%); }
  }

  /* Open 2-column grid */
  .home-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
    gap: 40px;
  }

  .section-h {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-bottom: 11px;
    border-bottom: 1px solid var(--edge);
    margin-bottom: 2px;
  }
  .section-h h2 {
    margin: 0;
    font-size: 11.5px;
    font-weight: 600;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: var(--label-3);
  }
  .section-h button {
    border: 0;
    background: transparent;
    color: var(--label-2);
    font: inherit;
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    transition: color var(--dur-micro);
  }
  .section-h button:hover {
    color: var(--label);
  }

  .hrow {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    padding: 12px 4px;
    border-bottom: 1px solid var(--edge);
    transition: background-color var(--dur-micro);
  }
  .hrow:last-child {
    border-bottom: 0;
  }
  .hrow:hover {
    background: var(--fill-3);
  }

  .hrow-left {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }
  .sq {
    width: 32px;
    height: 32px;
    border-radius: 7px;
    border: 1px solid var(--edge);
    background: var(--card);
    color: var(--label-2);
    font-size: 11px;
    font-weight: 700;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
  }
  .hrow-text {
    min-width: 0;
  }
  .hrow-text b {
    display: block;
    font-size: 13.5px;
    font-weight: 500;
    color: var(--label);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .hrow-text span {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--label-3);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .btn-sm {
    height: 29px;
    padding: 0 11px;
    border: 1px solid var(--edge);
    border-radius: 6px;
    background: transparent;
    color: var(--label-2);
    font: inherit;
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    flex: none;
    white-space: nowrap;
    transition: color var(--dur-micro), border-color var(--dur-micro), background-color var(--dur-micro);
  }
  .btn-sm:hover:not(:disabled) {
    color: var(--label);
    border-color: var(--edge-hi);
    background: var(--card-hover);
  }
  .btn-sm:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .empty-line {
    padding: 16px 4px;
    font-size: 13px;
    color: var(--label-3);
  }
  .empty-line b {
    color: var(--label-2);
  }
  .notice-line {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .changelog-strip {
    margin-top: 12px;
    padding-top: 18px;
    border-top: 1px solid var(--edge);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }
  .cl-left {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  .ver-tag {
    font-family: var(--font-mono);
    font-size: 11px;
    color: var(--label-2);
    border: 1px solid var(--edge);
    background: var(--card);
    padding: 2px 7px;
    border-radius: 5px;
    flex: none;
  }
  .cl-left span:last-child {
    font-size: 13px;
    color: var(--label-2);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .cl-date {
    font-size: 12px;
    color: var(--label-3);
    flex: none;
  }

  .mono {
    font-family: var(--font-mono);
    font-size: 11.5px;
    color: var(--label-2);
  }

  @media (max-width: 820px) {
    .hero {
      flex-direction: column;
      align-items: flex-start;
      gap: 20px;
    }
    .home-grid {
      grid-template-columns: 1fr;
      gap: 28px;
    }
  }
</style>
