<!--
  TopNav — single-row monochrome top navigation bar (Vercel / Linear inspired).
  Replaces both Sidebar and TopLine: no sidebar, no bottom bar, maximum breathing room.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { router, buildRoute, buildIdOf, SECTIONS, type Route } from './router.svelte';
  import { builds } from './builds.svelte';
  import { accounts } from './accounts.svelte';
  import { openSignIn } from './accountUi.svelte';
  import AccountMenu from './AccountMenu.svelte';
  import { friendsLive } from '../services/friendsLive';
  import { call } from './ipc';
  import { t } from '../i18n';

  interface Props {
    online: boolean;
  }

  let { online }: Props = $props();

  const LABEL = {
    home: 'shell.nav_home',
    servers: 'shell.nav_servers',
    friends: 'shell.nav_friends',
    wardrobe: 'shell.nav_wardrobe',
    options: 'shell.nav_options',
  } as const;

  let maximized = $state(false);
  let menuOpen = $state(false);
  let meBtn = $state<HTMLButtonElement | null>(null);
  const signedOut = $derived(accounts.loaded && !accounts.list.length);
  const currentBuild = $derived(buildIdOf(router.route));

  let friendsOnline = $state(friendsLive.friends.filter((f) => f.status !== 'offline').length);
  onMount(() =>
    friendsLive.onData((d) => (friendsOnline = (d.friends ?? []).filter((f) => f.status !== 'offline').length))
  );

  function open(e: MouseEvent, route: Route) {
    e.preventDefault();
    router.go(route);
  }

  function onMe() {
    if (signedOut) openSignIn();
    else menuOpen = !menuOpen;
  }

  function initial(name: string): string {
    return (name?.trim()[0] || '?').toUpperCase();
  }

  async function minimize() {
    try {
      await call('shell_minimize_window');
    } catch {}
  }

  async function toggleMaximize() {
    try {
      maximized = await call<boolean>('shell_toggle_maximize_window');
    } catch {}
  }

  async function close() {
    try {
      await call('shell_close_window');
    } catch {}
  }
</script>

<header class="topnav" data-tauri-drag-region>
  <div class="left">
    <a
      href="#home"
      class="brand"
      onclick={(e) => open(e, 'home')}
      aria-label="Wex"
    >
      <span class="brand-box" aria-hidden="true">W</span>
      <span class="brand-name">Wex</span>
    </a>

    <nav class="links" aria-label={t('shell.nav_label')}>
      {#each SECTIONS as id (id)}
        {#if id === 'options'}
          <a
            href="#{buildRoute(builds.selectedId)}"
            class:active={currentBuild !== null}
            onclick={(e) => open(e, buildRoute(builds.selectedId))}
          >
            Сборка
          </a>
        {/if}
        <a
          href="#{id}"
          class:active={router.route === id}
          aria-current={router.route === id ? 'page' : undefined}
          onclick={(e) => open(e, id)}
        >
          <span>{t(LABEL[id])}</span>
          {#if id === 'friends' && friendsOnline > 0}
            <span class="badge" aria-label={t('shell.friends_online_count', { n: friendsOnline })}>{friendsOnline}</span>
          {/if}
        </a>
      {/each}
    </nav>
  </div>

  <div class="right">
    <button
      type="button"
      class="icon-btn"
      title={t('shell.search')}
      aria-label={t('shell.search')}
      onclick={() => window.dispatchEvent(new CustomEvent('wex-open-command'))}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.5" /><path d="M10.5 10.5L14 14" /></svg>
    </button>

    <div class="me-wrap">
      <AccountMenu bind:open={menuOpen} anchor={meBtn} />
      <button
        type="button"
        class="profile-btn"
        bind:this={meBtn}
        aria-haspopup={signedOut ? 'dialog' : 'menu'}
        aria-expanded={signedOut ? undefined : menuOpen}
        onclick={onMe}
      >
        <span class="avatar" aria-hidden="true">{signedOut ? '?' : initial(builds.playerName)}</span>
        <span class="pname">{signedOut ? t('acc.sign_in') : builds.playerName}</span>
        {#if !signedOut}
          <span class="sdot" class:off={!online} aria-hidden="true"></span>
        {/if}
      </button>
    </div>

    <div class="winctl" role="group" aria-label={t('shell.window')}>
      <button type="button" aria-label={t('app.minimize_window')} title={t('app.minimize_window')} onclick={minimize}>
        <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6h8" /></svg>
      </button>
      <button
        type="button"
        aria-label={maximized ? t('app.restore_window') : t('app.maximize_window')}
        title={maximized ? t('app.restore_window') : t('app.maximize_window')}
        onclick={toggleMaximize}
      >
        {#if maximized}
          <svg viewBox="0 0 12 12" aria-hidden="true"><rect x="2.5" y="4" width="5.5" height="5.5" /><path d="M4.5 4V2.5H9.5V7.5H8" /></svg>
        {:else}
          <svg viewBox="0 0 12 12" aria-hidden="true"><rect x="2.5" y="2.5" width="7" height="7" /></svg>
        {/if}
      </button>
      <button type="button" class="close" aria-label={t('app.close_window')} title={t('app.close_window')} onclick={close}>
        <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6" /></svg>
      </button>
    </div>
  </div>
</header>

<style>
  .topnav {
    height: 52px;
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 0 20px 0 24px;
    background: var(--base);
    border-bottom: 1px solid var(--edge);
    z-index: 20;
  }

  .left {
    display: flex;
    align-items: center;
    gap: 24px;
    min-width: 0;
  }

  .brand {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    text-decoration: none;
    color: var(--label);
    flex: none;
  }

  .brand-box {
    width: 22px;
    height: 22px;
    border-radius: 6px;
    background: var(--label);
    color: var(--base);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 12px;
    font-weight: 800;
    letter-spacing: -0.05em;
    line-height: 1;
  }

  .brand-name {
    font-size: 14px;
    font-weight: 700;
    letter-spacing: -0.025em;
  }

  .links {
    display: flex;
    align-items: center;
    gap: 2px;
    min-width: 0;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .links::-webkit-scrollbar {
    display: none;
  }

  .links a {
    height: 30px;
    padding: 0 10px;
    border-radius: 6px;
    text-decoration: none;
    font-size: 13px;
    font-weight: 500;
    color: var(--label-2);
    display: inline-flex;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
    transition: color var(--dur-micro), background-color var(--dur-micro);
  }
  .links a:hover {
    color: var(--label);
    background: var(--card);
  }
  .links a.active {
    color: var(--label);
    background: var(--card-hover);
  }

  .badge {
    font-size: 11px;
    font-weight: 600;
    line-height: 1;
    padding: 2px 6px;
    border-radius: 99px;
    background: var(--fill);
    color: var(--label-2);
  }

  .right {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: none;
  }

  .icon-btn {
    width: 30px;
    height: 30px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--label-3);
    display: grid;
    place-items: center;
    cursor: pointer;
    transition: color var(--dur-micro), background-color var(--dur-micro);
  }
  .icon-btn:hover {
    color: var(--label);
    background: var(--card-hover);
  }
  .icon-btn svg {
    width: 15px;
    height: 15px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
  }

  .me-wrap {
    position: relative;
  }

  .profile-btn {
    height: 30px;
    padding: 0 10px 0 5px;
    border: 1px solid var(--edge);
    border-radius: 99px;
    background: var(--card);
    color: var(--label);
    font: inherit;
    font-size: 12.5px;
    font-weight: 500;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    cursor: pointer;
    max-width: 160px;
    transition: border-color var(--dur-micro), background-color var(--dur-micro);
  }
  .profile-btn:hover {
    border-color: var(--edge-hi);
    background: var(--card-hover);
  }
  .avatar {
    width: 20px;
    height: 20px;
    border-radius: 99px;
    background: var(--fill);
    color: var(--label);
    font-size: 10px;
    font-weight: 700;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
  }
  .pname {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .sdot {
    width: 6px;
    height: 6px;
    border-radius: 99px;
    background: var(--green);
    flex: none;
  }
  .sdot.off {
    background: var(--label-3);
  }

  .winctl {
    display: flex;
    align-items: center;
    gap: 2px;
    margin-left: 6px;
    padding-left: 10px;
    border-left: 1px solid var(--edge);
  }
  .winctl button {
    width: 28px;
    height: 28px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--label-3);
    display: grid;
    place-items: center;
    cursor: pointer;
    transition: color var(--dur-micro), background-color var(--dur-micro);
  }
  .winctl button:hover {
    background: var(--card-hover);
    color: var(--label);
  }
  .winctl button.close:hover {
    background: var(--red);
    color: #fff;
  }
  .winctl svg {
    width: 10px;
    height: 10px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
  }

  /* AccountMenu opens downward from top-right instead of upward from bottom-left */
  .me-wrap :global(.menu) {
    top: calc(100% + 8px);
    bottom: auto;
    left: auto;
    right: 0;
  }
</style>
