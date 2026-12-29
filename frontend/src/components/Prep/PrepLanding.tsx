import { useMemo, useState, type FC } from "react";
import { Link } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import {
  useCurrentExpansion,
  useTeamProgression,
  type ProgressionBoss,
  type ProgressionDifficulty,
} from "../../api/queryHooks";
import type { Boss, Raid } from "../../types/api/expansion";
import { useTeam } from "../../hooks";
import {
  DIFF_LABEL,
  DIFF_SHORT,
  formatFullDate,
} from "../Progression/progressionUi";

// Difficulties shown on the tiles. Normal kills say little about a raid
// team's progress, so they're left off.
const TILE_DIFFS: ProgressionDifficulty[] = ["heroic", "mythic"];

// Kill chips sit on busy, sometimes bright art, so they get a dark backing
// with the light shade of each difficulty's colour.
const DIFF_ON_DARK: Record<ProgressionDifficulty, string> = {
  normal: "text-emerald-300 border-emerald-400/50 bg-slate-950/80",
  heroic: "text-violet-300 border-violet-400/50 bg-slate-950/80",
  mythic: "text-orange-300 border-orange-400/50 bg-slate-950/80",
};

const byOrder = <T extends { order: number }>(items: T[]) =>
  [...items].sort((a, b) => a.order - b.order);

// /prep with no boss chosen: the current season's raids, each as a scenery
// banner over a grid of its bosses, with the team's heroic and mythic kills
// when the team has progression set up. Older seasons fold away below.
export const PrepLanding: FC = () => {
  const { team } = useTeam();
  const { data: expData } = useCurrentExpansion();
  const { data: progression } = useTeamProgression(team?.team_id ?? -1);

  const { current, previous } = useMemo(() => {
    const seasons = (expData ?? []).flatMap((exp) => exp?.seasons ?? []);
    const raidsOf = (pick: (isCurrent: boolean) => boolean) =>
      byOrder(
        seasons
          .filter((s) => pick(!!s?.is_current))
          .flatMap((s) => s?.raids ?? []),
      );
    return { current: raidsOf((c) => c), previous: raidsOf((c) => !c) };
  }, [expData]);

  const killsByBoss = useMemo(() => {
    const map = new Map<number, ProgressionBoss>();
    if (progression?.status !== "ok") return map;
    for (const raid of progression.raids ?? []) {
      for (const b of raid.bosses ?? []) map.set(b.id, b);
    }
    return map;
  }, [progression]);

  return (
    <div className="w-full max-w-7xl mx-auto flex flex-col gap-8 lg:gap-10 pb-10">
      <header className="pt-2 lg:pt-4">
        <p className="text-[11px] font-semibold uppercase tracking-widest text-cyan-600 dark:text-cyan-400 font-montserrat">
          Prep
        </p>
        <h1 className="font-montserrat text-2xl lg:text-3xl font-bold text-black dark:text-white">
          Pick a boss
        </h1>
      </header>

      {current.map((raid) => (
        <RaidBlock key={raid.id} raid={raid} killsByBoss={killsByBoss} />
      ))}

      {previous.length > 0 && <PreviousRaids raids={previous} />}
    </div>
  );
};

const RaidBlock: FC<{
  raid: Raid;
  killsByBoss: Map<number, ProgressionBoss>;
}> = ({ raid, killsByBoss }) => {
  const bosses = byOrder(raid.bosses ?? []);
  const scene = raid.scene_img_url || raid.splash_img_url;
  const killed = (d: ProgressionDifficulty) =>
    bosses.filter((b) => killsByBoss.get(b.id)?.kills?.[d]).length;
  const hasProgress = bosses.some((b) => killsByBoss.has(b.id));

  return (
    <section className="flex flex-col gap-3 lg:gap-4">
      <div className="relative h-20 lg:h-24 overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
        {scene && (
          <div
            className="absolute inset-0 bg-cover"
            style={{
              backgroundImage: `url(${scene})`,
              backgroundPosition: "center 55%",
            }}
          />
        )}
        <div className="absolute inset-0 bg-linear-to-r from-slate-950 from-10% via-slate-950/70 via-45% to-slate-950/10" />
        <div className="relative h-full flex items-center gap-4 px-4 lg:px-6">
          <h2 className="flex-1 min-w-0 truncate font-montserrat text-xl lg:text-2xl font-bold text-white drop-shadow">
            {raid.name}
          </h2>
          {hasProgress && (
            <div className="flex items-center gap-1.5 shrink-0">
              {TILE_DIFFS.map((d) => (
                <span
                  key={d}
                  title={`${DIFF_LABEL[d]}: ${killed(d)} of ${bosses.length} killed`}
                  className={`px-2 py-1 rounded-md border text-xs font-bold font-montserrat tabular-nums ${DIFF_ON_DARK[d]}`}
                >
                  {killed(d)}/{bosses.length} {DIFF_SHORT[d]}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
        {bosses.map((boss, i) => (
          <li key={boss.id}>
            <BossTile
              boss={boss}
              number={i + 1}
              scene={scene}
              kills={killsByBoss.get(boss.id)?.kills}
            />
          </li>
        ))}
      </ul>
    </section>
  );
};

// One boss: its model standing in the raid's scenery when it has one (the
// same look as the Prep sidebar), otherwise its splash art.
const BossTile: FC<{
  boss: Boss;
  number: number;
  scene?: string;
  kills?: ProgressionBoss["kills"];
}> = ({ boss, number, scene, kills }) => {
  const art = boss.model_img_url ? scene : boss.splash_img_url;
  return (
    <Link
      to={`/prep/${boss.id}`}
      className="group relative block h-40 lg:h-44 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 focus-visible:outline-2 focus-visible:outline-cyan-400 hover:border-slate-600 transition-colors"
    >
      {art && (
        <div
          className="absolute inset-0 bg-cover transition-transform duration-500 ease-out group-hover:scale-105"
          style={{
            backgroundImage: `url(${art})`,
            backgroundPosition: boss.model_img_url
              ? "center 65%"
              : "center 30%",
          }}
        />
      )}
      {boss.model_img_url && (
        <img
          src={boss.model_img_url}
          alt=""
          loading="lazy"
          className="absolute bottom-10 inset-x-0 mx-auto h-[78%] max-w-[90%] object-contain object-bottom drop-shadow-[0_6px_12px_rgba(0,0,0,0.6)] transition-transform duration-300 ease-out group-hover:-translate-y-1"
        />
      )}
      {/* Keeps the name readable at the bottom of the tile. */}
      <div className="absolute inset-0 bg-linear-to-t from-slate-950 via-slate-950/40 via-35% to-transparent" />

      {kills && (
        <div className="absolute top-2 right-2 flex gap-1">
          {TILE_DIFFS.map((d) =>
            kills[d] ? (
              <span
                key={d}
                title={`${DIFF_LABEL[d]} killed ${formatFullDate(kills[d]!)}`}
                className={`w-6 h-6 inline-flex items-center justify-center rounded-md border text-[11px] font-bold ${DIFF_ON_DARK[d]}`}
              >
                {DIFF_SHORT[d]}
              </span>
            ) : null,
          )}
        </div>
      )}

      <div className="absolute inset-x-0 bottom-0 px-3 py-2.5">
        <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400 font-montserrat tabular-nums">
          Boss {number}
        </p>
        <p className="font-montserrat text-sm lg:text-base font-bold text-white truncate leading-tight">
          {boss.short_name || boss.name}
        </p>
      </div>
    </Link>
  );
};

// Earlier seasons' raids, folded away: teams still revisit them, but
// rarely. A compact list of boss links per raid.
const PreviousRaids: FC<{ raids: Raid[] }> = ({ raids }) => {
  const [open, setOpen] = useState(false);
  return (
    <section className="flex flex-col gap-3">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="self-start flex items-center gap-1.5 text-sm font-semibold font-montserrat text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
      >
        <ChevronDown
          className={`w-4 h-4 transition-transform ${open ? "" : "-rotate-90"}`}
        />
        Previous raids
      </button>

      {open && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {raids.map((raid) => (
            <div
              key={raid.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-950/60 p-3"
            >
              <h3 className="px-1 pb-2 text-[10px] font-semibold uppercase tracking-widest text-slate-500 dark:text-slate-400 font-montserrat">
                {raid.name}
              </h3>
              <ul className="flex flex-col gap-0.5">
                {byOrder(raid.bosses ?? []).map((boss) => (
                  <li key={boss.id}>
                    <Link
                      to={`/prep/${boss.id}`}
                      className="flex items-center gap-2 px-1.5 py-1 rounded-lg text-sm font-montserrat text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 hover:text-slate-950 dark:hover:text-white transition-colors"
                    >
                      {boss.icon_img_url && (
                        <img
                          src={boss.icon_img_url}
                          alt=""
                          loading="lazy"
                          className="w-6 h-6 rounded object-cover shrink-0"
                        />
                      )}
                      <span className="truncate">{boss.name}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
