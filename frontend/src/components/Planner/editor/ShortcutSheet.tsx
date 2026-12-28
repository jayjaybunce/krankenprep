import { useEffect, type FC } from "react";
import { X } from "lucide-react";

const SHORTCUTS: [string, string][] = [
  ["Select tool", "V"],
  ["Draw", "P"],
  ["Text", "T"],
  ["Shapes", "R"],
  ["Back to Select / deselect", "Esc"],
  ["Undo", "Ctrl/⌘ Z"],
  ["Redo", "Ctrl/⌘ ⇧ Z"],
  ["Save", "Ctrl/⌘ S"],
  ["Copy / paste", "Ctrl/⌘ C / V"],
  ["Duplicate", "Ctrl/⌘ D"],
  ["Select all", "Ctrl/⌘ A"],
  ["Delete", "Delete / ⌫"],
  ["Nudge", "Arrows (⇧ for 10px)"],
  ["Lock / unlock", "Ctrl/⌘ L"],
  ["Bring forward / to front", "Ctrl/⌘ ] / ⇧ ]"],
  ["Send backward / to back", "Ctrl/⌘ [ / ⇧ ["],
  ["Add to selection", "⇧ click, or drag a box"],
  ["Edit text", "Double-click it"],
  ["Rename slide", "Double-click its name"],
  ["This list", "?"],
];

export const ShortcutSheet: FC<{ onClose: () => void }> = ({ onClose }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-(--z-modal) flex items-center justify-center bg-slate-950/70 p-4"
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-label="Keyboard shortcuts"
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-montserrat text-base font-semibold text-slate-50">Keyboard shortcuts</h2>
          <button onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white">
            <X size={18} />
          </button>
        </div>
        <div className="grid gap-x-7 sm:grid-cols-2">
          {SHORTCUTS.map(([label, keys]) => (
            <div key={label} className="flex items-center justify-between gap-3 border-b border-slate-800 py-1.5 text-[13px]">
              <span className="text-slate-300">{label}</span>
              <kbd className="whitespace-nowrap rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 font-sans text-[11px] text-slate-200">
                {keys}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
