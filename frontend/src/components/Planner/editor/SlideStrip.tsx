import { useState, type FC } from "react";
import { ChevronLeft, ChevronRight, Copy, GripVertical, Pencil, Plus, Trash2 } from "lucide-react";
import type { Tab } from "../planTypes";
import { slideLabel } from "../planModel";

type SlideStripProps = {
  tabs: Tab[];
  active: number;
  thumbs: Record<string, string>;
  isViewing: boolean;
  onSelect: (i: number) => void;
  onRename: (i: number, name: string) => void;
  onMove: (from: number, to: number) => void;
  onDuplicate: (i: number) => void;
  onDelete: (i: number) => void;
  onAdd: () => void;
};

const SLIDE_MIME = "application/x-krankenprep-slide";

const tinyBtn =
  "flex h-5 w-5 items-center justify-center rounded text-slate-300 hover:bg-slate-700 hover:text-white disabled:pointer-events-none disabled:opacity-30";

export const SlideStrip: FC<SlideStripProps> = ({
  tabs,
  active,
  thumbs,
  isViewing,
  onSelect,
  onRename,
  onMove,
  onDuplicate,
  onDelete,
  onAdd,
}) => {
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const [renaming, setRenaming] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);

  const startRename = (i: number) => {
    if (isViewing) return;
    setRenaming(i);
    setDraft(tabs[i].name ?? "");
  };
  const finishRename = () => {
    if (renaming !== null) onRename(renaming, draft.trim());
    setRenaming(null);
  };

  return (
    <div
      aria-label="Slides"
      className="flex h-36 shrink-0 items-start gap-3 overflow-x-auto border-t border-slate-800 bg-slate-950 px-4 pt-3"
    >
      {tabs.map((tab, i) => {
        const isActive = i === active;
        const canDrag = !isViewing && tabs.length > 1 && renaming === null;
        const dropSide =
          dropAt === i && dragFrom !== null && dragFrom !== i ? (dragFrom > i ? "left" : "right") : null;
        return (
          <div
            key={tab.id}
            draggable={canDrag}
            onDragStart={(e) => {
              e.dataTransfer.setData(SLIDE_MIME, String(i));
              e.dataTransfer.effectAllowed = "move";
              setDragFrom(i);
            }}
            onDragOver={(e) => {
              if (dragFrom === null) return;
              e.preventDefault();
              if (dropAt !== i) setDropAt(i);
            }}
            onDrop={(e) => {
              if (dragFrom === null) return;
              e.preventDefault();
              onMove(dragFrom, i);
              setDragFrom(null);
              setDropAt(null);
            }}
            onDragEnd={() => {
              setDragFrom(null);
              setDropAt(null);
            }}
            className={`group relative flex w-42 shrink-0 flex-col gap-1.5 ${dragFrom === i ? "opacity-40" : ""}`}
          >
            {dropSide && (
              <span
                className={`absolute top-0 h-24 w-1 rounded-full bg-cyan-400 ${dropSide === "left" ? "-left-2" : "-right-2"}`}
              />
            )}
            <button
              onClick={() => onSelect(i)}
              onDoubleClick={() => startRename(i)}
              aria-label={`Slide ${i + 1}: ${slideLabel(tab, i)}`}
              aria-current={isActive}
              title={canDrag ? "Drag to reorder" : undefined}
              className={`relative h-24 w-42 overflow-hidden rounded-lg border-2 bg-slate-900 transition-colors ${
                isActive ? "border-cyan-400" : "border-slate-800 hover:border-slate-600"
              }`}
            >
              <img
                src={thumbs[tab.id] ?? tab.backgroundSrc}
                alt=""
                draggable={false}
                className="h-full w-full object-cover"
              />
              <span className="absolute left-1.5 top-1.5 rounded bg-slate-950/85 px-1.5 text-[10px] font-bold text-slate-200">
                {i + 1}
              </span>
            </button>

            {confirmDelete === i ? (
              <div className="flex items-center gap-1.5 text-xs text-rose-300">
                <span className="flex-1">Delete slide?</span>
                <button
                  onClick={() => {
                    onDelete(i);
                    setConfirmDelete(null);
                  }}
                  className="rounded bg-rose-500 px-1.5 py-0.5 font-semibold text-white hover:bg-rose-400"
                >
                  Delete
                </button>
                <button
                  onClick={() => setConfirmDelete(null)}
                  className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-200 hover:bg-slate-700"
                >
                  Keep
                </button>
              </div>
            ) : renaming === i ? (
              <input
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={finishRename}
                onKeyDown={(e) => {
                  if (e.key === "Enter") finishRename();
                  if (e.key === "Escape") setRenaming(null);
                }}
                placeholder={`Slide ${i + 1}`}
                aria-label="Slide name"
                className="w-full rounded border border-cyan-500 bg-slate-900 px-1.5 py-0.5 text-xs text-slate-100 outline-none"
              />
            ) : (
              <div className="flex min-w-0 items-center gap-1">
                {canDrag && <GripVertical size={12} className="shrink-0 cursor-grab text-slate-600" aria-hidden="true" />}
                <span
                  className={`min-w-0 flex-1 truncate text-xs ${
                    isActive ? "font-semibold text-slate-100" : tab.name ? "text-slate-300" : "text-slate-500"
                  }`}
                  onDoubleClick={() => startRename(i)}
                >
                  {slideLabel(tab, i)}
                </span>
                {!isViewing && (
                  <span
                    className={`flex shrink-0 gap-px transition-opacity ${
                      isActive ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
                    }`}
                  >
                    <button onClick={() => startRename(i)} className={tinyBtn} aria-label="Rename slide" title="Rename">
                      <Pencil size={11} />
                    </button>
                    {isActive && tabs.length > 1 && (
                      <>
                        <button onClick={() => onMove(i, i - 1)} disabled={i === 0} className={tinyBtn} aria-label="Move slide left" title="Move left">
                          <ChevronLeft size={13} />
                        </button>
                        <button onClick={() => onMove(i, i + 1)} disabled={i === tabs.length - 1} className={tinyBtn} aria-label="Move slide right" title="Move right">
                          <ChevronRight size={13} />
                        </button>
                      </>
                    )}
                    <button onClick={() => onDuplicate(i)} className={tinyBtn} aria-label="Duplicate slide" title="Duplicate">
                      <Copy size={11} />
                    </button>
                    {tabs.length > 1 && (
                      <button
                        onClick={() => setConfirmDelete(i)}
                        className={`${tinyBtn} text-rose-400`}
                        aria-label="Delete slide"
                        title="Delete"
                      >
                        <Trash2 size={11} />
                      </button>
                    )}
                  </span>
                )}
              </div>
            )}
          </div>
        );
      })}

      {!isViewing && (
        <button
          onClick={onAdd}
          title="Adds a copy of the current slide"
          className="flex h-24 w-28 shrink-0 flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-slate-700 text-xs font-semibold text-slate-400 transition-colors hover:border-slate-500 hover:text-slate-200"
        >
          <Plus size={18} />
          New slide
        </button>
      )}
    </div>
  );
};
