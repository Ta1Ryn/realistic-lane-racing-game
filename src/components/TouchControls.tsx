import { useState, type ReactNode } from "react";
import type { Input } from "../game/game";
import { cn } from "../utils/cn";

function Pad({ k, label, input, className, children }: {
  k: keyof Input; label: string; input: Input; className?: string; children: ReactNode;
}) {
  const [on, setOn] = useState(false);
  const set = (v: boolean) => { input[k] = v; setOn(v); };
  return (
    <button
      aria-label={label}
      onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); set(true); }}
      onPointerUp={() => set(false)}
      onPointerCancel={() => set(false)}
      onLostPointerCapture={() => set(false)}
      onContextMenu={(e) => e.preventDefault()}
      className={cn(
        "pointer-events-auto grid size-19 touch-none place-items-center rounded-2xl border-2 border-paper/50 bg-black/35 text-lg font-bold transition-transform",
        on && "scale-94 border-paper bg-black/60",
        className,
      )}
    >
      {children}
    </button>
  );
}

const Arrow = ({ flip }: { flip?: boolean }) => (
  <svg viewBox="0 0 24 24" className={cn("size-10 fill-none stroke-current", flip && "-scale-x-100")} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
    <path d="M15 5l-7 7 7 7" />
  </svg>
);

/** Gas is automatic on touch screens: two thumbs cover steering, brake and boost. */
export function TouchControls({ input }: { input: Input }) {
  return (
    <div className="safe pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between">
      <div className="flex gap-2">
        <Pad k="left" label="Влево" input={input}><Arrow /></Pad>
        <Pad k="right" label="Вправо" input={input}><Arrow flip /></Pad>
      </div>
      <div className="flex gap-2">
        <Pad k="brake" label="Тормоз" input={input}>Тормоз</Pad>
        <Pad k="boost" label="Нитро" input={input} className="border-lamp/70 text-lamp">Нитро</Pad>
      </div>
    </div>
  );
}
