<!--
  Ultra-quiet window chrome — just "Wex" on the left and window buttons on the right.
-->
<script lang="ts">
  import { router } from './router.svelte';
  import { call } from './ipc';
  import { t } from '../i18n';

  const isHome = $derived(router.route === 'home');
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

<header class="chrome" class:home={isHome} data-tauri-drag-region>
  <span class="mark">Wex</span>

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
</header>

<style>
  .chrome {
    height: 44px;
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 14px 0 24px;
    background: rgba(9, 9, 11, 0.48);
    backdrop-filter: blur(8px);
    z-index: 20;
  }
  .chrome.home {
    background: transparent;
    backdrop-filter: none;
  }

  .mark {
    font-size: 13px;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: rgba(255, 255, 255, 0.9);
    text-shadow: 0 1px 8px rgba(0, 0, 0, 0.65);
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
    color: rgba(255, 255, 255, 0.78);
    filter: drop-shadow(0 1px 4px rgba(0, 0, 0, 0.65));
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
