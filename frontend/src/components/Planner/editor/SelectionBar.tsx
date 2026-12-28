import type { FC, ReactNode } from "react";
import { BringToFront, Copy, Lock, LockOpen, MoreHorizontal, SendToBack, Trash2 } from "lucide-react";
import { QUICK_COLORS } from "./assets";

export type Box = { x: number; y: number; width: number; height: number };

type SelectionBarProps = {
  /** Selection bounds in px, relative to the canvas frame. */
  box: Box;
  frameWidth: number;
  /** Current colour, or null when colour doesn't apply (icons, mixed selection). */
  color: string | null;
  onColor: (c: string) => void;
  locked: boolean;
  onFront: () => void;
  onBack: () => void;
  onLock: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMore: () => void;
};

const BAR_HEIGHT = 40;
const GAP = 14;

const Btn: FC<{ label: string; onClick: () => void; danger?: boolean; children: ReactNode }> = ({
  label,
  onClick,
  danger,
  children,
}) => (
  <button
    onClick={onClick}
    aria-label={label}
    title={label}
    className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors hover:bg-slate-800 ${
      danger ? "text-rose-400" : "text-slate-300 hover:text-white"
    }`}
  >
    {children}
  </button>
);

/** Common actions, right above the selection. */
export const SelectionBar: FC<SelectionBarProps> = ({
  box,
  frameWidth,
  color,
  onColor,
  locked,
  onFront,
  onBack,
  onLock,
  onDuplicate,
  onDelete,
  onMore,
}) => {
  const barWidth = color !== null ? 430 : 250;
  const above = box.y - BAR_HEIGHT - GAP > 0;
  const top = above ? box.y - BAR_HEIGHT - GAP : box.y + box.height + GAP;
  const left = Math.max(4, Math.min(box.x + box.width / 2 - barWidth / 2, frameWidth - barWidth - 4));

  return (
    <div
      role="toolbar"
      aria-label="Selection"
      onMouseDown={(e) => e.stopPropagation()}
      className="absolute z-30 flex items-center gap-0.5 rounded-xl border border-slate-700 bg-slate-900/95 p-1 shadow-xl shadow-black/50 backdrop-blur"
      style={{ top, left, height: BAR_HEIGHT }}
    >
      {color !== null && (
        <>
          {QUICK_COLORS.map((c) => (
            <button
              key={c.value}
              onClick={() => onColor(c.value)}
              aria-label={c.name}
              title={c.name}
              className={`mx-0.5 h-5.5 w-5.5 rounded-full border-2 ${
                color.toLowerCase() === c.value ? "border-white ring-2 ring-cyan-400" : "border-slate-900 ring-1 ring-slate-700"
              }`}
              style={{ backgroundColor: c.value }}
            />
          ))}
          <span className="mx-1 h-5 w-px bg-slate-700" />
        </>
      )}
      <Btn label="Bring to front  Ctrl/⌘ ⇧ ]" onClick={onFront}>
        <BringToFront size={16} />
      </Btn>
      <Btn label="Send to back  Ctrl/⌘ ⇧ [" onClick={onBack}>
        <SendToBack size={16} />
      </Btn>
      <Btn label={locked ? "Unlock  Ctrl/⌘ L" : "Lock  Ctrl/⌘ L"} onClick={onLock}>
        {locked ? <LockOpen size={16} /> : <Lock size={16} />}
      </Btn>
      <Btn label="Duplicate  Ctrl/⌘ D" onClick={onDuplicate}>
        <Copy size={16} />
      </Btn>
      <Btn label="Delete  ⌫" onClick={onDelete} danger>
        <Trash2 size={16} />
      </Btn>
      <Btn label="More (or right-click)" onClick={onMore}>
        <MoreHorizontal size={16} />
      </Btn>
    </div>
  );
};
