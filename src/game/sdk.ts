/**
 * Thin wrapper over the Yandex Games SDK v2. The SDK script itself is loaded
 * asynchronously from here — a synchronous <script> tag in <head> hangs the
 * preview whenever the network is slow. When the SDK is not present (local dev,
 * offline) a mock with the same callback contract is used, so ad and cloud
 * flows still run end to end.
 */

export const LB_NAME = "shashki_score";

type Any = any;

export interface BoardEntry {
  name: string;
  score: number;
  me?: boolean;
}

class Platform {
  private ysdk: Any = null;
  mock = true;
  private ready: Promise<void> | null = null;

  init(): Promise<void> {
    if (this.ready) return this.ready;
    this.ready = (async () => {
      const w = window as Any;
      if (!w.YaGames) {
        // Non-blocking load with a hard timeout: the game boots regardless.
        await new Promise<void>((resolve) => {
          const s = document.createElement("script");
          s.src = "https://yandex.ru/games/sdk/v2";
          s.async = true;
          s.onload = () => resolve();
          s.onerror = () => resolve();
          document.head.appendChild(s);
          setTimeout(resolve, 4000);
        });
      }
      if (!w.YaGames) return;
      try {
        this.ysdk = await w.YaGames.init();
        this.mock = false;
      } catch {
        this.ysdk = null;
      }
    })();
    return this.ready;
  }

  loadingDone() {
    try { this.ysdk?.features?.LoadingAPI?.ready(); } catch { /* SDK quirks */ }
  }

  gameplay(on: boolean) {
    try {
      const g = this.ysdk?.features?.GameplayAPI;
      if (on) g?.start(); else g?.stop();
    } catch { /* ignore */ }
  }

  banner(on: boolean) {
    if (!this.ysdk) return;
    try {
      const p = on ? this.ysdk.adv.showBannerAdv() : this.ysdk.adv.hideBannerAdv();
      p?.catch?.(() => undefined);
    } catch { /* ignore */ }
  }

  /** Calls `done` whether or not an ad was shown. */
  fullscreen(cb: { onOpen: () => void; onDone: () => void }) {
    if (this.mock) {
      cb.onOpen();
      setTimeout(() => cb.onDone(), 700);
      return;
    }
    try {
      this.ysdk.adv.showFullscreenAdv({
        callbacks: {
          onOpen: () => cb.onOpen(),
          onClose: () => cb.onDone(),
          onError: () => cb.onDone(),
        },
      });
    } catch {
      cb.onDone();
    }
  }

  /** `onReward` runs only when the ad was watched to the end. */
  rewarded(cb: { onOpen: () => void; onReward: () => void; onDone: () => void }) {
    if (this.mock) {
      cb.onOpen();
      setTimeout(() => { cb.onReward(); cb.onDone(); }, 700);
      return;
    }
    let granted = false;
    try {
      this.ysdk.adv.showRewardedVideo({
        callbacks: {
          onOpen: () => cb.onOpen(),
          onRewarded: () => {
            if (granted) return;
            granted = true;
            cb.onReward();
          },
          onClose: () => cb.onDone(),
          onError: () => cb.onDone(),
        },
      });
    } catch {
      cb.onDone();
    }
  }

  async loadCloud(): Promise<unknown | null> {
    if (this.mock) {
      try { return JSON.parse(localStorage.getItem("shashki-cloud") ?? "null"); } catch { return null; }
    }
    try {
      const p = await this.ysdk.getPlayer({ scopes: false });
      const data = await p.getData(["save"]);
      return data?.save ? JSON.parse(data.save) : null;
    } catch {
      return null;
    }
  }

  saveCloud(save: unknown) {
    const payload = JSON.stringify(save);
    if (this.mock) {
      try { localStorage.setItem("shashki-cloud", payload); } catch { /* ignore */ }
      return;
    }
    this.ysdk.getPlayer({ scopes: false })
      .then((p: Any) => p.setData({ save: payload }, true))
      .catch(() => undefined);
  }

  async submitScore(score: number): Promise<boolean> {
    if (this.mock) return false;
    try {
      if (await this.ysdk.isAvailableMethod?.("leaderboards.setScore")) {
        await this.ysdk.leaderboards.setScore(LB_NAME, score);
        return true;
      }
    } catch { /* not authorised or service error */ }
    return false;
  }

  /** Real leaderboard entries, or null when the SDK cannot provide them. */
  async topScores(): Promise<BoardEntry[] | null> {
    if (this.mock) return null;
    try {
      const r = await this.ysdk.leaderboards.getEntries(LB_NAME, { quantityTop: 10, includeUser: true, quantityAround: 3 });
      return (r.entries as Any[]).map((e) => ({
        name: e.player?.publicName || "Игрок",
        score: e.score,
        me: !!(r.userRank && e.rank === r.userRank),
      }));
    } catch {
      return null;
    }
  }
}

export const platform = new Platform();

/** Local rivals for the table when the real leaderboard is not reachable. */
const BOTS: [string, number][] = [
  ["RedRocket", 184000], ["Игорь_С", 131500], ["Night_Rider", 98200], ["Алина77", 76400],
  ["Speed_Kopeck", 61750], ["Дрифт_ВДВ", 47300], ["Mr.Shashka", 36900], ["Тёма_М", 25400],
  ["Vlad_Kaz", 14800], ["Аня Гонщица", 8300],
];

export function localBoard(best: number, name = "Вы"): BoardEntry[] {
  const rows: BoardEntry[] = BOTS.map(([n, s]) => ({ name: n, score: s }));
  rows.push({ name, score: best, me: true });
  return rows.sort((a, b) => b.score - a.score).slice(0, 10);
}
