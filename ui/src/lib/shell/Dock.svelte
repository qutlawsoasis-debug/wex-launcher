<!--
  Dock — quiet persistent bottom navigation shared across Home and all subpages.
  Zero boxes, zero heavy bars, zero admin clutter. Active tab gets crisp text + hairline underline.
-->
<script lang="ts">
  import { router, buildRoute, buildIdOf } from './router.svelte';
  import { builds } from './builds.svelte';
  import { accounts } from './accounts.svelte';
  import { accountUi, openSignIn } from './accountUi.svelte';
  import { launch } from './launch.svelte';
  import { t } from '../i18n';

  const activeBuild = $derived(
    builds.list.find((b) => b.id === builds.selectedId) ?? builds.list[0] ?? null
  );
  const currentBuild = $derived(buildIdOf(router.route));
  const isHome = $derived(router.route === 'home');

  function openAccount() {
    if (!accounts.list.length) {
      openSignIn();
    } else {
      accountUi.start = 'manage';
      accountUi.sheetOpen = true;
    }
  }
</script>

<nav class="dock" class:sub={!isHome} aria-label={t('shell.nav_label')}>
  <button
    type="button"
    class:active={isHome}
    aria-current={isHome ? 'page' : undefined}
    onclick={() => router.go('home')}
  >
    <span>{t('shell.nav_home')}</span>
    {#if !isHome && launch.phase !== 'idle'}
      <span class="dot" class:ok={launch.phase === 'running'} aria-hidden="true"></span>
    {/if}
  </button>

  {#if activeBuild}
    <button
      type="button"
      class:active={currentBuild !== null}
      aria-current={currentBuild !== null ? 'page' : undefined}
      onclick={() => router.go(buildRoute(activeBuild.id))}
    >
      {t('shell.builds')}
    </button>
  {/if}

  <button
    type="button"
    class:active={router.route === 'servers'}
    aria-current={router.route === 'servers' ? 'page' : undefined}
    onclick={() => router.go('servers')}
  >
    {t('shell.nav_servers')}
  </button>

  <button
    type="button"
    class:active={router.route === 'friends'}
    aria-current={router.route === 'friends' ? 'page' : undefined}
    onclick={() => router.go('friends')}
  >
    {t('shell.nav_friends')}
  </button>

  <button
    type="button"
    class:active={router.route === 'wardrobe'}
    aria-current={router.route === 'wardrobe' ? 'page' : undefined}
    onclick={() => router.go('wardrobe')}
  >
    {t('shell.nav_wardrobe')}
  </button>

  <button
    type="button"
    class:active={router.route === 'options'}
    aria-current={router.route === 'options' ? 'page' : undefined}
    onclick={() => router.go('options')}
  >
    {t('shell.nav_options')}
  </button>

  <span class="sep" aria-hidden="true"></span>

  <button type="button" class="account" onclick={openAccount}>
    {accounts.list.length ? builds.playerName : t('acc.sign_in')}
  </button>
</nav>

<style>
  .dock {
    position: relative;
    flex: none;
    height: 54px;
    padding: 0 24px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: 4px 22px;
    background: transparent;
    z-index: 15;
  }
  .dock.sub {
    background: rgba(9, 9, 11, 0.56);
    backdrop-filter: blur(8px);
    border-top: 1px solid var(--edge);
  }

  button {
    position: relative;
    height: 30px;
    padding: 0 2px;
    border: 0;
    background: transparent;
    font: inherit;
    font-size: 13px;
    font-weight: 500;
    color: rgba(250, 250, 250, 0.62);
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.55);
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    border-bottom: 1.5px solid transparent;
    transition: color var(--dur-micro), border-color var(--dur-micro);
  }
  button:hover {
    color: rgba(250, 250, 250, 0.88);
  }
  button.active {
    color: var(--label);
    border-bottom-color: var(--label);
  }
  button.account {
    color: var(--label-2);
  }
  button.account:hover {
    color: var(--label);
  }

  .sep {
    width: 1px;
    height: 12px;
    background: var(--edge-hi);
  }

  .dot {
    width: 5px;
    height: 5px;
    border-radius: 99px;
    background: var(--label);
  }
  .dot.ok {
    background: var(--green);
  }
</style>
