<!--
  Physical dark-slate notice board face shown on each wooden Minecraft board
  in the courtyard when that tab is NOT currently focused. Matches the exact
  unscaled pixel dimensions of Wex_Screen_* in wex_scene.glb; clicking flies
  the camera straight to that board.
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
        line: activeBuild?.installed ? t('shell.play') : t('home.not_installed_short'),
        cta: t('shell.play'),
      };
    }
    if (kind === 'servers') {
      return {
        eyebrow: activeBuild ? `WEX ${activeBuild.id}` : 'WEX',
        title: t('shell.nav_servers'),
        line: t('servers2.subtitle', { ver: activeBuild?.id ?? '' }),
        cta: t('home.join'),
      };
    }
    if (kind === 'friends') {
      const online = friendsLive.friends.filter((f) => f.status !== 'offline').length;
      return {
        eyebrow: t('friends2.tab_rooms'),
        title: t('shell.nav_friends'),
        line: online > 0 ? `${online} ${t('shell.online')}` : t('friends2.subtitle'),
        cta: t('friends2.tab_friends'),
      };
    }
    if (kind === 'wardrobe') {
      return {
        eyebrow: builds.playerName || 'Player',
        title: t('shell.nav_wardrobe'),
        line: t('wardrobe2.tab_skins') + ' · ' + t('wardrobe2.tab_capes'),
        cta: t('wardrobe2.upload'),
      };
    }
    return {
      eyebrow: 'WEX',
      title: t('shell.nav_options'),
      line: t('settings2.subtitle'),
      cta: t('settings2.sec_game'),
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

<button type="button" class="slate-preview" class:portrait={kind === 'wardrobe'} class:wide={kind === 'options'} onclick={open}>
  <span class="top-row">
    <span class="eyebrow">{meta.eyebrow}</span>
    <span class="lamp-dot" aria-hidden="true"></span>
  </span>
  <span class="big-title">{meta.title}</span>
  <span class="sub">{meta.line}</span>
  <span class="cta">{meta.cta} →</span>
</button>

<style>
  .slate-preview {
    width: 524px;
    height: 340px;
    padding: 34px 36px;
    border: 0;
    border-radius: 3px;
    background: rgba(10, 13, 19, 0.72);
    box-shadow: inset 0 1px 0 rgba(255, 214, 148, 0.22);
    color: #fff;
    font: inherit;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: flex-start;
    text-align: left;
    gap: 14px;
    cursor: pointer;
    transition: background-color 220ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 220ms ease;
  }
  .slate-preview.wide {
    width: 540px;
    height: 346px;
  }
  .slate-preview.portrait {
    width: 320px;
    height: 400px;
    padding: 30px 26px;
    align-items: center;
    text-align: center;
  }
  .slate-preview:hover {
    background: rgba(16, 20, 30, 0.84);
    box-shadow: inset 0 1px 0 rgba(255, 224, 168, 0.45);
  }
  .slate-preview:hover .cta {
    transform: translateX(4px);
    color: #fff;
  }
  .top-row {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .portrait .top-row {
    justify-content: center;
    gap: 8px;
  }
  .eyebrow {
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: rgba(255, 206, 132, 0.88);
  }
  .lamp-dot {
    width: 9px;
    height: 9px;
    border-radius: 999px;
    background: #fbbf24;
    box-shadow: 0 0 14px rgba(251, 191, 36, 0.85);
  }
  .big-title {
    font-size: 56px;
    font-weight: 800;
    letter-spacing: -0.04em;
    line-height: 1;
    color: #fff;
  }
  .portrait .big-title {
    font-size: 40px;
  }
  .sub {
    font-size: 16px;
    color: rgba(255, 255, 255, 0.68);
    max-width: 400px;
    line-height: 1.4;
  }
  .cta {
    margin-top: 8px;
    font-size: 15px;
    font-weight: 600;
    color: rgba(255, 214, 148, 0.92);
    transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1), color 180ms ease;
  }
</style>
