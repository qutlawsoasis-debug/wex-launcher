<!--
  Minimal window chrome — NO admin toolbar, NO search pill, NO tab clutter.
  On Home: just quiet "Wex" + window buttons.
  On subpages: simple "← Главная" back link + section title + window buttons.
-->
<script lang="ts">
  import { router, buildIdOf } from './router.svelte';
  import { launch } from './launch.svelte';
  import { call } from './ipc';
  import { t } from '../i18n';

  const isHome = $derived(router.route === 'home');
  const currentBuild = $derived(buildIdOf(router.route));

  const pageTitle = $derived.by(() => {
    if (router.route === 'servers') return t('shell.nav_servers');
    if (router.route === 'friends') return t('shell.nav_friends');
    if (router.route === 'wardrobe') return t('shell.nav_wardrobe');
    if (router.route === 'options') return t('shell.nav_options');
    if (currentBuild) return t('shell.build_name', { ver: currentBuild });
    return '';
  });

  let maximized = $state(false);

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

<header class="chrome" class:sub={!isHome} data-tauri-drag-region>
  <div class="left">
    {#if isHome}
      <span class="mark">Wex</span>
    {:else}
      <button type="button" class="back" onclick={() => router.go('home')}>
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3L5 8l5 5" /></svg>
        <span>{t('shell.nav_home')}</span>
      </button>
      {#if pageTitle}
        <span class="slash" aria-hidden="true">/</span>
        <span class="title">{pageTitle}</span>
      {/if}
    {/if}
  </div>

  <div class="right">
    {#if !isHome && launch.phase !== 'idle'}
      <button type="button" class="live-link" onclick={() => router.go('home')}>
        <span class="dot" aria-hidden="true"></span>
        <span>
          {#if launch.phase === 'running'}
            {launch.version ?? ''}
          {:else if launch.percent !== null}
            {Math.round(launch.percent)}%
          {:else}
            …
          {/if}
        </span>
      </button>
    {/if}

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
  .chrome {
    height: 46px;
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 14px 0 24px;
    background: var(--base);
    z-index: 20;
  }
  .chrome.sub {
    border-bottom: 1px solid var(--edge);
  }

  .left {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .mark {
    font-size: 13px;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: var(--label-2);
  }

  .back {
    height: 28px;
    padding: 0 8px 0 4px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--label-2);
    font: inherit;
    font-size: 13px;
    font-weight: 500;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    cursor: pointer;
    transition: color var(--dur-micro);
  }
  .back:hover {
    color: var(--label);
  }
  .back svg {
    width: 14px;
    height: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
  }

  .slash {
    color: var(--label-3);
    font-size: 13px;
  }
  .title {
    font-size: 13px;
    font-weight: 600;
    color: var(--label);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .right {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .live-link {
    border: 0;
    background: transparent;
    color: var(--label-2);
    font: inherit;
    font-size: 12px;
    font-weight: 500;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    cursor: pointer;
    padding: 4px 8px;
  }
  .live-link:hover {
    color: var(--label);
  }
  .dot {
    width: 6px;
    height: 6px;
    border-radius: 99px;
    background: var(--green);
  }

  .winctl {
    display: flex;
    align-items: center;
    gap: 2px;
  }
  .winctl button {
    width: 30px;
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
    background: var(--fill-2);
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
</style>
