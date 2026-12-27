<!--
  Wex window (reference: LauncherWindow). Sidebar on the left, the top line and
  the page in the middle, the launch bar at the bottom. Frameless window: the
  top line is the drag region.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { theme } from './lib/design/theme.svelte';
  import { motionState } from './lib/motion';
  import { network } from './lib/design/network.svelte';
  import { formatError } from './lib/design/errors';
  import { t } from './lib/i18n';
  import type { CrashDiagnosisDto, DeepLinkActionDto } from './lib/ipc/generated/models';
  import type { DeepLinkAction } from './lib/components/DeepLinkConfirmationModal.svelte';
  import { initIdleManager, setGameRunning } from './lib/design/idleManager';
  import { friendsLive, lobbyInviteTitle, parseWexJoinUri } from './lib/services/friendsLive';
  import UpdateCard from './lib/components/UpdateCard.svelte';

  import TopNav from './lib/shell/TopNav.svelte';
  import Dock from './lib/shell/Dock.svelte';
  import WorldScene from './lib/shell/WorldScene.svelte';
  import ToastHost from './lib/shell/ToastHost.svelte';
  import CommandPalette from './lib/shell/CommandPalette.svelte';
  import { palette } from './lib/shell/commands.svelte';
  import { handleHotkey } from './lib/shell/hotkeys';
  import HomePage from './lib/pages/home/HomePage.svelte';
  import { initScrollIndicators } from './lib/design/scrollIndicators';
  import BuildPage from './lib/pages/build/BuildPage.svelte';
  import SettingsPage from './lib/pages/settings/SettingsPage.svelte';
  import WardrobePage from './lib/pages/wardrobe/WardrobePage.svelte';
  import ServersPage from './lib/pages/servers/ServersPage.svelte';
  import FriendsPage from './lib/pages/friends/FriendsPage.svelte';
  import { rooms } from './lib/pages/friends/rooms.svelte';
  import { friendsIntent } from './lib/pages/friends/friendsIntent.svelte';
  import { applyLook } from './lib/shell/look';
  import { router, buildIdOf, isRoute, buildRoute, type Route } from './lib/shell/router.svelte';
  import { registerSpatialPanel } from './lib/shell/spatial';
  import SpatialBoardPreview from './lib/shell/SpatialBoardPreview.svelte';
  import { builds } from './lib/shell/builds.svelte';
  import { accounts } from './lib/shell/accounts.svelte';
  import { accountUi, openSignIn } from './lib/shell/accountUi.svelte';
  import AccountSheet from './lib/components/AccountSheet.svelte';
  import { launch } from './lib/shell/launch.svelte';
  import { toasts } from './lib/shell/toast.svelte';
  import { call, on, inTauri } from './lib/shell/ipc';
  import { stagger } from './lib/shell/stagger';

  type ToastKind = 'info' | 'success' | 'warning' | 'error';
  /** Bridge for sheets that report (type, title, message). */
  const notify = (_type: ToastKind, title: string, message?: string) => toasts.show(title, message);

  let SplashScreen = $state<any>(null);

  let isStartingUp = $state(false);
  let showOnboarding = $state(false);
  let crashSheetOpen = $state(false);
  let crashDiagnosis = $state<CrashDiagnosisDto | null>(null);
  let deepLinkModalOpen = $state(false);
  let pendingDeepLink = $state<DeepLinkAction | DeepLinkActionDto | null>(null);
  let mainEl: HTMLElement | undefined = $state();

  /** Mount action wiring a world-space menu anchor directly to WorldScene's 3D projection. */
  function spatialPanel(node: HTMLElement, key: string) {
    const apply = (tf: string, opacity: number, zIndex: number, visible: boolean, interactive: boolean) => {
      node.style.transform = tf;
      node.style.opacity = opacity.toFixed(3);
      node.style.zIndex = String(zIndex);
      node.style.visibility = visible ? 'visible' : 'hidden';
      node.style.pointerEvents = interactive && visible ? 'auto' : 'none';
    };
    let unregister = registerSpatialPanel(key, apply);
    return {
      update(nextKey: string) {
        unregister();
        unregister = registerSpatialPanel(nextKey, apply);
      },
      destroy() {
        unregister();
      },
    };
  }

  let CrashSheet = $state<any>(null);
  let OnboardingModal = $state<any>(null);
  let DeepLinkConfirmationModal = $state<any>(null);

  const isRunning = $derived(launch.phase === 'running');
  const routeBuild = $derived(buildIdOf(router.route));

  $effect(() => {
    if (isStartingUp && !SplashScreen) import('./lib/screens/SplashScreen.svelte').then((m) => (SplashScreen = m.default));
    if (crashSheetOpen && !CrashSheet) import('./lib/components/CrashSheet.svelte').then((m) => (CrashSheet = m.default));
    if (showOnboarding && !OnboardingModal) import('./lib/components/OnboardingModal.svelte').then((m) => (OnboardingModal = m.default));
    if (deepLinkModalOpen && !DeepLinkConfirmationModal)
      import('./lib/components/DeepLinkConfirmationModal.svelte').then((m) => (DeepLinkConfirmationModal = m.default));
  });

  $effect(() => {
    setGameRunning(isRunning);
    motionState.setGameRunning(isRunning);
  });

  // Each page starts at the top.
  $effect(() => {
    void router.version;
    if (mainEl) mainEl.scrollTop = 0;
  });


  $effect(() => {
    friendsLive.setSessionContext({ playerName: builds.playerName, gameVersion: launch.version ?? builds.selectedId, lobby: rooms.active });
    friendsLive.setGameRunning(isRunning);
  });

  /** Map the crash sheet's section names to routes. */
  function openLegacyTab(tab: string) {
    const map: Record<string, Route> = {
      play: 'home',
      settings: 'options',
      servers: 'servers',
      friends: 'friends',
      wardrobe: 'wardrobe',
    };
    if (tab === 'lobby') return openRooms();
    if (tab === 'mods' || tab === 'workshop') {
      router.go(buildRoute(builds.selectedId));
    } else if (map[tab]) {
      router.go(map[tab]);
    }
  }

  function parseClientDeepLink(uri: string): DeepLinkAction {
    try {
      const url = new URL(uri.replace(/^wex:\/\//, 'https://wex/'));
      const path = url.pathname.replace(/^\//, '');
      const code = url.searchParams.get('code') || '';
      const address = url.searchParams.get('address') || '';
      if (path.includes('join') || path.includes('lobby') || code) {
        return {
          kind: 'join',
          title: t('deeplink.title_lobby', { code: code ? '#' + code : '' }),
          subtitle: t('deeplink.subtitle_lobby'),
          target: code ? `#${code}` : t('deeplink.target_lobby_default'),
          raw_uri: uri,
          confirm_text: t('deeplink.action_join'),
        };
      }
      if (path.includes('server') || address) {
        return {
          kind: 'server',
          title: t('deeplink.title_server'),
          subtitle: t('deeplink.subtitle_server'),
          target: address || t('deeplink.target_server_default'),
          raw_uri: uri,
          confirm_text: t('deeplink.action_connect'),
        };
      }
    } catch {}
    return {
      kind: 'custom',
      title: t('deeplink.title_generic'),
      subtitle: t('deeplink.subtitle_generic'),
      target: uri,
      raw_uri: uri,
      confirm_text: t('deeplink.action_proceed'),
    };
  }

  async function handleRawDeepLink(uri: string) {
    try {
      if (inTauri()) {
        const parsed = await call<DeepLinkActionDto | null>('parse_deep_link_uri', { uri });
        if (parsed) {
          pendingDeepLink = parsed;
          deepLinkModalOpen = true;
          return;
        }
      }
    } catch {}
    pendingDeepLink = parseClientDeepLink(uri);
    deepLinkModalOpen = true;
  }

  async function handleConfirmDeepLink(action: DeepLinkAction | DeepLinkActionDto) {
    deepLinkModalOpen = false;
    try {
      await call('clear_pending_deep_link');
    } catch {}
    if (action.kind === 'join') {
      try {
        await friendsLive.handleJoin(action.target);
      } catch (error) {
        const f = formatError(error, 'lobby');
        toasts.show(f.title, f.description);
      }
    } else if (action.kind === 'server') {
      router.go('home');
      void launch.start(action.target);
    } else if (action.kind === 'friend') {
      router.go('friends');
      try {
        await call('social_send_friend_request', { targetFriendCode: action.target });
        toasts.show(t('app.toast_request_sent'), t('app.toast_request_sent_desc', { target: action.target }));
      } catch (e) {
        const f = formatError(e, 'friends');
        toasts.show(t('app.err_friend_request'), f.description);
      }
    }
  }

  async function handleCancelDeepLink() {
    deepLinkModalOpen = false;
    pendingDeepLink = null;
    try {
      await call('clear_pending_deep_link');
    } catch {}
  }

  /** Friends › Rooms (invites and join links land here). */
  function openRooms(push = true) {
    friendsIntent.tab = 'rooms';
    if (router.route === 'friends') router.reopen();
    else router.go('friends', push);
  }

  function openFromHash() {
    const hash = window.location.hash.replace(/^#/, '');
    const join = parseWexJoinUri(window.location.hash) || parseWexJoinUri(window.location.search);
    if (join) {
      openRooms(false);
      void friendsLive.handleJoin(join);
      return;
    }
    if (hash === 'lobby') openRooms(false);
    else if (hash && isRoute(hash, builds.list.map((b) => b.id))) router.go(hash, false);
  }

  function handleKeydown(e: KeyboardEvent) {
    const used = handleHotkey(e, {
      overlayOpen: crashSheetOpen || showOnboarding || deepLinkModalOpen || isStartingUp,
      closeOverlay: () => {
        if (crashSheetOpen) {
          crashSheetOpen = false;
          return true;
        }
        // Sheets (logs, report, import) listen for this.
        window.dispatchEvent(new CustomEvent('wex-escape'));
        return false;
      },
    });
    if (used) e.preventDefault();
  }

  onMount(() => {
    const stops: Array<() => void> = [];
    stops.push(launch.attach());
    stops.push(initScrollIndicators());
    void builds.load().then(() => {
      // The active account decides the player name shown everywhere.
      // First start (or every account signed out): choose how to play.
      void accounts.load().then(() => {
        if (!accounts.error && !accounts.list.length && !showOnboarding) openSignIn();
      });
      // Theme, motion, transparency and language come from the saved settings.
      applyLook(builds.settings);
      if (builds.error) {
        const f = formatError(builds.error, 'general');
        toasts.show(t('shell.builds_failed'), f.description);
      }
      openFromHash();
    });

    try {
      if (localStorage.getItem('wex_onboarding_completed') !== 'true') showOnboarding = true;
    } catch {}
    const showOnboardingEvent = () => (showOnboarding = true);
    const openCommands = () => palette.show();
    window.addEventListener('wex-open-command', openCommands);
    stops.push(() => window.removeEventListener('wex-open-command', openCommands));
    window.addEventListener('wex-show-onboarding', showOnboardingEvent);
    window.addEventListener('hashchange', openFromHash);
    stops.push(() => {
      window.removeEventListener('wex-show-onboarding', showOnboardingEvent);
      window.removeEventListener('hashchange', openFromHash);
    });

    stops.push(
      friendsLive.onNotification((n) =>
        toasts.show(n.title, n.description, n.action ? { label: n.action.label, run: n.action.onClick } : undefined)
      ),
      friendsLive.onJoin((_code, room) => {
        if (room) rooms.active = room;
        openRooms();
      }),
      friendsLive.onError((error, context) => {
        const f = formatError(error, context);
        toasts.show(f.title, f.description);
      })
    );
    friendsLive.start();
    stops.push(() => friendsLive.stop());

    void (async () => {
      try {
        const cfg = await call<{ friend_notifications?: boolean }>('get_launcher_settings');
        if (cfg?.friend_notifications !== undefined) friendsLive.setNotificationsEnabled(cfg.friend_notifications);
        const pending = await call<DeepLinkActionDto | null>('get_pending_deep_link');
        if (pending) {
          pendingDeepLink = pending;
          deepLinkModalOpen = true;
        }
      } catch {}
    })();

    stops.push(initIdleManager() ?? (() => {}));

    // Verify directories silently in the background (no blocking second splash window).
    void call('startup_verify_directories').catch(() => {});

    stops.push(
      on<CrashDiagnosisDto>('game-crash', (d) => {
        crashDiagnosis = d;
        crashSheetOpen = true;
      }),
      on<DeepLinkActionDto>('wex://deep-link', (d) => {
        if (d) {
          pendingDeepLink = d;
          deepLinkModalOpen = true;
        }
      }),
      on<string | string[]>('deep-link://new-url', (payload) => {
        const urls = Array.isArray(payload) ? payload : [payload];
        const first = urls.find((u) => typeof u === 'string' && (u.startsWith('wex://') || u.startsWith('aura://')));
        if (first) void handleRawDeepLink(first);
      }),
      on<{ title: string; description: string }>('social-achievement-toast', (a) =>
        toasts.show(t('friends.ach_unlocked_title', { title: a.title }), a.description)
      ),
      on<{ id: string; lobby_code: string; from_id: string; from_nick: string }>('social-lobby-invite', (inv) =>
        toasts.show(lobbyInviteTitle(inv.lobby_code), t('friends.lobby_invite_desc', { nick: inv.from_nick }), {
          label: t('friends.notify_join'),
          run: () => {
            const invite = { id: inv.id, lobby_code: inv.lobby_code ?? '', from_id: inv.from_id ?? '', from_nick: inv.from_nick };
            void friendsLive.joinInvite(invite).catch((error) => {
              const f = formatError(error, 'lobby');
              toasts.show(f.title, f.description);
            });
          },
        })
      )
    );

    return () => stops.forEach((stop) => stop());
  });
</script>

<svelte:window onkeydown={handleKeydown} />

<div class="app" class:game-active={isRunning} data-theme={theme.isDark ? 'dark' : 'light'}>
  <WorldScene />
  <TopNav />

  <main
    class="main"
    class:home-main={router.route === 'home'}
    class:wardrobe-main={router.route === 'wardrobe'}
    bind:this={mainEl}
  >
    {#if router.route === 'home'}
      <HomePage />
    {:else if router.route === 'wardrobe'}
      <div class="wardrobe-shell wx">
        <WardrobePage />
      </div>
    {/if}
  </main>

  <!-- Full-viewport 3D world layer (never clipped under TopNav!) holding ALL 5 floating menus simultaneously -->
  <div class="spatial-world">
    <div class="update-slot-float"><UpdateCard /></div>

    <div class="spatial-anchor" class:is-active={routeBuild !== null} use:spatialPanel={'builds'}>
      {#if routeBuild}
        <div class="page wx spatial-card spatial-flush" data-route={router.route} use:stagger>
          <BuildPage version={routeBuild} />
        </div>
      {:else}
        <SpatialBoardPreview kind="builds" />
      {/if}
    </div>

    <div class="spatial-anchor" class:is-active={router.route === 'servers'} use:spatialPanel={'servers'}>
      {#if router.route === 'servers'}
        <div class="page wx spatial-card" data-route="servers" use:stagger>
          <ServersPage />
        </div>
      {:else}
        <SpatialBoardPreview kind="servers" />
      {/if}
    </div>

    <div class="spatial-anchor" class:is-active={router.route === 'friends'} use:spatialPanel={'friends'}>
      {#if router.route === 'friends'}
        <div class="page wx spatial-card" data-route="friends" use:stagger>
          <FriendsPage />
        </div>
      {:else}
        <SpatialBoardPreview kind="friends" />
      {/if}
    </div>

    {#if router.route !== 'wardrobe'}
      <div class="spatial-anchor" use:spatialPanel={'wardrobe'}>
        <SpatialBoardPreview kind="wardrobe" />
      </div>
    {/if}

    <div class="spatial-anchor" class:is-active={router.route === 'options'} use:spatialPanel={'options'}>
      {#if router.route === 'options'}
        <div class="page wx spatial-card spatial-wide" data-route="options" use:stagger>
          <SettingsPage onopenonboarding={() => (showOnboarding = true)} />
        </div>
      {:else}
        <SpatialBoardPreview kind="options" />
      {/if}
    </div>
  </div>

  <Dock />

  <ToastHost />
  <CommandPalette />

  {#if isStartingUp && SplashScreen}
    <SplashScreen oncomplete={() => (isStartingUp = false)} />
  {/if}

  {#if crashSheetOpen && CrashSheet}
    <CrashSheet bind:open={crashSheetOpen} diagnosis={crashDiagnosis} version={launch.version ?? builds.selectedId} onnavigate={openLegacyTab} ontoast={notify} />
  {/if}

  <AccountSheet bind:open={accountUi.sheetOpen} start={accountUi.start} />

  {#if showOnboarding && OnboardingModal}
    <OnboardingModal
      bind:open={showOnboarding}
      oncomplete={async (data: { nickname: string; version: string; launchImmediately?: boolean }) => {
        await builds.load();
        await accounts.load();
        toasts.show(t('app.onboarding_completed_title'), t('app.onboarding_welcome_toast', { name: data.nickname }));
        if (data.launchImmediately) void launch.start();
      }}
    />
  {/if}

  {#if deepLinkModalOpen && DeepLinkConfirmationModal}
    <DeepLinkConfirmationModal bind:open={deepLinkModalOpen} action={pendingDeepLink} onconfirm={handleConfirmDeepLink} oncancel={handleCancelDeepLink} />
  {/if}
</div>

<style>
  .app {
    position: relative;
    height: 100vh;
    width: 100vw;
    overflow: hidden;
    isolation: isolate;
    display: flex;
    flex-direction: column;
    background: var(--base);
    color: var(--label);
    font-family: var(--font);
  }
  .main {
    position: relative;
    flex: 1;
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
  }
  .main.home-main {
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .main.wardrobe-main {
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .wardrobe-shell {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    padding: 0;
    overflow: hidden;
  }
  /* Full-viewport 3D spatial world layer — sits as a sibling of TopNav/Dock so ZERO clipping at y=44px! */
  .spatial-world {
    position: fixed;
    inset: 0;
    pointer-events: none;
    z-index: 6;
    overflow: hidden;
  }
  .update-slot-float:empty {
    display: none;
  }
  .update-slot-float {
    position: fixed;
    top: 52px;
    right: 24px;
    z-index: 35;
    pointer-events: auto;
  }
  /* Diegetic board screens sit strictly INSIDE the real 3D wooden frames of wex_scene.glb! */
  .spatial-anchor {
    position: absolute;
    left: 50%;
    top: 50%;
    transform-origin: center center;
    will-change: transform, opacity;
    visibility: hidden;
    opacity: 0;
    pointer-events: none;
  }
  @keyframes boardSettle {
    0% {
      opacity: 0;
      transform: translateY(10px) scale(0.97);
    }
    100% {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }
  /* Active board slate matches the exact unscaled aspect ratio of Wex_Screen_* in Blender. */
  .spatial-card {
    width: 524px;
    height: 340px;
    overflow-y: auto;
    overflow-x: hidden;
    padding: 18px 22px 16px;
    border-radius: 3px;
    background: rgba(10, 13, 19, 0.78);
    border: 0;
    box-shadow: inset 0 1px 0 rgba(255, 214, 148, 0.24);
    gap: 10px;
    scrollbar-width: thin;
    scrollbar-color: rgba(255, 255, 255, 0.18) transparent;
    animation: boardSettle 460ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }
  .spatial-card.spatial-wide {
    width: 540px;
    height: 346px;
  }
  .spatial-card.spatial-flush {
    width: 524px;
    height: 340px;
    padding: 0;
    background: rgba(10, 13, 19, 0.78);
    box-shadow: inset 0 1px 0 rgba(255, 214, 148, 0.24);
  }
  /* Strip ALL nested dark rectangle boxes — pure clean slate typography & hairline dividers! */
  .spatial-card :global(.panel),
  .spatial-card :global(.form),
  .spatial-card :global(.tile),
  .spatial-card :global(.editor),
  .spatial-card :global(.list),
  .spatial-card :global(.group),
  .spatial-card :global(.state-line) {
    background: transparent !important;
    box-shadow: none !important;
    border: 0 !important;
    border-radius: 0 !important;
    padding-left: 0 !important;
    padding-right: 0 !important;
  }
  .spatial-card :global(.panel-acts) {
    padding: 0 0 4px !important;
  }
  .spatial-card :global(.lrow),
  .spatial-card :global(.prow),
  .spatial-card :global(.frow),
  .spatial-card :global(.srow) {
    background: transparent !important;
    box-shadow: none !important;
    border-bottom: 1px solid rgba(255, 255, 255, 0.10);
    border-radius: 0 !important;
    padding-left: 2px;
    padding-right: 2px;
    transition: background-color 180ms ease;
  }
  .spatial-card :global(.lrow:hover),
  .spatial-card :global(.prow:hover),
  .spatial-card :global(.frow:hover),
  .spatial-card :global(.srow:hover) {
    background: rgba(255, 255, 255, 0.04) !important;
  }
  .spatial-card :global(.lrow:last-child),
  .spatial-card :global(.prow:last-child),
  .spatial-card :global(.frow:last-child),
  .spatial-card :global(.srow:last-child) {
    border-bottom: 0;
  }
  .spatial-card :global(.empty) {
    padding: 10px 0;
    color: rgba(255, 255, 255, 0.78);
    font-size: 13px;
  }
  .spatial-card :global(.empty b) {
    color: #fff;
    font-weight: 600;
  }
  .spatial-card :global(.btn),
  .spatial-card :global(.mini),
  .wardrobe-shell :global(.btn),
  .wardrobe-shell :global(.mini) {
    background: rgba(255, 255, 255, 0.09);
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.20);
    color: #fff;
    border-radius: 999px;
    transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1), background-color 160ms ease;
  }
  .spatial-card :global(.btn:hover),
  .spatial-card :global(.mini:hover),
  .wardrobe-shell :global(.btn:hover),
  .wardrobe-shell :global(.mini:hover) {
    background: rgba(255, 255, 255, 0.18);
    transform: translateY(-1px);
  }
  .spatial-card :global(.btn.blue),
  .spatial-card :global(.mini.blue),
  .wardrobe-shell :global(.btn.blue),
  .wardrobe-shell :global(.mini.blue) {
    background: #fafafa;
    color: #09090b;
    font-weight: 600;
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.28);
    text-shadow: none;
  }
  .spatial-card :global(.btn.blue:hover),
  .spatial-card :global(.mini.blue:hover),
  .wardrobe-shell :global(.btn.blue:hover),
  .wardrobe-shell :global(.mini.blue:hover) {
    background: #fff;
    transform: scale(1.03);
  }
  .spatial-card :global(.tabs) {
    margin-top: 0;
    gap: 16px;
    box-shadow: inset 0 -1px 0 rgba(255, 255, 255, 0.14);
  }
  .spatial-card :global(.page-title h1) {
    font-size: 26px;
    font-weight: 800;
    letter-spacing: -0.03em;
    line-height: 1.05;
    color: #fff;
  }
  .spatial-card :global(.page-title p) {
    margin-top: 4px;
    font-size: 12px;
    color: rgba(255, 214, 148, 0.80);
  }
  /* Borderless editorial bottom-line inputs (no clunky rounded gray boxes!) */
  .spatial-card :global(.search),
  .spatial-card :global(.field) {
    background: transparent !important;
    box-shadow: none !important;
    border: 0 !important;
    border-bottom: 1px solid rgba(255, 255, 255, 0.30) !important;
    border-radius: 0 !important;
    padding-left: 0 !important;
    padding-right: 0 !important;
  }
  .spatial-card :global(.search:focus-within),
  .spatial-card :global(.field:focus) {
    border-bottom-color: #fff !important;
  }
  .spatial-card :global(.seg) {
    background: rgba(255, 255, 255, 0.08);
    border-radius: 999px;
  }
  .spatial-card :global(.seg > .ind) {
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.22);
  }
  .spatial-card :global(.preset),
  .spatial-card :global(.theme-card) {
    background: transparent;
    box-shadow: inset 0 -1px 0 rgba(255, 255, 255, 0.18);
    border-radius: 0;
    padding-left: 4px;
    padding-right: 4px;
  }
  .spatial-card :global(.preset[aria-checked='true']),
  .spatial-card :global(.theme-card[aria-checked='true']) {
    background: rgba(255, 255, 255, 0.10);
    box-shadow: inset 0 -2px 0 #fff;
  }
  .spatial-card :global(.tabs button) {
    color: rgba(255, 255, 255, 0.62);
  }
  .spatial-card :global(.tabs button[aria-selected='true']) {
    color: #fff;
  }
  .wardrobe-shell :global(.tabs button) {
    color: rgba(255, 255, 255, 0.62);
  }
  .wardrobe-shell :global(.tabs button[aria-selected='true']) {
    color: #fff;
  }
  .container {
    max-width: var(--container-max, 1320px);
    margin: 0 auto;
    padding: 24px 28px 36px;
  }
  .update-slot:empty {
    display: none;
  }
  .update-slot {
    margin-bottom: 16px;
  }
  .page {
    display: flex;
    flex-direction: column;
    gap: 20px;
    view-transition-name: page;
  }
  :global(.page.stagger > *) {
    animation: rise var(--dur-page) var(--ease) both;
    animation-delay: calc(var(--i, 0) * var(--stagger));
  }
  @keyframes -global-rise {
    from {
      opacity: 0;
      transform: translateY(14px);
    }
  }
  :global(::view-transition-old(root)),
  :global(::view-transition-new(root)),
  :global(::view-transition-new(page)) {
    animation: none;
  }
  :global(::view-transition-old(page)) {
    animation: vt-out var(--dur-page-out) var(--ease) both;
  }
  @keyframes -global-vt-out {
    to {
      opacity: 0;
      transform: translateY(-6px);
    }
  }

  /* While the game runs the launcher idles: no animation, no blur (energy).
     Removed rather than paused, so pages opened meanwhile are fully drawn. */
  :global(.app.game-active *) {
    animation: none !important;
  }
</style>
