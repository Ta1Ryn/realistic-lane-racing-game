import { useState } from "react";
import { CARS, HYPER_ADS, NEONS, NEON_PRICE, PAINTS, UPGRADES, carBars, upgradeCost, type CarId, type Upg } from "../game/config";
import type { CarSave } from "../game/save";
import { cn } from "../utils/cn";
import { Plain, Primary, Sign } from "./Screens";

export interface GarageProps {
  viewCar: CarId;
  selected: CarId;
  cars: Record<CarId, CarSave>;
  coins: number;
  neonUnlocked: boolean;
  adBusy: boolean;
  onView: (c: CarId) => void;
  onSelect: (c: CarId) => void;
  onBuy: (c: CarId) => void;
  onAdUnlock: (c: CarId) => void;
  onUpg: (i: number, free: boolean) => void;
  onPaint: (id: string) => void;
  onNeon: (id: string) => void;
  onUnlockNeon: () => void;
  onBack: () => void;
}

type Tab = "car" | "tune" | "paint";

const Bar = ({ label, v }: { label: string; v: number }) => (
  <div>
    <div className="mb-1 flex justify-between text-lg font-semibold"><span>{label}</span><span className="nums">{Math.round(v * 100)}</span></div>
    <div className="h-2.5 overflow-hidden rounded-full bg-black/40">
      <div className="h-full origin-left rounded-full bg-lamp transition-transform duration-300" style={{ transform: `scaleX(${v})` }} />
    </div>
  </div>
);

export function Garage(p: GarageProps) {
  const [tab, setTab] = useState<Tab>("car");
  const def = CARS.find((c) => c.id === p.viewCar)!;
  const save = p.cars[p.viewCar];
  const bars = carBars(def, save.upg);
  const owned = save.owned;
  const isSel = p.selected === p.viewCar;
  const idx = CARS.findIndex((c) => c.id === p.viewCar);
  const hyperAds = p.viewCar === "hyper" ? save.ads : 0;

  return (
    <div className="safe absolute inset-0 flex items-center justify-center sm:justify-end">
      <Sign className="flex max-h-full w-full max-w-xl flex-col overflow-y-auto sm:mr-4 [@media(max-height:560px)]:py-4">
        <div className="flex items-center justify-between">
          <h2 className="text-5xl leading-none font-extrabold">Гараж</h2>
          <span className="nums rounded-lg bg-black/25 px-3 py-1 text-xl font-bold">● {p.coins.toLocaleString("ru-RU")}</span>
        </div>

        <div className="mt-4 grid grid-cols-4 gap-2" role="listbox" aria-label="Машины">
          {CARS.map((c) => {
            const s = p.cars[c.id];
            return (
              <button
                key={c.id}
                onClick={() => p.onView(c.id)}
                aria-selected={p.viewCar === c.id}
                className={cn(
                  "min-h-14 rounded-xl border-2 px-1 py-1 text-center text-sm leading-tight font-bold transition-colors",
                  p.viewCar === c.id ? "border-lamp bg-lamp text-black" : "border-paper/40 bg-black/15 hover:bg-black/25",
                )}
              >
                {c.name.split(" ").slice(0, 2).join(" ")}
                <div className="nums mt-0.5 text-xs font-semibold opacity-80">{s.owned ? (p.selected === c.id ? "в игре" : "куплено") : c.price ? c.price.toLocaleString("ru-RU") : "—"}</div>
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex gap-2" role="tablist">
          {(["car", "tune", "paint"] as Tab[]).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={cn("min-h-11 flex-1 rounded-lg border-2 text-xl font-bold", tab === t ? "border-paper bg-paper text-sign-deep" : "border-paper/40")}
            >
              {t === "car" ? "Машина" : t === "tune" ? "Тюнинг" : "Окраска"}
            </button>
          ))}
        </div>

        {tab === "car" && (
          <div className="mt-4">
            <h3 className="text-3xl leading-tight font-extrabold">{def.name}</h3>
            <p className="mt-1 text-lg font-medium">{def.tagline}</p>
            <div className="mt-4 flex flex-col gap-3">
              <Bar label="Макс. скорость" v={bars.speed} />
              <Bar label="Управляемость" v={bars.handling} />
              <Bar label="Тормоза" v={bars.brake} />
              <Bar label="Запас нитро" v={bars.nitro} />
            </div>
            <div className="mt-5">
              {owned ? (
                isSel ? (
                  <div className="rounded-xl bg-black/25 px-4 py-3 text-center text-xl font-bold">Машина в игре</div>
                ) : (
                  <Primary onClick={() => p.onSelect(p.viewCar)}>Выбрать</Primary>
                )
              ) : (
                <div className="flex flex-col gap-2">
                  {def.price > 0 && (
                    <button
                      onClick={() => p.onBuy(p.viewCar)}
                      disabled={p.coins < def.price}
                      className="min-h-12 rounded-xl bg-paper px-4 text-2xl font-bold text-sign-deep hover:bg-lamp disabled:opacity-50"
                    >
                      Купить за {def.price.toLocaleString("ru-RU")}
                    </button>
                  )}
                  {p.viewCar === "hyper" && (
                    <button
                      onClick={() => p.onAdUnlock(p.viewCar)}
                      disabled={p.adBusy}
                      className="min-h-12 rounded-xl border-2 border-lamp px-4 text-xl font-bold text-lamp hover:bg-black/20 disabled:opacity-60"
                    >
                      Смотреть рекламу: {hyperAds} из {HYPER_ADS}
                    </button>
                  )}
                  {p.viewCar !== "hyper" && def.price === 0 && <p className="text-lg">Стартовая машина.</p>}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === "tune" && (
          <div className="mt-4">
            {!owned && <p className="mb-3 text-lg font-semibold">Сначала купите машину, чтобы её прокачать.</p>}
            <div className="flex flex-col gap-3">
              {UPGRADES.map((u) => {
                const lvl = save.upg[u.key];
                const max = lvl >= 5;
                const cost = upgradeCost(lvl);
                const can = p.coins >= cost;
                return (
                  <div key={u.key} className="rounded-xl bg-black/25 p-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xl font-bold">{u.name}</span>
                      <span className="nums text-lg font-semibold">уровень {lvl}/5</span>
                    </div>
                    <div className="text-base font-medium opacity-90">{u.desc}</div>
                    <div className="mt-2 flex gap-1" aria-label={`Уровень ${lvl} из 5`}>
                      {[1, 2, 3, 4, 5].map((i) => (
                        <span key={i} className={cn("h-2.5 flex-1 rounded-full", i <= lvl ? "bg-lamp" : "bg-black/40")} />
                      ))}
                    </div>
                    {!max && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          onClick={() => p.onUpg(u.key, false)}
                          disabled={!owned || !can}
                          className="min-h-11 flex-1 rounded-lg bg-paper px-3 text-lg font-bold text-sign-deep hover:bg-lamp disabled:opacity-50"
                        >
                          Улучшить · {cost.toLocaleString("ru-RU")}
                        </button>
                        {owned && !can && (
                          <button
                            onClick={() => p.onUpg(u.key, true)}
                            disabled={p.adBusy}
                            className="min-h-11 flex-1 rounded-lg bg-lamp px-3 text-lg font-bold text-black disabled:opacity-60"
                          >
                            Бесплатно за рекламу
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === "paint" && (
          <div className="mt-4">
            <h3 className="mb-2 text-2xl font-bold">Цвет кузова</h3>
            <div className="grid grid-cols-6 gap-2" role="radiogroup" aria-label="Цвет">
              {PAINTS.map((c) => (
                <button
                  key={c.id}
                  role="radio"
                  aria-checked={save.paint === c.id}
                  aria-label={c.name}
                  title={c.name}
                  onClick={() => p.onPaint(c.id)}
                  disabled={!owned}
                  className="grid aspect-square place-items-center disabled:opacity-40"
                >
                  <span className={cn("block size-full rounded-full border-paper transition-all", save.paint === c.id ? "border-4 scale-100" : "border-2 scale-90")} style={{ background: c.hex }} />
                </button>
              ))}
            </div>
            <h3 className="mt-5 mb-2 text-2xl font-bold">Неон под днищем</h3>
            {!p.neonUnlocked ? (
              <button onClick={p.onUnlockNeon} disabled={p.coins < NEON_PRICE} className="min-h-12 w-full rounded-xl bg-paper px-4 text-xl font-bold text-sign-deep hover:bg-lamp disabled:opacity-50">
                Открыть неон · {NEON_PRICE.toLocaleString("ru-RU")}
              </button>
            ) : (
              <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Неон">
                {NEONS.map((n) => (
                  <button
                    key={n.id}
                    role="radio"
                    aria-checked={save.neon === n.id}
                    onClick={() => p.onNeon(n.id)}
                    disabled={!owned}
                    className={cn("min-h-11 rounded-lg border-2 px-1 text-base font-bold disabled:opacity-40", save.neon === n.id ? "border-lamp bg-lamp text-black" : "border-paper/40")}
                  >
                    {n.hex ? <span className="mx-auto mb-0.5 block h-1.5 w-8 rounded-full" style={{ background: n.hex, boxShadow: `0 0 8px ${n.hex}` }} /> : null}
                    {n.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="mt-6 flex items-center justify-between">
          <Plain onClick={() => p.onView(CARS[(idx + CARS.length - 1) % CARS.length].id)}>← назад</Plain>
          <span className="nums text-lg font-semibold">{idx + 1} / {CARS.length}</span>
          <Plain onClick={() => p.onView(CARS[(idx + 1) % CARS.length].id)}>вперёд →</Plain>
        </div>
        <div className="mt-2"><Primary onClick={p.onBack}>Готово</Primary></div>
      </Sign>
    </div>
  );
}

export type { Upg };
