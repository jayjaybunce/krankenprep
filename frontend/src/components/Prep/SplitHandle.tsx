import { useRef, type FC, type RefObject } from "react";

import { DEFAULT_SPLIT, MAX_SPLIT, MIN_SPLIT, clampSplit } from "./split";

type SplitHandleProps = {
  // The row both panes live in; the split is measured against its width.
  containerRef: RefObject<HTMLElement | null>;
  // Share of the width given to the pane on the right of the handle.
  value: number;
  // Called continuously while dragging (keep it cheap: local state).
  onChange: (value: number) => void;
  // Called once when a drag / key press finishes (persist here).
  onCommit: (value: number) => void;
};

// Vertical divider between the notes and a side-docked raid plan. Drag to
// resize, double-click to reset to 50/50, or focus it and use the arrow keys.
export const SplitHandle: FC<SplitHandleProps> = ({
  containerRef,
  value,
  onChange,
  onCommit,
}) => {
  const latest = useRef(value);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const container = containerRef.current;
    if (!container) return;
    e.preventDefault();
    latest.current = value;
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    const onMove = (ev: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      const next = clampSplit((rect.right - ev.clientX) / rect.width);
      latest.current = next;
      onChange(next);
    };
    const onUp = () => {
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", onUp);
      handle.removeEventListener("pointercancel", onUp);
      onCommit(latest.current);
    };
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", onUp);
    handle.addEventListener("pointercancel", onUp);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 0.1 : 0.02;
    // The handle controls the right-hand pane: moving left grows it.
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const next = clampSplit(value + (e.key === "ArrowLeft" ? step : -step));
      onChange(next);
      onCommit(next);
    }
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize raid plan"
      aria-valuemin={MIN_SPLIT * 100}
      aria-valuemax={MAX_SPLIT * 100}
      aria-valuenow={Math.round(value * 100)}
      tabIndex={0}
      title="Drag to resize · double-click to reset"
      onPointerDown={onPointerDown}
      onDoubleClick={() => {
        onChange(DEFAULT_SPLIT);
        onCommit(DEFAULT_SPLIT);
      }}
      onKeyDown={onKeyDown}
      className="group relative w-3 shrink-0 cursor-col-resize touch-none flex items-center justify-center focus:outline-none"
    >
      <div className="w-px h-full bg-slate-200 dark:bg-slate-800 group-hover:bg-cyan-500/60 group-focus-visible:bg-cyan-500 transition-colors" />
      <div className="absolute top-1/2 -translate-y-1/2 w-1.5 h-10 rounded-full bg-slate-300 dark:bg-slate-700 group-hover:bg-cyan-500 group-focus-visible:bg-cyan-500 transition-colors" />
    </div>
  );
};
