<!--
  Build page (reference: V.build). Header in the build's colour with the version
  set large, facts, tabs: Mods, Worlds, the workshop (resource packs, shaders,
  screenshots, backups — owner decision) and Build settings.
  HIG › Tab views: tabs switch sections of one place, the selected one is marked
  by a gliding underline; arrow keys move between tabs.
-->
<script lang="ts">
  import { builds, coverVar } from '../../shell/builds.svelte';
  import { launch, readiness } from '../../shell/launch.svelte';
  import { toasts } from '../../shell/toast.svelte';
  import { indicator } from '../../shell/indicator';
  import { formatError } from '../../design/errors';
  import { motionReduced, WexMotion } from '../../design/wex-tokens';
  import { t, tn } from '../../i18n';
  import { build, buildIntent, BUILD_TABS, type BuildTab } from './build.svelte';
  import ModsTab from './ModsTab.svelte';
  import WorldsTab from './WorldsTab.svelte';
  import PacksTab from './PacksTab.svelte';
  import ShadersTab from './ShadersTab.svelte';
  import ShotsTab from './ShotsTab.svelte';
  import BackupsTab from './BackupsTab.svelte';
  import SettingsTab from './SettingsTab.svelte';

  interface Props {
    version: string;
  }

  let { version }: Props = $props();
  let tab = $state<BuildTab>(buildIntent.tab ?? 'mods');
  buildIntent.tab = null;

  const b = $derived(builds.list.find((x) => x.id === version));
  const selected = $derived(builds.selectedId === version);

  const TAB_LABEL: Record<BuildTab, string> = {
    mods: 'build.tab_mods',
    worlds: 'build.tab_worlds',
    packs: 'build.tab_packs',
    shaders: 'build.tab_shaders',
    shots: 'build.tab_shots',
    backups: 'build.tab_backups',
    settings: 'build.tab_settings',
  };

  $effect(() => {
    build.open(version);
    void build.loadBasics();
  });

  $effect(() => {
    const current = tab;
    void build.version;
    void build.loadTab(current);
  });

  // In a narrow window the tab row scrolls; keep the chosen tab in view.
  $effect(() => {
    document.getElementById(`btab-${tab}`)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  });

  async function select() {
    try {
      await builds.select(version);
      toasts.show(t('shell.build_selected', { ver: version }));
    } catch (e) {
      toasts.show(t('shell.select_failed'), formatError(e, 'settings').description);
    }
  }

  async function play() {
    if (launch.busy) return;
    if (!selected) await select();
    if (builds.selectedId === version) void launch.start();
  }

  function onTabKey(e: KeyboardEvent) {
    const i = BUILD_TABS.indexOf(tab);
    let next = -1;
    if (e.key === 'ArrowRight') next = (i + 1) % BUILD_TABS.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + BUILD_TABS.length) % BUILD_TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = BUILD_TABS.length - 1;
    if (next < 0) return;
    e.preventDefault();
    tab = BUILD_TABS[next];
    (e.currentTarget as HTMLElement).querySelector<HTMLButtonElement>(`#btab-${tab}`)?.focus();
  }

  /** Numbers count up once when the page opens (reference: data-count), not under Reduce Motion. */
  function countUp(node: HTMLElement, to: number) {
    if (motionReduced() || !to) return;
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / WexMotion.ms.countUp);
      node.textContent = String(Math.round(to * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    node.textContent = '0';
    raf = requestAnimationFrame(step);
    return { destroy: () => cancelAnimationFrame(raf) };
  }
</script>

<section class="build-shell">
  <header class="build-bar">
    <div class="build-id">
      <h1>{t('shell.build_name', { ver: version })}</h1>
      <p class="build-meta">
        {#if b}<span>{b.java !== null ? t('build.head_meta', { java: b.java }) : t('home.fabric')}</span>{/if}
        {#if build.mods}<span>· {build.mods.length} {tn('build.fact_mods', build.mods.length)}</span>{/if}
        {#if build.worlds}<span>· {build.worlds.length} {tn('build.fact_worlds', build.worlds.length)}</span>{/if}
        {#if builds.ramMb}<span>· {t('shell.gb', { n: Math.round(builds.ramMb / 1024) })}</span>{/if}
      </p>
    </div>
    <div class="hero-actions">
      {#if !selected}
        <button type="button" class="btn" disabled={launch.busy} onclick={select}>{t('build.select_for_launch')}</button>
      {/if}
      <button type="button" class="btn blue big" disabled={launch.busy} onclick={play}>
        <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 1v8l7-4z" /></svg>{t('shell.play')}
      </button>
    </div>
  </header>

  <div class="build-tabs-wrap">
    <!-- svelte-ignore a11y_interactive_supports_focus -->
    <div class="tabs" role="tablist" aria-label={t('shell.build_tabs')} tabindex="-1" onkeydown={onTabKey} use:indicator={{ selector: '[aria-selected="true"]', key: tab, kind: 'underline' }}>
      {#each BUILD_TABS as id (id)}
        <button
          type="button"
          role="tab"
          id="btab-{id}"
          aria-selected={tab === id}
          aria-controls="bpanel"
          tabindex={tab === id ? 0 : -1}
          onclick={() => (tab = id)}>{t(TAB_LABEL[id])}</button
        >
      {/each}
    </div>
    <div class="panel-body" id="bpanel" role="tabpanel" aria-labelledby="btab-{tab}">
      {#key tab}
      <div class="btab-anim">
      {#if tab === 'mods'}<ModsTab />
      {:else if tab === 'worlds'}<WorldsTab />
      {:else if tab === 'packs'}<PacksTab />
      {:else if tab === 'shaders'}<ShadersTab />
      {:else if tab === 'shots'}<ShotsTab />
      {:else if tab === 'backups'}<BackupsTab />
      {:else}<SettingsTab {version} />{/if}
      </div>
      {/key}
    </div>
  </div>
</section>

<style>
  @keyframes bTabSlide {
    0% { opacity: 0; transform: translateY(8px); }
    100% { opacity: 1; transform: translateY(0); }
  }
  .btab-anim {
    animation: bTabSlide 300ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }
  .build-shell {
    width: 100%;
    height: 100%;
    overflow-y: auto;
    padding: 18px 22px 16px;
    border-radius: 3px;
    background: transparent;
    border: 0;
    box-shadow: none;
    display: flex;
    flex-direction: column;
    gap: 10px;
    scrollbar-width: thin;
    scrollbar-color: rgba(255, 255, 255, 0.18) transparent;
  }
  .build-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }
  .build-id h1 {
    font-size: 26px;
    font-weight: 800;
    letter-spacing: -0.03em;
    line-height: 1.05;
    color: #fff;
  }
  .build-meta {
    margin: 4px 0 0;
    font-size: 12px;
    color: rgba(255, 214, 148, 0.80);
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .hero-actions {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .build-tabs-wrap {
    display: flex;
    flex-direction: column;
  }
  .panel-body {
    margin-top: 14px;
  }
</style>
