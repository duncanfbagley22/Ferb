"use client";

import { useRef, useState } from "react";
import Sheet from "@/components/Sheet";
import {
  formatNumber,
  localMinutes,
  parseNumber,
  resolveDraft,
  type SnoozeOption,
  type TargetInput,
} from "@/lib/ferb";

const GOAL_MET = "rgb(13, 133, 56)";
const GOAL_MISSED = "rgb(204, 10, 18)";
const SET_ASIDE = "rgb(10, 132, 255)";

const field =
  "rounded-lg border border-zinc-300 bg-transparent px-3 py-2 dark:border-zinc-700";

const toTimeInput = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const fromTimeInput = (text: string) => {
  const [h, m] = text.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

const FLING_MS = 180;
const THRESHOLD = 120;

/**
 * One Quick update card: swipe right to log, left for later (back of the stack), up for
 * "Not today". The buttons below do the same, and X skips the period (not for caps).
 * Mount it with `key={targetId}` so every card starts with fresh inputs.
 */
export default function QuickCard({
  title,
  subtitle,
  input,
  unitLabel,
  canSkip,
  options,
  onLog,
  onLater,
  onSkip,
  onSnooze,
}: {
  title: string;
  subtitle: string;
  input: TargetInput;
  unitLabel: string;
  canSkip: boolean;
  options: SnoozeOption[];
  onLog: (value: number | null) => void;
  onLater: () => void;
  onSkip: () => void;
  onSnooze: (option: SnoozeOption) => void;
}) {
  const subtype = input.item.trackingType === "quantity" ? input.item.quantitySubtype : null;
  const isTime = subtype === "time_target";
  const needsNumber = subtype === "amount" || subtype === "duration";

  const [numberText, setNumberText] = useState("");
  const [timeMinutes, setTimeMinutes] = useState(() => localMinutes(new Date()));
  const [warning, setWarning] = useState<string | null>(null);
  const [drag, setDrag] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [flying, setFlying] = useState(false);
  const [showNotUntil, setShowNotUntil] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  // The latest drag position, read when the pointer lifts (state can lag a frame behind).
  const dragRef = useRef({ x: 0, y: 0 });

  /** Animates the card off screen, then runs the action. */
  function fling(x: number, y: number, then: () => void) {
    setFlying(true);
    setDrag({ x, y });
    window.setTimeout(then, FLING_MS);
  }

  function commitLog() {
    const result = resolveDraft(input, { number: parseNumber(numberText), timeMinutes });
    if (!result.ok) {
      setWarning(result.message);
      setDrag({ x: 0, y: 0 });
      return;
    }
    fling(600, 0, () => onLog(result.value));
  }
  const commitLater = () => fling(-600, 0, onLater);
  const commitSkip = () => canSkip && fling(0, 700, onSkip);
  const commitSnooze = (option: SnoozeOption) => fling(0, -700, () => onSnooze(option));
  const tomorrow = options.find((o) => o.key === "tomorrow");

  function pointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (flying) return;
    // Let inputs and buttons work normally instead of starting a swipe.
    if ((e.target as HTMLElement).closest("input,button,select,label")) return;
    start.current = { x: e.clientX, y: e.clientY };
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function pointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!start.current || flying) return;
    const dx = e.clientX - start.current.x;
    const dy = e.clientY - start.current.y;
    // Whichever direction dominates decides: mostly up/down = vertical (up only), else horizontal.
    const next = Math.abs(dy) > Math.abs(dx) ? { x: 0, y: Math.min(dy, 0) } : { x: dx, y: 0 };
    dragRef.current = next;
    setDrag(next);
  }

  function pointerUp() {
    if (!start.current || flying) return;
    start.current = null;
    setDragging(false);
    const { x, y } = dragRef.current;
    dragRef.current = { x: 0, y: 0 };
    if (y < -THRESHOLD && tomorrow) commitSnooze(tomorrow);
    else if (x > THRESHOLD) commitLog();
    else if (x < -THRESHOLD) commitLater();
    else setDrag({ x: 0, y: 0 });
  }

  function nudge(delta: number) {
    setNumberText(formatNumber(Math.max(0, (parseNumber(numberText) ?? 0) + delta)));
    setWarning(null);
  }

  const pull = Math.min(Math.max(Math.abs(drag.x), -drag.y) / 250, 0.35);

  return (
    <div className="flex flex-col items-stretch gap-5">
      <div
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={pointerUp}
        onPointerCancel={pointerUp}
        className="relative flex min-h-[340px] select-none flex-col gap-4 overflow-hidden rounded-3xl bg-zinc-500/15 p-5"
        style={{
          touchAction: "none",
          transform: `translate(${drag.x}px, ${drag.y}px) rotate(${drag.x / 25}deg)`,
          transition: dragging ? "none" : `transform ${FLING_MS}ms ease-in`,
        }}
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{ backgroundColor: drag.x > 0 ? GOAL_MET : SET_ASIDE, opacity: pull }}
        />

        <div>
          <h2 className="text-2xl font-bold">{title}</h2>
          {subtitle && <p className="text-sm text-zinc-500">{subtitle}</p>}
        </div>

        <div className="flex flex-1 flex-col justify-center gap-3">
          {needsNumber && (
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => nudge(-1)} className={`${field} w-11`} aria-label="Decrease">
                −
              </button>
              <input
                inputMode="decimal"
                placeholder="Value"
                className={`${field} min-w-0 flex-1 text-center text-lg`}
                value={numberText}
                onChange={(e) => {
                  setNumberText(e.target.value);
                  setWarning(null);
                }}
              />
              <button type="button" onClick={() => nudge(1)} className={`${field} w-11`} aria-label="Increase">
                +
              </button>
              <span className="w-14 text-zinc-500">{unitLabel}</span>
            </div>
          )}
          {isTime && (
            <label className="flex items-center justify-between gap-3">
              Time
              <input
                type="time"
                className={field}
                value={toTimeInput(timeMinutes)}
                onChange={(e) => setTimeMinutes(fromTimeInput(e.target.value))}
              />
            </label>
          )}
        </div>

        <p className="text-center text-xs text-zinc-500">
          {warning ? (
            <span className="text-red-600">{warning}</span>
          ) : (
            "Swipe right to log · left for later · up for not today"
          )}
        </p>
      </div>

      <div className="flex items-start justify-center gap-8">
        <RoundButton label="Later" color={SET_ASIDE} onClick={commitLater} symbol="⇥" />
        <RoundButton label="Skip" color={GOAL_MISSED} onClick={commitSkip} symbol="✕" disabled={!canSkip} />
        <RoundButton label="Log" color={GOAL_MET} onClick={commitLog} symbol="✓" />
      </div>

      <button
        type="button"
        onClick={() => setShowNotUntil(true)}
        className="mx-auto text-sm text-zinc-500 underline"
      >
        Not until…
      </button>

      {showNotUntil && (
        <Sheet title="Not until…" onClose={() => setShowNotUntil(false)}>
          <ul className="flex flex-col gap-2">
            {options.map((option) => (
              <li key={option.key}>
                <button
                  className="w-full rounded-xl bg-zinc-500/10 px-4 py-3 text-left"
                  onClick={() => {
                    setShowNotUntil(false);
                    commitSnooze(option);
                  }}
                >
                  {option.title}
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
    </div>
  );
}

function RoundButton({
  label,
  symbol,
  color,
  onClick,
  disabled,
}: {
  label: string;
  symbol: string;
  color: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="flex flex-col items-center gap-1.5 disabled:opacity-35"
    >
      <span
        className="flex h-16 w-16 items-center justify-center rounded-full text-2xl font-semibold text-white"
        style={{ backgroundColor: color }}
      >
        {symbol}
      </span>
      <span className="text-xs text-zinc-500">{label}</span>
    </button>
  );
}
