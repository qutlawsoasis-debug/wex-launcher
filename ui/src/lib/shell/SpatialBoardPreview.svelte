<!--
  Lightweight boxless floating 3D board shown at each world-space anchor when
  that tab is NOT currently focused. Clicking it flies the camera straight there.
  Zero extra IPC requests, zero timers, zero backdrop-filter.
-->
<script lang="ts">
  import { builds } from './builds.svelte';
  import { friendsLive } from '../services/friendsLive';
  import { router, buildRoute } from './router.svelte';
  import { t } from '../i18n';

  interface Props {
    kind: 'builds' | 'servers' | 'friends' | 'wardrobe' | 'options';
  }

  let { kind }: Props = $props();

  const activeBuild = $derived(
    builds.list.find((b) => b.id === builds.selectedId) ?? builds.list[0] ?? null
  );

  const meta = $derived.by(() => {
    if (kind === 'builds') {
      return {
        eyebrow: t('shell.builds'),
        title: activeBuild ? `Wex ${activeBuild.id}` : 'Wex',
        tabs: [t('build.tab_mods'), t('build.tab_worlds'), t('build.tab_shaders')],
        line: activeBuild?.installed ? t('shell.play') : t('home.not_installed_short'),
      };
    }
    if (kind === 'servers') {
      return {
        eyebrow: activeBuild ? `WEX ${activeBuild.id}` : 'WEX',
        title: t('shell.nav_servers'),
        tabs: [],
        line: t('servers2.subtitle', { ver: activeBuild?.id ?? '' }),
      };
    }
    if (kind === 'friends') {
      const online = friendsLive.friends.filter((f) => f.status !== 'offline').length;
      return {
        eyebrow: t('friends2.tab_rooms'),
        title: t('shell.nav_friends'),
        tabs: [t('friends2.tab_friends'), t('friends2.tab_rooms'), t('friends2.tab_server')],
        line: online > 0 ? `${online} ${t('shell.online')}` : t('friends2.subtitle'),
      };
    }
    if (kind === 'wardrobe') {
      return {
        eyebrow: builds.playerName || 'Player',
        title: t('shell.nav_wardrobe'),
        tabs: [t('wardrobe2.tab_skins'), t('wardrobe2.tab_capes'), t('wardrobe2.tab_profile')],
        line: t('wardrobe2.upload'),
      };
    }
    return {
      eyebrow: 'WEX',
      title: t('shell.nav_options'),
      tabs: [t('acc.section'), t('settings2.sec_game'), t('settings2.sec_gfx')],
      line: t('settings2.subtitle'),
    };
  });

  function open() {
    if (kind === 'builds') {
      if (activeBuild) router.go(buildRoute(activeBuild.id));
    } else {
      router.go(kind);
    }
  }
</script>

<button type="button" class="board-ghost" class:align-right={kind === 'wardrobe'} onclick={open}>
  <span class="eyebrow">{meta.eyebrow}</span>
  <span class="title">{meta.title}</span>
  {#if meta.tabs.length}
    <span class="ghost-tabs">
      {#each meta.tabs as label, i (label)}
        <span class:on={i === 0}>{label}</span>
      {/each}
    </span>
  {/if}
  <span class="ghost-line">{meta.line}</span>
</button>

<style>
  .board-ghost {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
    min-width: 280px;
    max-width: 420px;
    padding: 16px 24px 16px 22px;
    border: 0;
    background: transparent;
    color: #fff;
    text-align: left;
    cursor: pointer;
    font: inherit;
    text-shadow:
      0 4px 24px rgba(0, 0, 0, 0.72),
      0 1px 4px rgba(0, 0, 0, 0.85);
    transition: opacity 180ms ease;
  }
  .board-ghost::before {
    content: '';
    position: absolute;
    inset: -52px -72px;
    background: radial-gradient(ellipse at center, rgba(6, 8, 14, 0.50) 0%, rgba(6, 8, 14, 0.22) 48%, transparent 78%);
    pointer-events: none;
    z-index: -1;
  }
  .board-ghost::after {
    content: '';
    position: absolute;
    left: 0;
    top: 8%;
    bottom: 8%;
    width: 1px;
    background: linear-gradient(to bottom, transparent, rgba(255, 255, 255, 0.55) 28%, rgba(255, 255, 255, 0.55) 72%, transparent);
    pointer-events: none;
  }
  .board-ghost.align-right {
    align-items: flex-end;
    text-align: right;
    padding: 16px 22px 16px 24px;
  }
  .board-ghost.align-right::after {
    left: auto;
    right: 0;
  }
  .board-ghost:hover .title {
    opacity: 1;
    transform: translateX(3px);
  }
  .board-ghost.align-right:hover .title {
    transform: translateX(-3px);
  }
  .eyebrow {
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: rgba(255, 255, 255, 0.65);
  }
  .title {
    font-size: 38px;
    font-weight: 800;
    letter-spacing: -0.04em;
    line-height: 1;
    color: #fff;
    transition: transform 160ms ease;
  }
  .ghost-tabs {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 16px;
    font-size: 13px;
    color: rgba(255, 255, 255, 0.56);
    padding-bottom: 6px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.14);
  }
  .ghost-tabs .on {
    color: #fff;
    font-weight: 600;
  }
  .ghost-line {
    font-size: 13px;
    color: rgba(255, 255, 255, 0.72);
    max-width: 340px;
  }
</style>
