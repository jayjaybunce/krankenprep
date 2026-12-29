import { useEffect, useRef, useState, type FC } from "react";
import { Palette, PanelLeft, Type } from "lucide-react";
import { usePrepPreferences } from "../../hooks";
import type { MarkdownSize } from "../../context/PrepPreferencesContext";
import { ThemePickerModal } from "../modals/ThemePickerModal";
import { noteThemes } from "../../data/noteThemes";

const sizeOptions: { value: MarkdownSize; label: string }[] = [
  { value: "small", label: "S" },
  { value: "medium", label: "M" },
  { value: "large", label: "L" },
];

// Same key the old floating toolbar used, so anyone who already found the
// theme picker there doesn't get the "new!" dot again.
const HAS_SEEN_THEME_PICKER_KEY = "kp-prep-hasSeenThemePicker";

const readHasSeen = () => {
  try {
    return localStorage.getItem(HAS_SEEN_THEME_PICKER_KEY) === "true";
  } catch {
    return false;
  }
};

// Note display settings (text size, theme, sections sidebar), collapsed
// into a single header button. This replaces the fixed rail that used to
// sit over the right edge of the notes.
export const PrepViewSettings: FC = () => {
  const {
    markdownSize,
    setMarkdownSize,
    markdownTheme,
    layoutMode,
    setLayoutMode,
  } = usePrepPreferences();
  const [isOpen, setIsOpen] = useState(false);
  const [showThemePicker, setShowThemePicker] = useState(false);
  const [hasSeenThemePicker, setHasSeenThemePicker] = useState(readHasSeen);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setIsOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [isOpen]);

  const openThemePicker = () => {
    setIsOpen(false);
    setShowThemePicker(true);
    if (!hasSeenThemePicker) {
      setHasSeenThemePicker(true);
      try {
        localStorage.setItem(HAS_SEEN_THEME_PICKER_KEY, "true");
      } catch {
        // storage disabled — the dot just comes back next visit
      }
    }
  };

  const sidebarVisible = layoutMode !== "notes";

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((o) => !o)}
        aria-label="Display settings"
        aria-expanded={isOpen}
        title="Display settings"
        className={`relative h-9 w-9 flex items-center justify-center rounded-lg border transition-colors ${
          isOpen
            ? "bg-cyan-500/20 border-cyan-500/60 text-cyan-300"
            : "bg-slate-900/60 border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800/80"
        }`}
      >
        <Type className="w-4 h-4" />
        {!hasSeenThemePicker && (
          <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-cyan-500" />
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 top-11 z-(--z-popover) w-64 p-3 flex flex-col gap-3 rounded-xl border border-slate-700/60 bg-slate-900/95 backdrop-blur-xl shadow-2xl shadow-black/50 font-montserrat">
          <div className="flex flex-col gap-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
              Text size
            </span>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-800/60">
              {sizeOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setMarkdownSize(opt.value)}
                  aria-pressed={markdownSize === opt.value}
                  className={`py-1.5 rounded-md text-xs font-bold transition-colors ${
                    markdownSize === opt.value
                      ? "bg-cyan-500/20 text-cyan-300"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={openThemePicker}
            className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm text-slate-200 bg-slate-800/60 hover:bg-slate-700/60 transition-colors"
          >
            <Palette className="w-4 h-4 text-slate-400" />
            <span className="flex-1 text-left">Note theme</span>
            <span className="text-xs text-slate-400 truncate max-w-24">
              {noteThemes[markdownTheme]?.name}
            </span>
          </button>

          {/* The sidebar only exists on desktop; mobile always uses the picker. */}
          <button
            type="button"
            onClick={() => setLayoutMode(sidebarVisible ? "notes" : "split")}
            className="hidden lg:flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm text-slate-200 bg-slate-800/60 hover:bg-slate-700/60 transition-colors"
          >
            <PanelLeft className="w-4 h-4 text-slate-400" />
            <span className="flex-1 text-left">Sections sidebar</span>
            <span
              className={`text-xs font-semibold ${sidebarVisible ? "text-cyan-300" : "text-slate-500"}`}
            >
              {sidebarVisible ? "On" : "Off"}
            </span>
          </button>
        </div>
      )}

      <ThemePickerModal
        isOpen={showThemePicker}
        onClose={() => setShowThemePicker(false)}
      />
    </div>
  );
};
