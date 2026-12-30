import type { Hud as HudState } from "../game/game";
import { MODES } from "../game/config";
import { cn } from "../utils/cn";

const fmt = (n: number) => n.toLocaleString("ru-RU");

export interface Popup { id: number; text: string; points: number; hot: boolean }
export interface Banner { id: number; level: number; name: string; bonus: number }

function Meter({ label, value, color, className }: { label: string; value: number; color: string; className?: string }) {
  return (
    <div className={cn("w-28 sm:w-40", className)}>
      <div className="hud-text mb-1 text-base leading-none font-semibold sm:text-lg">{label}</div>
      <div className="h-2 overflow-hidden rounded-full bg-black/45">
        <div className="h-full origin-left rounded-full transition-transform duration-100" style={{ transform: `scaleX(${value})`, background: color }} />
      </div>
    </div>
  );
}

export function Hud({ s, touch, popup, banner, onPause }: {
  s: HudState; touch: boolean; popup: Popup | null; banner: Banner | null; onPause: () => void;
}) {
  const low = s.timed && s.time < 10;
  return (
    <div className="safe pointer-events-none absolute inset-0 flex flex-col justify-between">
      <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-3">
        <div className="hud-text">
          <div className="nums text-4xl leading-none font-bold sm:text-6xl">{fmt(s.score)}</div>
          <div className="mt-1 flex items-center gap-2">
            <span className={cn("nums text-2xl leading-none font-bold text-lamp transition-opacity sm:text-3xl", s.mult > 1 ? "opacity-100" : "opacity-0")}>×{s.mult}</span>
            <span className="h-1.5 w-16 overflow-hidden rounded-full bg-black/45">
              <span className="block h-full origin-left rounded-full bg-lamp" style={{ transform: `scaleX(${s.comboLeft})` }} />
            </span>
          </div>
          <div className="nums mt-1 text-base font-semibold opacity-90 sm:text-lg">≈ {fmt(s.coins)} монет · {MODES[s.mode].name}</div>
        </div>

        <div className="hud-text w-36 text-center sm:w-72">
          <div className="text-lg leading-tight font-semibold sm:text-2xl">
            Этап {s.level}<span className="hidden sm:inline">, {s.levelName.toLowerCase()}</span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-black/45" role="progressbar" aria-label="Пройдено на этапе" aria-valuenow={Math.round(s.progress * 100)}>
            <div className="h-full origin-left rounded-full bg-paper" style={{ transform: `scaleX(${s.progress})` }} />
          </div>
          {s.oncoming && <div className="mt-1 text-base font-bold text-lamp">Встречка: очки и нитро</div>}
          {s.invuln && <div className="mt-1 text-base font-bold text-paper">Неуязвимость</div>}
        </div>

        <div className="flex items-start justify-end gap-3">
          <div className="hud-text text-right">
            {s.timed && (
              <div className={cn("nums text-4xl leading-none font-bold sm:text-6xl", low && "text-stop")} aria-label="Осталось секунд">
                {Math.ceil(s.time)}<span className="text-2xl sm:text-3xl"> с</span>
              </div>
            )}
            {s.mode === "bomb" && (
              <div className={cn("nums text-3xl leading-none font-bold sm:text-4xl", s.bombArmed ? "text-stop" : "text-paper/80")}>
                {s.bombArmed ? `Бомба ${s.bomb.toFixed(1)}` : "Бомба: набери 80+"}
              </div>
            )}
            {s.mode === "zen" && <div className="text-2xl leading-none font-bold text-paper/90 sm:text-3xl">Дзен</div>}
            {s.mode === "classic" && <div className="text-2xl leading-none font-bold text-paper/90 sm:text-3xl">Классика</div>}
          </div>
          <button
            onClick={onPause}
            aria-label="Пауза"
            className="pointer-events-auto grid size-11 shrink-0 place-items-center rounded-xl bg-black/40 hover:bg-black/60"
          >
            <svg viewBox="0 0 24 24" className="size-6 fill-current"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
          </button>
        </div>
      </div>

      {banner && (
        <div className="absolute inset-x-0 top-20 flex justify-center sm:top-24 [@media(max-height:480px)]:top-16 [@media(max-height:480px)]:origin-top [@media(max-height:480px)]:scale-60">
          <div key={banner.id} className="signpass sign w-72 px-7 py-5 text-center sm:w-96">
            <div className="text-xl leading-none font-semibold sm:text-2xl">Этап {banner.level}</div>
            <div className="mt-1 text-4xl leading-none font-bold sm:text-5xl">{banner.name}</div>
            {banner.bonus > 0 && <div className="nums mt-2 text-xl leading-none font-semibold">Бонус: +{fmt(banner.bonus)} очков</div>}
          </div>
        </div>
      )}

      {popup && !banner && (
        <div key={popup.id} className="pop hud-text absolute inset-x-0 top-[23%] text-center">
          <div className={cn("text-4xl leading-none font-bold sm:text-6xl", popup.hot && "text-lamp")}>{popup.text}</div>
          {popup.points > 0 && <div className="nums mt-1 text-2xl font-semibold sm:text-3xl">+{fmt(popup.points)}</div>}
        </div>
      )}

      <div className={cn("flex items-end justify-between", touch && "mb-24 landscape:mb-22")}>
        <div className="flex flex-col gap-3">
          <Meter label="Кузов" value={s.health / 100} color={s.health < 35 ? "var(--color-stop)" : "var(--color-paper)"} />
          <Meter label={touch ? "Нитро" : "Нитро, пробел"} value={s.boost} color="var(--color-lamp)" />
        </div>
        <div className="hud-text text-right">
          <div className={cn("nums text-6xl leading-[0.8] font-extrabold sm:text-8xl", s.boosting && "text-lamp")}>{s.speed}</div>
          <div className="mt-2 text-lg leading-none font-semibold sm:text-xl">{s.double ? "км/ч, очки ×2" : "км/ч"}</div>
        </div>
      </div>
    </div>
  );
}
