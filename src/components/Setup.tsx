import { DIFFS, LOCS, MODES, TRAFFIC, runMultiplier, COIN_RATE, type Diff, type LocId, type Mode, type Traffic } from "../game/config";
import { cn } from "../utils/cn";
import { Plain, Primary, Sign } from "./Screens";

export interface SetupState { mode: Mode; traffic: Traffic; diff: Diff; loc: LocId }

export interface SetupProps {
  cfg: SetupState;
  players: 1 | 2;
  unlocked: Record<LocId, boolean>;
  coins: number;
  estimateScore: number;
  carName: string;
  carOwned: boolean;
  hyperLocked: boolean;
  adsLeft: number;
  touch: boolean;
  onChange: (p: Partial<SetupState>) => void;
  onPlayers: (n: 1 | 2) => void;
  onBuyLoc: (loc: LocId) => void;
  onAdLoc: (loc: LocId) => void;
  onStart: () => void;
  onTestDrive: () => void;
  onBack: () => void;
  onGarage: () => void;
}

const Chip = ({ active, onClick, children, sub }: { active: boolean; onClick: () => void; children: React.ReactNode; sub?: string }) => (
  <button
    onClick={onClick}
    aria-pressed={active}
    className={cn(
      "flex min-h-14 flex-1 flex-col items-center justify-center rounded-xl border-2 px-2 py-2 text-center transition-colors",
      active ? "border-lamp bg-lamp text-black" : "border-paper/50 bg-black/15 hover:bg-black/25",
    )}
  >
    <span className="text-xl leading-tight font-bold">{children}</span>
    {sub && <span className="nums text-base leading-tight font-semibold opacity-90">{sub}</span>}
  </button>
);

export function Setup(p: SetupProps) {
  const mult = runMultiplier(p.cfg.mode, p.cfg.traffic, p.cfg.diff);
  const coinsEst = Math.round(p.estimateScore * COIN_RATE * mult);
  const locked = !p.unlocked[p.cfg.loc];
  const blocked = !p.carOwned;
  const duel = p.players === 2;
  return (
    <div className="safe absolute inset-0 overflow-y-auto">
      <div className="flex min-h-full items-center justify-center sm:justify-end">
      <Sign className="my-auto max-w-xl [@media(max-height:560px)]:py-4">
        <h2 className="text-5xl leading-none font-extrabold sm:text-6xl">Настройка заезда</h2>
        <p className="mt-1 text-lg font-semibold">Машина: {p.carName}</p>

        <section className="mt-4">
          <h3 className="mb-2 text-2xl font-bold">Игроки</h3>
          <div className="flex gap-2">
            <Chip active={!duel} onClick={() => p.onPlayers(1)}>Один</Chip>
            <Chip active={duel} onClick={() => p.onPlayers(2)}>Вдвоём · дуэль</Chip>
          </div>
          {duel && (
            <p className="mt-2 text-base leading-snug font-medium">
              Два игрока на одном экране, у каждого своя трасса. Игрок 1 — WASD, игрок 2 — стрелки. Классика: 120 секунд или до первой аварии. Нужна клавиатура.
            </p>
          )}
        </section>

        {!duel && (
          <section className="mt-4">
            <h3 className="mb-2 text-2xl font-bold">Режим</h3>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(MODES) as Mode[]).map((m) => (
                <Chip key={m} active={p.cfg.mode === m} onClick={() => p.onChange({ mode: m })} sub={`×${MODES[m].mult}`}>{MODES[m].name}</Chip>
              ))}
            </div>
            <p className="mt-2 text-base leading-snug font-medium">{MODES[p.cfg.mode].desc}</p>
          </section>
        )}

        <section className="mt-4">
          <h3 className="mb-2 text-2xl font-bold">Движение</h3>
          <div className="flex gap-2">
            {(Object.keys(TRAFFIC) as Traffic[]).map((t) => (
              <Chip key={t} active={p.cfg.traffic === t} onClick={() => p.onChange({ traffic: t })} sub={`×${TRAFFIC[t].mult}`}>{TRAFFIC[t].name}</Chip>
            ))}
          </div>
          <p className="mt-2 text-base leading-snug font-medium">{TRAFFIC[p.cfg.traffic].desc}</p>
        </section>

        <section className="mt-4">
          <h3 className="mb-2 text-2xl font-bold">Сложность потока</h3>
          <div className="flex gap-2">
            {(Object.keys(DIFFS) as Diff[]).map((d) => (
              <Chip key={d} active={p.cfg.diff === d} onClick={() => p.onChange({ diff: d })} sub={`×${DIFFS[d].mult}`}>{DIFFS[d].name}</Chip>
            ))}
          </div>
          <p className="mt-2 text-base leading-snug font-medium">{DIFFS[p.cfg.diff].desc}</p>
        </section>

        <section className="mt-4">
          <h3 className="mb-2 text-2xl font-bold">Трасса</h3>
          <div className="flex gap-2">
            {(Object.keys(LOCS) as LocId[]).map((l) => {
              const open = p.unlocked[l];
              return (
                <Chip key={l} active={p.cfg.loc === l} onClick={() => (open ? p.onChange({ loc: l }) : undefined)} sub={open ? LOCS[l].desc.split(",")[0] : "закрыто"}>
                  {open ? LOCS[l].name : `🔒 ${LOCS[l].name}`}
                </Chip>
              );
            })}
          </div>
          {locked && (
            <div className="mt-2 flex flex-wrap gap-2">
              <button onClick={() => p.onBuyLoc(p.cfg.loc)} className="min-h-11 rounded-lg bg-paper px-3 text-lg font-bold text-sign-deep hover:bg-lamp">
                Открыть за {LOCS[p.cfg.loc].price.toLocaleString("ru-RU")} монет
              </button>
              <button onClick={() => p.onAdLoc(p.cfg.loc)} className="min-h-11 rounded-lg border-2 border-paper/60 px-3 text-lg font-bold hover:bg-black/20">
                Открыть за рекламу
              </button>
            </div>
          )}
        </section>

        <div className="mt-5 rounded-xl bg-black/25 px-4 py-3">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-xl font-semibold">Итоговый множитель монет</span>
            <span className="nums text-4xl font-extrabold text-lamp">×{mult.toFixed(2).replace(".", ",")}</span>
          </div>
          <div className="nums mt-1 text-lg font-semibold">≈ {coinsEst.toLocaleString("ru-RU")} монет за заезд на {p.estimateScore.toLocaleString("ru-RU")} очков</div>
        </div>

        <div className="mt-4 flex flex-col gap-2">
          {blocked ? (
            <>
              <p className="text-lg font-semibold">Эта машина ещё не куплена. Выберите её в гараже.</p>
              <Primary onClick={p.onGarage}>В гараж</Primary>
            </>
          ) : (
            <Primary onClick={p.onStart} disabled={locked} autoFocus>{duel ? "Старт дуэли" : "Старт"}</Primary>
          )}
          {!duel && p.hyperLocked && (
            <button onClick={p.onTestDrive} className="min-h-12 rounded-xl border-2 border-lamp px-4 text-xl font-bold text-lamp hover:bg-black/20">
              Прокатиться на Гиперкаре 1 заезд за рекламу
            </button>
          )}
          <div className="flex justify-between">
            <Plain onClick={p.onBack}>Назад</Plain>
            <span className="self-center text-base font-semibold">{p.touch ? "Тап по кнопкам на экране" : "Enter — старт, Esc — назад"}</span>
          </div>
        </div>
      </Sign>
      </div>
    </div>
  );
}
