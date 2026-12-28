import type { FC } from "react";
import { X } from "lucide-react";
import type { Shape } from "../planTypes";
import type { ZOrderAction } from "../shapeUtils";
import { PropertiesPanel } from "../PropertiesPanel";
import { shapeTitle } from "./assets";

type InspectorProps = {
  shapes: Shape[];
  /** 1-based position of the (first) selected shape in the stack, and the total. */
  layer: { index: number; total: number };
  onUpdate: (changes: Partial<Shape>) => void;
  onZOrder: (action: ZOrderAction) => void;
  onLock: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  /** Small screens show the inspector as an overlay with a close button. */
  onClose: () => void;
  overlayOpen: boolean;
};

const ARRANGE: { action: ZOrderAction; label: string }[] = [
  { action: "front", label: "To front" },
  { action: "forward", label: "Forward" },
  { action: "backward", label: "Backward" },
  { action: "back", label: "To back" },
];

const sectionTitle = "text-[10px] font-semibold uppercase tracking-wide text-slate-400";
const secondaryBtn =
  "rounded-lg border border-slate-800 bg-slate-900 px-2 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-slate-600";

/**
 * On wide screens this column is always there (empty state when nothing is
 * selected) so the canvas never changes size when you click an item.
 * On small screens it's an overlay opened from "Edit details…".
 */
export const Inspector: FC<InspectorProps> = ({
  shapes,
  layer,
  onUpdate,
  onZOrder,
  onLock,
  onDuplicate,
  onDelete,
  onClose,
  overlayOpen,
}) => {
  const single = shapes.length === 1 ? shapes[0] : null;
  const allLocked = shapes.every((s) => s.locked);
  const asideClass = `${overlayOpen ? "flex" : "hidden"} absolute inset-y-0 right-0 z-20 w-68 shrink-0 flex-col overflow-y-auto border-l border-slate-800 bg-slate-950 shadow-2xl shadow-black/60 lg:static lg:flex lg:shadow-none`;

  if (shapes.length === 0) {
    return (
      <aside aria-label="Inspector" className={asideClass}>
        <div className="border-b border-slate-800 p-3.5">
          <div className="text-sm font-semibold text-slate-100">Nothing selected</div>
          <div className="text-[11px] text-slate-400">
            {layer.total === 0
              ? "This slide is empty"
              : `${layer.total} item${layer.total === 1 ? "" : "s"} on this slide`}
          </div>
        </div>
        <ul className="flex flex-col gap-2.5 p-3.5 text-xs leading-relaxed text-slate-400">
          <li>Click an item on the map to change its colour, size, label and layer.</li>
          <li>Shift-click or drag a box to select several at once.</li>
          <li>Right-click for more options.</li>
          <li>
            Press <kbd className="rounded border border-slate-700 bg-slate-900 px-1 text-[10px] text-slate-200">?</kbd> for
            keyboard shortcuts.
          </li>
        </ul>
      </aside>
    );
  }

  return (
    <aside aria-label="Inspector" className={asideClass}>
      <div className="flex items-center gap-3 border-b border-slate-800 p-3.5">
        {single?.type === "img" && single.src && (
          <img src={single.src} alt="" className="h-9 w-9 rounded-lg bg-slate-900 object-contain p-0.5" />
        )}
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-slate-100">
            {single ? shapeTitle(single) : `${shapes.length} items selected`}
          </div>
          <div className="text-[11px] text-slate-400">
            {single ? `Layer ${layer.index} of ${layer.total}` : "Changes apply to all of them"}
            {allLocked ? " · Locked" : ""}
          </div>
        </div>
        <button
          onClick={onClose}
          aria-label="Close inspector"
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-800 hover:text-slate-200 lg:hidden"
        >
          <X size={16} />
        </button>
      </div>

      {single && (
        <div className="border-b border-slate-800 p-3.5">
          <PropertiesPanel selectedShape={single} onUpdate={onUpdate} />
        </div>
      )}

      <section className="flex flex-col gap-2 border-b border-slate-800 p-3.5">
        <h3 className={sectionTitle}>Arrange</h3>
        <div className="grid grid-cols-2 gap-1.5">
          {ARRANGE.map((a) => (
            <button key={a.action} onClick={() => onZOrder(a.action)} className={secondaryBtn}>
              {a.label}
            </button>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-1.5 p-3.5">
        <button onClick={onLock} className={secondaryBtn}>
          {allLocked ? "Unlock" : "Lock"}
        </button>
        <button onClick={onDuplicate} className={secondaryBtn}>
          Duplicate
        </button>
        <button
          onClick={onDelete}
          className="rounded-lg border border-rose-900 px-2 py-2 text-xs font-medium text-rose-400 transition-colors hover:bg-rose-500/10"
        >
          Delete
        </button>
      </section>
    </aside>
  );
};
