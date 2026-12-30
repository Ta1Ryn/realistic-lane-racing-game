import { CARS, DAILY_REWARDS, QUESTS, type CarId, type Diff, type LocId, type Mode, type QuestId, type RunStats, type Traffic, type Upg } from "./config";

export interface CarSave {
  owned: boolean;
  upg: Upg;
  paint: string;
  neon: string;
  ads: number;
}

export interface QuestItem {
  id: QuestId;
  p: number;
  done: boolean;
  claimed: boolean;
}

export interface Save {
  v: 1;
  updated: number;
  coins: number;
  best: number;
  bestLevel: number;
  cars: Record<CarId, CarSave>;
  car: CarId;
  locs: Record<LocId, boolean>;
  loc: LocId;
  neonUnlocked: boolean;
  mode: Mode;
  traffic: Traffic;
  diff: Diff;
  quests: { day: string; items: QuestItem[] };
  daily: { last: string; streak: number };
  adsWatched: number;
  muted: boolean;
  runs: number;
  km: number;
  overtakes: number;
}

export function today(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function defaultSave(): Save {
  const cars = {} as Record<CarId, CarSave>;
  for (const c of CARS) cars[c.id] = { owned: c.price === 0, upg: [1, 1, 1, 1], paint: "red", neon: "off", ads: 0 };
  return {
    v: 1, updated: 0, coins: 1500, best: 0, bestLevel: 0, cars, car: "lada",
    locs: { sun: true, neon: true, desert: false }, loc: "sun", neonUnlocked: false,
    mode: "classic", traffic: "oneway", diff: "easy",
    quests: { day: "", items: [] }, daily: { last: "", streak: 0 },
    adsWatched: 0, muted: false, runs: 0, km: 0, overtakes: 0,
  };
}

/** Merges stored JSON over defaults, so new fields never break old saves. */
export function normalize(raw: unknown): Save {
  const d = defaultSave();
  if (!raw || typeof raw !== "object") return d;
  const r = raw as Partial<Save>;
  const cars = { ...d.cars };
  for (const c of CARS) {
    const s = r.cars?.[c.id];
    if (s) cars[c.id] = { ...cars[c.id], ...s, upg: (s.upg ?? cars[c.id].upg) as Upg };
  }
  const out: Save = { ...d, ...r, cars, locs: { ...d.locs, ...(r.locs ?? {}) }, quests: { ...d.quests, ...(r.quests ?? {}) }, daily: { ...d.daily, ...(r.daily ?? {}) } };
  if (!cars[out.car]?.owned) out.car = "lada";
  return out;
}

export function loadLocal(): Save {
  try {
    return normalize(JSON.parse(localStorage.getItem("shashki-save") ?? "null"));
  } catch {
    return defaultSave();
  }
}

export function storeLocal(s: Save) {
  try {
    localStorage.setItem("shashki-save", JSON.stringify(s));
  } catch {
    /* private mode */
  }
}

/** The newest copy wins: local progress or the cloud copy. */
export function pickNewest(local: Save, cloud: unknown): Save {
  if (!cloud || typeof cloud !== "object") return local;
  const c = normalize(cloud);
  return c.updated > local.updated ? c : local;
}

/* ------------------------------------------------------------------ daily reward */

export function dailyAvailable(s: Save) {
  return s.daily.last !== today();
}

/** Day index 1..7 that will be claimed today. */
export function nextDailyDay(s: Save) {
  const continued = s.daily.last === today(-1);
  return continued ? (s.daily.streak % 7) + 1 : 1;
}

export function dailyReward(s: Save) {
  return DAILY_REWARDS[nextDailyDay(s) - 1];
}

/* ------------------------------------------------------------------ quests */

const POOL = Object.keys(QUESTS) as QuestId[];

function seeded(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h ^= h >>> 13;
    return ((h >>> 0) % 100000) / 100000;
  };
}

/** Three quests per calendar day, the same for every player. */
export function ensureQuests(s: Save) {
  const day = today();
  if (s.quests.day === day && s.quests.items.length) return;
  const rnd = seeded(day);
  const pool = [...POOL];
  const items: QuestItem[] = [];
  while (items.length < 3 && pool.length) {
    const [id] = pool.splice(Math.floor(rnd() * pool.length), 1);
    items.push({ id, p: 0, done: false, claimed: false });
  }
  s.quests = { day, items };
}

export function applyRun(s: Save, r: RunStats) {
  ensureQuests(s);
  for (const it of s.quests.items) {
    if (it.done) continue;
    const q = QUESTS[it.id];
    const v = q.pick(r);
    it.p = q.kind === "sum" ? it.p + v : Math.max(it.p, v);
    if (it.p >= q.target) it.done = true;
  }
  s.km += r.km;
  s.overtakes += r.overtakes;
}

export function questReward(id: QuestId) {
  return QUESTS[id].reward;
}
