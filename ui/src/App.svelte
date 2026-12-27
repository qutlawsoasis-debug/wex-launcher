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

  {#if router.route !== 'home' && router.route !== 'wardrobe'}
    <div class="update-slot-float"><UpdateCard /></div>
    {#key router.version}
      <section class="ribbon-wrap" aria-label={router.route}>
        <div class="page wx ribbon-card" class:ribbon-flush={routeBuild !== null} data-route={router.route} use:stagger>
          {#if routeBuild}
            <BuildPage version={routeBuild} />
          {:else if router.route === 'servers'}
            <ServersPage />
          {:else if router.route === 'friends'}
            <FriendsPage />
          {:else if router.route === 'options'}
            <SettingsPage onopenonboarding={() => (showOnboarding = true)} />
          {/if}
        </div>
      </section>
    {/key}
  {/if}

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
  /* Fixed-size Crafted Taiga left sidebar — identical geometry on EVERY subpage, zero jumping! */
  @keyframes sideSnapIn {
    0% {
      opacity: 0;
      transform: translateX(-18px) scale(0.99);
    }
    100% {
      opacity: 1;
      transform: translateX(0) scale(1);
    }
  }
  .ribbon-wrap {
    position: fixed;
    left: 18px;
    top: 52px;
    width: min(410px, calc(100vw - 36px));
    max-height: calc(100vh - 112px);
    z-index: 25;
    pointer-events: auto;
    display: flex;
    align-items: flex-start;
    animation: sideSnapIn 260ms cubic-bezier(0.16, 1, 0.3, 1) both;
  }
  .ribbon-card {
    width: 100%;
    height: auto;
    max-height: calc(100vh - 112px);
    overflow-y: auto;
    overflow-x: hidden;
    padding: 20px 20px 18px;
    border-radius: 6px;
    background:
      repeating-linear-gradient(
        90deg,
        rgba(255, 232, 196, 0.015) 0px,
        rgba(255, 232, 196, 0.015) 2px,
        transparent 2px,
        transparent 5px
      ),
      linear-gradient(180deg, rgba(31, 25, 20, 0.92) 0%, rgba(19, 15, 12, 0.96) 100%);
    border: 1px solid #0c0907;
    box-shadow:
      0 22px 54px rgba(0, 0, 0, 0.54),
      0 3px 0 rgba(10, 8, 6, 0.72),
      inset 0 1px 0 rgba(244, 214, 168, 0.24),
      inset 1px 0 0 rgba(244, 214, 168, 0.08),
      inset 0 -1px 0 rgba(0, 0, 0, 0.45);
    color: #f4ede1;
    gap: 14px;
    scrollbar-width: thin;
    scrollbar-color: rgba(230, 170, 82, 0.30) transparent;
  }
  .ribbon-card.ribbon-flush {
    padding: 0;
  }
  /* Strip nested boxes — single crafted spruce-stone surface with warm hairline dividers! */
  .ribbon-card :global(.panel),
  .ribbon-card :global(.form),
  .ribbon-card :global(.tile),
  .ribbon-card :global(.editor),
  .ribbon-card :global(.list),
  .ribbon-card :global(.group),
  .ribbon-card :global(.state-line) {
    background: transparent !important;
    box-shadow: none !important;
    border: 0 !important;
    border-radius: 0 !important;
    padding-left: 0 !important;
    padding-right: 0 !important;
  }
  .ribbon-card :global(.panel-acts) {
    padding: 0 !important;
  }
  .ribbon-card :global(.lrow),
  .ribbon-card :global(.prow),
  .ribbon-card :global(.frow),
  .ribbon-card :global(.srow) {
    background: transparent !important;
    box-shadow: none !important;
    border-bottom: 1px solid rgba(244, 218, 176, 0.11);
    border-radius: 0 !important;
    padding-left: 4px;
    padding-right: 4px;
    transition: background-color 160ms ease;
  }
  .ribbon-card :global(.lrow:hover),
  .ribbon-card :global(.prow:hover),
  .ribbon-card :global(.frow:hover),
  .ribbon-card :global(.srow:hover) {
    background: rgba(244, 218, 176, 0.05) !important;
  }
  .ribbon-card :global(.lrow:last-child),
  .ribbon-card :global(.prow:last-child),
  .ribbon-card :global(.frow:last-child),
  .ribbon-card :global(.srow:last-child) {
    border-bottom: 0;
  }
  .ribbon-card :global(.empty) {
    padding: 6px 0;
    color: rgba(244, 237, 225, 0.72);
    font-size: 13px;
  }
  .ribbon-card :global(.empty b) {
    color: #f7f1e6;
    font-weight: 600;
  }
  /* Tactile voxel-beveled stone secondary buttons */
  .ribbon-card :global(.btn),
  .ribbon-card :global(.mini),
  .wardrobe-shell :global(.btn),
  .wardrobe-shell :global(.mini) {
    background: rgba(244, 226, 198, 0.10);
    box-shadow:
      inset 0 1px 0 rgba(244, 226, 198, 0.18),
      0 2px 0 rgba(10, 8, 6, 0.65);
    border: 1px solid rgba(10, 8, 6, 0.55);
    color: #f4ede1;
    border-radius: 5px;
    transition: transform 120ms cubic-bezier(0.16, 1, 0.3, 1), background-color 120ms ease, box-shadow 120ms ease;
  }
  .ribbon-card :global(.btn:hover),
  .ribbon-card :global(.mini:hover),
  .wardrobe-shell :global(.btn:hover),
  .wardrobe-shell :global(.mini:hover) {
    background: rgba(244, 226, 198, 0.18);
    transform: translateY(-1px);
  }
  .ribbon-card :global(.btn:active),
  .ribbon-card :global(.mini:active),
  .wardrobe-shell :global(.btn:active),
  .wardrobe-shell :global(.mini:active) {
    transform: translateY(1px);
    box-shadow: inset 0 1px 0 rgba(244, 226, 198, 0.12);
  }
  /* Iconic crafted Minecraft emerald primary CTA */
  .ribbon-card :global(.btn.blue),
  .ribbon-card :global(.mini.blue),
  .wardrobe-shell :global(.btn.blue),
  .wardrobe-shell :global(.mini.blue) {
    background: #3c8527;
    border: 1px solid #1d4412;
    color: #f7f4ec;
    font-weight: 700;
    box-shadow:
      inset 0 1px 0 rgba(168, 236, 134, 0.48),
      0 3px 0 #1f4b13,
      0 8px 20px rgba(0, 0, 0, 0.36);
    text-shadow: 0 1px 1px rgba(0, 0, 0, 0.45);
  }
  .ribbon-card :global(.btn.blue:hover),
  .ribbon-card :global(.mini.blue:hover),
  .wardrobe-shell :global(.btn.blue:hover),
  .wardrobe-shell :global(.mini.blue:hover) {
    background: #489a30;
    transform: translateY(-1px);
  }
  .ribbon-card :global(.btn.blue:active),
  .ribbon-card :global(.mini.blue:active),
  .wardrobe-shell :global(.btn.blue:active),
  .wardrobe-shell :global(.mini.blue:active) {
    transform: translateY(2px);
    box-shadow:
      inset 0 1px 0 rgba(168, 236, 134, 0.32),
      0 1px 0 #1f4b13;
  }
  .ribbon-card :global(.tabs) {
    margin-top: 0;
    gap: 18px;
    box-shadow: inset 0 -1px 0 rgba(244, 218, 176, 0.14);
  }
  .ribbon-card :global(.tabs > .ind) {
    background: #e6aa52 !important;
    border-radius: 1px !important;
  }
  .ribbon-card :global(.page-title h1) {
    font-size: 24px;
    font-weight: 800;
    letter-spacing: -0.025em;
    line-height: 1.05;
    color: #f7f1e6;
  }
  .ribbon-card :global(.page-title p) {
    margin-top: 3px;
    font-size: 12.5px;
    color: rgba(244, 230, 206, 0.60);
  }
  .ribbon-card :global(.search),
  .ribbon-card :global(.field) {
    background: rgba(12, 9, 7, 0.42) !important;
    box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.35) !important;
    border: 1px solid rgba(244, 218, 176, 0.18) !important;
    border-radius: 4px !important;
    padding: 5px 10px !important;
    color: #f4ede1 !important;
  }
  .ribbon-card :global(.search:focus-within),
  .ribbon-card :global(.field:focus) {
    border-color: #e6aa52 !important;
  }
  .ribbon-card :global(.seg) {
    background: rgba(12, 9, 7, 0.50);
    border: 1px solid rgba(244, 218, 176, 0.14);
    border-radius: 5px;
  }
  .ribbon-card :global(.seg > .ind) {
    border-radius: 4px;
    background: rgba(230, 170, 82, 0.28);
    box-shadow: inset 0 1px 0 rgba(244, 218, 176, 0.24);
  }
  .ribbon-card :global(.preset),
  .ribbon-card :global(.theme-card) {
    background: rgba(244, 226, 198, 0.05);
    box-shadow: inset 0 0 0 1px rgba(244, 218, 176, 0.12);
    border-radius: 5px;
  }
  .ribbon-card :global(.preset[aria-checked='true']),
  .ribbon-card :global(.theme-card[aria-checked='true']) {
    background: rgba(230, 170, 82, 0.18);
    box-shadow: inset 0 0 0 1px #e6aa52;
  }
  .ribbon-card :global(.tabs button) {
    color: rgba(244, 230, 206, 0.58);
  }
  .ribbon-card :global(.tabs button[aria-selected='true']) {
    color: #f7f1e6;
  }
  .wardrobe-shell :global(.tabs button) {
    color: rgba(244, 230, 206, 0.58);
  }
  .wardrobe-shell :global(.tabs button[aria-selected='true']) {
    color: #f7f1e6;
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
