<!--
  Home — pure, calm, single-focus launcher.
  Zero admin panels, zero stat boxes, zero gradients, zero clutter.
-->
<script lang="ts">
  import { builds, type Build } from '../../shell/builds.svelte';
  import { accounts } from '../../shell/accounts.svelte';
  import { openSignIn } from '../../shell/accountUi.svelte';
  import { router, buildRoute } from '../../shell/router.svelte';
  import { launch } from '../../shell/launch.svelte';
  import { network } from '../../design/network.svelte';
  import { toasts } from '../../shell/toast.svelte';
  import { formatError } from '../../design/errors';
  import { t, tn } from '../../i18n';

  const activeBuild = $derived(
    builds.list.find((b) => b.id === builds.selectedId) ?? builds.list[0] ?? null
  );

  const statusLine = $derived.by(() => {
    if (!activeBuild) return '';
    if (!activeBuild.installed) return t('home.not_installed_short');
    const parts: string[] = [];
    if (activeBuild.mods !== null) parts.push(tn('shell.mods', activeBuild.mods));
    parts.push('Fabric');
    if (activeBuild.java !== null) parts.push(`Java ${activeBuild.java}`);
    return parts.join(' · ');
  });

  const canPlay = $derived.by(() => {
    if (launch.phase !== 'idle') return true;
    if (!builds.loaded) return false;
    if (!activeBuild) return true;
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
</script>

<div class="stage">
  <div class="center">
    {#if builds.list.length > 1}
      <div class="versions" role="tablist" aria-label={t('shell.builds')}>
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

    <h1>{activeBuild ? activeBuild.id : 'Wex'}</h1>

    {#if statusLine}
      <p class="status">
        <span class="dot" class:ok={activeBuild?.installed} aria-hidden="true"></span>
        <span>{statusLine}</span>
      </p>
    {/if}

    <button
      type="button"
      class="play"
      class:danger={launch.phase === 'running'}
      disabled={!canPlay}
      onclick={primaryAction}
    >
      {#if !activeBuild && builds.loaded}
        <span>{t('common.retry')}</span>
      {:else if launch.phase === 'idle'}
        <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 1v8l7-4z" /></svg>
        <span>{activeBuild && !activeBuild.installed ? t('home.download_and_play') : t('shell.play')}</span>
      {:else if launch.phase === 'launching'}
        <span>{t('shell.cancel')}</span>
      {:else}
        <span>{t('shell.stop')}</span>
      {/if}
    </button>

    {#if launch.phase !== 'idle'}
      <div class="progress-wrap" role="status">
        <div class="progress-track">
          <div
            class="progress-fill"
            class:indeterminate={launch.percent === null}
            style={launch.percent !== null ? `width: ${Math.max(4, Math.min(100, launch.percent))}%` : undefined}
          ></div>
        </div>
        <span class="progress-text">
          {#if launch.phase === 'running'}
            {t('shell.build_name', { ver: launch.version ?? builds.selectedId })}
          {:else}
            {launch.stage || '…'}{#if launch.percent !== null} · {Math.round(launch.percent)}%{/if}
          {/if}
        </span>
      </div>
    {/if}
  </div>

  <nav class="dock" aria-label={t('shell.nav_label')}>
    {#if activeBuild}
      <button type="button" onclick={() => router.go(buildRoute(activeBuild.id))}>{t('shell.builds')}</button>
    {/if}
    <button type="button" onclick={() => router.go('servers')}>{t('shell.nav_servers')}</button>
    <button type="button" onclick={() => router.go('friends')}>{t('shell.nav_friends')}</button>
    <button type="button" onclick={() => router.go('wardrobe')}>{t('shell.nav_wardrobe')}</button>
    <button type="button" onclick={() => router.go('options')}>{t('shell.nav_options')}</button>
    <button type="button" class="account" onclick={() => (accounts.list.length ? router.go('options') : openSignIn())}>
      {accounts.list.length ? builds.playerName : t('acc.sign_in')}
    </button>
  </nav>
</div>

<style>
  .stage {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    align-items: center;
    padding: 24px 32px 32px;
    background: var(--base);
  }

  .center {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    gap: 18px;
    width: 100%;
    max-width: 480px;
  }

  .versions {
    display: inline-flex;
    align-items: center;
    gap: 20px;
  }

  .versions button {
    border: 0;
    background: transparent;
    padding: 4px 2px;
    font: inherit;
    font-size: 13px;
    font-weight: 500;
    color: var(--label-3);
    cursor: pointer;
    border-bottom: 1.5px solid transparent;
    transition: color var(--dur-micro), border-color var(--dur-micro);
  }
  .versions button:hover:not(:disabled) {
    color: var(--label-2);
  }
  .versions button.active {
    color: var(--label);
    border-bottom-color: var(--label);
  }
  .versions button:disabled {
    opacity: 0.45;
    cursor: default;
  }

  h1 {
    margin: 0;
    font-size: clamp(68px, 11vw, 112px);
    font-weight: 700;
    letter-spacing: -0.05em;
    line-height: 0.94;
    color: var(--label);
  }

  .status {
    margin: 0;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 14px;
    color: var(--label-2);
  }

  .dot {
    width: 6px;
    height: 6px;
    border-radius: 99px;
    background: var(--orange);
    flex: none;
  }
  .dot.ok {
    background: var(--green);
  }

  .play {
    margin-top: 12px;
    height: 46px;
    min-width: 188px;
    padding: 0 32px;
    border: 0;
    border-radius: 999px;
    background: var(--label);
    color: var(--base);
    font: inherit;
    font-size: 15px;
    font-weight: 600;
    letter-spacing: -0.01em;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 9px;
    cursor: pointer;
    transition: opacity var(--dur-micro), transform var(--dur-micro) var(--ease);
  }
  .play:hover:not(:disabled) {
    opacity: 0.88;
  }
  .play:active:not(:disabled) {
    transform: scale(0.97);
  }
  .play.danger {
    background: var(--red);
    color: #fff;
  }
  .play:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .play svg {
    width: 10px;
    height: 10px;
    fill: currentColor;
  }

  .progress-wrap {
    margin-top: 6px;
    width: 240px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
  }
  .progress-track {
    width: 100%;
    height: 2px;
    background: var(--fill);
    border-radius: 99px;
    overflow: hidden;
  }
  .progress-fill {
    height: 100%;
    background: var(--label);
    border-radius: 99px;
    transition: width 200ms linear;
  }
  .progress-fill.indeterminate {
    width: 35%;
    animation: slide-ind 1.1s var(--ease) infinite;
  }
  @keyframes slide-ind {
    0% { transform: translateX(-100%); }
    100% { transform: translateX(320%); }
  }
  .progress-text {
    font-size: 12px;
    color: var(--label-3);
  }

  .dock {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px 22px;
  }
  .dock button {
    border: 0;
    background: transparent;
    padding: 6px 2px;
    font: inherit;
    font-size: 13px;
    font-weight: 500;
    color: var(--label-3);
    cursor: pointer;
    transition: color var(--dur-micro);
  }
  .dock button:hover {
    color: var(--label);
  }
  .dock button.account {
    color: var(--label-2);
  }
  .dock button.account:hover {
    color: var(--label);
  }
</style>
