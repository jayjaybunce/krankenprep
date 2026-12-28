import { useMemo, useState, type FC } from "react";
import { Search, X } from "lucide-react";
import type { RaidData } from "../../../data/raids";
import {
  ASSET_DRAG_MIME,
  CLASSES,
  MARKERS,
  NPC_ICON_SIZE,
  ROLES,
  type Asset,
  type AssetGroup,
} from "./assets";

type Boss = RaidData[number]["bosses"][number];

type AssetDrawerProps = {
  boss: Boss | null;
  bossName: string;
  onAdd: (asset: Asset) => void;
  onClose: () => void;
};

type TabKey = "encounter" | "markers" | "roles" | "classes";
const TABS: { key: TabKey; label: string }[] = [
  { key: "encounter", label: "Encounter" },
  { key: "markers", label: "Markers" },
  { key: "roles", label: "Roles" },
  { key: "classes", label: "Classes" },
];

export const AssetDrawer: FC<AssetDrawerProps> = ({ boss, bossName, onAdd, onClose }) => {
  const [tab, setTab] = useState<TabKey>("encounter");
  const [query, setQuery] = useState("");

  const encounter = useMemo<AssetGroup[]>(() => {
    if (!boss) return [];
    return [
      { group: "NPCs", items: boss.npcIcons.map((i) => ({ name: i.name, src: i.iconSrc, size: NPC_ICON_SIZE })) },
      { group: "Spells", items: boss.spellIcons.map((i) => ({ name: i.name, src: i.iconSrc, size: 40 })) },
    ].filter((g) => g.items.length > 0);
  }, [boss]);

  const byTab: Record<TabKey, AssetGroup[]> = {
    encounter,
    markers: [MARKERS],
    roles: [ROLES],
    classes: [CLASSES],
  };

  const q = query.trim().toLowerCase();
  let groups: AssetGroup[];
  if (q) {
    // Search spans every tab, so you don't need to know where an icon lives.
    const hits = Object.values(byTab)
      .flat()
      .flatMap((g) => g.items)
      .filter((a) => a.name.toLowerCase().includes(q));
    groups = hits.length ? [{ group: `${hits.length} result${hits.length === 1 ? "" : "s"}`, items: hits }] : [];
  } else {
    groups = byTab[tab];
  }

  return (
    <aside
      aria-label="Icons"
      className="absolute inset-y-0 left-14 z-20 flex w-64 shrink-0 flex-col border-r border-slate-800 bg-slate-950 shadow-2xl shadow-black/60 lg:static lg:shadow-none"
    >
      <div className="flex flex-col gap-2.5 p-3 pb-2">
        <div className="flex items-center gap-2">
          <label className="relative block flex-1">
            <Search size={15} className="pointer-events-none absolute left-2.5 top-2.5 text-slate-500" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search icons"
              aria-label="Search icons"
              className="w-full rounded-lg border border-slate-800 bg-slate-900 py-2 pl-8 pr-7 text-xs text-slate-200 outline-none placeholder:text-slate-500 focus:border-cyan-500"
            />
            {query && (
              <button
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute right-1.5 top-1.5 rounded p-0.5 text-slate-500 hover:text-slate-200"
              >
                <X size={14} />
              </button>
            )}
          </label>
          <button
            onClick={onClose}
            aria-label="Hide icons"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-800 hover:text-slate-200 lg:hidden"
          >
            <X size={16} />
          </button>
        </div>
        <div role="tablist" className="flex gap-0.5 rounded-lg border border-slate-800 bg-slate-900 p-0.5">
          {TABS.map((t) => {
            const active = !q && tab === t.key;
            return (
              <button
                key={t.key}
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setTab(t.key);
                  setQuery("");
                }}
                className={`flex-auto whitespace-nowrap rounded-md px-1.5 py-1.5 text-[11px] font-semibold transition-colors ${
                  active ? "bg-slate-700 text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3 pb-3">
        {groups.map((g) => (
          <section key={g.group} className="flex flex-col gap-2">
            <h3 className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{g.group}</h3>
            <div className="grid grid-cols-3 gap-1.5">
              {g.items.map((a) => (
                <button
                  key={a.src + a.name}
                  onClick={() => onAdd(a)}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(ASSET_DRAG_MIME, JSON.stringify({ src: a.src, size: a.size }));
                    e.dataTransfer.effectAllowed = "copy";
                  }}
                  title={`${a.name} — click to add, or drag onto the map`}
                  className="flex flex-col items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-1 pb-1.5 pt-2 text-slate-300 transition-colors hover:border-slate-600 hover:bg-slate-800"
                >
                  <img src={a.src} alt="" className="h-9 w-9 object-contain" draggable={false} />
                  <span className="w-full truncate text-center text-[10px] leading-tight">{a.name}</span>
                </button>
              ))}
            </div>
          </section>
        ))}
        {q && groups.length === 0 && (
          <div className="px-2 py-6 text-center text-xs text-slate-400">Nothing matches “{query}”.</div>
        )}
        {!q && tab === "encounter" && encounter.length === 0 && (
          <div className="px-2 py-6 text-center text-xs text-slate-400">
            {boss
              ? `No encounter icons for ${boss.name} yet.`
              : `“${bossName}” isn't in the current raid list, so its icons can't be shown.`}
          </div>
        )}
      </div>
      <div className="border-t border-slate-800 px-3 py-2.5 text-[11px] text-slate-400">
        Click to add to the centre · drag to place
      </div>
    </aside>
  );
};
