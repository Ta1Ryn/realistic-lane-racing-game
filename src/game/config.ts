import { Color, Vector3 } from "three";

export const KMH = 3.6;
export const LANES = [-5.4, -1.8, 1.8, 5.4];
/** Median line of the highway (concrete divider in one-way mode, dashed line in two-way mode). */
export const MEDIAN_X = -9;
export const X_MIN = -7.45;
export const X_MIN_TWO = -17.2;
export const X_MAX = 9.2;
/** Every scrolling pattern repeats an integer number of times over this distance. */
export const SCROLL_PERIOD = 1440;
export const LAMP_GAP = 45;
/** Own-direction lanes used by traffic in both modes. */
export const OWN_ALL_LANES = [0, 1, 2, 3];
export const OWN_TWO_LANES = [2, 3];
/** Lanes of the opposite carriageway (mirrored around the median). */
export const ONCOMING_LANES = [0, 1];

/* ------------------------------------------------------------------ run settings */

export type ThemeId = "day" | "sunset" | "rain" | "night";
export type Mode = "classic" | "time" | "bomb" | "zen";
export type Traffic = "oneway" | "twoway";
export type Diff = "easy" | "medium" | "hard";
export type LocId = "sun" | "neon" | "desert";
export type CarId = "lada" | "hatch" | "sedan" | "drift" | "muscle" | "police" | "super" | "hyper";
/** engine, suspension, brakes, nitro tank: each 1..5 */
export type Upg = [number, number, number, number];

export const MODES: Record<Mode, { name: string; desc: string; mult: number }> = {
  classic: { name: "Классика", desc: "Езда до первой аварии", mult: 1 },
  time: { name: "На время", desc: "60 секунд. Чекпоинт каждые 500 м даёт +10 с", mult: 1.2 },
  bomb: { name: "Бомба", desc: "Ниже 80 км/ч запускается таймер взрыва 3 с", mult: 1.5 },
  zen: { name: "Дзен", desc: "Без таймеров и аварий. Касания сбрасывают скорость и комбо", mult: 0.5 },
};

export const TRAFFIC: Record<Traffic, { name: string; desc: string; mult: number }> = {
  oneway: { name: "Одностороннее", desc: "4 полосы в одну сторону, проще для новичков", mult: 1 },
  twoway: { name: "Двустороннее", desc: "2 попутные и 2 встречные. Встречка даёт очки и нитро", mult: 1.5 },
};

export const DIFFS: Record<
  Diff,
  { name: string; desc: string; mult: number; count: number; weave: number; speed: number; gap: number; signal: number; sport: number }
> = {
  easy: { name: "Лёгкий", desc: "Свободная дорога, медленный поток", mult: 1, count: 0.7, weave: 0.5, speed: 0.88, gap: 1.3, signal: 1, sport: 0 },
  medium: { name: "Средний", desc: "Городской поток, грузовики и спорткары", mult: 1.3, count: 1, weave: 1, speed: 1, gap: 1, signal: 0.8, sport: 0.12 },
  hard: { name: "Хардкор", desc: "Час пик: плотно, быстро, с поворотниками", mult: 1.8, count: 1.35, weave: 1.7, speed: 1.1, gap: 0.8, signal: 0.5, sport: 0.22 },
};

export const LOCS: Record<LocId, { name: string; desc: string; theme: ThemeId; price: number }> = {
  sun: { name: "Солнечное шоссе", desc: "Дневной трафик, лес и асфальт", theme: "day", price: 0 },
  neon: { name: "Ночной Неон-сити", desc: "Фонари, фары и блеск мокрого асфальта", theme: "night", price: 0 },
  desert: { name: "Пустыня / Закат", desc: "Золотой час и сухая степь", theme: "sunset", price: 5000 },
};

/** Coins = score * COIN_RATE * run multiplier. */
export const COIN_RATE = 0.01;
export const AD_COINS = 1000;
export const AD_COOLDOWN = 60_000;
export const HYPER_ADS = 5;
export const NEON_PRICE = 2500;
export const REVIVE_TIME = 5;
export const DAILY_REWARDS = [500, 800, 1000, 1500, 2000, 3000, 10000];

export function runMultiplier(mode: Mode, traffic: Traffic, diff: Diff) {
  return MODES[mode].mult * TRAFFIC[traffic].mult * DIFFS[diff].mult;
}

/* ------------------------------------------------------------------ cars */

export interface CarDef {
  id: CarId;
  name: string;
  tagline: string;
  price: number;
  /** points multiplier */
  points: number;
  base: { vmax: number; lat: number; brake: number; accel: number; nitro: number };
}

export const CARS: CarDef[] = [
  { id: "lada", name: "Классика Lada", tagline: "Надёжная классика. Легко ведётся.", price: 0, points: 1, base: { vmax: 170, lat: 8.5, brake: 19, accel: 9, nitro: 0.8 } },
  { id: "hatch", name: "Городской хэтчбек", tagline: "Сбалансированный выбор для города.", price: 4000, points: 1, base: { vmax: 185, lat: 9.2, brake: 21, accel: 10.5, nitro: 0.9 } },
  { id: "sedan", name: "Немецкий седан", tagline: "Тяжёлый, быстрый разгон и уверенность.", price: 9000, points: 1, base: { vmax: 205, lat: 7.2, brake: 23, accel: 12.5, nitro: 1 } },
  { id: "drift", name: "Японский дрифт-кар", tagline: "Обвес, спойлер и лучшая управляемость для резких шашек.", price: 14000, points: 1, base: { vmax: 190, lat: 11.5, brake: 22, accel: 10.8, nitro: 1 } },
  { id: "muscle", name: "Американский маслкар", tagline: "Огромная максималка, но тормоза слабые.", price: 18000, points: 1, base: { vmax: 240, lat: 6.4, brake: 16, accel: 13.5, nitro: 1 } },
  { id: "police", name: "Полицейский перехватчик", tagline: "Мигалка на крыше и бонус +15% к очкам.", price: 16000, points: 1.15, base: { vmax: 215, lat: 8, brake: 26, accel: 12, nitro: 1.1 } },
  { id: "super", name: "Суперкар", tagline: "Низкий широкий кузов, высокая скорость и нитро.", price: 32000, points: 1, base: { vmax: 265, lat: 9, brake: 26, accel: 14.5, nitro: 1.3 } },
  { id: "hyper", name: "Гиперкар", tagline: "Футуристичный топ. Открывается за монеты или 5 роликов.", price: 90000, points: 1, base: { vmax: 292, lat: 10, brake: 28, accel: 16, nitro: 1.5 } },
];

export const UPGRADES = [
  { key: 0, name: "Двигатель", desc: "Выше максимальная скорость" },
  { key: 1, name: "Подвеска", desc: "Быстрее перестроение между полосами" },
  { key: 2, name: "Тормоза", desc: "Резче оттормаживание перед трафиком" },
  { key: 3, name: "Бак нитро", desc: "Дольше буст и быстрее восстановление" },
] as const;

export function upgradeCost(level: number) {
  return 400 * 2 ** (level - 1);
}

export function carTuning(def: CarDef, upg: Upg) {
  const [e, s, b, n] = upg;
  return {
    vmax: (def.base.vmax + (e - 1) * 6) / KMH,
    lat: def.base.lat * (1 + (s - 1) * 0.07),
    steer: 6 + (s - 1) * 1.2,
    brake: def.base.brake + (b - 1) * 2,
    accel: def.base.accel,
    drain: 0.26 / (1 + (n - 1) * 0.25),
    regen: 0.018 * def.base.nitro * (1 + (n - 1) * 0.15),
  };
}

/** Bars 0..1 for the garage: top speed, handling, brakes, nitro. */
export function carBars(def: CarDef, upg: Upg) {
  const t = carTuning(def, upg);
  const norm = (v: number, lo: number, hi: number) => Math.min(1, Math.max(0.04, (v - lo) / (hi - lo)));
  return {
    speed: norm(t.vmax * KMH, 120, 300),
    handling: norm(t.lat, 6, 13),
    brake: norm(t.brake, 14, 32),
    nitro: norm(def.base.nitro * (1 + (upg[3] - 1) * 0.25), 0.4, 2.2),
  };
}

export const PAINTS = [
  { id: "red", name: "Красный", hex: "#a80f12" },
  { id: "blue", name: "Синий", hex: "#0d3f8f" },
  { id: "graphite", name: "Графит", hex: "#2b2e33" },
  { id: "pearl", name: "Белый", hex: "#d9dbdc" },
  { id: "amber", name: "Янтарный", hex: "#c96a04" },
  { id: "emerald", name: "Изумруд", hex: "#0f6b4a" },
];

export const NEONS = [
  { id: "off", name: "Выкл", hex: "" },
  { id: "cyan", name: "Циан", hex: "#27e4ff" },
  { id: "magenta", name: "Маджента", hex: "#ff2fd0" },
  { id: "lime", name: "Лайм", hex: "#8dff2e" },
  { id: "amber", name: "Янтарь", hex: "#ffb020" },
  { id: "violet", name: "Фиолет", hex: "#8a5bff" },
];

/* ------------------------------------------------------------------ levels */

export interface Level {
  name: string;
  /** metres */
  length: number;
  /** cars kept alive in the 600 m ahead */
  cars: number;
  /** lane changes per car per second */
  weave: number;
  /** share of trucks and buses */
  heavy: number;
}

const make = (name: string, length: number, cars: number, weave: number, heavy: number): Level => ({ name, length, cars, weave, heavy });

const BASE: Level[] = [
  make("Выезд из города", 1800, 13, 0, 0.12),
  make("Дачный поток", 2200, 17, 0.01, 0.18),
  make("Солнце в глаза", 2500, 20, 0.018, 0.2),
  make("Мокрый асфальт", 2700, 22, 0.024, 0.24),
  make("Ночной рейс", 3000, 24, 0.03, 0.3),
  make("Утро понедельника", 3200, 28, 0.036, 0.26),
  make("Колонна фур", 3400, 29, 0.042, 0.48),
  make("Ливень", 3600, 31, 0.05, 0.32),
  make("Последние километры", 4000, 33, 0.058, 0.34),
];

export function getLevel(index: number): Level {
  if (index < BASE.length) return BASE[index];
  const extra = index - BASE.length + 1;
  return make("Без конца и края", 4000 + extra * 250, Math.min(42, 33 + extra * 2), Math.min(0.12, 0.058 + extra * 0.008), 0.34);
}

/* ------------------------------------------------------------------ scenery */

export interface Theme {
  sky: number;
  env: number;
  exposure: number;
  fog: Color;
  fogDensity: number;
  sun: Color;
  sunPower: number;
  sunDir: Vector3;
  wet: number;
  lamps: number;
  head: number;
  /** How visible car lights are. */
  glow: number;
  bloom: number;
}

export const THEMES: Record<ThemeId, Theme> = {
  day: {
    sky: 1, env: 0.95, exposure: 0.8,
    fog: new Color(0.52, 0.6, 0.74), fogDensity: 0.0017,
    sun: new Color(1, 0.93, 0.82), sunPower: 5,
    sunDir: new Vector3(0.62, 0.78, 0.42).normalize(),
    wet: 0, lamps: 0, head: 0, glow: 0.22, bloom: 0.12,
  },
  sunset: {
    sky: 0.8, env: 0.75, exposure: 0.74,
    fog: new Color(0.86, 0.52, 0.34), fogDensity: 0.0021,
    sun: new Color(1, 0.58, 0.28), sunPower: 4.6,
    sunDir: new Vector3(0.5, 0.2, -0.75).normalize(),
    wet: 0, lamps: 0, head: 0.25, glow: 0.7, bloom: 0.28,
  },
  rain: {
    sky: 0.62, env: 0.62, exposure: 0.85,
    fog: new Color(0.3, 0.33, 0.37), fogDensity: 0.0034,
    sun: new Color(0.8, 0.88, 1), sunPower: 0.5,
    sunDir: new Vector3(0.3, 0.9, 0.3).normalize(),
    wet: 1, lamps: 0, head: 0.5, glow: 1, bloom: 0.3,
  },
  night: {
    sky: 0.05, env: 0.07, exposure: 1.45,
    fog: new Color(0.022, 0.021, 0.032), fogDensity: 0.0026,
    sun: new Color(0.5, 0.62, 1), sunPower: 0.1,
    sunDir: new Vector3(-0.4, 0.7, -0.4).normalize(),
    wet: 0.35, lamps: 1, head: 1, glow: 1.25, bloom: 0.42,
  },
};

export const GRASS_TINT: Record<ThemeId, [number, number, number]> = {
  day: [0.66, 0.92, 0.5],
  sunset: [0.95, 0.74, 0.4],
  rain: [0.6, 0.8, 0.5],
  night: [0.5, 0.62, 0.45],
};

/* ------------------------------------------------------------------ quests */

export type QuestId = "near15" | "onc2000" | "hardMult5" | "ovt30" | "km5" | "score30k" | "chain6";

export interface RunStats {
  score: number;
  overtakes: number;
  near: number;
  chain: number;
  km: number;
  oncomingM: number;
  maxMult: number;
  hard: boolean;
}

export const QUESTS: Record<QuestId, { text: string; target: number; reward: number; kind: "sum" | "max"; pick: (r: RunStats) => number }> = {
  near15: { text: "Сделай 15 опасных обгонов", target: 15, reward: 600, kind: "sum", pick: (r) => r.near },
  onc2000: { text: "Проедь 2000 метров по встречке", target: 2000, reward: 700, kind: "sum", pick: (r) => r.oncomingM },
  hardMult5: { text: "Набери множитель ×5 на «Хардкоре»", target: 5, reward: 900, kind: "max", pick: (r) => (r.hard ? r.maxMult : 0) },
  ovt30: { text: "Сделай 30 обгонов за день", target: 30, reward: 500, kind: "sum", pick: (r) => r.overtakes },
  km5: { text: "Проедь 5 км за день", target: 5, reward: 500, kind: "sum", pick: (r) => r.km },
  score30k: { text: "Набери 30 000 очков за один заезд", target: 30000, reward: 800, kind: "max", pick: (r) => r.score },
  chain6: { text: "Сделай серию из 6 шашек подряд", target: 6, reward: 800, kind: "max", pick: (r) => r.chain },
};
