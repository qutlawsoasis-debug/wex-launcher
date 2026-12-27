<!--
  Friends (reference: V.friends) with Rooms as a second tab (owner decision:
  Lobby lives in Friends) and «Свой сервер» as the third (a dedicated server for
  the group on this PC) and «Облачные миры» as the fourth (worlds hosted 24/7
  on the Aura server). Friends come from friendsLive (social_sync). Core signs in
  to friends with the active launcher account; the page shows that state as it
  is (signed in / connecting / server unavailable with «Повторить» / account not
  usable, and why). Own code and «Добавить друга» appear only when signed in.
  HIG › Lists and tables; Segmented controls (All / In game / Online);
  Text fields (hint plus a separate label); Buttons: one accent (systemBlue)
  per view, on «Добавить»; per-row actions (Join, Accept, Decline) are neutral
  (HIG › Buttons: «Keep the number of prominent buttons to one or two per view»).
  Lobby invites («Приглашения») are a list above friend requests, every invite
  friendsLive holds (also the ones whose notification was skipped).
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { indicator } from '../../shell/indicator';
  import { playPageFlip } from '../../shell/bookAudio';
  import { toasts } from '../../shell/toast.svelte';
  import { call } from '../../shell/ipc';
  import { formatError } from '../../design/errors';
  import { friendsLive, type FriendItem, type FriendRequestItem, type FriendsConnection, type LobbyInviteItem } from '../../services/friendsLive';
  import { describeConnection } from './friendsState';
  import { t } from '../../i18n';
  import Monogram from '../../shell/Monogram.svelte';
  import RoomsTab from './RoomsTab.svelte';
  import ServerTab from './ServerTab.svelte';
  import CloudTab from './CloudTab.svelte';
  import { friendsIntent } from './friendsIntent.svelte';

  let tab = $state<'friends' | 'rooms' | 'server' | 'cloud'>(friendsIntent.tab);
  friendsIntent.tab = 'friends';
  let filter = $state<'all' | 'game' | 'online'>('all');
  let friends = $state<FriendItem[]>([...friendsLive.friends]);
  let requests = $state<FriendRequestItem[]>([...friendsLive.requests]);
  let invites = $state<LobbyInviteItem[]>([...friendsLive.invites]);
  let answering = $state<string | null>(null);
  let conn = $state<FriendsConnection>({ ...friendsLive.connection });
  let addCode = $state('');
  let adding = $state(false);
  let retrying = $state(false);

  onMount(() => {
    const stopData = friendsLive.onData((d) => {
      friends = [...(d.friends ?? [])];
      requests = [...(d.incoming_requests ?? [])];
      invites = [...(d.incoming_invites ?? [])];
    });
    const stopConn = friendsLive.onConnection((c) => (conn = { ...c }));
    conn = { ...friendsLive.connection };
    return () => {
      stopData();
      stopConn();
    };
  });

  const notice = $derived(describeConnection(conn));
  const signedIn = $derived(conn.state === 'signed_in');

  async function retry() {
    retrying = true;
    try {
      await friendsLive.retry();
    } finally {
      retrying = false;
    }
  }

  async function copyCode() {
    if (!conn.friend_code) return;
    try {
      await navigator.clipboard.writeText(conn.friend_code);
      toasts.show(t('friends2.code_copied'));
    } catch {
      toasts.show(t('rooms.copy_failed'));
    }
  }

  async function addFriend(e: SubmitEvent) {
    e.preventDefault();
    const code = addCode.trim().replace(/^#/, '');
    if (!code || adding) return;
    adding = true;
    try {
      await call('social_send_friend_request', { targetFriendCode: code });
      addCode = '';
      toasts.show(t('friends2.add_sent'), t('friends2.add_sent_d'));
      void friendsLive.pollNow();
    } catch (err) {
      const f = formatError(err, 'friends');
      toasts.show(f.title, f.description);
    } finally {
      adding = false;
    }
  }

  const shown = $derived(
    friends.filter((f) => filter === 'all' || (filter === 'game' && f.status === 'playing') || (filter === 'online' && f.status !== 'offline'))
  );

  function status(f: FriendItem): string {
    if (f.status === 'playing') return f.world_name ? t('home.friend_playing_in', { world: f.world_name }) : t('home.friend_playing');
    if (f.status === 'in_lobby') return t('home.friend_in_lobby');
    if (f.status === 'online') return t('home.friend_online');
    return t('shell.offline');
  }

  async function answer(r: FriendRequestItem, accept: boolean) {
    try {
      await call(accept ? 'social_accept_friend_request' : 'social_decline_friend_request', { requestId: r.id });
      requests = requests.filter((x) => x.id !== r.id);
      void friendsLive.pollNow();
    } catch (e) {
      const f = formatError(e, 'friends');
      toasts.show(f.title, f.description);
    }
  }

  async function answerInvite(inv: LobbyInviteItem, accept: boolean) {
    if (answering) return;
    answering = inv.id;
    try {
      if (accept) await friendsLive.joinInvite(inv);
      else await friendsLive.declineInvite(inv.id);
      invites = invites.filter((x) => x.id !== inv.id);
    } catch (e) {
      const f = formatError(e, 'lobby');
      toasts.show(f.title, f.description);
    } finally {
      answering = null;
    }
  }

  const FR_TABS: Array<'friends' | 'rooms' | 'server' | 'cloud'> = ['friends', 'rooms', 'server', 'cloud'];
  function selectTab(next: 'friends' | 'rooms' | 'server' | 'cloud') {
    if (next === tab) return;
    const dir: 1 | -1 = FR_TABS.indexOf(next) >= FR_TABS.indexOf(tab) ? 1 : -1;
    // Left table of contents stays calm & still; only the right page updates smoothly!
    tab = next;
    playPageFlip(dir);
  }

  async function join(f: FriendItem) {
    if (!f.lobby_code) return;
    try {
      await friendsLive.handleJoin(f.lobby_code);
    } catch (e) {
      const err = formatError(e, 'lobby');
      toasts.show(err.title, err.description);
    }
  }
</script>

<div class="book-col fr-left">
  <span class="book-eyebrow">Глава III</span>
  <div>
    <h1>{t('shell.nav_friends')}</h1>
    <p class="book-sub">{t('friends2.subtitle')}</p>
  </div>

  <div class="book-toc" role="tablist" aria-label={t('shell.nav_friends')}>
    <button type="button" role="tab" aria-selected={tab === 'friends'} onclick={() => selectTab('friends')}>
      <span class="num">I.</span><span>{t('friends2.tab_friends')}</span><span class="dots" aria-hidden="true"></span><span class="mark" aria-hidden="true">✦</span>
    </button>
    <button type="button" role="tab" aria-selected={tab === 'rooms'} onclick={() => selectTab('rooms')}>
      <span class="num">II.</span><span>{t('friends2.tab_rooms')}</span><span class="dots" aria-hidden="true"></span><span class="mark" aria-hidden="true">✦</span>
    </button>
    <button type="button" role="tab" aria-selected={tab === 'server'} onclick={() => selectTab('server')}>
      <span class="num">III.</span><span>{t('friends2.tab_server')}</span><span class="dots" aria-hidden="true"></span><span class="mark" aria-hidden="true">✦</span>
    </button>
    <button type="button" role="tab" aria-selected={tab === 'cloud'} onclick={() => selectTab('cloud')}>
      <span class="num">IV.</span><span>{t('friends2.tab_cloud')}</span><span class="dots" aria-hidden="true"></span><span class="mark" aria-hidden="true">✦</span>
    </button>
  </div>

  {#if tab === 'friends'}
    <hr class="book-rule" />
    {#if signedIn}
      <div class="form me-form">
        {#if conn.friend_code}
          <div class="frow full">
            <div><div class="l">{t('friends2.your_code')}</div><div class="d">{t('friends2.your_code_d', { nick: conn.nick ?? '' })}</div></div>
            <div class="code-row">
              <span class="code" aria-label={t('friends2.your_code')}>{conn.friend_code}</span>
              <button type="button" class="mini" onclick={copyCode}>{t('friends2.copy_code')}</button>
            </div>
          </div>
        {/if}
        <form class="frow full" onsubmit={addFriend}>
          <div><label class="l" for="friend-code">{t('friends2.add_label')}</label><div class="d">{t('friends2.add_d')}</div></div>
          <div class="code-row">
            <input id="friend-code" class="field" bind:value={addCode} maxlength="32" autocomplete="off" spellcheck="false" placeholder={t('friends2.add_placeholder')} />
            <button type="submit" class="mini blue" disabled={!addCode.trim() || adding}>{adding ? t('friends2.adding') : t('friends2.add')}</button>
          </div>
        </form>
      </div>
    {:else if notice}
      <div class="fr-notice" role="status" aria-busy={notice.busy}>
        <span class="notice-ic" aria-hidden="true">
          <svg viewBox="0 0 16 16" shape-rendering="crispEdges"><path d="M3 2h5v5H3V2zm-1 7h7v5H2V9zm8-5h4v4h-4V4zm-1 6h5v4H9v-4z" fill="currentColor" /></svg>
        </span>
        <div class="notice-text">
          <b>{notice.title}</b>
          <span>{notice.text} {t('friends2.rooms_hint')}</span>
        </div>
        {#if notice.retry}
          <button type="button" class="btn blue" disabled={retrying} onclick={retry}>{retrying ? t('friends2.retrying') : t('friends2.retry')}</button>
        {/if}
      </div>
    {/if}
  {/if}
</div>

<div class="book-col fr-right" role="tabpanel">
  <h2 class="book-sec-title">
    {#if tab === 'rooms'}{t('friends2.tab_rooms')}
    {:else if tab === 'server'}{t('friends2.tab_server')}
    {:else if tab === 'cloud'}{t('friends2.tab_cloud')}
    {:else}{t('friends2.tab_friends')}{/if}
  </h2>
  {#key tab}
  <div class="ftab-anim">
  {#if tab === 'rooms'}
    <RoomsTab />
  {:else if tab === 'server'}
    <ServerTab />
  {:else if tab === 'cloud'}
    <CloudTab />
  {:else}
    {#if notice && (friends.length || requests.length || invites.length)}
      <div class="state-line" role="status" aria-busy={notice.busy}>
        <span><b>{notice.title}</b> {notice.text}</span>
        {#if notice.retry}
          <button type="button" class="mini" disabled={retrying} onclick={retry}>{retrying ? t('friends2.retrying') : t('friends2.retry')}</button>
        {/if}
      </div>
    {/if}
    {#if invites.length}
      <section class="requests invites">
        <div class="h-row"><h2>{t('friends2.invites', { count: invites.length })}</h2></div>
        <div class="panel">
          {#each invites as inv (inv.id)}
            <div class="prow" data-invite={inv.id}>
              <Monogram name={inv.from_nick} />
              <div><b>{inv.from_nick}</b><span>{inv.lobby_code ? t('friends2.invite_d', { code: inv.lobby_code }) : t('friends2.invite_d_nocode')}</span></div>
              <div class="acts">
                <button type="button" class="mini" disabled={answering !== null} onclick={() => answerInvite(inv, true)}>{t('friends2.invite_join')}</button>
                <button type="button" class="mini" disabled={answering !== null} onclick={() => answerInvite(inv, false)}>{t('friends2.invite_decline')}</button>
              </div>
            </div>
          {/each}
        </div>
      </section>
    {/if}
    {#if requests.length}
      <section class="requests">
        <div class="h-row"><h2>{t('friends2.requests', { count: requests.length })}</h2></div>
        <div class="panel">
          {#each requests as r (r.id)}
            <div class="prow">
              <Monogram name={r.from_nick} />
              <div><b>{r.from_nick}</b><span>{t('friends2.request_d')}</span></div>
              <div class="acts">
                <button type="button" class="mini" onclick={() => answer(r, true)}>{t('friends2.accept')}</button>
                <button type="button" class="mini" onclick={() => answer(r, false)}>{t('friends2.decline')}</button>
              </div>
            </div>
          {/each}
        </div>
      </section>
    {/if}
    {#if friends.length}
      <div class="tools">
        <div class="seg" role="group" aria-label={t('friends2.filter')} use:indicator={{ selector: '[aria-pressed="true"]', key: filter }}>
          <button type="button" aria-pressed={filter === 'all'} onclick={() => (filter = 'all')}>{t('build.filter_all')}</button>
          <button type="button" aria-pressed={filter === 'game'} onclick={() => (filter = 'game')}>{t('friends2.in_game')}</button>
          <button type="button" aria-pressed={filter === 'online'} onclick={() => (filter = 'online')}>{t('shell.online')}</button>
        </div>
      </div>
      <div class="panel">
        {#each shown as f (f.id)}
          <div class="prow" class:off={f.status === 'offline'}>
            <Monogram name={f.nick} />
            <div>
              <b>{f.nick}{#if f.game_version}<span class="vtag" style:--c="var(--cover-{f.game_version.replace(/\D/g, '')}, var(--fill))">{f.game_version}</span>{/if}</b>
              <span>{#if f.status === 'playing'}<span class="dot" aria-hidden="true"></span>{/if}{status(f)}</span>
            </div>
            {#if f.lobby_code}
              <button type="button" class="mini" onclick={() => join(f)}>{t('home.join')}</button>
            {:else}
              <span></span>
            {/if}
          </div>
        {:else}
          <p class="empty">{t('friends2.none_filtered')}</p>
        {/each}
      </div>
    {:else if !requests.length && !invites.length}
      <div class="fr-notice">
        <div class="notice-text">
          <b>{notice ? t('friends2.tab_rooms') : t('friends2.none_yet')}</b>
          <span>{notice ? t('friends2.rooms_hint') : t('friends2.none_yet_d')}</span>
        </div>
        {#if notice}
          <button type="button" class="btn" onclick={() => selectTab('rooms')}>{t('friends2.tab_rooms')}</button>
        {/if}
      </div>
    {/if}
  {/if}
  </div>
  {/key}
</div>

<style>
  @keyframes fTabSlide {
    0% { opacity: 0; transform: translateY(5px); }
    100% { opacity: 1; transform: translateY(0); }
  }
  .ftab-anim {
    animation: fTabSlide 200ms cubic-bezier(0.16, 1, 0.3, 1) both;
  }
  .fr-left {
    gap: 16px;
  }
  .fr-notice {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;
    padding: 8px 0 2px;
  }
  .notice-ic {
    width: 34px;
    height: 34px;
    color: #7c4d14;
    display: grid;
    place-items: center;
    flex: none;
  }
  .notice-ic svg {
    width: 22px;
    height: 22px;
    fill: currentColor;
    opacity: 0.78;
  }
  .notice-text b {
    display: block;
    font-size: 16.5px;
    font-weight: 700;
    color: #211207;
  }
  .notice-text span {
    font-size: 14.5px;
    font-style: italic;
    color: #5c4026;
  }
  .requests {
    margin-bottom: 16px;
  }
  .state-line {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 10px;
    color: #5c422a;
    font-size: 12px;
  }
  .state-line b {
    color: #24160b;
  }
  .me-form {
    margin-bottom: 0;
  }
  .code-row {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    margin-top: 4px;
  }
  .code-row .field {
    flex: 1 1 140px;
    min-width: 0;
  }
  .code {
    font-family: var(--font-mono);
    font-weight: 700;
    letter-spacing: 0.04em;
    user-select: all;
    color: #24160b;
  }
  .prow {
    display: grid;
    grid-template-columns: 32px minmax(0, 1fr) auto;
    gap: 10px;
    align-items: center;
    padding: 7px 2px;
  }
  .prow > div {
    min-width: 0;
  }
  .prow b {
    display: block;
    font-weight: 700;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .prow > div > span {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 13.5px;
    font-style: italic;
    color: #5c4026;
  }
  .prow.off {
    opacity: 0.52;
  }
  .acts {
    display: flex;
    gap: 5px;
  }
  .vtag {
    display: inline-block;
    vertical-align: 1px;
    margin-left: 4px;
    padding: 0 6px;
    border-radius: 3px;
    font-size: 10px;
    font-weight: 700;
    line-height: 16px;
    color: #f7f3ea;
    background: #5a3c24;
  }
</style>
