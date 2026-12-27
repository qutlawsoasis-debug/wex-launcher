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
  import { bindBookOverlay, registerClosedBookHotspot } from './lib/shell/bookBridge';
  import { unlockBookAudio, playBookClick, playQuillType } from './lib/shell/bookAudio';

  import { worldCharacter } from './lib/shell/worldCharacter.svelte';

  let wdDrag: { x: number; base: number } | null = null;
  function onWdDown(e: PointerEvent) {
    wdDrag = { x: e.clientX, base: worldCharacter.turnDeg };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  }
  function onWdMove(e: PointerEvent) {
    if (wdDrag) worldCharacter.turnDeg = wdDrag.base + (e.clientX - wdDrag.x) * 0.6;
  }
  function onWdUp() {
    wdDrag = null;
  }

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
  let closedBookEl: HTMLButtonElement | undefined = $state();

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

  // Clear enchanting-table hover state when leaving Home.
  $effect(() => {
    if (router.route !== 'home') worldCharacter.enchantHover = false;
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
        if (accountUi.sheetOpen) {
          accountUi.sheetOpen = false;
          return true;
        }
        // Sheets (logs, report, import) listen for this.
        window.dispatchEvent(new CustomEvent('wex-escape'));
        if (router.route !== 'home') {
          router.go('home');
          return true;
        }
        return false;
      },
    });
    if (used) e.preventDefault();
  }

  onMount(() => {
    const stops: Array<() => void> = [];
    stops.push(launch.attach());
    stops.push(initScrollIndicators());

    const onBookPointer = (e: PointerEvent) => {
      unlockBookAudio();
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const inBook = target.closest('.book-overlay');
      if (!inBook) {
        if (target.closest('.dock button')) playBookClick('tab');
        return;
      }
      // Book TOC & segmented tabs already call triggerPageFlip; play tactile clicks for other controls
      if (target.closest('.book-toc button, .book-toc a')) return;
      if (target.closest('.btn.blue, .mini.blue')) {
        playBookClick('seal');
      } else if (target.closest('.switch, [role="radio"], [role="checkbox"], .seg button')) {
        playBookClick('toggle');
      } else if (target.closest('button, a')) {
        playBookClick('tab');
      }
    };
    const onBookType = (e: KeyboardEvent) => {
      unlockBookAudio();
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (!target?.closest('.book-overlay')) return;
      if (target.matches('input:not([type="range"]):not([type="checkbox"]):not([type="radio"]), textarea')) {
        if (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Delete' || e.key === 'Space') {
          playQuillType();
        }
      }
    };
    window.addEventListener('pointerdown', onBookPointer, true);
    window.addEventListener('keydown', onBookType, true);
    stops.push(() => {
      window.removeEventListener('pointerdown', onBookPointer, true);
      window.removeEventListener('keydown', onBookType, true);
    });
    stops.push(
      registerClosedBookHotspot((h) => {
        if (!closedBookEl) return;
        if (!h.visible || router.route !== 'home') {
          closedBookEl.style.opacity = '0';
          closedBookEl.style.pointerEvents = 'none';
          return;
        }
        const sz = Math.round(h.sizePx);
        closedBookEl.style.width = `${sz}px`;
        closedBookEl.style.height = `${sz}px`;
        closedBookEl.style.transform = `translate3d(${(h.leftPx - sz / 2).toFixed(1)}px, ${(h.topPx - sz / 2).toFixed(1)}px, 0)`;
        closedBookEl.style.opacity = '1';
        closedBookEl.style.pointerEvents = 'auto';
      })
    );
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
  <WorldScene onopenonboarding={() => (showOnboarding = true)} />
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
      <!-- Transparent drag zone solely for spinning the 3D player beside the 3D book (clicks on the book are captured in BookDiegeticUI) -->
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class="wardrobe-drag-zone"
        onpointerdown={onWdDown}
        onpointermove={onWdMove}
        onpointerup={onWdUp}
        onpointercancel={onWdUp}
      ></div>
    {/if}
  </main>

  {#if router.route === 'home'}
    <button
      type="button"
      class="enchant-hotspot"
      aria-label={t('shell.builds')}
      bind:this={closedBookEl}
      onpointerenter={() => (worldCharacter.enchantHover = true)}
      onpointerleave={() => (worldCharacter.enchantHover = false)}
      onfocus={() => (worldCharacter.enchantHover = true)}
      onblur={() => (worldCharacter.enchantHover = false)}
      onclick={() => {
        worldCharacter.enchantHover = false;
        const target = builds.selectedId || builds.list[0]?.id;
        if (target) router.go(buildRoute(target));
        else router.go('servers');
      }}
    ></button>
  {/if}

  {#if router.route !== 'home' && router.route !== 'wardrobe'}
    <div class="update-slot-float"><UpdateCard /></div>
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
  .wardrobe-drag-zone {
    flex: 1;
    width: 100%;
    height: 100%;
    cursor: grab;
    touch-action: pan-y;
    user-select: none;
  }
  .wardrobe-drag-zone:active {
    cursor: grabbing;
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
  .enchant-hotspot {
    position: fixed;
    left: 0;
    top: 0;
    z-index: 10;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    cursor: pointer;
    opacity: 0;
    pointer-events: none;
    outline: none;
  }
  .enchant-hotspot:focus-visible {
    outline: 1.5px solid rgba(164, 244, 255, 0.5);
    outline-offset: 4px;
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
