import { useEffect, useRef, useState, type FC, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  CircleHelp,
  Redo2,
  Share2,
  Undo2,
} from "lucide-react";
import type { RaidData } from "../../../data/raids";

export type SaveStatus = "idle" | "saving" | "saved" | "error";

type TopBarProps = {
  isViewing: boolean;
  planName: string;
  onPlanName: (name: string) => void;
  raidData: RaidData;
  /** null when the slide's boss isn't in the current raid data any more. */
  bossLoc: { raidIndex: number; bossIndex: number } | null;
  bossName: string;
  backgroundSrc: string;
  onBossChange: (raidIndex: number, bossIndex: number) => void;
  onMapChange: (backgroundIndex: number) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  dirty: boolean;
  saveStatus: SaveStatus;
  lastSavedAt: number | null;
  isNew: boolean;
  onSave: () => void;
  viewUrl: string | null;
  editUrl: string | null;
  onHelp: () => void;
};

/** Closes a popover on outside click or Escape. */
const usePopover = () => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return { open, setOpen, ref };
};

const Popover: FC<{ align?: "left" | "right"; width: number; children: ReactNode }> = ({
  align = "left",
  width,
  children,
}) => (
  <div
    className={`absolute top-11 ${align === "left" ? "left-0" : "right-0"} z-(--z-popover) rounded-xl border border-slate-700 bg-slate-900 p-3 shadow-2xl shadow-black/50 animate-in fade-in slide-in-from-top-1 duration-150`}
    style={{ width }}
  >
    {children}
  </div>
);

const SectionLabel: FC<{ children: ReactNode }> = ({ children }) => (
  <div className="px-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
    {children}
  </div>
);

const relativeTime = (ts: number, now: number) => {
  const mins = Math.floor((now - ts) / 60000);
  if (mins < 1) return "Saved just now";
  if (mins === 1) return "Saved 1 min ago";
  if (mins < 60) return `Saved ${mins} min ago`;
  return "Saved";
};

const CopyRow: FC<{ label: string; hint: string; hintTone?: string; url: string }> = ({
  label,
  hint,
  hintTone = "text-slate-400",
  url,
}) => {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <div className="text-sm font-semibold text-slate-100">{label}</div>
      <div className={`text-xs ${hintTone}`}>{hint}</div>
      <div className="flex gap-1.5">
        <input
          readOnly
          value={url}
          aria-label={label}
          onFocus={(e) => e.target.select()}
          className="min-w-0 flex-1 rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-xs text-slate-300 outline-none"
        />
        <button
          onClick={() => {
            navigator.clipboard?.writeText(url).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
          className="rounded-lg border border-cyan-500/60 px-3 text-xs font-semibold text-cyan-400 hover:bg-cyan-500/10"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
};

const iconBtn =
  "flex h-9 w-9 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-slate-800 hover:text-white disabled:pointer-events-none disabled:opacity-30";

export const TopBar: FC<TopBarProps> = ({
  isViewing,
  planName,
  onPlanName,
  raidData,
  bossLoc,
  bossName,
  backgroundSrc,
  onBossChange,
  onMapChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  dirty,
  saveStatus,
  lastSavedAt,
  isNew,
  onSave,
  viewUrl,
  editUrl,
  onHelp,
}) => {
  const navigate = useNavigate();
  const { open: pickerOpen, setOpen: setPickerOpen, ref: pickerRef } = usePopover();
  const { open: shareOpen, setOpen: setShareOpen, ref: shareRef } = usePopover();
  const [showBosses, setShowBosses] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // Keep "Saved N min ago" current.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const boss = bossLoc ? raidData[bossLoc.raidIndex]?.bosses[bossLoc.bossIndex] : null;
  const maps = boss?.backgrounds ?? [];
  const currentMap = maps.find((m) => m.src === backgroundSrc);

  let status: { text: string; tone: string; dot: string };
  if (saveStatus === "saving") status = { text: "Saving…", tone: "text-slate-400", dot: "bg-slate-400 animate-pulse" };
  else if (saveStatus === "error") status = { text: "Save failed — try again", tone: "text-rose-400", dot: "bg-rose-400" };
  else if (dirty) status = { text: isNew ? "Not saved yet" : "Unsaved changes", tone: "text-amber-400", dot: "bg-amber-400" };
  else if (lastSavedAt) status = { text: relativeTime(lastSavedAt, now), tone: "text-slate-400", dot: "bg-emerald-400" };
  else status = { text: isNew ? "Not saved yet" : "All changes saved", tone: "text-slate-400", dot: isNew ? "bg-amber-400" : "bg-emerald-400" };

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-slate-800 bg-slate-950 px-3 sm:gap-3">
      <button
        onClick={() => navigate("/plans")}
        className={iconBtn}
        aria-label="Back to plans"
        title="Back to plans"
      >
        <ChevronLeft size={18} />
      </button>

      <label className="flex min-w-0 flex-col">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
          Plan
        </span>
        <input
          value={planName}
          onChange={(e) => onPlanName(e.target.value)}
          placeholder="Untitled plan"
          disabled={isViewing}
          aria-label="Plan name"
          className="-ml-1.5 w-40 rounded-md border border-transparent bg-transparent px-1.5 py-0.5 font-montserrat text-[15px] font-semibold text-slate-50 outline-none placeholder:text-slate-500 hover:border-slate-700 focus:border-cyan-500 disabled:hover:border-transparent sm:w-56"
        />
      </label>

      {/* Boss + map picker */}
      <div className="relative" ref={pickerRef}>
        <button
          onClick={() => !isViewing && setPickerOpen(!pickerOpen)}
          disabled={isViewing}
          className="flex h-9 items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 text-sm text-slate-200 hover:border-slate-700 disabled:cursor-default disabled:hover:border-slate-800"
        >
          <span className="max-w-36 truncate font-semibold">{bossName || "No boss"}</span>
          <span className="text-slate-600">·</span>
          <span className="max-w-28 truncate text-slate-400">
            {currentMap?.name ?? "Custom map"}
          </span>
          {!isViewing && <ChevronDown size={14} className="text-slate-400" />}
        </button>
        {pickerOpen && (
          <Popover width={320}>
            {!showBosses ? (
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2 px-1">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-slate-100">
                      {bossName || "No boss"}
                    </div>
                    <div className="text-xs text-slate-400">
                      {bossLoc ? raidData[bossLoc.raidIndex].raidName : "Not in the current raid list"}
                    </div>
                  </div>
                  <button
                    onClick={() => setShowBosses(true)}
                    className="shrink-0 rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
                  >
                    Change boss
                  </button>
                </div>
                <div>
                  <SectionLabel>Map for this slide</SectionLabel>
                  <div className="flex flex-col gap-1">
                    {maps.map((m, i) => (
                      <button
                        key={m.src}
                        onClick={() => {
                          onMapChange(i);
                          setPickerOpen(false);
                        }}
                        className={`flex items-center gap-3 rounded-lg border p-1.5 text-left text-sm hover:bg-slate-800 ${
                          m.src === backgroundSrc ? "border-cyan-500/70" : "border-transparent"
                        }`}
                      >
                        <img src={m.src} alt="" className="h-10 w-18 rounded object-cover" />
                        <span className="flex-1 text-slate-200">{m.name}</span>
                        {m.src === backgroundSrc && <Check size={16} className="text-cyan-400" />}
                      </button>
                    ))}
                    {!currentMap && (
                      <div className="rounded-lg border border-dashed border-slate-700 p-2 text-xs text-slate-400">
                        This slide uses a map that's no longer in the list. It still shows as
                        saved; pick one above to replace it.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex max-h-96 flex-col gap-3 overflow-y-auto">
                <button
                  onClick={() => setShowBosses(false)}
                  className="flex items-center gap-1 px-1 text-xs text-slate-400 hover:text-slate-200"
                >
                  <ChevronLeft size={14} /> Back
                </button>
                {raidData.map((raid, r) => (
                  <div key={raid.raidName}>
                    <SectionLabel>{raid.raidName}</SectionLabel>
                    {raid.bosses.map((b, i) => {
                      const active = bossLoc?.raidIndex === r && bossLoc?.bossIndex === i;
                      return (
                        <button
                          key={b.name}
                          onClick={() => {
                            onBossChange(r, i);
                            setShowBosses(false);
                            setPickerOpen(false);
                          }}
                          className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-800 ${
                            active ? "text-cyan-400" : "text-slate-200"
                          }`}
                        >
                          {b.name}
                          {active && <Check size={15} />}
                        </button>
                      );
                    })}
                  </div>
                ))}
                <div className="px-1 text-[11px] text-slate-500">Changing the boss applies to every slide.</div>
              </div>
            )}
          </Popover>
        )}
      </div>

      {!isViewing && (
        <div className="flex gap-0.5">
          <button onClick={onUndo} disabled={!canUndo} className={iconBtn} aria-label="Undo" title="Undo  Ctrl/⌘ Z">
            <Undo2 size={17} />
          </button>
          <button onClick={onRedo} disabled={!canRedo} className={iconBtn} aria-label="Redo" title="Redo  Ctrl/⌘ ⇧ Z">
            <Redo2 size={17} />
          </button>
        </div>
      )}

      <div className="flex-1" />

      {!isViewing && (
        <>
          <div className="hidden items-center gap-2 text-xs whitespace-nowrap md:flex" aria-live="polite">
            <span className={`h-2 w-2 rounded-full ${status.dot}`} />
            <span className={status.tone}>{status.text}</span>
          </div>
          <button
            onClick={onSave}
            disabled={saveStatus === "saving"}
            title="Save  Ctrl/⌘ S"
            className="h-9 rounded-lg bg-cyan-500 px-4 text-sm font-bold text-slate-950 transition-colors hover:bg-cyan-400 disabled:opacity-60"
          >
            Save
          </button>
        </>
      )}

      <div className="relative" ref={shareRef}>
        <button
          onClick={() => setShareOpen(!shareOpen)}
          className="flex h-9 items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm font-semibold text-slate-200 hover:border-slate-600"
        >
          <Share2 size={15} />
          <span className="hidden sm:inline">Share</span>
        </button>
        {shareOpen && (
          <Popover align="right" width={340}>
            {viewUrl ? (
              <div className="flex flex-col gap-4">
                <CopyRow label="View link" hint="Read-only. Safe to post in Discord." url={viewUrl} />
                {editUrl && (
                  <CopyRow
                    label="Edit link"
                    hint="Anyone with this link can change the plan."
                    hintTone="text-amber-400"
                    url={editUrl}
                  />
                )}
              </div>
            ) : (
              <div className="text-sm text-slate-300">Save the plan first to get links you can share.</div>
            )}
          </Popover>
        )}
      </div>

      <button onClick={onHelp} className={iconBtn} aria-label="Keyboard shortcuts" title="Keyboard shortcuts  ?">
        <CircleHelp size={18} />
      </button>
    </header>
  );
};
