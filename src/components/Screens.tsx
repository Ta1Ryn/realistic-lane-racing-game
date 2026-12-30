import type { ReactNode } from "react";
import { DAILY_REWARDS, QUESTS, type QuestId } from "../game/config";
import type { Hud as HudState, Result } from "../game/game";
import type { BoardEntry } from "../game/sdk";
import type { QuestItem } from "../game/save";
import { cn } from "../utils/cn";

const fmt = (n: number) => n.toLocaleString("ru-RU");

export function Primary({ children, onClick, className, autoFocus, disabled }: { children: ReactNode; onClick: () => void; className?: string; autoFocus?: boolean; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      autoFocus={autoFocus}
      disabled={disabled}
      className={cn("w-full rounded-xl bg-paper px-6 py-3 text-3xl font-bold text-sign-deep transition-colors hover:bg-lamp hover:text-black active:scale-[0.98] disabled:opacity-50", className)}
    >
      {children}
    </button>
  );
}

export function Plain({ children, onClick, disabled }: { children: ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} className="min-h-11 rounded-lg px-3 text-xl font-semibold underline decoration-paper/50 decoration-2 underline-offset-4 hover:decoration-paper disabled:opacity-40">
      {children}
    </button>
  );
}

export function Sign({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("sign w-full max-w-md px-7 py-7 sm:px-9 sm:py-8", className)}>{children}</div>;
}

export function Overlay({ children, dim = true }: { children: ReactNode; dim?: boolean }) {
  return (
    <div className={cn("safe absolute inset-0 overflow-y-auto", dim && "bg-black/45")}>
      <div className="flex min-h-full items-center justify-center">{children}</div>
    </div>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <Overlay>
      <Sign className="m-auto max-h-full overflow-y-auto sm:max-w-lg">
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="text-4xl leading-none font-extrabold">{title}</h2>
          <button onClick={onClose} aria-label="Закрыть" className="grid size-11 shrink-0 place-items-center rounded-xl bg-black/25 text-2xl font-bold hover:bg-black/40">✕</button>
        </div>
        {children}
      </Sign>
    </Overlay>
  );
}

/* ------------------------------------------------------------------ home */

export interface HomeProps {
  coins: number;
  best: number;
  bestLevel: number;
  carName: string;
  dailyAvailable: boolean;
  dailyDay: number;
  quests: QuestItem[];
  adLeft: number;
  muted: boolean;
  touch: boolean;
  onPlay: () => void;
  onDuel: () => void;
  onGarage: () => void;
  onDaily: () => void;
  onQuests: () => void;
  onBoard: () => void;
  onAdCoins: () => void;
  onMute: () => void;
}

export function Home(p: HomeProps) {
  const open = p.quests.filter((q) => !q.claimed).length;
  return (
    <div className="safe absolute inset-0 flex items-end overflow-y-auto sm:items-center sm:pl-[6vw]">
      <Sign className="m-auto max-w-lg sm:m-0 [@media(max-height:480px)]:py-5">
        <h1 className="text-6xl leading-[0.85] font-extrabold sm:text-7xl [@media(max-height:480px)]:text-5xl">Шашки по&nbsp;прямой</h1>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xl font-semibold">
          <span className="nums rounded-lg bg-black/25 px-3 py-1">● {fmt(p.coins)} монет</span>
          <span className="rounded-lg bg-black/25 px-3 py-1">{p.carName}</span>
        </div>

        <div className="mt-4"><Primary onClick={p.onPlay} autoFocus>Играть</Primary></div>
        <button onClick={p.onDuel} className="mt-2 min-h-12 w-full rounded-xl border-2 border-lamp px-4 text-2xl font-bold text-lamp hover:bg-black/20">
          На двоих · дуэль
        </button>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button onClick={p.onGarage} className="min-h-12 rounded-xl border-2 border-paper/60 px-3 text-2xl font-bold hover:bg-black/20">Гараж</button>
          <button onClick={p.onBoard} className="min-h-12 rounded-xl border-2 border-paper/60 px-3 text-2xl font-bold hover:bg-black/20">Рейтинг</button>
          <button onClick={p.onQuests} className="relative min-h-12 rounded-xl border-2 border-paper/60 px-3 text-2xl font-bold hover:bg-black/20">
            Квесты
            {open > 0 && <span className="nums ml-2 rounded-full bg-lamp px-2 text-lg text-black">{open}</span>}
          </button>
          <button onClick={p.onDaily} className={cn("relative min-h-12 rounded-xl border-2 px-3 text-2xl font-bold hover:bg-black/20", p.dailyAvailable ? "border-lamp text-lamp" : "border-paper/60")}>
            Награда
            {p.dailyAvailable && <span className="ml-2 rounded-full bg-lamp px-2 text-lg text-black">день {p.dailyDay}</span>}
          </button>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 text-lg">
          <span className="nums font-semibold">{p.best > 0 ? `Рекорд ${fmt(p.best)}, этап ${p.bestLevel}` : "Рекорда пока нет"}</span>
          <button
            onClick={p.onAdCoins}
            disabled={p.adLeft > 0}
            className="min-h-11 rounded-lg bg-black/25 px-3 font-bold hover:bg-black/35 disabled:opacity-60"
          >
            {p.adLeft > 0 ? `Монеты через ${p.adLeft} с` : "+1000 за рекламу"}
          </button>
        </div>
        <div className="mt-2 flex justify-end"><Plain onClick={p.onMute}>{p.muted ? "Включить звук" : "Выключить звук"}</Plain></div>

        <p className="mt-3 border-t-2 border-paper/30 pt-3 text-base leading-snug">
          {p.touch ? "Газ нажат сам. Слева руль, справа тормоз и нитро." : "Стрелки или WASD: руль и газ. Пробел: нитро. P: пауза."}
        </p>
        <p className="mt-2 text-sm leading-snug opacity-80">
          Модели: Car Concept (Eric Chadwick, DGG, CC BY 4.0), грузовики и легковые Open Robotics (CC BY 4.0 / CC0). Небо и текстуры: Poly Haven (CC0).
        </p>
      </Sign>
    </div>
  );
}

/* ------------------------------------------------------------------ run screens */

export function Revive({ left, canAd, onAd, onNo }: { left: number; canAd: boolean; onAd: () => void; onNo: () => void }) {
  return (
    <Overlay>
      <Sign className="m-auto">
        <h2 className="text-5xl leading-none font-extrabold">Авария</h2>
        <p className="mt-3 text-2xl font-semibold">Второй шанс: продолжить с 60% кузова и 3 секундами неуязвимости. Трафик вокруг будет убран.</p>
        <div className="nums mt-4 text-center text-7xl font-extrabold">{Math.max(0, Math.ceil(left))}</div>
        <div className="mt-3 flex flex-col gap-2">
          <Primary onClick={onAd} disabled={!canAd} className="text-2xl">Продолжить за рекламу</Primary>
          <Plain onClick={onNo}>Нет, завершить заезд</Plain>
        </div>
      </Sign>
    </Overlay>
  );
}

export function Pause({ muted, onResume, onRestart, onMenu, onMute }: {
  muted: boolean; onResume: () => void; onRestart: () => void; onMenu: () => void; onMute: () => void;
}) {
  return (
    <Overlay>
      <Sign>
        <h2 className="mb-5 text-6xl leading-none font-extrabold">Пауза</h2>
        <Primary onClick={onResume} autoFocus>Продолжить</Primary>
        <div className="mt-3 flex flex-wrap justify-between">
          <Plain onClick={onRestart}>Заново</Plain>
          <Plain onClick={onMute}>{muted ? "Включить звук" : "Выключить звук"}</Plain>
          <Plain onClick={onMenu}>В меню</Plain>
        </div>
      </Sign>
    </Overlay>
  );
}

const REASON: Record<Result["reason"], string> = { crash: "Машина разбита", bomb: "Взрыв!", time: "Время вышло" };

export function Over({ r, record, best, pending, adBusy, onDouble, onClaim, onRestart, onMenu }: {
  r: Result; record: boolean; best: number; pending: boolean; adBusy: boolean;
  onDouble: () => void; onClaim: () => void; onRestart: () => void; onMenu: () => void;
}) {
  const rows: [string, string][] = [
    ["Этап", String(r.level)],
    ["Проехали", `${r.km.toFixed(1).replace(".", ",")} км`],
    ["Обгоны", fmt(r.overtakes)],
    ["Впритирку и рядом", fmt(r.near)],
    ["Лучшая серия шашек", fmt(r.chain)],
    ["Встречка", `${fmt(Math.round(r.oncomingM))} м`],
    ["Макс. скорость", `${r.top} км/ч`],
  ];
  return (
    <Overlay>
      <Sign className="[@media(max-height:480px)]:max-w-2xl [@media(max-height:480px)]:py-5">
        <h2 className="text-4xl leading-none font-bold">{REASON[r.reason]}</h2>
        <div className="nums mt-2 text-8xl leading-[0.85] font-extrabold [@media(max-height:480px)]:text-6xl">{fmt(r.score)}</div>
        <p className="nums mt-2 text-xl font-semibold">{record ? "Новый рекорд" : `Рекорд ${fmt(best)}`}</p>
        <dl className="nums my-4 border-y-2 border-paper/30 py-3 text-xl leading-snug [@media(max-height:480px)]:my-2 [@media(max-height:480px)]:grid [@media(max-height:480px)]:grid-cols-2 [@media(max-height:480px)]:gap-x-8 [@media(max-height:480px)]:py-1">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between"><dt>{k}</dt><dd className="font-bold">{v}</dd></div>
          ))}
        </dl>
        <div className="nums mb-3 text-center text-2xl font-bold">Монет за заезд: {fmt(r.coins)}</div>
        {pending && (
          <button
            onClick={onDouble}
            disabled={adBusy}
            className="mb-2 w-full rounded-xl bg-lamp px-6 py-4 text-3xl font-extrabold text-black shadow-lg shadow-black/30 transition-transform hover:brightness-110 active:scale-[0.98] disabled:opacity-60"
          >
            Забрать ×2 · {fmt(r.coins * 2)}
          </button>
        )}
        <div className="flex gap-2">
          <button onClick={onClaim} className="min-h-12 flex-1 rounded-xl border-2 border-paper/60 px-3 text-2xl font-bold hover:bg-black/20">Забрать {fmt(r.coins)}</button>
          <button onClick={onRestart} className="min-h-12 flex-1 rounded-xl bg-paper px-3 text-2xl font-bold text-sign-deep hover:bg-lamp">Ещё заезд</button>
        </div>
        <div className="mt-2 text-center"><Plain onClick={onMenu}>В меню</Plain></div>
      </Sign>
    </Overlay>
  );
}

/* ------------------------------------------------------------------ duel */

function DuelSide({ label, keys, h, accent }: { label: string; keys: string; h: HudState | null; accent: string }) {
  return (
    <div className="min-w-0 flex-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className={cn("text-lg font-extrabold sm:text-2xl", accent)}>{label}</span>
        <span className="nums text-2xl font-extrabold sm:text-4xl">{fmt(h?.score ?? 0)}</span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-black/50">
        <div
          className={cn("h-full origin-left rounded-full transition-transform duration-150", (h?.health ?? 100) < 35 ? "bg-stop" : "bg-paper")}
          style={{ transform: `scaleX(${(h?.health ?? 100) / 100})` }}
        />
      </div>
      <div className="mt-0.5 flex justify-between text-xs font-semibold opacity-90 sm:text-sm">
        <span>{keys}</span>
        <span className="nums">{h?.speed ?? 0} км/ч</span>
      </div>
    </div>
  );
}

export function DuelBar({ h1, h2, remain, onPause }: { h1: HudState | null; h2: HudState | null; remain: number; onPause: () => void }) {
  return (
    <div className="safe pointer-events-none absolute inset-x-0 top-0">
      <div className="flex items-start gap-3 rounded-b-2xl bg-black/45 px-4 py-2 backdrop-blur-[2px]">
        <DuelSide label="Игрок 1" keys="WASD" h={h1} accent="text-sky-300" />
        <div className="flex flex-col items-center">
          <div className={cn("nums text-2xl leading-none font-extrabold sm:text-4xl", remain < 10 && "text-stop")}>{Math.max(0, Math.ceil(remain))}</div>
          <button onClick={onPause} aria-label="Пауза" className="pointer-events-auto mt-1 grid size-9 place-items-center rounded-lg bg-black/40 hover:bg-black/60">
            <svg viewBox="0 0 24 24" className="size-5 fill-current"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
          </button>
        </div>
        <DuelSide label="Игрок 2" keys="Стрелки" h={h2} accent="text-orange-300" />
      </div>
    </div>
  );
}

export function DuelOver({ winner, r1, r2, onRematch, onMenu }: {
  winner: 1 | 2; r1: Result; r2: Result; onRematch: () => void; onMenu: () => void;
}) {
  const Row = ({ n, r, win }: { n: number; r: Result; win: boolean }) => (
    <div className={cn("flex items-center justify-between rounded-xl px-4 py-3", win ? "bg-lamp text-black" : "bg-black/25")}>
      <span className="text-2xl font-extrabold">Игрок {n}{win ? " · победа" : ""}</span>
      <span className="text-right">
        <span className="nums block text-3xl leading-none font-extrabold">{fmt(r.score)}</span>
        <span className="nums text-base font-semibold">{r.reason === "time" ? "финиш по времени" : "разбился"} · {r.km.toFixed(1).replace(".", ",")} км</span>
      </span>
    </div>
  );
  return (
    <Overlay>
      <Sign>
        <h2 className="text-5xl leading-none font-extrabold">Дуэль окончена</h2>
        <p className="mt-2 text-2xl font-semibold">Победил игрок {winner}</p>
        <div className="mt-4 flex flex-col gap-2">
          <Row n={1} r={r1} win={winner === 1} />
          <Row n={2} r={r2} win={winner === 2} />
        </div>
        <div className="nums mt-3 text-center text-xl font-bold">В профиль: +{fmt((winner === 1 ? r1 : r2).coins)} монет</div>
        <div className="mt-4"><Primary onClick={onRematch} autoFocus>Реванш</Primary></div>
        <div className="mt-2 text-center"><Plain onClick={onMenu}>В меню</Plain></div>
      </Sign>
    </Overlay>
  );
}

/* ------------------------------------------------------------------ meta modals */

export function DailyModal({ day, reward, available, adBusy, onClaim, onDouble, onClose }: {
  day: number; reward: number; available: boolean; adBusy: boolean;
  onClaim: () => void; onDouble: () => void; onClose: () => void;
}) {
  return (
    <Modal title="Награда за вход" onClose={onClose}>
      <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
        {DAILY_REWARDS.map((v, i) => {
          const d = i + 1;
          const active = d === day && available;
          const done = d < day && available;
          return (
            <div key={d} className={cn("rounded-xl px-1 py-2 text-center", active ? "bg-lamp text-black" : done ? "bg-black/30 opacity-70" : "bg-black/20")}>
              <div className="text-sm font-semibold">день {d}</div>
              <div className="nums text-lg font-extrabold leading-tight">{v >= 1000 ? `${v / 1000}k` : v}</div>
              {d === 7 && <div className="text-xs font-semibold">+ бонус</div>}
            </div>
          );
        })}
      </div>
      <div className="mt-4 flex flex-col gap-2">
        {available ? (
          <>
            <button
              onClick={onDouble}
              disabled={adBusy}
              className="w-full rounded-xl bg-lamp px-6 py-3 text-2xl font-extrabold text-black hover:brightness-110 disabled:opacity-60"
            >
              Забрать ×2 · {fmt(reward * 2)} (реклама)
            </button>
            <Plain onClick={onClaim}>Забрать {fmt(reward)}</Plain>
          </>
        ) : (
          <p className="text-xl font-semibold">Сегодня награда уже получена. Заходите завтра!</p>
        )}
      </div>
    </Modal>
  );
}

export function QuestsModal({ items, adBusy, onClaim, onClose }: {
  items: QuestItem[]; adBusy: boolean;
  onClaim: (id: QuestId, double: boolean) => void; onClose: () => void;
}) {
  return (
    <Modal title="Квесты дня" onClose={onClose}>
      <div className="flex flex-col gap-3">
        {items.map((it) => {
          const q = QUESTS[it.id];
          const pct = Math.min(1, it.p / q.target);
          return (
            <div key={it.id} className="rounded-xl bg-black/25 p-3">
              <div className="text-xl leading-tight font-semibold">{q.text}</div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-black/40">
                <div className="h-full origin-left rounded-full bg-lamp transition-transform" style={{ transform: `scaleX(${pct})` }} />
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <span className="nums text-lg font-semibold">{fmt(Math.floor(it.p))} / {fmt(q.target)} · награда {fmt(q.reward)}</span>
                {it.claimed && <span className="font-bold text-paper/80">Получено</span>}
                {it.done && !it.claimed && (
                  <span className="flex gap-2">
                    <button onClick={() => onClaim(it.id, false)} className="min-h-10 rounded-lg border-2 border-paper/60 px-3 text-lg font-bold">Забрать</button>
                    <button onClick={() => onClaim(it.id, true)} disabled={adBusy} className="min-h-10 rounded-lg bg-lamp px-3 text-lg font-bold text-black disabled:opacity-60">×2 за рекламу</button>
                  </span>
                )}
              </div>
            </div>
          );
        })}
        {!items.length && <p className="text-xl">Квесты обновятся завтра.</p>}
      </div>
    </Modal>
  );
}

export function BoardModal({ rows, source, onClose }: { rows: BoardEntry[]; source: "sdk" | "local" | "loading"; onClose: () => void }) {
  return (
    <Modal title="Рекорды" onClose={onClose}>
      <p className="mb-3 text-lg font-semibold">
        {source === "sdk" ? "Таблица Яндекс Игр" : source === "local" ? "Локальная таблица: вне Яндекс Игр соперники — боты" : "Загружаем…"}
      </p>
      <ol className="flex flex-col gap-1">
        {rows.map((r, i) => (
          <li key={`${r.name}-${i}`} className={cn("flex items-center justify-between rounded-lg px-3 py-2 text-xl", r.me ? "bg-lamp font-bold text-black" : "bg-black/20")}>
            <span className="flex gap-3"><span className="nums w-7">{i + 1}.</span><span>{r.name}</span></span>
            <span className="nums font-bold">{fmt(r.score)}</span>
          </li>
        ))}
      </ol>
    </Modal>
  );
}
