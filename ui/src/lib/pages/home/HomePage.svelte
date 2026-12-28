<!--
  Home — pure, calm, single-focus launcher.
  Zero admin panels, zero stat boxes, zero gradients, zero clutter.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { builds, type Build } from '../../shell/builds.svelte';
  import { launch } from '../../shell/launch.svelte';
  import { network } from '../../design/network.svelte';
  import { toasts } from '../../shell/toast.svelte';
  import { formatError } from '../../design/errors';
  import { worldCharacter } from '../../shell/worldCharacter.svelte';
  import { t, tn } from '../../i18n';

  let fallbackReady = $state(false);
  onMount(() => {
    const id = window.setTimeout(() => (fallbackReady = true), 2600);
    return () => window.clearTimeout(id);
  });
  const stageReady = $derived(worldCharacter.sceneReady || fallbackReady);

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

  let verDir = $state<1 | -1>(1);
  let prevVerText = $state('');
  let verSeq = $state(0);
  let verListEl: HTMLElement | undefined = $state();
  let indLeft = $state(0);
  let indWidth = $state(0);

  const displayVer = $derived(activeBuild ? activeBuild.id : builds.loaded ? 'Wex' : '');
  const verChars = $derived(displayVer.split(''));

  $effect(() => {
    const id = builds.selectedId;
    void builds.list.length;
    if (!verListEl) return;
    const btn = verListEl.querySelector<HTMLButtonElement>(`[data-ver="${id}"]`);
    if (btn) {
      indLeft = btn.offsetLeft;
      indWidth = btn.offsetWidth;
    }
  });

  async function choose(b: Build) {
    if (launch.busy || b.id === builds.selectedId) return;
    prevVerText = displayVer;
    verSeq += 1;
    const i0 = builds.list.findIndex((x) => x.id === builds.selectedId);
    const i1 = builds.list.findIndex((x) => x.id === b.id);
    verDir = i1 >= i0 ? 1 : -1;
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
  <div class="center" class:ready={stageReady}>
    {#if builds.list.length > 1}
      <div class="versions" role="tablist" aria-label={t('shell.builds')} bind:this={verListEl}>
        {#each builds.list as b (b.id)}
          <button
            type="button"
            role="tab"
            data-ver={b.id}
            aria-selected={b.id === builds.selectedId}
            class:active={b.id === builds.selectedId}
            disabled={launch.busy}
            onclick={() => choose(b)}
          >
            {b.id}
          </button>
        {/each}
        {#if indWidth > 0}
          <span
            class="ver-ind"
            aria-hidden="true"
            style="transform: translateX({indLeft}px); width: {indWidth}px;"
          ></span>
        {/if}
      </div>
    {/if}

    <div class="ver-title-wrap">
      {#if displayVer}
        <h1 class="ver-digits" aria-label={displayVer}>
          {#each verChars as ch, idx (idx)}
            {@const oldCh = prevVerText[idx] ?? ''}
            {@const changed = verSeq > 0 && prevVerText !== '' && prevVerText !== displayVer && oldCh !== ch}
            <span class="digit-slot" class:rolling={changed} aria-hidden="true">
              {#if changed}
                {#key `${verSeq}-${idx}-out`}
                  <span class="digit-char digit-out" class:down={verDir < 0}>{oldCh}</span>
                {/key}
                {#key `${verSeq}-${idx}-in`}
                  <span class="digit-char digit-in" class:down={verDir < 0}>{ch}</span>
                {/key}
              {:else}
                <span class="digit-char">{ch}</span>
              {/if}
            </span>
          {/each}
        </h1>
      {/if}
    </div>

    {#if statusLine}
      {#key statusLine}
        <p class="status status-fade">
          <span class="dot" class:ok={activeBuild?.installed} aria-hidden="true"></span>
          <span>{statusLine}</span>
        </p>
      {/key}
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
</div>

<style>
  .stage {
    position: relative;
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 0 32px;
    background: transparent;
    pointer-events: none;
  }

  .center {
    position: relative;
    z-index: 12;
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    gap: 18px;
    width: 100%;
    max-width: 480px;
    pointer-events: none;
    opacity: 0;
    transform: translateY(10px);
    transition: opacity 380ms cubic-bezier(0.22, 1, 0.36, 1), transform 380ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .center.ready {
    opacity: 1;
    transform: translateY(0);
  }

  .versions {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 20px;
    pointer-events: auto;
    padding-bottom: 4px;
  }

  .ver-ind {
    position: absolute;
    left: 0;
    bottom: 0;
    height: 2px;
    border-radius: 2px;
    background: linear-gradient(90deg, #e6aa52, #f5cf84);
    box-shadow: 0 0 10px rgba(230, 170, 82, 0.55);
    transition: transform 380ms cubic-bezier(0.22, 1, 0.36, 1), width 380ms cubic-bezier(0.22, 1, 0.36, 1);
    pointer-events: none;
  }

  .versions button {
    border: 0;
    background: transparent;
    padding: 4px 2px;
    font: inherit;
    font-size: 13px;
    font-weight: 500;
    color: rgba(255, 255, 255, 0.70);
    text-shadow: 0 1px 8px rgba(0, 0, 0, 0.65);
    cursor: pointer;
    transition: color 200ms ease, transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .versions button:hover:not(:disabled) {
    color: rgba(255, 255, 255, 0.96);
    transform: translateY(-1px);
  }
  .versions button.active {
    color: #f7f1e6;
    font-weight: 700;
  }
  .versions button:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .ver-title-wrap {
    overflow: visible;
    padding: 4px 10px;
  }

  @keyframes digitInUp {
    0% { opacity: 0; transform: translateY(52%); }
    100% { opacity: 1; transform: translateY(0); }
  }
  @keyframes digitOutUp {
    0% { opacity: 1; transform: translateY(0); }
    100% { opacity: 0; transform: translateY(-52%); }
  }
  @keyframes digitInDown {
    0% { opacity: 0; transform: translateY(-52%); }
    100% { opacity: 1; transform: translateY(0); }
  }
  @keyframes digitOutDown {
    0% { opacity: 1; transform: translateY(0); }
    100% { opacity: 0; transform: translateY(52%); }
  }
  @keyframes statusFade {
    0% { opacity: 0; }
    100% { opacity: 1; }
  }

  h1.ver-digits {
    margin: 0;
    display: inline-flex;
    align-items: baseline;
    font-size: clamp(68px, 11vw, 112px);
    font-weight: 800;
    font-variant-numeric: tabular-nums;
    letter-spacing: -0.03em;
    line-height: 0.96;
    color: #f7f1e6;
    text-shadow: 0 5px 28px rgba(10, 8, 6, 0.62);
  }

  .digit-slot {
    position: relative;
    display: inline-grid;
    overflow: hidden;
    line-height: 1.04;
    padding: 4px 0;
  }
  .digit-slot.rolling {
    mask-image: linear-gradient(to bottom, transparent 0%, #000 16%, #000 84%, transparent 100%);
    -webkit-mask-image: linear-gradient(to bottom, transparent 0%, #000 16%, #000 84%, transparent 100%);
  }
  .digit-char {
    grid-area: 1 / 1;
    display: inline-block;
    will-change: transform, opacity;
  }
  .digit-char.digit-in {
    animation: digitInUp 420ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }
  .digit-char.digit-in.down {
    animation-name: digitInDown;
  }
  .digit-char.digit-out {
    pointer-events: none;
    animation: digitOutUp 420ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }
  .digit-char.digit-out.down {
    animation-name: digitOutDown;
  }

  .status {
    margin: 0;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 14px;
    color: rgba(247, 241, 230, 0.92);
    text-shadow: 0 1px 10px rgba(10, 8, 6, 0.70);
  }
  .status.status-fade {
    animation: statusFade 340ms ease both;
  }

  .dot {
    width: 7px;
    height: 7px;
    border-radius: 2px;
    background: #e6aa52;
    flex: none;
  }
  .dot.ok {
    background: #58c242;
  }

  .play {
    margin-top: 12px;
    height: 46px;
    min-width: 196px;
    padding: 0 32px;
    border: 1px solid #1d4412;
    border-radius: 6px;
    background: #3c8527;
    color: #f7f4ec;
    box-shadow:
      inset 0 1px 0 rgba(168, 236, 134, 0.52),
      0 4px 0 #1f4b13,
      0 14px 32px rgba(0, 0, 0, 0.42);
    text-shadow: 0 1px 1px rgba(0, 0, 0, 0.45);
    font: inherit;
    font-size: 15px;
    font-weight: 700;
    letter-spacing: -0.01em;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 9px;
    cursor: pointer;
    pointer-events: auto;
    transition: background-color 140ms ease, transform 140ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 140ms ease;
  }
  .play:hover:not(:disabled) {
    background: #489a30;
    transform: translateY(-1px);
  }
  .play:active:not(:disabled) {
    transform: translateY(3px);
    box-shadow:
      inset 0 1px 0 rgba(168, 236, 134, 0.35),
      0 1px 0 #1f4b13;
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
</style>
