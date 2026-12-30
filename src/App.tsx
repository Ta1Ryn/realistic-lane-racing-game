import { useCallback, useEffect, useRef, useState } from "react";
import { Garage } from "./components/Garage";
import { Hud, type Banner, type Popup } from "./components/Hud";
import { Setup, type SetupState } from "./components/Setup";
import { BoardModal, DailyModal, DuelBar, DuelOver, Home, Over, Pause, QuestsModal, Revive } from "./components/Screens";
import { TouchControls } from "./components/TouchControls";
import {
  AD_COINS, AD_COOLDOWN, CARS, HYPER_ADS, LOCS, NEON_PRICE, getLevel, type CarId, type LocId, type QuestId, type Upg,
} from "./game/config";
import { Game, type Hud as HudState, type Input, type Look, type Result, type RunCfg } from "./game/game";
import { localBoard, platform, type BoardEntry } from "./game/sdk";
import {
  applyRun, dailyAvailable, dailyReward, ensureQuests, loadLocal, nextDailyDay, pickNewest, questReward, storeLocal, today, type Save,
} from "./game/save";

type View = "home" | "setup" | "garage" | "run" | "duel";
type ModalKind = null | "daily" | "quests" | "board";

const KEYS: Record<string, keyof Input> = {
  ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right",
  ArrowUp: "gas", KeyW: "gas", ArrowDown: "brake", KeyS: "brake",
  Space: "boost", ShiftLeft: "boost", ShiftRight: "boost",
};
/** Duel controls: player 1 on WASD (left half), player 2 on arrows (right half). */
const DUEL_K1: Record<string, keyof Input> = { KeyA: "left", KeyD: "right", KeyW: "gas", KeyS: "brake", ShiftLeft: "boost" };
const DUEL_K2: Record<string, keyof Input> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "gas", ArrowDown: "brake", ShiftRight: "boost" };
const DUEL_SECONDS = 120;

const INTERSTITIAL_GAP = 75_000;

const lookOf = (s: Save, car: CarId = s.car): Look => ({
  car,
  paint: s.cars[car].paint,
  neon: s.neonUnlocked ? s.cars[car].neon : "off",
  upg: s.cars[car].upg,
});

const cfgOf = (s: Save): RunCfg => ({ mode: s.mode, traffic: s.traffic, diff: s.diff, loc: s.loc });

interface DuelFinal { winner: 1 | 2; r1: Result; r2: Result }

export default function App() {
  const host = useRef<HTMLDivElement>(null);
  const duelHost1 = useRef<HTMLDivElement>(null);
  const duelHost2 = useRef<HTMLDivElement>(null);
  const game = useRef<Game | null>(null);
  const saveRef = useRef<Save>(loadLocal());
  const [save, setSave] = useState<Save>(saveRef.current);
  const [progress, setProgress] = useState(0);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [bootErrors, setBootErrors] = useState<string[]>([]);
  const [view, setView] = useState<View>("home");
  const [modal, setModal] = useState<ModalKind>(null);
  const [viewCar, setViewCar] = useState<CarId>(saveRef.current.car);
  const [players, setPlayers] = useState<1 | 2>(1);
  const [hud, setHud] = useState<HudState | null>(null);
  const [popup, setPopup] = useState<Popup | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [over, setOver] = useState<{ r: Result; record: boolean } | null>(null);
  const [overPending, setOverPending] = useState(false);
  const [touch, setTouch] = useState(() => matchMedia("(pointer: coarse)").matches);
  const [adBusy, setAdBusy] = useState(false);
  const [adUntil, setAdUntil] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [board, setBoard] = useState<{ rows: BoardEntry[]; source: "sdk" | "local" | "loading" }>({ rows: [], source: "loading" });
  const [testDrive, setTestDrive] = useState(false);

  // duel state
  const [hudD1, setHudD1] = useState<HudState | null>(null);
  const [hudD2, setHudD2] = useState<HudState | null>(null);
  const [duelReady, setDuelReady] = useState(false);
  const [duelRemain, setDuelRemain] = useState(DUEL_SECONDS);
  const [duelFinal, setDuelFinal] = useState<DuelFinal | null>(null);
  const duelGames = useRef<(Game | null)[]>([null, null]);
  const duelCfgRef = useRef<RunCfg | null>(null);
  const duelResults = useRef<{ p1: Result | null; p2: Result | null }>({ p1: null, p2: null });
  const duelSettled = useRef(false);
  const duelStartAt = useRef(0);

  const overRef = useRef<Result | null>(null);
  const runRef = useRef<{ cfg: RunCfg; look: Look } | null>(null);
  const idRef = useRef(0);
  const cloudTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const interAt = useRef(0);
  const restarts = useRef(0);
  const dailyOpened = useRef(false);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const bootedRef = useRef(false);

  /* ------------------------------------------------------------------ persistence */

  const commit = useCallback((fn: (s: Save) => void) => {
    const next = structuredClone(saveRef.current);
    fn(next);
    next.updated = Date.now();
    saveRef.current = next;
    setSave(next);
    storeLocal(next);
    clearTimeout(cloudTimer.current);
    cloudTimer.current = setTimeout(() => platform.saveCloud(saveRef.current), 1500);
  }, []);

  const muteAds = (on: boolean) => game.current?.sound.setMuted(on || saveRef.current.muted);

  /** Rewarded video: `onReward` only after the ad has been watched. */
  const watchAd = useCallback((onReward: () => void) => {
    setAdBusy(true);
    platform.rewarded({
      onOpen: () => muteAds(true),
      onReward,
      onDone: () => { muteAds(false); setAdBusy(false); },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Full-screen ad, at most once per 75 s, never during a run. */
  const interstitial = (then: () => void) => {
    if (Date.now() - interAt.current < INTERSTITIAL_GAP) return then();
    interAt.current = Date.now();
    setAdBusy(true);
    platform.fullscreen({
      onOpen: () => muteAds(true),
      onDone: () => { muteAds(false); setAdBusy(false); then(); },
    });
  };

  const toggleMute = useCallback(() => {
    const muted = !saveRef.current.muted;
    commit((s) => { s.muted = muted; });
    game.current?.sound.setMuted(muted);
  }, [commit]);

  /* ------------------------------------------------------------------ run flow */

  const claimIfPending = (mult = 1) => {
    const r = overRef.current;
    if (!r) return;
    overRef.current = null;
    commit((s) => { s.coins += r.coins * mult; });
    setOverPending(false);
  };

  const startRun = (cfg: RunCfg, look: Look) => {
    const g = game.current;
    if (!g) return;
    claimIfPending(1);
    runRef.current = { cfg, look };
    setOver(null);
    setPopup(null);
    setBanner(null);
    setView("run");
    g.start(cfg, look);
  };

  const toMenu = () => {
    claimIfPending(1);
    setOver(null);
    setPopup(null);
    setBanner(null);
    setTestDrive(false);
    setView("home");
    game.current?.toMenu();
  };

  const restartRun = () => {
    const r = runRef.current;
    if (!r) return;
    restarts.current++;
    const go = () => startRun(r.cfg, r.look);
    if (restarts.current % 2 === 0) interstitial(go); else go();
  };

  /* ------------------------------------------------------------------ duel flow */

  const handleDuelOver = useCallback((n: 1 | 2, r: Result) => {
    if (n === 1) duelResults.current.p1 = r; else duelResults.current.p2 = r;
    const { p1, p2 } = duelResults.current;
    if (!p1 || !p2) {
      // The survivor is stopped by the duel master: fight decided.
      duelGames.current[n === 1 ? 1 : 0]?.stopDuel();
      return;
    }
    if (duelSettled.current) return;
    duelSettled.current = true;
    const crashed1 = p1.reason !== "time", crashed2 = p2.reason !== "time";
    const winner: 1 | 2 = crashed1 && !crashed2 ? 2 : crashed2 && !crashed1 ? 1 : p1.score >= p2.score ? 1 : 2;
    const w = winner === 1 ? p1 : p2;
    commit((s) => {
      s.coins += w.coins;
      const topScore = Math.max(p1.score, p2.score);
      if (topScore > s.best) { s.best = topScore; s.bestLevel = w.level; }
      s.runs++;
      applyRun(s, w);
    });
    platform.submitScore(Math.max(p1.score, p2.score));
    setDuelFinal({ winner, r1: p1, r2: p2 });
  }, [commit]);

  const startDuel = (cfg: RunCfg) => {
    claimIfPending(1);
    duelCfgRef.current = { ...cfg, mode: "classic" };
    duelResults.current = { p1: null, p2: null };
    duelSettled.current = false;
    setDuelFinal(null);
    setDuelReady(false);
    setHudD1(null);
    setHudD2(null);
    setDuelRemain(DUEL_SECONDS);
    if (game.current) game.current.frozen = true;
    setView("duel");
  };

  const rematchDuel = () => {
    const cfg = duelCfgRef.current;
    const [g1, g2] = duelGames.current;
    if (!cfg || !g1 || !g2) return;
    duelResults.current = { p1: null, p2: null };
    duelSettled.current = false;
    setDuelFinal(null);
    const look = lookOf(saveRef.current);
    g1.start(cfg, look);
    g2.start(cfg, look);
    duelStartAt.current = Date.now();
    setDuelRemain(DUEL_SECONDS);
  };

  const exitDuel = () => {
    setDuelFinal(null);
    if (game.current) game.current.frozen = false;
    setView("home");
    game.current?.toMenu();
  };

  const duelPause = (on: boolean) => duelGames.current.forEach((g) => g?.pause(on));

  // Create the two duel instances when the duel screen mounts.
  useEffect(() => {
    if (view !== "duel") return;
    const h1 = duelHost1.current, h2 = duelHost2.current;
    if (!h1 || !h2) return;
    let alive = true;
    const cfg: RunCfg = duelCfgRef.current ?? { ...cfgOf(saveRef.current), mode: "classic" };
    const look = lookOf(saveRef.current);
    const mk = (hostEl: HTMLDivElement, idx: 0 | 1) => {
      const g = new Game(hostEl, {
        onHud: idx === 0 ? setHudD1 : setHudD2,
        onPopup: () => undefined,
        onLevel: () => undefined,
        onDamage: () => undefined,
        onRevive: () => undefined,
        onOver: (r) => handleDuelOver(idx === 0 ? 1 : 2, r),
      });
      g.noRevive = true;
      if (idx === 1) g.muteEngine = true;
      return g;
    };
    const g1 = mk(h1, 0), g2 = mk(h2, 1);
    duelGames.current = [g1, g2];
    if (/[?&]debug/.test(location.search)) Object.assign(window, { duel: duelGames.current });
    Promise.all([g1.load(() => undefined), g2.load(() => undefined)])
      .then(() => {
        if (!alive) return;
        g1.forceQuality(1);
        g2.forceQuality(1);
        g1.start(cfg, look);
        g2.start(cfg, look);
        duelStartAt.current = Date.now();
        setDuelReady(true);
      })
      .catch((e) => console.error(e));
    return () => {
      alive = false;
      g1.dispose();
      g2.dispose();
      duelGames.current = [null, null];
    };
  }, [view, handleDuelOver]);

  // Duel clock: 120 seconds, then both finish and the higher score wins.
  useEffect(() => {
    if (view !== "duel" || !duelReady) return;
    const id = setInterval(() => {
      const left = DUEL_SECONDS - (Date.now() - duelStartAt.current) / 1000;
      setDuelRemain(Math.max(0, left));
      if (left <= 0 && !duelSettled.current) duelGames.current.forEach((g) => g?.stopDuel());
    }, 250);
    return () => clearInterval(id);
  }, [view, duelReady]);

  /* ------------------------------------------------------------------ boot */

  useEffect(() => {
    clearTimeout((window as unknown as { __bootWatchdog?: ReturnType<typeof setTimeout> }).__bootWatchdog);
    const onErr = (e: ErrorEvent) => {
      setBootErrors((p) => (p.length < 3 ? [...p, String(e.message || "Ошибка").slice(0, 140)] : p));
    };
    addEventListener("error", onErr);
    const bootTimer = setTimeout(() => { if (!bootedRef.current) setState((s) => (s === "loading" ? "failed" : s)); }, 60_000);
    let alive = true;
    let g: Game;
    try {
      g = new Game(host.current!, {
        onHud: setHud,
        onPopup: (text, points, hot) => setPopup({ id: ++idRef.current, text, points, hot }),
        onLevel: (index, bonus) => {
          setBanner({ id: ++idRef.current, level: index + 1, name: getLevel(index).name, bonus });
          clearTimeout(bannerTimer.current);
          bannerTimer.current = setTimeout(() => setBanner(null), 2800);
        },
        onDamage: () => setPopup(null),
        onRevive: () => undefined,
        onOver: (r) => {
          const record = r.score > saveRef.current.best;
          commit((s) => {
            if (record) { s.best = r.score; s.bestLevel = r.level; }
            s.runs++;
            applyRun(s, r);
          });
          overRef.current = r;
          setOverPending(true);
          setOver({ r, record });
          setPopup(null);
          platform.submitScore(r.score);
        },
      });
    } catch (e) {
      console.error(e);
      setState("failed");
      return () => { removeEventListener("error", onErr); clearTimeout(bootTimer); };
    }
    game.current = g;
    if (/[?&]debug/.test(location.search)) Object.assign(window, { game: g });
    g.sound.setMuted(saveRef.current.muted);
    g.load((p) => alive && setProgress(p)).then(
      () => {
        if (!alive) return;
        bootedRef.current = true;
        setState("ready");
        platform.loadingDone();
      },
      (e) => { console.error(e); if (alive) setState("failed"); },
    );
    platform.init()
      .then(() => platform.loadCloud())
      .then((cloud) => {
        if (!alive) return;
        const merged = pickNewest(saveRef.current, cloud);
        saveRef.current = merged;
        commit((s) => { Object.assign(s, merged); ensureQuests(s); });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      removeEventListener("error", onErr);
      clearTimeout(bootTimer);
      clearTimeout(bannerTimer.current);
      clearTimeout(cloudTimer.current);
      g.dispose();
      game.current = null;
    };
  }, [commit]);

  // Daily reward opens once per session when available.
  useEffect(() => {
    if (state !== "ready" || dailyOpened.current) return;
    dailyOpened.current = true;
    if (dailyAvailable(saveRef.current)) setModal("daily");
    if (saveRef.current.quests.day !== today()) commit((s) => ensureQuests(s));
  }, [state, commit]);

  // The 3D showcase follows the chosen car while in menus.
  useEffect(() => {
    if (state !== "ready" || view === "run" || view === "duel") return;
    game.current?.setLook(lookOf(save, view === "garage" ? viewCar : save.car));
  }, [state, save, view, viewCar]);

  useEffect(() => {
    if (state !== "ready" || view === "duel") return;
    game.current?.previewLoc(save.loc);
  }, [state, save.loc, view]);

  // Banner ad only in menus; gameplay API tells the platform when play happens.
  useEffect(() => {
    if (state !== "ready") return;
    platform.banner(view !== "run" && view !== "duel");
  }, [view, state]);

  useEffect(() => {
    platform.gameplay((view === "run" && hud?.phase === "drive") || view === "duel");
  }, [view, hud?.phase]);

  useEffect(() => {
    if (adUntil <= Date.now()) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [adUntil]);

  useEffect(() => { if (game.current) game.current.autoGas = touch; }, [touch, state]);

  /* ------------------------------------------------------------------ input */

  useEffect(() => {
    const key = (down: boolean) => (e: KeyboardEvent) => {
      const g = game.current;
      if (!g || e.ctrlKey || e.metaKey || e.altKey) return;
      if (view === "duel") {
        const [g1, g2] = duelGames.current;
        const k1 = DUEL_K1[e.code], k2 = DUEL_K2[e.code];
        if (k1 && g1) { e.preventDefault(); g1.input[k1] = down; }
        if (k2 && g2) { e.preventDefault(); g2.input[k2] = down; }
        if (down && !e.repeat && (e.code === "Escape" || e.code === "KeyP")) {
          if (g1?.phase === "drive" || g2?.phase === "drive") duelPause(true);
          else duelPause(false);
        }
        return;
      }
      const k = KEYS[e.code];
      if (k && view === "run" && g.phase === "drive") {
        e.preventDefault();
        g.input[k] = down;
        if (down) setTouch(false);
      }
      if (!down || e.repeat) return;
      if (e.code === "Escape" || e.code === "KeyP") {
        if (view !== "run") { if (view === "setup") setView("home"); return; }
        if (g.phase === "drive") g.pause(true);
        else if (g.phase === "pause") g.pause(false);
      }
      if (e.code === "KeyM") toggleMute();
      if (e.code === "KeyR" && view === "run" && (g.phase === "over" || g.phase === "pause") && runRef.current) {
        g.sound.suspend(false);
        restartRun();
      }
    };
    const down = key(true), up = key(false);
    const onTouch = (e: PointerEvent) => { if (e.pointerType === "touch") setTouch(true); };
    const hide = () => {
      if (!document.hidden) return;
      game.current?.pause(true);
      if (view === "duel") duelPause(true);
    };
    const blur = () => { game.current?.pause(true); if (view === "duel") duelPause(true); };
    addEventListener("keydown", down);
    addEventListener("keyup", up);
    addEventListener("pointerdown", onTouch);
    addEventListener("blur", blur);
    document.addEventListener("visibilitychange", hide);
    return () => {
      removeEventListener("keydown", down);
      removeEventListener("keyup", up);
      removeEventListener("pointerdown", onTouch);
      removeEventListener("blur", blur);
      document.removeEventListener("visibilitychange", hide);
    };
    // handlers read refs and the latest game, so the subscription is stable
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, commit, toggleMute]);

  /* ------------------------------------------------------------------ actions */

  const claimQuest = (id: QuestId, double: boolean) => {
    const grant = (mult: number) => commit((s) => {
      const it = s.quests.items.find((q) => q.id === id);
      if (!it || it.claimed || !it.done) return;
      it.claimed = true;
      s.coins += questReward(id) * mult;
    });
    if (double) watchAd(() => grant(2)); else grant(1);
  };

  const claimDaily = (double: boolean) => {
    const s0 = saveRef.current;
    const reward = dailyReward(s0);
    const day = nextDailyDay(s0);
    const grant = (mult: number) => commit((s) => {
      if (s.daily.last === today()) return;
      s.coins += reward * mult;
      s.daily = { last: today(), streak: day };
    });
    if (double) watchAd(() => grant(2)); else grant(1);
  };

  const openBoard = () => {
    const best = saveRef.current.best;
    setBoard({ rows: localBoard(best), source: "loading" });
    setModal("board");
    platform.topScores().then((rows) => {
      if (rows) setBoard({ rows, source: "sdk" });
      else setBoard({ rows: localBoard(best), source: "local" });
    });
  };

  const buyCar = (c: CarId) => {
    const def = CARS.find((x) => x.id === c)!;
    if (saveRef.current.coins < def.price) return;
    commit((s) => { s.coins -= def.price; s.cars[c].owned = true; s.car = c; });
  };

  const upgrade = (i: number, free: boolean) => {
    const apply = () => commit((s) => {
      const lvl = s.cars[viewCar].upg[i];
      if (lvl >= 5) return;
      if (!free) {
        const cost = 400 * 2 ** (lvl - 1);
        if (s.coins < cost) return;
        s.coins -= cost;
      }
      const u = [...s.cars[viewCar].upg] as Upg;
      u[i] = lvl + 1;
      s.cars[viewCar].upg = u;
    });
    if (free) watchAd(apply); else apply();
  };

  /* ------------------------------------------------------------------ render helpers */

  const phase = hud?.phase;
  const quests = save.quests.day === today() ? save.quests.items : [];
  const adLeft = Math.max(0, Math.ceil((adUntil - now) / 1000));
  const hyperOwned = save.cars.hyper.owned;
  const dayIdx = nextDailyDay(save);
  const carName = CARS.find((c) => c.id === save.car)?.name ?? "";
  const setupState: SetupState = { mode: save.mode, traffic: save.traffic, diff: save.diff, loc: save.loc };
  const duelPaused = view === "duel" && !duelFinal && (hudD1?.phase === "pause" || hudD2?.phase === "pause");

  const onSetupChange = (p: Partial<SetupState>) => commit((s) => { Object.assign(s, p); });

  return (
    <main className="fixed inset-0 overflow-hidden">
      <div ref={host} className={view === "duel" ? "invisible absolute inset-0" : "absolute inset-0"} />

      {state === "loading" && (
        <div className="absolute inset-0 grid place-items-center bg-[#0b0d0e]">
          <div className="w-64">
            <div className="text-5xl leading-none font-extrabold">Шашки по&nbsp;прямой</div>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/15">
              <div className="h-full origin-left bg-paper transition-transform" style={{ transform: `scaleX(${progress})` }} />
            </div>
            <div className="mt-2 text-xl font-medium">Загружаем трассу · {Math.round(progress * 100)}%</div>
            {bootErrors.length > 0 && <div className="mt-2 text-sm text-stop">{bootErrors[0]}</div>}
          </div>
        </div>
      )}

      {state === "failed" && (
        <div className="absolute inset-0 grid place-items-center bg-[#0b0d0e] p-6">
          <div className="max-w-sm">
            <p className="text-2xl font-medium">
              Не получилось запустить 3D-графику. Включите аппаратное ускорение и WebGL2 в настройках браузера.
            </p>
            {bootErrors.length > 0 && <p className="mt-2 text-base text-stop">{bootErrors[0]}</p>}
            <button onClick={() => location.reload()} className="mt-4 min-h-12 rounded-xl bg-paper px-6 text-2xl font-bold text-sign-deep">
              Повторить
            </button>
          </div>
        </div>
      )}

      {state === "ready" && hud && view !== "duel" && (
        <>
          {view === "home" && (
            <Home
              coins={save.coins} best={save.best} bestLevel={save.bestLevel} carName={carName}
              dailyAvailable={dailyAvailable(save)} dailyDay={dayIdx} quests={quests}
              adLeft={adLeft} muted={save.muted} touch={touch}
              onPlay={() => { setPlayers(1); setView("setup"); }}
              onDuel={() => { setPlayers(2); setView("setup"); }}
              onGarage={() => { setViewCar(save.car); setView("garage"); }}
              onDaily={() => setModal("daily")}
              onQuests={() => setModal("quests")}
              onBoard={openBoard}
              onAdCoins={() => {
                if (adLeft > 0 || adBusy) return;
                setAdUntil(Date.now() + AD_COOLDOWN);
                watchAd(() => commit((s) => { s.coins += AD_COINS; }));
              }}
              onMute={toggleMute}
            />
          )}

          {view === "setup" && (
            <Setup
              cfg={setupState}
              players={players}
              unlocked={save.locs}
              coins={save.coins}
              estimateScore={25000}
              carName={carName}
              carOwned
              hyperLocked={!hyperOwned}
              adsLeft={HYPER_ADS - save.cars.hyper.ads}
              touch={touch}
              onChange={onSetupChange}
              onPlayers={setPlayers}
              onBuyLoc={(loc: LocId) => {
                const price = LOCS[loc].price;
                if (saveRef.current.coins < price) return;
                commit((s) => { s.coins -= price; s.locs[loc] = true; });
              }}
              onAdLoc={(loc: LocId) => watchAd(() => commit((s) => { s.locs[loc] = true; }))}
              onStart={() => (players === 2 ? startDuel(cfgOf(saveRef.current)) : startRun(cfgOf(saveRef.current), lookOf(saveRef.current)))}
              onTestDrive={() => watchAd(() => {
                setTestDrive(true);
                startRun(cfgOf(saveRef.current), lookOf(saveRef.current, "hyper"));
              })}
              onBack={() => setView("home")}
              onGarage={() => { setViewCar(save.car); setView("garage"); }}
            />
          )}

          {view === "garage" && (
            <Garage
              viewCar={viewCar}
              selected={save.car}
              cars={save.cars}
              coins={save.coins}
              neonUnlocked={save.neonUnlocked}
              adBusy={adBusy}
              onView={setViewCar}
              onSelect={(c) => commit((s) => { s.car = c; })}
              onBuy={buyCar}
              onAdUnlock={() => watchAd(() => commit((s) => {
                s.cars.hyper.ads += 1;
                if (s.cars.hyper.ads >= HYPER_ADS) s.cars.hyper.owned = true;
              }))}
              onUpg={upgrade}
              onPaint={(id) => commit((s) => { s.cars[viewCar].paint = id; })}
              onNeon={(id) => commit((s) => { s.cars[viewCar].neon = id; })}
              onUnlockNeon={() => {
                if (saveRef.current.coins < NEON_PRICE) return;
                commit((s) => { s.coins -= NEON_PRICE; s.neonUnlocked = true; });
              }}
              onBack={() => setView("home")}
            />
          )}

          {view === "run" && phase !== "over" && (
            <Hud s={hud} touch={touch} popup={popup} banner={banner} onPause={() => game.current?.pause(true)} />
          )}
          {view === "run" && phase === "drive" && touch && game.current && <TouchControls input={game.current.input} />}
          {view === "run" && phase === "pause" && (
            <Pause
              muted={save.muted}
              onMute={toggleMute}
              onMenu={() => game.current?.abandon()}
              onResume={() => game.current?.pause(false)}
              onRestart={() => { game.current?.sound.suspend(false); restartRun(); }}
            />
          )}
          {view === "run" && phase === "revive" && (
            <Revive
              left={hud.reviveLeft}
              canAd={!adBusy}
              onAd={() => watchAd(() => game.current?.revive())}
              onNo={() => game.current?.forfeit()}
            />
          )}
          {view === "run" && phase === "over" && over && (
            <Over
              r={over.r}
              record={over.record}
              best={save.best}
              pending={overPending}
              adBusy={adBusy}
              onDouble={() => watchAd(() => claimIfPending(2))}
              onClaim={() => claimIfPending(1)}
              onRestart={() => { claimIfPending(1); restartRun(); }}
              onMenu={() => interstitial(toMenu)}
            />
          )}

          {modal === "daily" && (
            <DailyModal
              day={dayIdx}
              reward={dailyReward(save)}
              available={dailyAvailable(save)}
              adBusy={adBusy}
              onClaim={() => claimDaily(false)}
              onDouble={() => claimDaily(true)}
              onClose={() => setModal(null)}
            />
          )}
          {modal === "quests" && (
            <QuestsModal items={quests} adBusy={adBusy} onClaim={claimQuest} onClose={() => setModal(null)} />
          )}
          {modal === "board" && (
            <BoardModal rows={board.rows} source={board.source} onClose={() => setModal(null)} />
          )}
        </>
      )}

      {state === "ready" && view === "duel" && (
        <div className="absolute inset-0 flex flex-col sm:flex-row">
          <div className="relative min-h-0 flex-1">
            <div ref={duelHost1} className="absolute inset-0" />
            {hudD1?.phase === "over" && !duelFinal && (
              <div className="absolute inset-0 z-10 grid place-items-center bg-black/55">
                <span className="text-4xl font-extrabold sm:text-5xl">Игрок 1 выбыл</span>
              </div>
            )}
          </div>
          <div className="relative min-h-0 flex-1 border-t-4 border-black sm:border-t-0 sm:border-l-4">
            <div ref={duelHost2} className="absolute inset-0" />
            {hudD2?.phase === "over" && !duelFinal && (
              <div className="absolute inset-0 z-10 grid place-items-center bg-black/55">
                <span className="text-4xl font-extrabold sm:text-5xl">Игрок 2 выбыл</span>
              </div>
            )}
          </div>
          <DuelBar h1={hudD1} h2={hudD2} remain={duelRemain} onPause={() => duelPause(true)} />
          {!duelReady && (
            <div className="absolute inset-0 z-20 grid place-items-center bg-black/60">
              <div className="text-3xl font-extrabold">Загружаем дуэль…</div>
            </div>
          )}
          {duelPaused && (
            <Pause
              muted={save.muted}
              onMute={toggleMute}
              onMenu={exitDuel}
              onResume={() => duelPause(false)}
              onRestart={rematchDuel}
            />
          )}
          {duelFinal && (
            <DuelOver winner={duelFinal.winner} r1={duelFinal.r1} r2={duelFinal.r2} onRematch={rematchDuel} onMenu={exitDuel} />
          )}
        </div>
      )}

      {state === "ready" && view === "run" && testDrive && phase === "drive" && (
        <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 rounded-lg bg-lamp px-3 py-1 text-lg font-bold text-black">Тест-драйв Гиперкара</div>
      )}
    </main>
  );
}
