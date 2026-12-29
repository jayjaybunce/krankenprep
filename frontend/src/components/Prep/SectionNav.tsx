import type { FC } from "react";
import { ChevronDown, PanelLeftClose, PanelLeftOpen, PlusIcon } from "lucide-react";
import type { Section } from "../../api/queryHooks";

type SectionNavProps = {
  sections: Section[];
  selectedId?: number;
  onSelect: (sectionId: number) => void;
  onAdd?: () => void;
};

type SidebarArt = {
  // The boss model (transparent) and the raid scenery it stands in, shown
  // at the bottom of the sidebar. Either may be missing.
  bossModelUrl?: string;
  sceneUrl?: string;
};

// Desktop: a narrow, compact list. One short row per section so a long
// (and growing — weekly prog-note sections) list still fits on screen.
export const SectionsSidebar: FC<
  SectionNavProps & SidebarArt & { onCollapse: () => void }
> = ({
  bossModelUrl,
  sceneUrl,
  sections,
  selectedId,
  onSelect,
  onAdd,
  onCollapse,
}) => (
  <nav
    aria-label="Sections"
    className="w-60 shrink-0 flex flex-col min-h-0 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-950/60"
  >
    <div className="flex items-center gap-1 px-3 pt-3 pb-2 shrink-0">
      <span className="flex-1 text-[10px] font-semibold uppercase tracking-widest text-slate-500 dark:text-slate-400 font-montserrat">
        Sections
      </span>
      {onAdd && (
        <button
          type="button"
          onClick={onAdd}
          aria-label="Add section"
          title="Add section"
          className="p-1.5 rounded-md text-slate-500 dark:text-slate-400 hover:text-cyan-500 dark:hover:text-cyan-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
        >
          <PlusIcon className="w-4 h-4" />
        </button>
      )}
      <button
        type="button"
        onClick={onCollapse}
        aria-label="Hide sections sidebar"
        title="Hide sidebar"
        className="p-1.5 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
      >
        <PanelLeftClose className="w-4 h-4" />
      </button>
    </div>

    <ul className="flex-1 min-h-0 overflow-y-auto px-2 pb-2 flex flex-col gap-0.5 scrollbar-indigo">
      {sections.map((section) => {
        const isSelected = section.id === selectedId;
        return (
          <li key={section.id}>
            <button
              type="button"
              onClick={() => onSelect(section.id)}
              aria-current={isSelected ? "page" : undefined}
              title={section.name}
              className={`w-full flex items-center gap-2 pl-2.5 pr-2 py-2 rounded-lg text-left text-sm font-montserrat transition-colors border-l-2 ${
                isSelected
                  ? "bg-cyan-500/15 border-cyan-400 text-cyan-700 dark:text-cyan-200 font-semibold"
                  : "border-transparent text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 hover:text-slate-950 dark:hover:text-white"
              }`}
            >
              <span className="flex-1 truncate">{section.name || "Untitled"}</span>
              {section.notes?.length > 0 && (
                <span
                  className={`text-[10px] tabular-nums ${isSelected ? "text-cyan-600 dark:text-cyan-300/80" : "text-slate-400 dark:text-slate-500"}`}
                >
                  {section.notes.length}
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>

    {bossModelUrl && <SidebarBoss modelUrl={bossModelUrl} sceneUrl={sceneUrl} />}
  </nav>
);

// The boss standing in a patch of raid scenery at the foot of the sidebar,
// which is otherwise empty on most bosses. The model is taller than the
// scenery, so its upper half stands against the sidebar itself. Hidden on
// short screens, where the section list needs the room.
const SidebarBoss: FC<{ modelUrl: string; sceneUrl?: string }> = ({
  modelUrl,
  sceneUrl,
}) => (
  <div
    aria-hidden
    className="relative h-72 shrink-0 pointer-events-none [@media(max-height:760px)]:hidden"
  >
    {sceneUrl && (
      <div
        className="absolute inset-x-0 bottom-0 h-48 bg-cover"
        style={{
          backgroundImage: `url(${sceneUrl})`,
          backgroundPosition: "center 70%",
          maskImage: "linear-gradient(to bottom, transparent, black 60%)",
          WebkitMaskImage: "linear-gradient(to bottom, transparent, black 60%)",
        }}
      />
    )}
    <img
      src={modelUrl}
      alt=""
      className="absolute bottom-2 inset-x-0 mx-auto h-64 max-w-[92%] object-contain object-bottom drop-shadow-[0_6px_14px_rgba(0,0,0,0.6)]"
    />
  </div>
);

// Mobile, and desktop with the sidebar hidden: one compact control that
// shows the current section and opens the full list. A native <select>
// gives the platform's own picker on phones, which handles long lists well.
export const SectionPicker: FC<SectionNavProps & { onExpand?: () => void }> = ({
  sections,
  selectedId,
  onSelect,
  onAdd,
  onExpand,
}) => (
  <div className="flex items-center gap-2">
    {onExpand && (
      <button
        type="button"
        onClick={onExpand}
        aria-label="Show sections sidebar"
        title="Show sidebar"
        className="hidden lg:flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
      >
        <PanelLeftOpen className="w-4 h-4" />
      </button>
    )}
    <div className="relative flex-1 min-w-0">
      <select
        aria-label="Section"
        value={selectedId ?? ""}
        onChange={(e) => onSelect(Number(e.target.value))}
        className="w-full appearance-none h-10 pl-3 pr-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold font-montserrat text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500"
      >
        {selectedId == null && (
          <option value="" disabled>
            Choose a section…
          </option>
        )}
        {sections.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name || "Untitled"}
          </option>
        ))}
      </select>
      <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
    </div>
    {onAdd && (
      <button
        type="button"
        onClick={onAdd}
        aria-label="Add section"
        title="Add section"
        className="h-10 w-10 shrink-0 flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-300 hover:text-cyan-500 transition-colors"
      >
        <PlusIcon className="w-4 h-4" />
      </button>
    )}
  </div>
);
