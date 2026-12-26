/**
 * Data for the home page, all from the backend:
 *   worlds per build   workshop_list_worlds(version)
 *   news               overview_get_news (the launcher changelog)
 *   play together      list_servers (the player's own servers) + ping_server_details,
 *                      list_lan_worlds (worlds opened to LAN nearby)
 *   friends online     friendsLive (social_sync)
 */

import { call } from '../../shell/ipc';
import { friendsLive, type FriendItem, type FriendsConnection } from '../../services/friendsLive';

export interface NewsItem {
  version: string;
  date: string;
  title: string;
  text: string;
  bullets: string[];
}

interface ReleaseNote {
  version: string;
  date_text: string;
  short_title: string;
  items: Array<{ text: string }>;
}

export interface WorldSummary {
  display_name: string;
  folder_path: string;
  game_mode?: string;
  last_played?: number | null;
  size_bytes?: number | null;
}

export interface PlayServer {
  name: string;
  address: string;
}

export interface ServerPing {
  ok: boolean;
  online?: number;
  max?: number;
  ms?: number;
}

export interface LanWorld {
  motd: string;
  address: string;
  port: number;
}

/** How many saved servers Home shows; the rest are on the Servers page. */
export const HOME_SERVERS = 4;

class Home {
  worlds = $state<Record<string, number>>({});
  recentWorlds = $state<Record<string, WorldSummary[]>>({});
  news = $state<NewsItem[]>([]);
  servers = $state<PlayServer[]>([]);
  serverCount = $state(0);
  pings = $state<Record<string, ServerPing>>({});
  lan = $state<LanWorld[]>([]);
  friends = $state<FriendItem[]>([]);
  /** True once friendsLive has delivered at least one sync. */
  friendsKnown = $state(false);
  connection = $state<FriendsConnection>({ state: 'connecting' });

  private stopFriends: (() => void) | null = null;

  async load(buildIds: string[]): Promise<void> {
    await Promise.all([this.loadWorlds(buildIds), this.loadNews(), this.loadTogether()]);
  }

  async loadWorlds(buildIds: string[]): Promise<void> {
    const entries = await Promise.all(
      buildIds.map(async (id) => {
        try {
          const list = await call<WorldSummary[]>('workshop_list_worlds', { version: id });
          const sorted = [...(list ?? [])].sort((a, b) => (b.last_played ?? 0) - (a.last_played ?? 0));
          return [id, list?.length ?? 0, sorted.slice(0, 4)] as const;
        } catch {
          return null;
        }
      })
    );
    const counts: Record<string, number> = {};
    const recent: Record<string, WorldSummary[]> = {};
    for (const e of entries) {
      if (e) {
        counts[e[0]] = e[1];
        recent[e[0]] = e[2];
      }
    }
    this.worlds = counts;
    this.recentWorlds = recent;
  }

  async loadNews(): Promise<void> {
    try {
      const notes = await call<ReleaseNote[]>('overview_get_news');
      this.news = notes.slice(0, 2).map((n) => {
        const bullets = n.items.map((i) => i.text).filter(Boolean);
        return {
          version: n.version,
          date: n.date_text,
          title: n.short_title,
          text: bullets.slice(0, 2).join(' '),
          bullets: bullets.slice(0, 3),
        };
      });
    } catch {
      this.news = [];
    }
  }

  async loadTogether(): Promise<void> {
    const [servers, lan] = await Promise.all([
      call<PlayServer[]>('list_servers', { version: null }).catch(() => [] as PlayServer[]),
      call<LanWorld[]>('list_lan_worlds').catch(() => [] as LanWorld[]),
    ]);
    this.serverCount = servers?.length ?? 0;
    this.servers = (servers ?? []).slice(0, HOME_SERVERS).map((s) => ({ name: s.name, address: s.address }));
    this.lan = lan ?? [];
    await this.refreshPings();
  }

  async refreshPings(): Promise<void> {
    await Promise.all(
      this.servers.map(async (s) => {
        let p: ServerPing = { ok: false };
        try {
          const r = await call<{ success: boolean; latency_ms?: number | null; online?: number | null; max_players?: number | null }>('ping_server_details', {
            address: s.address,
            timeoutMs: null,
          });
          if (r.success) p = { ok: true, online: r.online ?? undefined, max: r.max_players ?? undefined, ms: r.latency_ms ?? undefined };
        } catch {}
        this.pings = { ...this.pings, [s.address]: p };
      })
    );
  }

  watchFriends(): () => void {
    this.stopFriends?.();
    this.friends = [...friendsLive.friends];
    this.friendsKnown = friendsLive.friends.length > 0;
    this.connection = { ...friendsLive.connection };
    const stopData = friendsLive.onData((data) => {
      this.friends = [...(data.friends ?? [])];
      this.friendsKnown = true;
    });
    const stopConn = friendsLive.onConnection((c) => (this.connection = { ...c }));
    this.stopFriends = () => {
      stopData();
      stopConn();
    };
    return () => {
      this.stopFriends?.();
      this.stopFriends = null;
    };
  }

  get friendsOnline(): FriendItem[] {
    return this.friends.filter((f) => f.status !== 'offline');
  }
}

export const home = new Home();
