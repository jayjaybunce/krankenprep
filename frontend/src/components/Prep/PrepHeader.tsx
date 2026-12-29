import type { FC } from "react";
import { ClipboardList } from "lucide-react";
import { PrepViewSettings } from "./PrepViewSettings";

type PrepHeaderProps = {
  bossName: string;
  raidName?: string;
  iconUrl?: string;
  splashUrl?: string;
  // The raid's scenery (Raid.scene_img_url). When set it replaces the faded
  // splash strip, at full strength on an always-dark bar: the art is dark,
  // and a light fade over it looked washed out.
  sceneUrl?: string;
  onOpenAssignments: () => void;
};

// Slim boss banner: the raid's scenery, or failing that the boss's splash
// art as a faded strip, behind the boss name instead of a full 16:9 hero, so
// the page keeps its look without giving up most of the screen to it.
//
// No transform / backdrop-filter on this container: PrepViewSettings renders
// a `fixed inset-0` modal inside it, and either property would make this box
// the containing block and trap the modal inside the banner.
export const PrepHeader: FC<PrepHeaderProps> = ({
  bossName,
  raidName,
  iconUrl,
  splashUrl,
  sceneUrl,
  onOpenAssignments,
}) => (
  <header
    className={`relative shrink-0 rounded-xl border ${
      sceneUrl
        ? "border-slate-800 bg-slate-950"
        : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950"
    }`}
  >
    {sceneUrl ? (
      <div className="absolute inset-0 overflow-hidden rounded-xl pointer-events-none">
        <div
          className="absolute inset-0 bg-cover"
          style={{
            backgroundImage: `url(${sceneUrl})`,
            backgroundPosition: "center 60%",
          }}
        />
        <div className="absolute inset-0 bg-linear-to-r from-slate-950 from-10% via-slate-950/70 via-40% to-slate-950/10" />
      </div>
    ) : (
      splashUrl && (
        <div className="absolute inset-0 overflow-hidden rounded-xl pointer-events-none">
          <div
            className="absolute inset-0 bg-cover opacity-40 dark:opacity-35"
            style={{
              backgroundImage: `url(${splashUrl})`,
              backgroundPosition: "center 30%",
            }}
          />
          <div className="absolute inset-0 bg-linear-to-r from-white via-white/85 to-white/40 dark:from-slate-950 dark:via-slate-950/85 dark:to-slate-950/30" />
        </div>
      )
    )}

    <div className="relative flex items-center gap-3 px-3 py-2.5 lg:px-4">
      {iconUrl && (
        <img
          src={iconUrl}
          alt=""
          className={`w-10 h-10 rounded-lg object-cover shrink-0 ring-1 ${
            sceneUrl ? "ring-white/10" : "ring-black/10 dark:ring-white/10"
          }`}
        />
      )}
      <div className="flex-1 min-w-0">
        {raidName && (
          <p
            className={`text-[10px] font-semibold uppercase tracking-widest font-montserrat truncate ${
              sceneUrl ? "text-slate-400" : "text-slate-500 dark:text-slate-400"
            }`}
          >
            {raidName}
          </p>
        )}
        <h1
          className={`font-montserrat text-lg lg:text-xl font-bold truncate leading-tight ${
            sceneUrl ? "text-white drop-shadow" : "text-black dark:text-white"
          }`}
        >
          {bossName}
        </h1>
      </div>

      <button
        type="button"
        onClick={onOpenAssignments}
        aria-label="Assignments"
        className="h-9 flex items-center gap-2 px-2.5 lg:px-3 rounded-lg border font-semibold font-montserrat text-sm bg-slate-900/60 border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800/80 transition-colors"
      >
        <ClipboardList className="w-4 h-4" />
        <span className="hidden sm:inline">Assignments</span>
        <span className="hidden sm:inline text-[9px] font-bold px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-400 border border-cyan-500/30 uppercase tracking-wider leading-none">
          Beta
        </span>
      </button>

      <PrepViewSettings />
    </div>
  </header>
);
