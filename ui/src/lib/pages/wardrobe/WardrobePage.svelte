<!--
  Wardrobe (reference: V.wardrobe). A 3D model of the player rendered with WebGL
  (skinview3d, skinGl.ts) from the real 64×64 skin: head with the hat layer, body,
  arms (wide or slim), legs, outer layers, cape, with perspective and light. Without
  WebGL the CSS-box model (skinRig.ts) is used instead. Drag to turn, ±90° buttons, auto-turn, poses
  (stands, walks, runs, waves), nickname above the head.
  Tabs: Skins (upload PNG 64×64 / 64×32, saved skins, arm model), Capes, Profile.
  Every change is put on through core (wardrobe_apply).
  HIG › Tab views; HIG › Segmented controls; HIG › Text fields; HIG › Motion.
-->
<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { builds } from '../../shell/builds.svelte';
  import { toasts } from '../../shell/toast.svelte';
  import { indicator } from '../../shell/indicator';
  import { pickImageFile } from '../../shell/filePick';
  import { formatError } from '../../design/errors';
  import { theme } from '../../design/theme.svelte';
  import { createDefaultSkinCanvas } from './defaultSkin';
  import { t } from '../../i18n';
  import { SkinStage, webglAvailable } from './skinGl';
  import { buildRig, drawThumb, loadImage, toSkinCanvas, isCapeSize, NICK_RE, U, type CapeTexture } from './skinRig';
  import { wardrobe, fileToBase64, looksSlim, safeName, type SavedSkin } from './wardrobe.svelte';
  import { worldCharacter } from '../../shell/worldCharacter.svelte';
  import { call } from '../../shell/ipc';
  import { accounts } from '../../shell/accounts.svelte';
  import { formatDate } from '../../shell/format';

  type Tab = 'skins' | 'capes' | 'profile';
  type Pose = 'idle' | 'walk' | 'run' | 'wave';

  let tab = $state<Tab>('skins');
  let pose = $state<Pose>('idle');
  let turn = $state(-24);
  let instant = $state(false);
  /** Explicit auto-turn from its button (normal speed). */
  let auto = $state(false);
  /** Until the user touches the model it turns slowly by itself. */
  let touched = $state(false);
  let rigEl: HTMLElement | undefined = $state();
  let glCanvas: HTMLCanvasElement | undefined = $state();
  /** The WebGL model once it is ready; null means the CSS model is shown. */
  let gl = $state<SkinStage | null>(null);
  let tex = $state<HTMLCanvasElement | null>(null);
  let cape = $state<CapeTexture | null>(null);
  let nick = $state('');
  let nickTouched = false;
  let nickOk = $state(true);
  let busy = $state(false);
  /** A licensed account's name comes from its Minecraft profile and cannot be edited here. */
  const nameLocked = $derived(accounts.active?.kind === 'microsoft');
  $effect(() => {
    if (nameLocked && accounts.active) nick = accounts.active.name;
  });

  /** Achievements are kept locally by core (social_list_achievements): definitions and progress. */
  interface Achievement {
    id: string;
    title: string;
    description: string;
    target: number;
    current: number;
    unlocked: boolean;
    unlockedAt: string | null;
  }
  let achievements = $state<Achievement[]>([]);
  let showAch = $state(false);
  const unlocked = $derived(achievements.filter((a) => a.unlocked).length);

  async function loadAchievements() {
    try {
      const r = await call<{
        achievements: Array<{ id: string; title: string; description: string; target: number }>;
        progress: Array<{ id: string; current: number; unlocked: boolean; unlocked_at?: string | null }>;
      }>('social_list_achievements', {});
      const prog = new Map((r?.progress ?? []).map((p) => [p.id, p]));
      achievements = (r?.achievements ?? []).map((d) => {
        const p = prog.get(d.id);
        return { ...d, current: p?.current ?? 0, unlocked: p?.unlocked ?? false, unlockedAt: p?.unlocked_at ?? null };
      });
    } catch {
      achievements = [];
    }
  }

  const slim = $derived(wardrobe.state.model === 'Slim');
  const skinLabel = $derived(wardrobe.state.skin_base64 ? wardrobe.state.skin_name || t('wardrobe2.skin') : t('wardrobe2.default_skin'));

  /**
   * Fit the model into the scene: it stands between the caption and the bottom bar
   * and shrinks with the window instead of the two columns falling apart.
   * Sets --k (scale) and --cy (model centre) on the scene.
   */
  function fitModel(node: HTMLElement) {
    if (typeof ResizeObserver === 'undefined') return;
    const fit = () => {
      const top = node.querySelector<HTMLElement>('.stage-top');
      const bar = node.querySelector<HTMLElement>('.stage-bar');
      const bandTop = (top ? top.offsetTop + top.offsetHeight : 0) + 44; // room for the nickname tag
      const bandBottom = (bar ? bar.offsetTop : node.clientHeight) - 20; // room for the floor shadow
      // 32 skin px tall; about 20 wide when turned (body plus arms in depth).
      const k = Math.max(0.4, Math.min(1, (bandBottom - bandTop) / (32 * U), (node.clientWidth - 40) / (20 * U)));
      node.style.setProperty('--k', k.toFixed(3));
      node.style.setProperty('--cy', `${Math.round((bandTop + bandBottom) / 2)}px`);
      // WebGL: the canvas fills the band between the caption and the bar.
      const glTop = top ? top.offsetTop + top.offsetHeight : 0;
      const glBottom = bar ? bar.offsetTop : node.clientHeight;
      node.style.setProperty('--gl-top', `${glTop}px`);
      node.style.setProperty('--gl-h', `${Math.max(0, glBottom - glTop)}px`);
      if (gl && glCanvas) gl.resize(node.clientWidth, Math.max(1, glBottom - glTop));
    };
    const ro = new ResizeObserver(fit);
    ro.observe(node);
    const bar = node.querySelector('.stage-bar');
    if (bar) ro.observe(bar);
    return { destroy: () => ro.disconnect() };
  }

  onMount(() => {
    let alive = true;
    if (glCanvas && webglAvailable()) {
      const cv = glCanvas;
      const stage = cv.closest<HTMLElement>('.stage3d')!;
      const h = parseFloat(stage.style.getPropertyValue('--gl-h')) || stage.clientHeight;
      SkinStage.create(cv, stage.clientWidth || 600, h || 400)
        .then((st) => {
          if (!alive) return st.dispose();
          gl = st;
          // The band may have changed while three.js loaded (fitModel ran before).
          const band = parseFloat(stage.style.getPropertyValue('--gl-h'));
          if (band > 0) st.resize(stage.clientWidth, band);
        })
        .catch(() => {
          // No WebGL after all: the CSS model stays.
        });
    }
    void loadAchievements();
    void wardrobe.load().then(() => {
      // Do not overwrite what the user has started typing.
      if (!nickTouched) nick = wardrobe.state.nickname || builds.playerName;
    });
    return () => {
      alive = false;
      gl?.dispose();
      gl = null;
    };
  });

  // Texture from the current skin; the standard look when no skin is set.
  $effect(() => {
    const b64 = wardrobe.state.skin_base64;
    const model = slim ? 'slim' : 'default';
    if (!b64) {
      tex = createDefaultSkinCanvas(model);
      return;
    }
    let alive = true;
    loadImage(`data:image/png;base64,${b64}`)
      .then((img) => alive && (tex = toSkinCanvas(img)))
      .catch(() => alive && (tex = createDefaultSkinCanvas(model)));
    return () => (alive = false);
  });

  $effect(() => {
    const b64 = wardrobe.state.cape_id === 'custom' ? wardrobe.state.cape_base64 : null;
    if (!b64) {
      cape = null;
      return;
    }
    let alive = true;
    loadImage(`data:image/png;base64,${b64}`)
      .then((img) => alive && (cape = { canvas: img, scale: Math.max(1, Math.round(img.width / 64)) }))
      .catch(() => alive && (cape = null));
    return () => (alive = false);
  });

  $effect(() => {
    if (!gl && rigEl && tex) buildRig(rigEl, tex, slim, cape);
  });

  // Sync worn skin, cape, arm model, and rotation to the live 3D character on the plaza.
  $effect(() => {
    worldCharacter.skinBase64 = wardrobe.state.skin_base64 ?? null;
    worldCharacter.capeBase64 = wardrobe.state.cape_id === 'custom' ? (wardrobe.state.cape_base64 ?? null) : null;
    worldCharacter.slim = slim;
  });
  $effect(() => {
    worldCharacter.turnDeg = turn;
  });

  // The WebGL model follows the same state as the CSS one.
  $effect(() => {
    if (gl && tex) gl.setSkin(tex, slim);
  });
  $effect(() => {
    if (gl) gl.setCape(cape ? cape.canvas : null);
  });
  $effect(() => {
    if (gl) gl.setTurn(turn, instant);
  });
  $effect(() => {
    if (gl) gl.setReducedMotion(theme.motionReduced);
  });
  $effect(() => {
    if (gl) gl.setPose(pose);
  });
  const tagName = $derived(nickOk ? nick || wardrobe.state.nickname : wardrobe.state.nickname);
  $effect(() => {
    if (gl) gl.setNick(tagName, getComputedStyle(document.documentElement).getPropertyValue('--font') || 'system-ui');
  });
  // Nothing to draw while the launcher idles or the window is hidden.
  $effect(() => {
    const st = gl;
    if (!st) return;
    const sync = () => st.setPaused(document.hidden || document.documentElement.classList.contains('app-idle'));
    const mo = new MutationObserver(sync);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    document.addEventListener('visibilitychange', sync);
    sync();
    return () => {
      mo.disconnect();
      document.removeEventListener('visibilitychange', sync);
    };
  });

  // Turning: drag, buttons, auto-turn (requestAnimationFrame, stops when off or the page closes).
  let drag: { x: number; base: number } | null = null;
  function down(e: PointerEvent) {
    if ((e.target as HTMLElement).closest('button')) return;
    touched = true;
    auto = false;
    drag = { x: e.clientX, base: turn };
    instant = true;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  }
  function move(e: PointerEvent) {
    if (drag) turn = drag.base + (e.clientX - drag.x) * 0.6;
  }
  function up() {
    drag = null;
    instant = false;
  }
  function onStageKey(e: KeyboardEvent) {
    if (e.key === 'ArrowLeft') turn -= 15;
    else if (e.key === 'ArrowRight') turn += 15;
    else return;
    touched = true;
    e.preventDefault();
  }

  /** The ±90° buttons: an explicit turn ends the idle spin. */
  function turnBy(deg: number) {
    touched = true;
    auto = false;
    turn += deg;
  }

  let raf = 0;
  $effect(() => {
    // Explicit auto-turn at 30°/s; before the model is touched a slow idle spin at 12°/s.
    // No idle spin under Reduce Motion / Animations off, or while the launcher idles.
    const idleSpin = !touched && !theme.motionReduced;
    if (!auto && !idleSpin) return;
    const speed = auto ? 0.03 : 0.012;
    let last = performance.now();
    instant = true;
    const step = (now: number) => {
      if (!document.documentElement.classList.contains('app-idle')) turn += (now - last) * speed;
      last = now;
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      instant = false;
    };
  });
  onDestroy(() => cancelAnimationFrame(raf));

  /** Show the back so the cape is visible (reference). */
  function faceBack() {
    turn = Math.round((turn - 180) / 360) * 360 + 180;
  }

  async function put(patch: Parameters<typeof wardrobe.apply>[0], done?: string) {
    busy = true;
    try {
      await wardrobe.apply(patch);
      if (done) toasts.show(done);
    } catch (e) {
      toasts.show(t('wardrobe2.apply_failed'), formatError(e, 'general').description);
    } finally {
      busy = false;
    }
  }

  async function uploadSkin() {
    const file = await pickImageFile();
    if (!file) return;
    try {
      const raw = await fileToBase64(file);
      const img = await loadImage(`data:image/png;base64,${raw}`);
      if (img.width !== 64 || (img.height !== 64 && img.height !== 32)) {
        toasts.show(t('wardrobe2.bad_size', { w: img.width, h: img.height }));
        return;
      }
      const b64 = await wardrobe.prepareSkin(raw);
      const cv = toSkinCanvas(await loadImage(`data:image/png;base64,${b64}`));
      const ctx = cv.getContext('2d');
      const model = ctx && looksSlim(ctx) ? 'Slim' : 'Classic';
      await put({ skin_base64: b64, skin_name: safeName(file.name), model }, t('wardrobe2.skin_on'));
      void wardrobe.loadSaved();
    } catch (e) {
      toasts.show(t('wardrobe2.bad_skin'), formatError(e, 'general').description);
    }
  }

  function wearSaved(s: SavedSkin) {
    if (!s.base64) return;
    void put({ skin_base64: s.base64, skin_name: s.name, model: s.model }, t('wardrobe2.skin_on'));
  }

  async function uploadCape() {
    const file = await pickImageFile();
    if (!file) return;
    try {
      const b64 = await fileToBase64(file);
      const img = await loadImage(`data:image/png;base64,${b64}`);
      if (!isCapeSize(img.width, img.height)) {
        toasts.show(t('wardrobe2.bad_cape', { w: img.width, h: img.height }));
        return;
      }
      await put({ cape_id: 'custom', cape_name: safeName(file.name), cape_base64: b64 }, t('wardrobe2.cape_on'));
      faceBack();
    } catch (e) {
      toasts.show(t('wardrobe2.bad_cape_file'), formatError(e, 'general').description);
    }
  }

  function chooseCape(id: 'none' | 'custom') {
    if (id === 'custom') {
      if (wardrobe.state.cape_base64) {
        void put({ cape_id: 'custom' }).then(faceBack);
      } else void uploadCape();
    } else void put({ cape_id: 'none', cape_name: '' });
  }

  let nickTimer: ReturnType<typeof setTimeout> | null = null;
  function onNick(e: Event) {
    nickTouched = true;
    nick = (e.currentTarget as HTMLInputElement).value;
    nickOk = NICK_RE.test(nick);
    if (nickTimer) clearTimeout(nickTimer);
    if (!nickOk || nick === wardrobe.state.nickname) return;
    nickTimer = setTimeout(async () => {
      try {
        await wardrobe.apply({ nickname: nick });
        await builds.saveSettings({ player_name: nick });
      } catch (e) {
        toasts.show(t('wardrobe2.apply_failed'), formatError(e, 'settings').description);
      }
    }, 600);
  }

  function thumb(node: HTMLCanvasElement, s: { b64: string | null; slim: boolean }) {
    const paint = async (p: { b64: string | null; slim: boolean }) => {
      const img = p.b64 ? await loadImage(`data:image/png;base64,${p.b64}`).catch(() => null) : null;
      const src = img ? toSkinCanvas(img) : createDefaultSkinCanvas(p.slim ? 'slim' : 'default');
      drawThumb(node, src, p.slim);
    };
    void paint(s);
    return { update: (n: typeof s) => void paint(n) };
  }

  function capeSwatch(node: HTMLCanvasElement, b64: string | null) {
    const paint = async (v: string | null) => {
      const c = node.getContext('2d');
      node.width = 10;
      node.height = 16;
      if (!c) return;
      c.clearRect(0, 0, 10, 16);
      if (!v) return;
      const img = await loadImage(`data:image/png;base64,${v}`).catch(() => null);
      if (!img) return;
      const k = Math.max(1, Math.round(img.width / 64));
      c.imageSmoothingEnabled = false;
      c.drawImage(img, 1 * k, 1 * k, 10 * k, 16 * k, 0, 0, 10, 16);
    };
    void paint(b64);
    return { update: (v: string | null) => void paint(v) };
  }

  const POSES: Array<[Pose, string]> = [
    ['idle', 'wardrobe2.pose_idle'],
    ['walk', 'wardrobe2.pose_walk'],
    ['run', 'wardrobe2.pose_run'],
    ['wave', 'wardrobe2.pose_wave'],
  ];
  const TABS: Array<[Tab, string]> = [
    ['skins', 'wardrobe2.tab_skins'],
    ['capes', 'wardrobe2.tab_capes'],
    ['profile', 'wardrobe2.tab_profile'],
  ];
</script>

<div class="wd2-live">
  <!-- Full-screen upper drag zone over the real 3D character standing in the open courtyard -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <section
    class="live-stage"
    aria-label={t('wardrobe2.stage')}
    tabindex="0"
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
    onkeydown={onStageKey}
  ></section>

  <!-- Fixed-size left Crafted Taiga sidebar matching ALL other tabs; right side stays wide open for Steve! -->
  <section class="wd-side-wrap">
    <div class="wd-side">
      <div class="wd-head">
        <div class="wd-title-row">
          <h1>{t('shell.nav_wardrobe')}</h1>
          <div class="wd-tools">
            <button type="button" class="icon-b" aria-label={t('wardrobe2.turn_left')} title={t('wardrobe2.turn_left')} onclick={() => turnBy(-90)}>
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 4.5H2.5v-3M3 4.8A5.5 5.5 0 1 1 2.5 8" /></svg>
            </button>
            <button type="button" class="icon-b" aria-label={t('wardrobe2.turn_right')} title={t('wardrobe2.turn_right')} onclick={() => turnBy(90)}>
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10.5 4.5h3v-3M13 4.8A5.5 5.5 0 1 0 13.5 8" /></svg>
            </button>
            <button type="button" class="icon-b" aria-pressed={auto} aria-label={t('wardrobe2.auto_turn')} title={t('wardrobe2.auto_turn')} onclick={() => {
              touched = true;
              auto = !auto;
            }}>
              <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="3" width="10" height="10" rx="1" /><path d="M8 5.5v2.7l2 1.2" /></svg>
            </button>
          </div>
        </div>
        <div class="tabs" role="tablist" aria-label={t('shell.nav_wardrobe')} use:indicator={{ selector: '[aria-selected="true"]', key: tab, kind: 'underline' }}>
          {#each TABS as [id, label] (id)}
            <button type="button" role="tab" aria-selected={tab === id} onclick={() => (tab = id)}>{t(label)}</button>
          {/each}
        </div>
      </div>

      <div class="wd-body" role="tabpanel">
        {#key tab}
        <div class="tab-anim">
        {#if tab === 'skins'}
          <button type="button" class="upload-tile" onclick={uploadSkin} disabled={busy}>
            <span class="upload-ic" aria-hidden="true">
              <svg viewBox="0 0 16 16" shape-rendering="crispEdges"><path d="M7 11h2V6h2L8 2 5 6h2v5zM3 12h10v2H3v-2z" /></svg>
            </span>
            <div>
              <b>{t('wardrobe2.upload')}</b>
              <span>PNG 64×64 / 64×32</span>
            </div>
          </button>
          <div class="skin-grid-side">
            {#if !wardrobe.saved.some((s) => s.base64 && s.base64 === wardrobe.state.skin_base64)}
              <button type="button" class="skin-chip" aria-pressed="true">
                <canvas class="px" use:thumb={{ b64: wardrobe.state.skin_base64, slim }} aria-hidden="true"></canvas>
                <b>{skinLabel}</b>
                <span class="worn-label"><i></i>{t('wardrobe2.worn')}</span>
              </button>
            {/if}
            {#each wardrobe.saved as s (s.id)}
              {@const on = !!s.base64 && s.base64 === wardrobe.state.skin_base64}
              <button type="button" class="skin-chip" aria-pressed={on} disabled={!s.base64 || busy} onclick={() => wearSaved(s)}>
                <canvas class="px" use:thumb={{ b64: s.base64, slim: s.model === 'Slim' }} aria-hidden="true"></canvas>
                <b>{s.name}</b>
                <span class:worn-label={on}>{#if on}<i></i>{/if}{on ? t('wardrobe2.worn') : s.model === 'Slim' ? t('wardrobe2.model_slim') : t('wardrobe2.model_wide')}</span>
              </button>
            {/each}
          </div>
          <div class="arm-row">
            <div>
              <div class="l">{t('wardrobe2.arms')}</div>
              <div class="d">{t('wardrobe2.arms_d')}</div>
            </div>
            <div class="seg" role="group" aria-label={t('wardrobe2.arms')} use:indicator={{ selector: '[aria-pressed="true"]', key: slim }}>
              <button type="button" aria-pressed={!slim} disabled={busy} onclick={() => slim && put({ model: 'Classic' })}>{t('wardrobe2.model_wide')}</button>
              <button type="button" aria-pressed={slim} disabled={busy} onclick={() => !slim && put({ model: 'Slim' })}>{t('wardrobe2.model_slim')}</button>
            </div>
          </div>
        {:else if tab === 'capes'}
          <div class="cape-stack">
            <button type="button" class="cape-chip" aria-pressed={wardrobe.state.cape_id === 'custom'} disabled={busy} onclick={() => chooseCape('custom')}>
              <canvas class="cape-sw px" use:capeSwatch={wardrobe.state.cape_base64} aria-hidden="true"></canvas>
              <div>
                <b>{t('wardrobe2.cape_own')}</b>
                <span class:worn-label={wardrobe.state.cape_id === 'custom'}>{#if wardrobe.state.cape_id === 'custom'}<i></i>{/if}{wardrobe.state.cape_base64 ? wardrobe.state.cape_name || t('wardrobe2.cape_loaded') : t('wardrobe2.cape_upload')}</span>
              </div>
            </button>
            <button type="button" class="cape-chip" aria-pressed={wardrobe.state.cape_id !== 'custom'} disabled={busy} onclick={() => chooseCape('none')}>
              <span class="cape-sw none" aria-hidden="true"></span>
              <div>
                <b>{t('wardrobe2.cape_none')}</b>
                <span class:worn-label={wardrobe.state.cape_id !== 'custom'}>{#if wardrobe.state.cape_id !== 'custom'}<i></i>{/if}{t('wardrobe2.cape_none_d')}</span>
              </div>
            </button>
          </div>
          {#if wardrobe.state.cape_base64}
            <button type="button" class="btn blue cape-replace" disabled={busy} onclick={uploadCape}>{t('wardrobe2.cape_replace')}</button>
          {/if}
          <p class="hint">{t('wardrobe2.cape_hint')}</p>
        {:else}
          <div class="profile-stack">
            <div class="nick-box">
              <label class="l" for="wd-nick">{t('wardrobe2.nick')}</label>
              {#if nameLocked}
                <input id="wd-nick" class="field" value={accounts.active?.name ?? ''} readonly aria-readonly="true" aria-describedby="wd-nick-hint" />
                <div class="d" id="wd-nick-hint">{t('acc.ms_name_locked')}</div>
              {:else}
                <input id="wd-nick" class="field" class:bad={!nickOk} bind:value={nick} oninput={onNick} maxlength="16" autocomplete="off" spellcheck="false" aria-invalid={!nickOk} aria-describedby="wd-nick-hint" />
                <div class="d" class:bad={!nickOk} id="wd-nick-hint">{nickOk ? t('wardrobe2.nick_hint') : t('wardrobe2.nick_bad')}</div>
              {/if}
            </div>
            {#if achievements.length}
              <button type="button" class="ach-toggle" aria-expanded={showAch} aria-controls="ach-list" onclick={() => (showAch = !showAch)}>
                <span><b>{t('wardrobe2.achievements')}</b> · {t('wardrobe2.achievements_count', { n: unlocked, m: achievements.length })}</span>
                <svg class="chev" class:open={showAch} viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3l5 5-5 5" /></svg>
              </button>
            {/if}
          </div>
          {#if showAch && achievements.length}
            <div class="list" id="ach-list">
              {#each achievements as a (a.id)}
                <div class="lrow lrow-ach" class:done={a.unlocked}>
                  <span class="ach-ic" aria-hidden="true">
                    {#if a.unlocked}<svg viewBox="0 0 16 16"><path d="M3 8.5l3.2 3L13 4.5" /></svg>{/if}
                  </span>
                  <div>
                    <b>{a.title}</b>
                    <span>{a.description}</span>
                  </div>
                  {#if a.unlocked}
                    <span class="tag up">{a.unlockedAt ? t('wardrobe2.ach_got_on', { date: formatDate(a.unlockedAt) }) : t('wardrobe2.ach_got')}</span>
                  {:else}
                    <div class="ach-meter" role="progressbar" aria-label={a.title} aria-valuemin="0" aria-valuemax={a.target} aria-valuenow={Math.min(a.current, a.target)}>
                      <span>{t('wardrobe2.ach_progress', { n: Math.floor(Math.min(a.current, a.target)), m: a.target })}</span>
                      <i style:--w={(Math.min(a.current, a.target) / Math.max(1, a.target)).toFixed(3)}></i>
                    </div>
                  {/if}
                </div>
              {/each}
            </div>
          {/if}
        {/if}
        </div>
        {/key}
      </div>
    </div>
  </section>
</div>

<style>
  .page-title h1 {
    font-size: var(--t-t1);
    font-weight: var(--w-display);
    letter-spacing: -0.02em;
  }
  .page-title p {
    margin: 4px 0 0;
    color: var(--label-2);
  }
  .wd2 {
    display: grid;
    /* Two columns down to the minimum window (880 px): the scene shrinks, the panel keeps 300 px. */
    grid-template-columns: minmax(0, 1.15fr) minmax(300px, 1fr);
    gap: 20px;
    align-items: start;
  }
  .stage3d {
    position: relative;
    /* Fits the window height: 560 px at large sizes, 400 px at the minimum window. */
    height: clamp(400px, calc(100vh - 230px), 560px);
    container-type: size;
    border-radius: var(--r-l);
    overflow: hidden;
    background:
      radial-gradient(60% 50% at 50% 42%, var(--stage-a), transparent 70%),
      var(--card);
    box-shadow: inset 0 0 0 1px var(--edge);
    cursor: grab;
    touch-action: pan-y;
    user-select: none;
    perspective: 1400px;
  }
  .stage3d:active {
    cursor: grabbing;
  }
  .gl {
    position: absolute;
    left: 0;
    top: var(--gl-top, 0);
    width: 100%;
    height: var(--gl-h, 100%);
    opacity: 0;
    pointer-events: none;
    transition: opacity var(--dur-short) var(--ease);
  }
  .gl.on {
    opacity: 1;
  }
  .rig-wrap[hidden],
  .nametag[hidden] {
    display: none;
  }
  /* Under the WebGL model: the shadow sits at the feet near the bottom of the band. */
  .floor.gl-floor {
    top: calc(var(--gl-top, 0px) + var(--gl-h, 100%) * 0.9);
    scale: 1;
  }
  .rig-wrap {
    position: absolute;
    left: 50%;
    top: var(--cy, 53%);
    transform-style: preserve-3d;
    transform: rotateX(-8deg);
    scale: var(--k, 1);
  }
  .rig {
    position: relative;
    transform-style: preserve-3d;
    transform: rotateY(var(--turn, 0deg));
    transition: transform var(--dur-page) var(--ease);
  }
  .rig.now {
    transition: none;
  }
  .rig :global(.joint) {
    position: absolute;
    left: 0;
    top: 0;
    transform-style: preserve-3d;
  }
  .rig :global(.swing) {
    transform-style: preserve-3d;
    transform-origin: 0 0;
  }
  .rig :global(.box),
  .rig :global(.box-group) {
    position: absolute;
    left: 0;
    top: 0;
    transform-style: preserve-3d;
  }
  .rig :global(.box-group > .box) {
    transform: none !important;
  }
  .rig :global(.face) {
    position: absolute;
    left: 0;
    top: 0;
    image-rendering: pixelated;
    backface-visibility: hidden;
  }
  .rig :global(.overlay .face) {
    backface-visibility: visible;
  }
  /* Poses: joints swing around the shoulder and hip (reference). */
  .rig.pose-walk :global(.j-armR .swing),
  .rig.pose-walk :global(.j-legL .swing) {
    animation: swingA 1s ease-in-out infinite;
  }
  .rig.pose-walk :global(.j-armL .swing),
  .rig.pose-walk :global(.j-legR .swing) {
    animation: swingB 1s ease-in-out infinite;
  }
  .rig.pose-run :global(.j-armR .swing),
  .rig.pose-run :global(.j-legL .swing) {
    animation: swingA2 0.56s ease-in-out infinite;
  }
  .rig.pose-run :global(.j-armL .swing),
  .rig.pose-run :global(.j-legR .swing) {
    animation: swingB2 0.56s ease-in-out infinite;
  }
  .rig.pose-wave :global(.j-armR .swing) {
    animation: wave 1.1s ease-in-out infinite;
  }
  .rig :global(.j-cape .swing) {
    transition: transform var(--dur-page) var(--ease);
  }
  .rig.pose-idle :global(.j-cape .swing),
  .rig.pose-wave :global(.j-cape .swing) {
    transform: rotateX(-6deg);
  }
  .rig.pose-walk :global(.j-cape .swing) {
    transform: rotateX(-16deg);
  }
  .rig.pose-run :global(.j-cape .swing) {
    transform: rotateX(-38deg);
  }
  /* Breathing in the idle pose: head, body and arms rise a little and settle. The
     translate property is separate from transform, so it adds to the arm sway. */
  .rig.pose-idle :global(.j-head .swing),
  .rig.pose-idle :global(.j-body .swing),
  .rig.pose-idle :global(.j-cape .swing) {
    animation: breathe 3.2s ease-in-out infinite;
  }
  .rig.pose-idle :global(.j-armR .swing) {
    animation:
      idleR 3.2s ease-in-out infinite,
      breathe 3.2s ease-in-out infinite;
  }
  .rig.pose-idle :global(.j-armL .swing) {
    animation:
      idleL 3.2s ease-in-out infinite,
      breathe 3.2s ease-in-out infinite;
  }
  @keyframes breathe {
    0%,
    100% {
      translate: 0 0;
    }
    50% {
      translate: 0 -2px;
    }
  }
  @keyframes idleR {
    50% {
      transform: rotateZ(4deg);
    }
  }
  @keyframes idleL {
    50% {
      transform: rotateZ(-4deg);
    }
  }
  @keyframes swingA {
    0%,
    100% {
      transform: rotateX(32deg);
    }
    50% {
      transform: rotateX(-32deg);
    }
  }
  @keyframes swingB {
    0%,
    100% {
      transform: rotateX(-32deg);
    }
    50% {
      transform: rotateX(32deg);
    }
  }
  @keyframes swingA2 {
    0%,
    100% {
      transform: rotateX(58deg);
    }
    50% {
      transform: rotateX(-58deg);
    }
  }
  @keyframes swingB2 {
    0%,
    100% {
      transform: rotateX(-58deg);
    }
    50% {
      transform: rotateX(58deg);
    }
  }
  @keyframes wave {
    0%,
    100% {
      transform: rotateZ(150deg);
    }
    50% {
      transform: rotateZ(118deg);
    }
  }
  .floor {
    position: absolute;
    left: 50%;
    top: calc(var(--cy, 53%) + 16 * 11px * var(--k, 1));
    scale: var(--k, 1);
    width: 224px;
    height: 40px;
    margin-left: -112px;
    margin-top: -20px;
    border-radius: 50%;
    background: radial-gradient(var(--floor), transparent 70%);
    pointer-events: none;
  }
  .nametag {
    position: absolute;
    left: 50%;
    top: calc(var(--cy, 53%) - 16 * 11px * var(--k, 1) - 40px);
    transform: translateX(-50%);
    padding: 4px 12px;
    border-radius: var(--r-xs);
    background: var(--veil-strong);
    box-shadow: inset 0 0 0 1px var(--edge);
    font-weight: var(--w-semibold);
    font-size: var(--t-sub);
    white-space: nowrap;
    z-index: 2;
  }
  .stage-top {
    position: absolute;
    left: 20px;
    top: 16px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .stage-top b {
    font-weight: var(--w-bold);
  }
  .stage-top span {
    font-size: var(--t-foot);
    color: var(--label-2);
  }
  .stage-bar {
    position: absolute;
    left: 16px;
    right: 16px;
    bottom: 16px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    z-index: 2;
  }
  .stage-bar .seg {
    background: var(--veil-strong);
    box-shadow: inset 0 0 0 1px var(--edge);
  }
  .stage-tools {
    display: flex;
    gap: 4px;
    padding: 4px;
    border-radius: var(--r-s);
    background: var(--veil-strong);
    box-shadow: inset 0 0 0 1px var(--edge);
  }
  .icon-b {
    width: 32px;
    height: 32px;
    border-radius: var(--r-xs);
    display: grid;
    place-items: center;
    color: var(--label-2);
    transition:
      background-color var(--dur-micro),
      color var(--dur-micro);
  }
  .icon-b:hover {
    background: var(--fill-2);
    color: var(--label);
  }
  .icon-b[aria-pressed='true'] {
    background: var(--blue-tint);
    color: var(--blue-text);
  }
  .icon-b svg {
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
  }
  .wd-panel {
    border-radius: var(--r-l);
    background: var(--card);
    box-shadow: inset 0 0 0 1px var(--edge);
    padding: 4px 20px 20px;
    min-height: 560px;
  }
  .wd-panel .tabs {
    margin: 0 -4px;
  }
  .wd-body {
    padding-top: 16px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .drop {
    text-align: left;
    cursor: pointer;
  }
  .drop:hover {
    border-color: var(--blue-text);
    background: var(--blue-tint);
  }
  .skin-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
    gap: 8px;
  }
  /* Selection is a fill (AGENTS.md): the reference's 2 px ring is not used. */
  .skin-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 12px 4px 8px;
    border-radius: var(--r-m);
    background: var(--fill-3);
    transition:
      background-color var(--dur-micro),
      transform var(--dur-short) var(--ease);
  }
  .skin-card canvas {
    width: 40px;
    height: 80px;
    margin-bottom: 4px;
    image-rendering: pixelated;
    transition: transform var(--dur-short) var(--spring);
  }
  .skin-card:hover {
    background: var(--fill-2);
  }
  .skin-card:hover canvas {
    transform: translateY(-3px);
  }
  .skin-card b {
    font-size: var(--t-foot);
    font-weight: var(--w-semibold);
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .skin-card span {
    font-size: var(--t-cap);
    color: var(--label-3);
  }
  .skin-card[aria-pressed='true'] {
    background: var(--blue-tint);
  }
  .skin-card[aria-pressed='true'] span {
    color: var(--blue-text);
    font-weight: var(--w-semibold);
  }
  .wrow {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    padding-top: 16px;
    border-top: 1px solid var(--separator);
  }
  .wrow.col {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
    border-top: 0;
    padding-top: 0;
  }
  .wrow .l {
    font-weight: var(--w-medium);
  }
  .wrow .d,
  .hint {
    font-size: var(--t-foot);
    color: var(--label-2);
    margin: 0;
  }
  .d.bad {
    color: var(--red);
  }
  .ach-row {
    width: 100%;
    text-align: left;
    cursor: pointer;
  }
  .chev {
    width: 16px;
    height: 16px;
    fill: none;
    stroke: var(--label-3);
    stroke-width: 2;
    transition: transform var(--dur-short) var(--ease);
  }
  .chev.open {
    transform: rotate(90deg);
  }
  .lrow-ach {
    grid-template-columns: 28px minmax(0, 1fr) auto;
    min-height: 56px;
  }
  .ach-ic {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--fill-2);
  }
  .done .ach-ic {
    background: var(--green);
  }
  .ach-ic svg {
    width: 14px;
    height: 14px;
    fill: none;
    stroke: var(--cover-ink);
    stroke-width: 2.2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .tag.up {
    background: var(--blue-tint);
    color: var(--blue-text);
  }
  .ach-meter {
    display: grid;
    gap: 6px;
    width: 96px;
    font-size: var(--t-cap);
    color: var(--label-2);
    text-align: right;
  }
  .ach-meter i {
    display: block;
    height: 4px;
    border-radius: 2px;
    background: var(--fill-2);
    overflow: hidden;
  }
  .ach-meter i::after {
    content: '';
    display: block;
    height: 100%;
    background: var(--blue-text);
    transform: scaleX(var(--w));
    transform-origin: left;
  }
  .cape-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .cape-card {
    display: grid;
    grid-template-columns: 32px 1fr;
    grid-template-rows: auto auto;
    column-gap: 12px;
    align-items: center;
    text-align: left;
    padding: 12px;
    border-radius: var(--r-m);
    background: var(--fill-3);
    transition: background-color var(--dur-micro);
  }
  .cape-card:hover {
    background: var(--fill-2);
  }
  .cape-card[aria-pressed='true'] {
    background: var(--blue-tint);
  }
  .cape-sw {
    grid-row: 1 / 3;
    width: 24px;
    height: 36px;
    border-radius: 3px;
    background: var(--fill);
    box-shadow: inset 0 0 0 1px var(--edge);
    image-rendering: pixelated;
  }
  .cape-sw.none {
    background: transparent;
  }
  .cape-card b {
    font-weight: var(--w-semibold);
    font-size: var(--t-sub);
  }
  .cape-card span:last-child {
    font-size: var(--t-cap);
    color: var(--label-3);
  }
  /* Narrow scene (minimum window): poses take the full width, the turn buttons go below. */
  @container (max-width: 340px) {
    .stage-bar {
      flex-direction: column;
      align-items: stretch;
      gap: 8px;
    }
    .stage-bar .seg {
      display: flex;
    }
    .stage-bar .seg button {
      flex: 1;
      padding: 0 6px;
    }
    .stage-tools {
      align-self: center;
    }
  }

  .wd2-live {
    position: relative;
    flex: 1;
    min-height: 0;
    height: 100%;
    display: flex;
    align-items: stretch;
  }
  .live-stage {
    position: relative;
    flex: 1;
    height: 100%;
    min-height: 0;
    display: flex;
    align-items: flex-end;
    justify-content: flex-start;
    padding: 0 24px 66px;
    cursor: grab;
    user-select: none;
    touch-action: pan-y;
    outline: none;
  }
  .live-stage:active {
    cursor: grabbing;
  }
  .live-hud {
    display: inline-flex;
    align-items: center;
    gap: 14px;
    padding: 6px 8px 6px 16px;
    border-radius: 999px;
    background: rgba(6, 8, 14, 0.36);
    border: 1px solid rgba(255, 255, 255, 0.16);
    text-shadow: 0 1px 6px rgba(0, 0, 0, 0.65);
  }
  .live-hud :global(.stage-tools) {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 0;
    background: transparent;
    box-shadow: none;
  }
  .live-hud :global(.icon-b) {
    width: 30px;
    height: 30px;
    border-radius: 999px;
    border: 0;
    background: rgba(255, 255, 255, 0.08);
    color: rgba(255, 255, 255, 0.88);
    display: grid;
    place-items: center;
    cursor: pointer;
    transition: background-color 140ms ease, color 140ms ease;
  }
  .live-hud :global(.icon-b:hover) {
    background: rgba(255, 255, 255, 0.18);
    color: #fff;
  }
  .live-hud :global(.icon-b[aria-pressed='true']) {
    background: #fafafa;
    color: #09090b;
  }
  .live-hud :global(.icon-b svg) {
    width: 14px;
    height: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
  }
  .live-meta {
    display: flex;
    align-items: baseline;
    gap: 8px;
  }
  .live-meta b {
    font-size: 13px;
    font-weight: 600;
    color: #fafafa;
  }
  .live-meta span {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.62);
  }
  /* Full-screen stage hosting the 3D spatial Wardrobe anchor without TopNav clipping. */
  @keyframes wdSideSnap {
    0% { opacity: 0; transform: translateX(-18px) scale(0.99); }
    100% { opacity: 1; transform: translateX(0) scale(1); }
  }
  @keyframes tabSlide {
    0% { opacity: 0; transform: translateY(6px); }
    100% { opacity: 1; transform: translateY(0); }
  }
  .tab-anim {
    display: flex;
    flex-direction: column;
    gap: 14px;
    animation: tabSlide 210ms cubic-bezier(0.16, 1, 0.3, 1) both;
  }
  .wd-side-wrap {
    position: fixed;
    left: 18px;
    top: 52px;
    width: min(410px, calc(100vw - 36px));
    max-height: calc(100vh - 112px);
    z-index: 25;
    pointer-events: auto;
    display: flex;
    align-items: flex-start;
    animation: wdSideSnap 260ms cubic-bezier(0.16, 1, 0.3, 1) both;
  }
  .wd-side {
    width: 100%;
    height: auto;
    max-height: calc(100vh - 112px);
    overflow-y: auto;
    overflow-x: hidden;
    padding: 20px 20px 18px;
    border-radius: 6px;
    background:
      repeating-linear-gradient(
        90deg,
        rgba(255, 232, 196, 0.015) 0px,
        rgba(255, 232, 196, 0.015) 2px,
        transparent 2px,
        transparent 5px
      ),
      linear-gradient(180deg, rgba(31, 25, 20, 0.92) 0%, rgba(19, 15, 12, 0.96) 100%);
    border: 1px solid #0c0907;
    box-shadow:
      0 22px 54px rgba(0, 0, 0, 0.54),
      0 3px 0 rgba(10, 8, 6, 0.72),
      inset 0 1px 0 rgba(244, 214, 168, 0.24),
      inset 1px 0 0 rgba(244, 214, 168, 0.08),
      inset 0 -1px 0 rgba(0, 0, 0, 0.45);
    color: #f4ede1;
    display: flex;
    flex-direction: column;
    gap: 14px;
    scrollbar-width: thin;
    scrollbar-color: rgba(230, 170, 82, 0.30) transparent;
  }
  .wd-head {
    display: flex;
    flex-direction: column;
    gap: 10px;
    border-bottom: 1px solid rgba(244, 218, 176, 0.12);
    padding-bottom: 0;
  }
  .wd-title-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .wd-title-row h1 {
    font-size: 24px;
    font-weight: 800;
    letter-spacing: -0.025em;
    color: #f7f1e6;
    margin: 0;
  }
  .wd-head :global(.tabs) {
    margin: 0;
    gap: 18px;
    box-shadow: none;
  }
  .wd-head :global(.tabs > .ind) {
    background: #e6aa52 !important;
    border-radius: 1px !important;
  }
  .wd-tools {
    display: flex;
    align-items: center;
    gap: 5px;
  }
  .wd-tools .icon-b {
    width: 30px;
    height: 30px;
    border-radius: 5px;
    border: 1px solid rgba(10, 8, 6, 0.55);
    background: rgba(244, 226, 198, 0.09);
    box-shadow: inset 0 1px 0 rgba(244, 226, 198, 0.14), 0 2px 0 rgba(10, 8, 6, 0.55);
    color: rgba(244, 237, 225, 0.88);
    display: grid;
    place-items: center;
    cursor: pointer;
    transition: background-color 120ms ease, transform 120ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .wd-tools .icon-b:hover {
    background: rgba(244, 226, 198, 0.18);
    transform: translateY(-1px);
  }
  .wd-tools .icon-b:active {
    transform: translateY(1px);
  }
  .wd-tools .icon-b[aria-pressed='true'] {
    background: #3c8527;
    border-color: #1d4412;
    color: #f7f4ec;
  }
  .wd-tools .icon-b svg {
    width: 14px;
    height: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.9;
    stroke-linecap: square;
  }
  .upload-tile {
    width: 100%;
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: 12px;
    padding: 11px 14px;
    border-radius: 5px;
    background: #3c8527;
    border: 1px solid #1d4412;
    box-shadow:
      inset 0 1px 0 rgba(168, 236, 134, 0.48),
      0 3px 0 #1f4b13,
      0 8px 18px rgba(0, 0, 0, 0.32);
    color: #f7f4ec;
    text-align: left;
    text-shadow: 0 1px 1px rgba(0, 0, 0, 0.42);
    cursor: pointer;
    transition: transform 120ms cubic-bezier(0.16, 1, 0.3, 1), background-color 120ms ease;
  }
  .upload-tile:hover:not(:disabled) {
    transform: translateY(-1px);
    background: #489a30;
  }
  .upload-tile:active:not(:disabled) {
    transform: translateY(2px);
    box-shadow: inset 0 1px 0 rgba(168, 236, 134, 0.32), 0 1px 0 #1f4b13;
  }
  .upload-tile b {
    display: block;
    font-size: 13px;
    font-weight: 700;
  }
  .upload-tile span:last-child {
    font-size: 11px;
    opacity: 0.82;
  }
  .upload-ic {
    width: 30px;
    height: 30px;
    border-radius: 4px;
    background: rgba(12, 26, 8, 0.28);
    display: grid;
    place-items: center;
    flex: none;
  }
  .upload-ic svg {
    width: 16px;
    height: 16px;
    fill: currentColor;
  }
  .skin-grid-side {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
  }
  .skin-chip {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    padding: 10px 6px 8px;
    border-radius: 5px;
    background: rgba(244, 226, 198, 0.05);
    border: 1px solid rgba(244, 218, 176, 0.12);
    color: #f4ede1;
    cursor: pointer;
    transition: background-color 120ms ease, border-color 120ms ease, transform 120ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .skin-chip:hover:not(:disabled) {
    background: rgba(244, 226, 198, 0.11);
    transform: translateY(-2px);
  }
  .skin-chip[aria-pressed='true'] {
    background: rgba(230, 170, 82, 0.14);
    border-color: #e6aa52;
  }
  .skin-chip canvas {
    width: 36px;
    height: 72px;
    image-rendering: pixelated;
    filter: drop-shadow(0 6px 12px rgba(0, 0, 0, 0.45));
  }
  .skin-chip b {
    font-size: 11.5px;
    font-weight: 600;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .skin-chip span {
    font-size: 10.5px;
    color: rgba(244, 230, 206, 0.58);
  }
  .arm-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding-top: 12px;
    border-top: 1px solid rgba(244, 218, 176, 0.11);
  }
  .arm-row .l {
    font-size: 13px;
    font-weight: 600;
    color: #f7f1e6;
  }
  .arm-row .d {
    font-size: 11.5px;
    color: rgba(244, 230, 206, 0.58);
  }
  .cape-stack {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .cape-replace {
    width: 100%;
    justify-content: center;
  }
  .cape-chip {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 14px;
    border-radius: 5px;
    background: rgba(244, 226, 198, 0.05);
    border: 1px solid rgba(244, 218, 176, 0.12);
    color: #f4ede1;
    text-align: left;
    cursor: pointer;
    transition: background-color 120ms ease, border-color 120ms ease, transform 120ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .cape-chip:hover {
    background: rgba(244, 226, 198, 0.11);
    transform: translateY(-1px);
  }
  .cape-chip[aria-pressed='true'] {
    background: rgba(230, 170, 82, 0.14);
    border-color: #e6aa52;
  }
  .cape-chip b {
    display: block;
    font-size: 13px;
    font-weight: 600;
  }
  .cape-chip span {
    font-size: 11.5px;
    color: rgba(244, 230, 206, 0.60);
  }
  .profile-stack {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .nick-box {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .nick-box .l {
    font-size: 12px;
    color: rgba(244, 230, 206, 0.68);
  }
  .nick-box .field {
    background: rgba(12, 9, 7, 0.42);
    border: 1px solid rgba(244, 218, 176, 0.18);
    border-radius: 4px;
    box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.35);
    padding: 6px 10px;
    color: #f4ede1;
  }
  .nick-box .d {
    font-size: 11.5px;
    color: rgba(244, 230, 206, 0.56);
  }
  .ach-toggle {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 10px 12px;
    border-radius: 5px;
    background: rgba(244, 226, 198, 0.08);
    border: 1px solid rgba(244, 218, 176, 0.14);
    color: #f4ede1;
    font-size: 12.5px;
    cursor: pointer;
    transition: background-color 120ms ease;
  }
  .ach-toggle:hover {
    background: rgba(244, 226, 198, 0.15);
  }
  .worn-label {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: #f7f1e6 !important;
    font-weight: 600;
  }
  .worn-label i {
    width: 6px;
    height: 6px;
    border-radius: 1px;
    background: #58c242;
    box-shadow: 0 0 6px rgba(88, 194, 66, 0.7);
    display: inline-block;
  }
  .wd-side :global(.wd-body) {
    padding-top: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .wd-side :global(.seg) {
    background: rgba(12, 9, 7, 0.50);
    border: 1px solid rgba(244, 218, 176, 0.14);
    border-radius: 5px;
  }
  .wd-side :global(.seg > .ind) {
    border-radius: 4px;
    background: rgba(230, 170, 82, 0.28);
    box-shadow: inset 0 1px 0 rgba(244, 218, 176, 0.24);
  }
  .wd-side :global(.list) {
    background: transparent;
    box-shadow: none;
    border: 0;
    margin-top: 4px;
  }
  .wd-side :global(.lrow) {
    background: transparent;
    box-shadow: none;
    border-bottom: 1px solid rgba(244, 218, 176, 0.11);
    border-radius: 0;
    padding-left: 0;
    padding-right: 0;
  }
  .wd-side :global(.lrow:last-child) {
    border-bottom: 0;
  }
</style>
