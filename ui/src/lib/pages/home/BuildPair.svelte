<!--
  The pair of builds (reference: .pair / .pane). The selected build is open,
  the other stands as a column; choosing it makes the pair flow with a spring.
  HIG › Buttons: the open pane's Play is its one prominent action.
  HIG › Motion: the flow answers the user's choice and is instant under Reduce Motion.
  The big version digits follow the pointer over the whole Home area, smoothed, and
  drift back to the centre when it leaves (motion/parallax.ts).
-->
<script lang="ts">
  import { builds, coverVar, type Build } from '../../shell/builds.svelte';
  import { launch, readiness } from '../../shell/launch.svelte';
  import { router, buildRoute } from '../../shell/router.svelte';
  import { toasts } from '../../shell/toast.svelte';
  import { formatError } from '../../design/errors';
  import { home } from './home.svelte';
  import { t, tn } from '../../i18n';

  async function choose(b: Build) {
    if (launch.busy || b.id === builds.selectedId) return;
    try {
      await builds.select(b.id);
      toasts.show(t('shell.build_selected', { ver: b.id }));
    } catch (e) {
      toasts.show(t('shell.select_failed'), formatError(e, 'settings').description);
    }
  }

  async function play(b: Build) {
    if (launch.busy) return;
    if (b.id !== builds.selectedId) await choose(b);
    if (builds.selectedId === b.id) void launch.start();
  }

  function onKey(e: KeyboardEvent, b: Build) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      void choose(b);
    }
  }

  let pairEl: HTMLElement | undefined = $state();

  /** "132 мода на Fabric, Java 21. 3 мира." — only facts the backend knows. */
  function summary(b: Build): string {
    const parts: string[] = [];
    const mods = b.mods !== null ? tn('shell.mods', b.mods) : null;
    const head =
      b.java !== null
        ? mods ? t('home.mods_on_loader', { mods, java: b.java }) : t('home.loader_java', { java: b.java })
        : mods ? t('home.mods_on_fabric', { mods }) : t('home.fabric');
    parts.push(head + '.');
    const w = home.worlds[b.id];
    if (w !== undefined) parts.push(w > 0 ? tn('home.worlds', w) + '.' : t('home.no_worlds'));
    return parts.join(' ');
  }

</script>

<section class="pair" aria-label={t('shell.builds')} bind:this={pairEl}>
  {#each builds.list as b (b.id)}
    {@const open = b.id === builds.selectedId}
    {@const ready = readiness(b)}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div
      class="pane"
      class:open
      style:--hero-c={coverVar(b.id)}
      role={open ? undefined : 'button'}
      tabindex={open ? undefined : 0}
      onclick={() => !open && choose(b)}
      onkeydown={(e) => !open && onKey(e, b)}
    >
      <span class="pane-ver" aria-hidden="true">{b.id}</span>
      <!-- The visible text is the accessible name; the hint says what pressing does. -->
      <div class="pane-side" aria-hidden={open}>
        <b>{b.id}</b>
        {#if b.mods !== null}<span>{tn('shell.mods', b.mods)}</span>{/if}
        {#if !open}<span class="sr">{t('home.choose_hint')}</span>{/if}
      </div>
      {#if open}
        <div class="pane-body">
          <div class="pane-top">
            <span class="pane-chips">
              <span class="pane-chip">{t('shell.selected_for_launch')}</span>
            </span>
            <a
              class="pane-link"
              href="#{buildRoute(b.id)}"
              onclick={(e) => {
                e.preventDefault();
                router.go(buildRoute(b.id));
              }}>{t('home.open_build')}</a
            >
          </div>
          <div>
            <h1>{t('shell.build_name', { ver: b.id })}</h1>
            <p>{summary(b)}</p>
          </div>
          <div class="pane-actions">
            <button type="button" class="btn big pane-play" disabled={launch.busy} onclick={() => play(b)}>
              <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 1v8l7-4z" /></svg>{t('shell.play')}
            </button>
            <span class="ready" class:upd={!ready.ok}><i aria-hidden="true"></i>{ready.text}</span>
          </div>
        </div>
      {/if}
    </div>
  {/each}
</section>

<style>
  .pair {
    display: flex;
    gap: 10px;
    height: 208px;
    container-type: inline-size;
  }
  .pane {
    position: relative;
    flex: 0 0 104px;
    border-radius: var(--r-l);
    overflow: hidden;
    isolation: isolate;
    background: var(--hero-c);
    color: var(--cover-ink);
    cursor: pointer;
    border: 1px solid rgba(255, 255, 255, 0.08);
    transition:
      flex-grow var(--dur-pair) var(--spring),
      border-color var(--dur-short),
      filter var(--dur-short);
  }
  .pane.open {
    flex-grow: 1;
    cursor: default;
    border-color: rgba(255, 255, 255, 0.11);
  }
  .pane:not(.open):hover {
    border-color: rgba(255, 255, 255, 0.2);
  }
  .pane-ver {
    position: absolute;
    right: 24px;
    bottom: -0.18em;
    z-index: -1;
    font-size: clamp(100px, 13vw, 160px);
    font-weight: 800;
    letter-spacing: -0.06em;
    line-height: 1;
    opacity: 0.045;
    pointer-events: none;
    user-select: none;
    white-space: nowrap;
    transition: opacity var(--dur-short);
  }
  .pane:not(.open) .pane-ver {
    opacity: 0;
  }
  .pane.open .pane-ver {
    animation: ver-in var(--dur-page) var(--ease) both;
  }
  @keyframes ver-in {
    from {
      opacity: 0;
      translate: 60px 0;
    }
  }
  .pane-side {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    padding: 16px 8px;
    text-align: center;
    transition: opacity var(--dur-short);
  }
  .pane-side b {
    font-size: 20px;
    font-weight: var(--w-display);
    letter-spacing: -0.03em;
  }
  .pane:not(.open):hover .pane-side b {
    opacity: 0.9;
  }
  .pane-side span {
    font-size: var(--t-cap);
    font-weight: var(--w-medium);
    opacity: 0.78;
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }
  .pane.open .pane-side {
    opacity: 0;
    pointer-events: none;
  }
  .pane-body {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 24px 28px;
    /* The width the open pane ends at (pair minus the other column and the gap),
       so the text does not reflow while the panes flow, and fits at the minimum window. */
    min-width: calc(100cqw - 114px);
  }
  .pane-body > * {
    animation: rise var(--dur-page) var(--ease) both;
  }
  .pane-body > :nth-child(2) {
    animation-delay: 70ms;
  }
  .pane-body > :nth-child(3) {
    animation-delay: 140ms;
  }
  @keyframes rise {
    from {
      opacity: 0;
      transform: translateY(14px);
    }
  }
  .pane-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
  }
  .pane-chips {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .pane-chip {
    font-size: var(--t-cap);
    font-weight: var(--w-medium);
    letter-spacing: 0.02em;
    padding: 4px 10px;
    border-radius: var(--r-pill);
    background: rgba(255, 255, 255, 0.08);
    border: 1px solid rgba(255, 255, 255, 0.1);
    color: rgba(250, 250, 250, 0.85);
  }
  .pane-link {
    font-size: var(--t-sub);
    font-weight: var(--w-medium);
    color: rgba(250, 250, 250, 0.72);
    transition: color var(--dur-micro);
  }
  .pane-link:hover {
    color: #ffffff;
    text-decoration: none;
  }
  h1 {
    font-size: var(--t-hero);
    font-weight: 700;
    letter-spacing: -0.035em;
    line-height: 1.05;
  }
  p {
    margin: 6px 0 0;
    font-size: var(--t-sub);
    color: rgba(250, 250, 250, 0.68);
    max-width: 52ch;
  }
  .pane-actions {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .pane .pane-play {
    background: #fafafa;
    color: #09090b;
    box-shadow: none;
  }
  .pane .pane-play:hover {
    background: #ffffff;
    opacity: 0.92;
  }
  .ready {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    font-size: var(--t-foot);
    font-weight: var(--w-medium);
    color: rgba(250, 250, 250, 0.72);
  }
  .ready i {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    display: block;
    background: var(--green);
  }
  .ready.upd i {
    background: var(--orange);
  }
  :global(:root[data-reduce-motion='true']) .pane-body > *,
  :global(:root[data-reduce-motion='true']) .pane.open .pane-ver {
    animation: none;
  }
</style>
