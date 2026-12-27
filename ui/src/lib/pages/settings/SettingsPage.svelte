<!--
  Settings (reference: V.options). Everything applies at once and is saved to the
  launcher config through core (save_launcher_settings); nothing is kept only in
  the page. Search filters rows, the contents on the left follow the scroll.
  Only settings core supports are shown (owner rule); the rest are listed in the
  stage report with a plan.
  HIG › Settings: group related options, apply immediately, explain each option.
-->
<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { builds, type LauncherSettings } from '../../shell/builds.svelte';
  import { launch } from '../../shell/launch.svelte';
  import { indicator } from '../../shell/indicator';
  import { playPageFlip } from '../../shell/bookAudio';
  import { call } from '../../shell/ipc';
  import { theme } from '../../design/theme.svelte';
  import { toasts } from '../../shell/toast.svelte';
  import { applyLook } from '../../shell/look';
  import { formatError } from '../../design/errors';
  import { motionReduced } from '../../design/wex-tokens';
  import { friendsLive } from '../../services/friendsLive';
  import { t } from '../../i18n';
  import LogsSheet from '../../components/LogsSheet.svelte';
  import ImportWizardSheet from '../../components/ImportWizardSheet.svelte';
  import AccountSheet from '../../components/AccountSheet.svelte';
  import Monogram from '../../shell/Monogram.svelte';
  import { accounts } from '../../shell/accounts.svelte';
  import { accountUi } from '../../shell/accountUi.svelte';
  import { bookPrefs } from '../../shell/bookPrefs.svelte';

  interface Props {
    onopenonboarding?: () => void;
  }

  let { onopenonboarding }: Props = $props();

  type Sec = 'accounts' | 'game' | 'gfx' | 'look' | 'launcher' | 'data' | 'keys';
  const SECTIONS: Array<[Sec, string]> = [
    ['accounts', 'acc.section'],
    ['game', 'settings2.sec_game'],
    ['gfx', 'settings2.sec_gfx'],
    ['look', 'settings2.sec_look'],
    ['launcher', 'settings2.sec_launcher'],
    ['data', 'settings2.sec_data'],
    ['keys', 'settings2.sec_keys'],
  ];

  let s = $state<LauncherSettings | null>(null);
  let memGb = $state(6);
  let q = $state('');
  let current = $state<Sec>('game');
  let root: HTMLElement | undefined = $state();
  let cacheText = $state('');
  let cacheBytes = $state(0);
  let dataDir = $state('');
  let oldLauncher = $state<string | null>(null);
  let version = $state('');
  let updateText = $state('');
  let checking = $state(false);
  let cleaning = $state(false);
  let resetArmed = $state(false);
  let logsOpen = $state(false);
  let importOpen = $state(false);
  let visibleCount = $state(1);

  /** Memory in use right now, from core (get_system_info: total − free); null until known. */
  let usedMb = $state<number | null>(null);
  const totalMb = $derived(s && Number(s.total_memory_mb) > 0 ? Number(s.total_memory_mb) : 0);
  const totalGb = $derived(Math.round(totalMb / 1024));
  const maxGb = $derived(totalGb > 4 ? Math.min(totalGb - 2, 32) : 16);
  /** Windows and apps use what core measures now; nothing is assumed when it is unknown. */
  const usedGb = $derived(usedMb !== null ? Math.round((usedMb / 1024) * 10) / 10 : null);
  const freeGb = $derived(usedGb !== null ? Math.max(0, Math.round((totalMb / 1024 - usedGb - memGb) * 10) / 10) : null);
  const memWarn = $derived(usedGb !== null && totalMb > 0 && memGb > totalMb / 1024 - usedGb);

  /** Graphics presets core knows (graphics_preset). Their contents live in core and are not repeated here. */
  const PRESETS: Array<[string, string]> = [
    ['Low', 'settings2.preset_low'],
    ['Medium', 'settings2.preset_medium'],
    ['High', 'settings2.preset_high'],
    ['Ultra', 'settings2.preset_ultra'],
  ];

  /** Shortcuts handled in shell/hotkeys.ts. Key names come from the dictionary (Ctrl, Alt, Enter, Esc). */
  const HOTKEYS: Array<[string, string]> = [
    ['settings2.key_search', 'settings2.kbd_search'],
    ['settings2.key_play', 'settings2.kbd_play'],
    ['settings2.key_build1', 'settings2.kbd_build1'],
    ['settings2.key_build2', 'settings2.kbd_build2'],
    ['settings2.key_back', 'settings2.kbd_back'],
    ['settings2.key_forward', 'settings2.kbd_forward'],
    ['settings2.key_close', 'settings2.kbd_close'],
  ];

  async function load() {
    try {
      s = await call<LauncherSettings>('get_launcher_settings');
      if (typeof s.ram_mb === 'number') memGb = Math.max(2, Math.round(s.ram_mb / 1024));
    } catch {
      s = {};
    }
  }

  async function loadExtras() {
    const [cache, dir, old, upd] = await Promise.all([
      call<{ total_bytes: number; formatted_size: string }>('get_storage_cache_info').catch(() => null),
      call<string>('get_data_dir').catch(() => ''),
      call<string | null>('extras_detect_old_launcher').catch(() => null),
      call<{ app_version: string }>('startup_get_info').catch(() => null),
    ]);
    if (cache) {
      cacheBytes = Number(cache.total_bytes) || 0;
      cacheText = cache.formatted_size;
    }
    dataDir = dir;
    oldLauncher = old;
    if (upd?.app_version) version = upd.app_version;
  }

  async function loadMemory() {
    try {
      const info = await call<{ total_memory_mb: number; free_memory_mb: number }>('get_system_info');
      if (info.total_memory_mb > 0 && info.free_memory_mb >= 0) usedMb = info.total_memory_mb - info.free_memory_mb;
    } catch {
      usedMb = null;
    }
  }

  onMount(() => {
    void load();
    void loadExtras();
    void loadMemory();
  });

  /** Save fields through core; apply the look right away. */
  async function save(patch: LauncherSettings) {
    try {
      s = await builds.saveSettings(patch);
      applyLook(s);
    } catch (e) {
      toasts.show(t('build.save_failed'), formatError(e, 'settings').description);
    }
  }

  /** On is an explicit choice that also beats Windows "Animation effects" off; off turns motion off. */
  async function toggleMotion() {
    const enable = theme.motionReduced;
    theme.setMotionEnabled(enable);
    await save({ reduce_motion: !enable });
  }

  function flip(key: string) {
    if (!s) return;
    const now = !!s[key];
    void save({ [key]: !now });
    if (key === 'friend_notifications') friendsLive.setNotificationsEnabled(!now);
  }

  let memTimer: ReturnType<typeof setTimeout> | null = null;
  function onMem(e: Event) {
    memGb = Number((e.currentTarget as HTMLInputElement).value);
    if (memTimer) clearTimeout(memTimer);
    memTimer = setTimeout(() => void save({ ram_mb: memGb * 1024 }), 400);
  }

  async function openDataDir() {
    try {
      await call('open_data_dir');
    } catch (e) {
      toasts.show(t('build.open_failed'), formatError(e, 'settings').description);
    }
  }

  async function clearCache() {
    cleaning = true;
    try {
      const r = await call<{ formatted_freed?: string }>('clear_storage_cache');
      toasts.show(t('settings2.cache_cleared'), r?.formatted_freed ? t('settings2.cache_freed', { size: r.formatted_freed }) : undefined);
      await loadExtras();
    } catch (e) {
      toasts.show(t('settings2.cache_failed'), formatError(e, 'settings').description);
    } finally {
      cleaning = false;
    }
  }

  async function checkUpdates() {
    checking = true;
    try {
      const r = await call<{ update_available: boolean; current_version: string; latest_version?: string | null }>('updater_check', { manifestUrl: null });
      version = r.current_version || version;
      updateText = r.update_available ? t('settings2.update_available', { version: r.latest_version ?? '' }) : t('settings2.update_latest');
    } catch (e) {
      updateText = formatError(e, 'general').title;
    } finally {
      checking = false;
    }
  }

  let resetTimer: ReturnType<typeof setTimeout> | null = null;
  async function reset() {
    if (!resetArmed) {
      resetArmed = true;
      if (resetTimer) clearTimeout(resetTimer);
      resetTimer = setTimeout(() => (resetArmed = false), 3000);
      return;
    }
    resetArmed = false;
    try {
      const fresh = await call<LauncherSettings>('reset_settings');
      s = fresh && typeof fresh === 'object' ? fresh : await call<LauncherSettings>('get_launcher_settings');
      builds.applySettings(s);
      applyLook(s);
      if (typeof s.ram_mb === 'number') memGb = Math.round(s.ram_mb / 1024);
      toasts.show(t('settings2.reset_done'));
    } catch (e) {
      toasts.show(t('settings2.reset_failed'), formatError(e, 'settings').description);
    }
  }

  // Search & tabbed view: show only the active section unless searching across all sections.
  $effect(() => {
    const needle = q.trim().toLowerCase();
    const active = current;
    void s;
    void tick().then(() => {
      if (!root) return;
      let any = 0;
      root.querySelectorAll<HTMLElement>('.sgroup').forEach((g) => {
        const heading = g.querySelector('h2');
        if (heading) heading.hidden = false;
        const title = heading?.textContent?.toLowerCase() ?? '';
        const secId = g.id.replace('sec-', '');
        let n = 0;
        g.querySelectorAll<HTMLElement>('[data-k]').forEach((r) => {
          const hit = !needle || (r.dataset.k ?? '').toLowerCase().includes(needle) || (r.textContent ?? '').toLowerCase().includes(needle) || title.includes(needle);
          r.hidden = !hit;
          if (hit) n++;
        });
        g.hidden = needle ? n === 0 : secId !== active;
        any += n;
      });
      visibleCount = any;
    });
  });

  const SEC_IDS: Sec[] = ['accounts', 'game', 'gfx', 'look', 'launcher', 'data', 'keys'];
  function jump(e: MouseEvent, id: Sec) {
    e.preventDefault();
    q = '';
    if (id === current) return;
    const dir: 1 | -1 = SEC_IDS.indexOf(id) >= SEC_IDS.indexOf(current) ? 1 : -1;
    // Left table of contents stays calm & still; only the right page updates smoothly!
    current = id;
    playPageFlip(dir);
  }

  const on = (k: string) => !!s?.[k];

  // Accounts (HIG › Managing accounts; HIG › Lists and tables: the active one has a checkmark).
  let accountSheetOpen = $state(false);
  let accountSheetStart = $state<'choose' | 'microsoft'>('choose');
  /** Sign-out asks twice, like Reset: it deletes the saved sign-in from this computer. */
  let signOutArmed = $state<string | null>(null);
  let accountBusy = $state(false);
  onMount(() => {
    void accounts.load();
    // Opened from the account menu: go straight to its section.
    const want = accountUi.settingsSection;
    if (want) {
      accountUi.settingsSection = null;
      requestAnimationFrame(() => root?.querySelector(`#sec-${want}`)?.scrollIntoView({ block: 'start' }));
    }
  });

  function addAccount(startOn: 'choose' | 'microsoft' = 'choose') {
    accountSheetStart = startOn;
    accountSheetOpen = true;
  }

  async function useAccount(id: string) {
    if (accountBusy) return;
    accountBusy = true;
    try {
      await accounts.switchTo(id);
      toasts.show(t('acc.switched', { name: accounts.active?.name ?? '' }));
    } catch (e) {
      toasts.show(t('acc.switch_failed'), formatError(e, 'auth').description);
    } finally {
      accountBusy = false;
    }
  }

  async function signOut(id: string) {
    if (signOutArmed !== id) {
      signOutArmed = id;
      return;
    }
    signOutArmed = null;
    accountBusy = true;
    try {
      await accounts.signOut(id);
      toasts.show(t('acc.signed_out'));
    } catch (e) {
      toasts.show(t('acc.sign_out_failed'), formatError(e, 'auth').description);
    } finally {
      accountBusy = false;
    }
  }
</script>

<div class="set2" bind:this={root}>
  <div class="book-col set-left">
    <span class="book-eyebrow">Глава V</span>
    <div>
      <h1>{t('shell.nav_options')}</h1>
      <p class="book-sub">{t('settings2.subtitle')}</p>
    </div>

    <label class="search set-search">
      <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.5" /><path d="M10.5 10.5L14 14" /></svg>
      <input type="search" placeholder={t('settings2.search')} aria-label={t('settings2.search')} bind:value={q} />
    </label>

    <hr class="book-rule" />

    <nav class="book-toc" aria-label={t('settings2.contents')}>
      {#each SECTIONS as [id, label], i (id)}
        <a href="#options" aria-current={current === id ? 'true' : 'false'} onclick={(e) => jump(e, id)}>
          <span class="num">{['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'][i]}.</span>
          <span>{t(label)}</span>
          <span class="dots" aria-hidden="true"></span>
          <span class="mark" aria-hidden="true">✦</span>
        </a>
      {/each}
    </nav>
  </div>

  <div class="book-col set-right">
    {#if !visibleCount}
      <p class="empty"><b>{t('settings2.nothing')}</b> {t('settings2.nothing_hint')}</p>
    {/if}

    <section class="sgroup" id="sec-accounts">
      <h2>{t('acc.section')}</h2>
      <div class="form">
        {#each accounts.list as a (a.id)}
          {@const isActive = a.id === accounts.activeId}
          <div class="srow acc-row" data-k={t('acc.k_accounts')}>
            <div class="acc-who">
              <Monogram name={a.name} />
              <div>
                <div class="l">{a.name}</div>
                <div class="d">
                  {a.kind === 'microsoft' ? t('acc.kind_microsoft') : t('acc.kind_offline')}{#if a.needs_sign_in} · <span class="warn">{t('acc.needs_sign_in')}</span>{/if}
                </div>
              </div>
            </div>
            <div class="acc-actions">
              {#if isActive}
                <span class="acc-current" role="img" aria-label={t('acc.current')}>
                  <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg>{t('acc.current')}
                </span>
              {:else}
                <button type="button" class="btn" disabled={accountBusy} onclick={() => useAccount(a.id)}>{t('acc.use')}</button>
              {/if}
              {#if a.needs_sign_in}
                <button type="button" class="btn" disabled={!accounts.microsoftAvailable} onclick={() => addAccount('microsoft')}>{t('acc.sign_in_again')}</button>
              {/if}
              <button
                type="button"
                class="btn danger"
                disabled={accountBusy}
                aria-label={t('acc.sign_out_label', { name: a.name })}
                onblur={() => signOutArmed === a.id && (signOutArmed = null)}
                onclick={() => signOut(a.id)}>{signOutArmed === a.id ? t('build.press_again') : t('acc.sign_out')}</button
              >
            </div>
          </div>
        {/each}
        {#if accounts.loaded && !accounts.list.length}
          <div class="srow" data-k={t('acc.k_accounts')}>
            <div><div class="l">{t('acc.none')}</div><div class="d">{t('acc.none_d')}</div></div>
          </div>
        {/if}
        <div class="srow" data-k={t('acc.k_accounts')}>
          <div>
            <div class="l">{t('acc.add')}</div>
            <div class="d">{accounts.microsoftAvailable ? t('acc.add_d') : t('acc.add_d_offline_only')}</div>
          </div>
          <button type="button" class="btn" onclick={() => addAccount()}>{t('acc.add_btn')}</button>
        </div>
      </div>
      {#if signOutArmed}
        <p class="hint" role="status">{accounts.list.find((x) => x.id === signOutArmed)?.kind === 'microsoft' ? t('acc.sign_out_ms_warn') : t('acc.sign_out_off_warn')}</p>
      {/if}
    </section>

    <section class="sgroup" id="sec-game">
      <h2>{t('settings2.sec_game')}</h2>
      <div class="form">
        <div class="srow col" data-k={t('settings2.k_memory')}>
          <div class="srow-h">
            <div>
              <div class="l">{t('build.memory')}</div>
              <div class="d">{memWarn ? t('settings2.memory_warn') : t('build.memory_shared')}</div>
            </div>
            {#if s}<b class="val">{t('shell.gb', { n: memGb })}</b>{/if}
          </div>
          {#if totalMb > 0}
            {@const total = totalMb / 1024}
            <div class="ram" aria-hidden="true">
              {#if usedGb !== null}<i class="sys" style:--f={usedGb / total}></i>{/if}
              <i class="mc" class:warn={memWarn} style:--f={memGb / total}></i>
              {#if freeGb !== null}<i class="free" style:--f={freeGb / total}></i>{/if}
            </div>
            <div class="ram-legend">
              {#if usedGb !== null}<span><i class="sys"></i>{t('settings2.ram_rest', { gb: usedGb })}</span>{/if}
              <span><i class="mc"></i>{t('settings2.ram_minecraft', { gb: memGb })}</span>
              {#if freeGb !== null}<span><i class="free"></i>{t('settings2.ram_free', { gb: freeGb })}</span>{/if}
            </div>
          {/if}
          <input type="range" min="2" max={maxGb} step="1" value={memGb} aria-label={t('build.memory')} disabled={!s} oninput={onMem} />
        </div>
      </div>
    </section>

    <section class="sgroup" id="sec-gfx">
      <h2>{t('settings2.sec_gfx')}</h2>
      <div class="presets" data-k={t('settings2.k_graphics')} role="radiogroup" aria-label={t('settings2.sec_gfx')}>
        {#each PRESETS as [value, label], i (value)}
          <button type="button" class="preset" role="radio" aria-checked={s?.graphics_preset === value} disabled={!s} onclick={() => save({ graphics_preset: value })}>
            <span class="bars" aria-hidden="true">{#each [0, 1, 2, 3] as n (n)}<i class:on={n <= i}></i>{/each}</span>
            <b>{t(label)}</b>
          </button>
        {/each}
      </div>
      <p class="hint" data-k={t('settings2.k_graphics')}>{t('settings2.preset_hint')}</p>
    </section>

    <section class="sgroup" id="sec-look">
      <h2>{t('settings2.sec_look')}</h2>
      <div class="form">
        <div class="srow col" data-k={t('settings2.k_theme')}>
          <div class="l">{t('settings2.theme')}</div>
          <div class="themes" role="radiogroup" aria-label={t('settings2.theme')}>
            {#each [['auto', 'system', 'settings2.theme_system'], ['light', 'light', 'settings2.theme_light'], ['dark', 'dark', 'settings2.theme_dark']] as [value, cls, label] (value)}
              <button type="button" class="theme-card {cls}" role="radio" aria-checked={(s?.appearance ?? 'auto') === value} disabled={!s} onclick={() => save({ appearance: value })}>
                <span class="mini-win" aria-hidden="true"><i></i><i></i><i></i></span>
                <b>{t(label)}</b>
              </button>
            {/each}
          </div>
        </div>
        <div class="srow" data-k={t('settings2.k_language')}>
          <div class="l">{t('settings2.language')}</div>
          <div class="seg" role="group" aria-label={t('settings2.language')} use:indicator={{ selector: '[aria-pressed="true"]', key: s?.language }}>
            <button type="button" aria-pressed={(s?.language ?? 'ru') === 'ru'} onclick={() => save({ language: 'ru' })}>{t('settings2.lang_ru')}</button>
            <button type="button" aria-pressed={s?.language === 'en'} onclick={() => save({ language: 'en' })}>{t('settings2.lang_en')}</button>
          </div>
        </div>
        <div class="srow" data-k={t('settings2.k_motion')}>
          <div>
            <div class="l">{t('settings2.motion')}</div>
            <div class="d">{theme.systemReduceMotion && theme.motionReduced ? t('settings2.motion_system_off') : t('settings2.motion_d')}</div>
          </div>
          <button type="button" class="switch" role="switch" aria-checked={!!s && !theme.motionReduced} aria-label={t('settings2.motion')} disabled={!s} onclick={toggleMotion}></button>
        </div>
        <div class="srow" data-k={t('settings2.k_transparency')}>
          <div><div class="l">{t('settings2.transparency')}</div><div class="d">{t('settings2.transparency_d')}</div></div>
          <button type="button" class="switch" role="switch" aria-checked={on('reduce_transparency')} aria-label={t('settings2.transparency')} disabled={!s} onclick={() => flip('reduce_transparency')}></button>
        </div>
        <div class="srow" data-k={t('settings2.k_enchant_mode')}>
          <div><div class="l">{t('settings2.enchant_mode')}</div><div class="d">{t('settings2.enchant_mode_d')}</div></div>
          <button type="button" class="switch" role="switch" aria-checked={bookPrefs.enchantMode} aria-label={t('settings2.enchant_mode')} onclick={() => bookPrefs.setEnchantMode(!bookPrefs.enchantMode)}></button>
        </div>
        <div class="srow" data-k={t('settings2.k_book_sounds')}>
          <div><div class="l">{t('settings2.book_sounds')}</div><div class="d">{t('settings2.book_sounds_d')}</div></div>
          <button type="button" class="switch" role="switch" aria-checked={bookPrefs.sounds} aria-label={t('settings2.book_sounds')} onclick={() => bookPrefs.setSounds(!bookPrefs.sounds)}></button>
        </div>
      </div>
    </section>

    <section class="sgroup" id="sec-launcher">
      <h2>{t('settings2.sec_launcher')}</h2>
      <div class="form">
        <div class="srow" data-k={t('settings2.k_after')}>
          <div class="l">{t('settings2.after_launch')}</div>
          <div class="seg" role="group" aria-label={t('settings2.after_launch')} use:indicator={{ selector: '[aria-pressed="true"]', key: s?.game_window_behavior }}>
            {#each [['minimize', 'settings2.after_minimize'], ['tray', 'settings2.after_tray'], ['keep', 'settings2.after_keep']] as [value, label] (value)}
              <button type="button" aria-pressed={(s?.game_window_behavior ?? 'minimize') === value} onclick={() => save({ game_window_behavior: value })}>{t(label)}</button>
            {/each}
          </div>
        </div>
        <div class="srow" data-k={t('settings2.k_tray')}>
          <div><div class="l">{t('settings2.tray')}</div><div class="d">{t('settings2.tray_d')}</div></div>
          <button type="button" class="switch" role="switch" aria-checked={on('minimize_to_tray')} aria-label={t('settings2.tray')} disabled={!s} onclick={() => flip('minimize_to_tray')}></button>
        </div>
        <div class="srow" data-k={t('settings2.k_fast')}>
          <div><div class="l">{t('settings.fast_launch_title')}</div><div class="d">{t('settings.fast_launch_subtitle')}</div></div>
          <button type="button" class="switch" role="switch" aria-checked={on('fast_start_jvm')} aria-label={t('settings.fast_launch_title')} disabled={!s} onclick={() => flip('fast_start_jvm')}></button>
        </div>
        <!-- fast_launch: core starts Minecraft in advance (prewarm). Turning it off stops the running one at once. -->
        <div class="srow" data-k={t('settings2.k_prewarm')}>
          <div><div class="l">{t('settings2.prewarm')}</div><div class="d">{t('settings2.prewarm_d')}</div></div>
          <button type="button" class="switch" role="switch" aria-checked={on('fast_launch')} aria-label={t('settings2.prewarm')} disabled={!s} onclick={() => flip('fast_launch')}></button>
        </div>
        <div class="srow" data-k={t('settings2.k_discord')}>
          <div><div class="l">{t('settings2.discord')}</div><div class="d">{t('settings2.discord_d')}</div></div>
          <button type="button" class="switch" role="switch" aria-checked={on('discord_rpc')} aria-label={t('settings2.discord')} disabled={!s} onclick={() => flip('discord_rpc')}></button>
        </div>
        <div class="srow" data-k={t('settings2.k_friends')}>
          <div><div class="l">{t('settings.notify_friends_title')}</div><div class="d">{t('settings2.friends_d')}</div></div>
          <button type="button" class="switch" role="switch" aria-checked={on('friend_notifications')} aria-label={t('settings.notify_friends_title')} disabled={!s} onclick={() => flip('friend_notifications')}></button>
        </div>
        <div class="srow" data-k={t('settings2.k_updates')}>
          <div>
            <div class="l">{t('settings2.updates')}</div>
            <div class="d" aria-live="polite">{updateText || (version ? t('settings2.version', { version }) : t('settings2.updates_d'))}</div>
          </div>
          <button type="button" class="btn" disabled={checking} onclick={checkUpdates}>{t('settings2.check')}</button>
        </div>
      </div>
    </section>

    <section class="sgroup" id="sec-data">
      <h2>{t('settings2.sec_data')}</h2>
      <div class="form">
        <div class="srow" data-k={t('settings2.k_folder')}>
          <div><div class="l">{t('settings2.folder')}</div>{#if dataDir}<div class="d code">{dataDir}</div>{/if}</div>
          <button type="button" class="btn" onclick={openDataDir}>{t('build.open')}</button>
        </div>
        <div class="srow" data-k={t('settings2.k_cache')}>
          <div><div class="l">{t('settings2.cache')}</div><div class="d">{cacheBytes > 0 ? t('settings2.cache_d', { size: cacheText }) : t('settings2.cache_empty')}</div></div>
          <button type="button" class="btn" disabled={cleaning || cacheBytes <= 0 || launch.busy} onclick={clearCache}>{t('settings2.clear')}</button>
        </div>
        <div class="srow" data-k={t('settings2.k_logs')}>
          <div><div class="l">{t('settings.logs_viewer_title')}</div><div class="d">{t('settings2.logs_d')}</div></div>
          <button type="button" class="btn" onclick={() => (logsOpen = true)}>{t('build.open')}</button>
        </div>
        {#if oldLauncher}
          <div class="srow" data-k={t('settings2.k_import')}>
            <div><div class="l">{t('settings2.import')}</div><div class="d">{t('settings2.import_d')}</div></div>
            <button type="button" class="btn" onclick={() => (importOpen = true)}>{t('settings2.import_btn')}</button>
          </div>
        {/if}
        <div class="srow" data-k={t('settings2.k_onboarding')}>
          <div><div class="l">{t('settings.onboarding_replay_title')}</div><div class="d">{t('settings2.onboarding_d')}</div></div>
          <button type="button" class="btn" onclick={() => onopenonboarding?.()}>{t('settings.onboarding_replay_btn')}</button>
        </div>
        <div class="srow" data-k={t('settings2.k_reset')}>
          <div><div class="l">{t('settings2.reset')}</div><div class="d">{t('settings2.reset_d')}</div></div>
          <button type="button" class="btn danger" onclick={reset}>{resetArmed ? t('build.press_again') : t('settings2.reset_btn')}</button>
        </div>
      </div>
    </section>

    <section class="sgroup" id="sec-keys">
      <h2>{t('settings2.sec_keys')}</h2>
      <div class="form">
        {#each HOTKEYS as [label, keys] (label)}
          <div class="srow" data-k={t('settings2.k_keys')}>
            <div class="l">{t(label)}</div>
            <span class="keys">{#each t(keys).split(' ') as k (k)}<kbd>{k}</kbd>{/each}</span>
          </div>
        {/each}
      </div>
    </section>
  </div>
</div>

<AccountSheet bind:open={accountSheetOpen} start={accountSheetStart} />

{#if logsOpen}
  <LogsSheet bind:open={logsOpen} version={builds.selectedId} ontoast={(_t, title, d) => toasts.show(title, d)} />
{/if}
{#if importOpen && oldLauncher}
  <ImportWizardSheet
    bind:open={importOpen}
    initialDir={oldLauncher}
    onimported={async () => {
      await builds.load();
      await load();
    }}
  />
{/if}

<style>
  /* display: contents lets .set-left & .set-right occupy the 2-column .book-spread directly! */
  .set2 {
    display: contents;
  }
  .set-left {
    gap: 12px;
  }
  .set-right {
    gap: 10px;
  }
  .set-search {
    flex: none !important;
    width: 100%;
    min-height: 32px;
    margin-bottom: 0;
  }
  .sgroup {
    scroll-margin-top: 12px;
    animation: sSecSlide 200ms cubic-bezier(0.16, 1, 0.3, 1) both;
  }
  @keyframes sSecSlide {
    0% { opacity: 0; transform: translateY(5px); }
    100% { opacity: 1; transform: translateY(0); }
  }
  .sgroup h2 {
    font-size: 16px;
    font-weight: 700;
    font-style: italic;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: #6b4320;
    margin: 0 0 10px;
    padding-bottom: 8px;
    border-bottom: 1.5px solid rgba(78, 48, 22, 0.28);
  }
  .srow {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 8px 14px;
    align-items: center;
    min-height: 54px;
    padding: 10px 0;
    border-bottom: 1px dotted rgba(78, 48, 22, 0.28);
  }
  .srow:last-child {
    border-bottom: 0;
  }
  .srow.col {
    grid-template-columns: 1fr;
  }
  .srow-h {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 12px;
  }
  .srow .l {
    font-weight: 700;
    color: #211207;
  }
  .srow .d {
    font-size: 14px;
    font-style: italic;
    color: #5c4026;
  }
  .code {
    font-family: var(--font-mono);
    overflow-wrap: anywhere;
  }
  .val {
    font-size: 18px;
    font-weight: 700;
    color: #211207;
    white-space: nowrap;
  }
  .ram {
    display: flex;
    height: 10px;
    border-radius: 3px;
    overflow: hidden;
    background: rgba(74, 48, 24, 0.14);
    gap: 2px;
  }
  .ram i {
    display: block;
    flex: 0 0 auto;
    width: calc(var(--f) * 100%);
    transition: width var(--dur-short) var(--ease);
  }
  .ram .sys,
  .ram-legend .sys {
    background: #8b7355;
  }
  .ram .mc,
  .ram-legend .mc {
    background: #3c7a26;
  }
  .ram .mc.warn {
    background: #a83c24;
  }
  .ram .free,
  .ram-legend .free {
    background: rgba(74, 48, 24, 0.22);
  }
  .ram-legend {
    display: flex;
    gap: 12px;
    flex-wrap: wrap;
    font-size: 13.5px;
    font-style: italic;
    color: #5c4026;
  }
  .ram-legend span {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }
  .ram-legend i {
    width: 8px;
    height: 8px;
    border-radius: 2px;
    display: block;
  }
  .presets {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    margin-bottom: 10px;
  }
  .preset {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
    padding: 10px;
    text-align: left;
  }
  .preset b {
    font-weight: 700;
  }
  .bars {
    display: flex;
    gap: 3px;
    align-items: flex-end;
    height: 14px;
    margin-bottom: 2px;
  }
  .bars i {
    width: 5px;
    border-radius: 1px;
    background: rgba(74, 48, 24, 0.20);
    display: block;
  }
  .bars i:nth-child(1) { height: 5px; }
  .bars i:nth-child(2) { height: 8px; }
  .bars i:nth-child(3) { height: 11px; }
  .bars i:nth-child(4) { height: 14px; }
  .bars i.on {
    background: #3c7a26;
  }
  .hint {
    margin: 0;
    font-size: 13.5px;
    font-style: italic;
    color: #6b4c2e;
  }
  .themes {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
  }
  .theme-card {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 8px 10px;
    text-align: left;
  }
  .theme-card b {
    font-size: 13.5px;
    font-weight: 700;
    padding-left: 2px;
  }
  .mini-win {
    display: grid;
    grid-template-columns: 30% 1fr;
    grid-template-rows: 1fr 22%;
    gap: 3px;
    height: 44px;
    padding: 3px;
    border-radius: 3px;
    background: var(--mw-bg);
  }
  .mini-win i {
    border-radius: 2px;
    background: var(--mw-a);
    display: block;
  }
  .mini-win i:first-child {
    grid-row: 1 / 3;
    background: var(--mw-b);
  }
  .mini-win i:last-child {
    background: var(--mw-c);
  }
  .theme-card.light { --mw-bg: var(--mwl-bg); --mw-a: var(--mwl-a); --mw-b: var(--mwl-b); --mw-c: var(--mwl-c); }
  .theme-card.dark { --mw-bg: var(--mwd-bg); --mw-a: var(--mwd-a); --mw-b: var(--mwd-b); --mw-c: var(--mwd-c); }
  .theme-card.system { --mw-bg: linear-gradient(90deg, var(--mwl-bg) 50%, var(--mwd-bg) 50%); --mw-a: var(--mws-a); --mw-b: var(--mws-b); --mw-c: var(--mwd-c); }
  .keys {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 3px;
  }
  .keys kbd {
    display: inline-grid;
    place-items: center;
    padding: 0 6px;
    border-radius: 3px;
    font: 700 10.5px var(--font);
  }
  .acc-row {
    grid-template-columns: 1fr;
    gap: 8px;
  }
  .acc-who {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  .acc-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    flex: none;
  }
  .acc-current {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 14px;
    font-style: italic;
    font-weight: 700;
    color: #24571a;
  }
  .acc-current svg {
    width: 14px;
    height: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .warn {
    color: #9c2b23;
  }
</style>
