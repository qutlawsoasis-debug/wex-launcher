<!--
  Floating corner chrome — no full-width header bar.
  Custom emerald/gold crest + WEX wordmark (drag handle) on the top-left,
  minimal window controls on the top-right. Middle stays 100% click-through.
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

<header class="chrome" class:home={isHome}>
  <div class="brand" data-tauri-drag-region aria-label="Wex">
    <svg class="crest" viewBox="0 0 28 28" aria-hidden="true">
      <defs>
        <linearGradient id="wexRim" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#f6da95" />
          <stop offset="52%" stop-color="#d29c46" />
          <stop offset="100%" stop-color="#8b5e1f" />
        </linearGradient>
        <linearGradient id="wexGem" x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0%" stop-color="#53df97" />
          <stop offset="48%" stop-color="#1e8e5a" />
          <stop offset="100%" stop-color="#0f5336" />
        </linearGradient>
      </defs>
      <polygon points="14,1.5 25,7.8 25,20.2 14,26.5 3,20.2 3,7.8" fill="url(#wexRim)" />
      <polygon points="14,3.4 23.2,8.7 23.2,19.3 14,24.6 4.8,19.3 4.8,8.7" fill="url(#wexGem)" />
      <polygon points="14,3.4 23.2,8.7 14,14 4.8,8.7" fill="#ffffff" fill-opacity="0.16" />
      <path
        d="M8.6 10.6L11.2 18.6L14 12.6L16.8 18.6L19.4 10.6"
        fill="none"
        stroke="#fbf4e4"
        stroke-width="2.15"
        stroke-linecap="square"
        stroke-linejoin="miter"
      />
    </svg>
    <span class="wordmark">WEX</span>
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
</header>

<style>
  .chrome {
    position: fixed;
    top: 12px;
    left: 18px;
    right: 12px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: transparent;
    pointer-events: none;
    z-index: 40;
  }

  .brand {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    padding: 3px 8px 3px 2px;
    pointer-events: auto;
    user-select: none;
    cursor: grab;
    filter: drop-shadow(0 2px 7px rgba(6, 5, 4, 0.78));
    transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1), filter 200ms ease;
  }
  .brand:hover {
    transform: translateY(-0.5px);
    filter: drop-shadow(0 3px 10px rgba(6, 5, 4, 0.86)) brightness(1.06);
  }
  .brand:active {
    cursor: grabbing;
  }

  .crest {
    width: 24px;
    height: 24px;
    flex-shrink: 0;
    pointer-events: none;
  }

  .wordmark {
    font-family: Georgia, Cambria, 'Times New Roman', serif;
    font-size: 15px;
    font-weight: 700;
    letter-spacing: 0.24em;
    line-height: 1;
    color: #f9f0de;
    text-shadow: 0 1px 0 rgba(56, 38, 12, 0.75);
    pointer-events: none;
  }

  .winctl {
    display: flex;
    align-items: center;
    gap: 2px;
    pointer-events: auto;
  }
  .winctl button {
    width: 30px;
    height: 28px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: rgba(255, 255, 255, 0.8);
    filter: drop-shadow(0 1px 4px rgba(0, 0, 0, 0.72));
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
