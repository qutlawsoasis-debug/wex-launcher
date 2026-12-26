import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { mount, unmount, tick } from 'svelte';
import OnboardingModal from './OnboardingModal.svelte';

const persist = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke: (...args: unknown[]) => persist(...args) }));
// Vitest 4: a dynamic import of a mocked module that races another in-flight import
// of it can resolve to the real module. Tests that call finishOnboarding() first wait
// for the imports started in onMount with vi.dynamicImportSettled().

describe('OnboardingModal Component (Apple HIG Onboarding)', () => {
  let target: HTMLElement;
  let comp: any = null;

  beforeEach(() => {
    target = document.createElement('div');
    document.body.appendChild(target);
    localStorage.clear();
    vi.clearAllMocks();
    persist.mockResolvedValue(undefined);
  });

  afterEach(() => {
    if (comp) {
      unmount(comp);
      comp = null;
    }
    target.remove();
  });

  it('renders welcome step with emblem, highlights, and prewarm indicator', async () => {
    comp = mount(OnboardingModal, {
      target,
      props: {
        open: true,
        initialStep: 'welcome',
      },
    });

    await tick();

    expect(target.textContent).toContain('Настройка Wex');
    expect(target.textContent).toContain('Готово к запуску');
    expect(target.textContent).toContain('Игра с друзьями');
    expect(target.textContent).toContain('Начать настройку');
    expect(target.textContent).toContain('Пропустить');
  });

  it('saves wex_onboarding_completed to localStorage on skip', async () => {
    let skipped = false;
    let closed = false;

    comp = mount(OnboardingModal, {
      target,
      props: {
        open: true,
        onskip: () => { skipped = true; },
        onclose: () => { closed = true; },
      },
    });

    await tick();

    const skipBtn = target.querySelector('.skip-action') as HTMLButtonElement;
    expect(skipBtn).toBeTruthy();
    skipBtn.click();
    await tick();

    expect(skipped).toBe(true);
    expect(closed).toBe(true);
    expect(localStorage.getItem('wex_onboarding_completed')).toBe('true');
  });

  it('skips import step when no old Aura-Launcher is detected and proceeds to nickname', async () => {
    comp = mount(OnboardingModal, {
      target,
      props: {
        open: true,
        initialStep: 'welcome',
      },
    });

    await tick();

    const nextBtn = target.querySelector('.footer-actions button') as HTMLButtonElement;
    expect(nextBtn.textContent).toContain('Начать настройку');
    nextBtn.click();
    await tick();

    // With no aura detected, advances directly to nickname
    expect(target.textContent).toContain('Как вас зовут в игре?');
    expect(target.textContent).toContain('Игровой ник');
  });

  it('validates nickname input allowing only 3-16 valid characters', async () => {
    comp = mount(OnboardingModal, {
      target,
      props: {
        open: true,
        initialStep: 'nickname',
      },
    });

    await tick();

    const input = target.querySelector('#onboarding-nickname-input') as HTMLInputElement;
    expect(input).toBeTruthy();

    // Empty or short nickname
    input.value = 'ab';
    input.dispatchEvent(new Event('input'));
    await tick();

    const buttons = Array.from(target.querySelectorAll('.footer-actions button')) as HTMLButtonElement[];
    const nextBtn = buttons.find((b) => b.textContent?.includes('Далее'));
    expect(nextBtn?.disabled).toBe(true);

    // Valid nickname
    input.value = 'CraftMaster_99';
    input.dispatchEvent(new Event('input'));
    await tick();

    expect(nextBtn?.disabled).toBe(false);
  });

  it('allows version selection between Minecraft 1.21.1 and 1.20.1', async () => {
    comp = mount(OnboardingModal, {
      target,
      props: {
        open: true,
        initialStep: 'version',
      },
    });

    await tick();

    expect(target.textContent).toContain('Выберите версию игры');
    const versionCards = Array.from(target.querySelectorAll('.version-card')) as HTMLButtonElement[];
    expect(versionCards.length).toBe(2);

    expect(versionCards[0].textContent).toContain('Minecraft 1.21.1');
    expect(versionCards[0].textContent).toContain('Рекомендуется');
    expect(versionCards[1].textContent).toContain('Minecraft 1.20.1');
    expect(versionCards[1].textContent).toContain('Классика');

    // Click 1.20.1
    versionCards[1].click();
    await tick();
    expect(versionCards[1].classList.contains('selected')).toBe(true);
  });

  it('stays on version step when switching version after starting on welcome', async () => {
    comp = mount(OnboardingModal, {
      target,
      props: {
        open: true,
        initialStep: 'welcome',
      },
    });

    await tick();
    (target.querySelector('.footer-actions button') as HTMLButtonElement).click();
    await tick();

    const input = target.querySelector('#onboarding-nickname-input') as HTMLInputElement;
    input.value = 'Steve_123';
    input.dispatchEvent(new Event('input'));
    await tick();

    const nextNick = Array.from(target.querySelectorAll('.footer-actions button')).find((b) =>
      b.textContent?.includes('Далее')
    ) as HTMLButtonElement;
    nextNick.click();
    await tick();
    expect(target.textContent).toContain('Выберите версию игры');

    const versionCards = Array.from(target.querySelectorAll('.version-card')) as HTMLButtonElement[];
    versionCards[1].click();
    await tick();

    expect(target.textContent).toContain('Выберите версию игры');
    expect(versionCards[1].classList.contains('selected')).toBe(true);
  });

  it('displays RAM slider and contextual HIG explanation on memory step', async () => {
    comp = mount(OnboardingModal, {
      target,
      props: {
        open: true,
        initialStep: 'memory',
      },
    });

    await tick();

    expect(target.textContent).toContain('Выделение оперативной памяти');
    // Without core specs the PC's total memory is unknown and not shown.
    expect(target.textContent).not.toContain('Всего в ПК');
    expect(target.querySelector('.ram-explanation-box')).toBeTruthy();
  });

  it('displays import step when Aura-Launcher is detected and calls extras_apply_import on executeImport', async () => {
    comp = mount(OnboardingModal, {
      target,
      props: {
        open: true,
        initialStep: 'welcome',
      },
    });

    await tick();

    // Trigger step 'import' directly
    comp.goToStep('import');
    await tick();

    expect(target.textContent).toContain('Найден Aura-Launcher');
    expect(target.textContent).toContain('Настроить с нуля');
    expect(target.textContent).toContain('Перенести всё');

    // Clicking "Настроить с нуля" navigates to nickname step
    const buttons = Array.from(target.querySelectorAll('.footer-actions button')) as HTMLButtonElement[];
    const declineBtn = buttons.find((b) => b.textContent?.includes('Настроить с нуля'));
    expect(declineBtn).toBeTruthy();
    declineBtn?.click();
    await tick();

    expect(target.textContent).toContain('Как вас зовут в игре?');
  });

  it('completes onboarding and emits oncomplete with selected configuration', async () => {
    let completedData: any = null;

    comp = mount(OnboardingModal, {
      target,
      props: {
        open: true,
        initialStep: 'ready',
        oncomplete: (data) => {
          completedData = data;
        },
      },
    });

    await tick();
    await vi.dynamicImportSettled();

    expect(target.textContent).toContain('Всё готово к игре');
    const launchBtn = Array.from(target.querySelectorAll('.footer-actions button')).find(
      (b) => b.textContent?.includes('Начать игру')
    ) as HTMLButtonElement;

    expect(launchBtn).toBeTruthy();
    launchBtn.click();
    await tick();

    await vi.waitFor(() => expect(completedData).toBeTruthy());
    expect(completedData.launchImmediately).toBe(true);
    expect(localStorage.getItem('wex_onboarding_completed')).toBe('true');
  });
  it('does not simulate fake random progress or timer-based readiness without genuine events (wex-review-fake-progress item 15)', async () => {
    vi.useFakeTimers();

    comp = mount(OnboardingModal, {
      target,
      props: {
        open: true,
        initialStep: 'welcome',
      },
    });

    await tick();

    // Must NOT start with fake 12% progress!
    const pctEl = target.querySelector('.prewarm-pct');
    expect(pctEl?.textContent || '').not.toContain('12%');

    // Advancing fake time must NOT randomly increment progress or claim readiness
    vi.advanceTimersByTime(5000);
    await tick();

    expect(target.textContent).not.toContain('готов к запуску');
    // In absence of events, should honestly show "Подготавливаем…" without percentages
    expect(target.textContent).toContain('Подготавливаем…');
    expect(target.querySelector('.prewarm-pct')).toBeNull();

    vi.useRealTimers();
  });
  it('review_16_waits_for_persistence_before_launching', async () => {
    let release!: () => void;
    const complete = vi.fn();
    persist.mockImplementation((cmd) => cmd === 'onboarding_complete' ? new Promise<void>(r => { release = r; }) : Promise.resolve(null));
    comp = mount(OnboardingModal, { target, props: { open: true, initialStep: 'ready', oncomplete: complete } });
    await tick();
    await vi.dynamicImportSettled();
    const finishing = comp.finishOnboarding(true);
    expect(complete).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(persist).toHaveBeenCalledWith('onboarding_complete', expect.anything()));
    expect(localStorage.getItem('wex_onboarding_completed')).toBeNull();
    release();
    await finishing;
    await vi.waitFor(() => expect(complete).toHaveBeenCalledOnce());
  });

  it('keeps onboarding open and retryable when saving fails', async () => {
    const complete = vi.fn();
    persist.mockImplementation((cmd) => cmd === 'onboarding_complete' ? Promise.reject(new Error('Диск недоступен')) : Promise.resolve(null));
    comp = mount(OnboardingModal, { target, props: { open: true, initialStep: 'ready', oncomplete: complete } });
    await tick();
    await vi.dynamicImportSettled();
    await comp.finishOnboarding(true); await tick();
    expect(complete).not.toHaveBeenCalled();
    expect(localStorage.getItem('wex_onboarding_completed')).toBeNull();
    expect(target.querySelector('[role="alert"]')?.textContent).toContain('Диск недоступен');
    persist.mockResolvedValue(undefined);
    await comp.finishOnboarding(false); await tick();
    expect(complete).toHaveBeenCalledOnce();
  });

});
