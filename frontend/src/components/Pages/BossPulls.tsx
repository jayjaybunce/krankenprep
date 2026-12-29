import { useMemo, type FC, type ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Check, ChevronRight, ExternalLink, RefreshCw } from "lucide-react";
import { useDocumentTitle, useTeam } from "../../hooks";
import {
  useTeamBossPulls,
  type BossNight,
  type BossPull,
  type BossPulls as BossPullsData,
} from "../../api/queryHooks";
import Alert from "../Alert";
import {
  DIFF_FILL,
  DIFF_LABEL,
  DIFF_TEXT,
  PULL_DIFFICULTIES,
  formatDuration,
  phaseLabel,
  timeAgo,
  type PullDifficulty,
} from "../Progression/progressionUi";

const formatNight = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

const formatShortNight = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

const formatClock = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

const formatPullLength = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${(seconds % 60).toString().padStart(2, "0")}`;

const pullResult = (p: BossPull) => {
  if (p.kill) return "Kill";
  const phase = phaseLabel(p.phase, p.is_intermission);
  return `${p.percent.toFixed(1)}%${phase ? ` · ${phase}` : ""}`;
};

export const BossPulls: FC = () => {
  const { bossId } = useParams();
  const [params, setParams] = useSearchParams();
  const difficulty: PullDifficulty = params.get("difficulty") === "heroic" ? "heroic" : "mythic";
  const { team } = useTeam();
  const { data, isLoading, isError, error } = useTeamBossPulls(
    team?.team_id ?? -1,
    Number(bossId) || -1,
    difficulty,
  );
  useDocumentTitle(data ? `${data.boss.name} pulls` : "Pulls");

  const setDifficulty = (d: PullDifficulty) =>
    setParams((p) => {
      p.set("difficulty", d);
      return p;
    }, { replace: true });

  let body: ReactNode;
  if (!team) {
    body = <p className="text-sm text-slate-500 font-montserrat">Join a team to see pulls.</p>;
  } else if (isLoading) {
    body = (
      <>
        <div className="h-24 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
        <div className="h-72 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
      </>
    );
  } else if (isError || !data) {
    body = (
      <Alert type="danger" title={error?.message === "not_found" ? "Boss not found" : "Couldn't load pulls"}>
        {error?.message === "not_found"
          ? "That boss doesn't exist."
          : "Something went wrong loading pulls. Try again in a moment."}
      </Alert>
    );
  } else {
    body = <BossPullsBody data={data} difficulty={difficulty} onDifficulty={setDifficulty} />;
  }

  return (
    <div className="w-full max-w-6xl mx-auto px-3 py-4 lg:px-8 lg:py-6 flex flex-col gap-5">
      <Link
        to="/progress"
        className="self-start inline-flex items-center gap-1.5 text-sm font-montserrat text-slate-500 dark:text-slate-400 hover:text-black dark:hover:text-white"
      >
        <ArrowLeft className="w-4 h-4" />
        Progress
      </Link>
      {body}
    </div>
  );
};

const BossPullsBody: FC<{
  data: BossPullsData;
  difficulty: PullDifficulty;
  onDifficulty: (d: PullDifficulty) => void;
}> = ({ data, difficulty, onDifficulty }) => {
  const { summary, nights } = data;
  const killed = summary.pulls_to_kill != null;

  return (
    <>
      <header className="flex flex-wrap items-center gap-3">
        <img src={data.boss.icon_img_url} alt="" className="w-14 h-14 rounded-lg object-cover" />
        <div className="flex-1 min-w-48">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-500 dark:text-slate-400 font-montserrat">
            {data.boss.raid_name}
          </p>
          <h1 className="font-montserrat text-2xl lg:text-3xl font-bold text-black dark:text-white">
            {data.boss.name}
          </h1>
          <SyncNote sync={data.pull_sync} />
        </div>
        <div
          role="radiogroup"
          aria-label="Difficulty"
          className="flex rounded-lg border border-slate-300 dark:border-slate-700 p-0.5"
        >
          {PULL_DIFFICULTIES.map((d) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={difficulty === d}
              onClick={() => onDifficulty(d)}
              className={`px-3 h-8 rounded-md text-sm font-semibold font-montserrat transition-colors ${
                difficulty === d
                  ? `bg-slate-200 dark:bg-slate-700 ${DIFF_TEXT[d]}`
                  : "text-slate-500 dark:text-slate-400 hover:text-black dark:hover:text-white"
              }`}
            >
              {DIFF_LABEL[d]}
            </button>
          ))}
        </div>
      </header>

      {summary.pulls === 0 ? (
        <div className="py-16 px-6 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-800 text-center">
          <p className="font-montserrat text-sm text-slate-600 dark:text-slate-400">
            No {DIFF_LABEL[difficulty]} pulls on this boss in your Warcraft Logs reports yet.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Stat label="Pulls" value={summary.pulls.toLocaleString()} />
            {killed ? (
              <Stat
                label="First kill"
                value={
                  <span className={`inline-flex items-center gap-1.5 ${DIFF_TEXT[difficulty]}`}>
                    <Check className="w-5 h-5" />
                    Pull {summary.pulls_to_kill}
                  </span>
                }
              />
            ) : (
              <Stat
                label="Best pull"
                value={
                  summary.best_percent != null ? (
                    <>
                      {summary.best_percent.toFixed(1)}%
                      {phaseLabel(summary.best_phase, summary.best_is_intermission) && (
                        <span
                          className="ml-2 text-base font-semibold text-slate-500 dark:text-slate-400"
                          title={summary.best_phase_name || undefined}
                        >
                          {phaseLabel(summary.best_phase, summary.best_is_intermission)}
                        </span>
                      )}
                    </>
                  ) : (
                    "—"
                  )
                }
              />
            )}
            <Stat
              label={killed ? "Time to kill" : "Time spent"}
              value={formatDuration(summary.time_spent_seconds)}
            />
            <Stat label="Nights" value={nights.length.toLocaleString()} />
          </div>

          <PullChart nights={nights} difficulty={difficulty} />
          <PullList nights={nights} />
        </>
      )}
    </>
  );
};

const SyncNote: FC<{ sync: BossPullsData["pull_sync"] }> = ({ sync }) => {
  if (sync.status === "syncing") {
    return (
      <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-montserrat">
        <RefreshCw className="w-3 h-3 animate-spin" />
        Syncing pulls from Warcraft Logs…
      </p>
    );
  }
  if (!sync.last_synced_at) return null;
  return (
    <p className="text-xs text-slate-500 dark:text-slate-400 font-montserrat">
      Pulls synced {timeAgo(sync.last_synced_at)}
    </p>
  );
};

const Stat: FC<{ label: string; value: ReactNode }> = ({ label, value }) => (
  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-3">
    <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-500 dark:text-slate-400 font-montserrat">
      {label}
    </p>
    <p className="mt-1 font-montserrat text-2xl font-bold tabular-nums text-black dark:text-white">
      {value}
    </p>
  </div>
);

const GRID = [100, 75, 50, 25, 0];

// One bar per pull, height = boss % remaining when it ended (shorter is
// better), grouped into nights. Kills are an icon at the baseline. Each bar
// links to its fight on Warcraft Logs.
const PullChart: FC<{ nights: BossNight[]; difficulty: PullDifficulty }> = ({
  nights,
  difficulty,
}) => {
  const total = nights.reduce((n, night) => n + night.pulls.length, 0);
  // Label only the overall best wipe, so the chart isn't covered in numbers.
  const bestNumber = useMemo(() => {
    let best: BossPull | null = null;
    for (const night of nights)
      for (const p of night.pulls)
        if (!p.kill && (best == null || p.percent < best.percent)) best = p;
    return best?.number ?? null;
  }, [nights]);

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-4">
      <div className="flex items-baseline gap-2 mb-3">
        <h2 className="flex-1 text-[11px] font-semibold uppercase tracking-widest text-slate-500 dark:text-slate-400 font-montserrat">
          Boss health remaining by pull
        </h2>
        <span className="text-[11px] text-slate-400 dark:text-slate-500 font-montserrat">
          Lower is better · click a bar to open the log
        </span>
      </div>

      <div className="flex">
        {/* Y axis */}
        <div className="relative h-56 w-9 shrink-0 text-[10px] text-slate-400 dark:text-slate-500 font-montserrat tabular-nums">
          {GRID.map((g) => (
            <span key={g} className="absolute right-2 -translate-y-1/2" style={{ top: `${100 - g}%` }}>
              {g}%
            </span>
          ))}
        </div>

        <div className="flex-1 min-w-0 overflow-x-auto pb-1">
          <div className="relative" style={{ minWidth: total * 6 + nights.length * 12 }}>
            {/* Gridlines */}
            <div className="absolute inset-x-0 top-0 h-56 pointer-events-none">
              {GRID.map((g) => (
                <div
                  key={g}
                  className={`absolute inset-x-0 border-t ${
                    g === 0
                      ? "border-slate-300 dark:border-slate-700"
                      : "border-slate-100 dark:border-slate-800/70"
                  }`}
                  style={{ top: `${100 - g}%` }}
                />
              ))}
            </div>

            <div className="relative flex gap-3">
              {nights.map((night) => (
                <div
                  key={night.start_at}
                  className="flex flex-col min-w-0"
                  style={{ flexGrow: night.pulls.length, flexBasis: 0 }}
                >
                  <div className="h-56 flex items-end gap-0.5">
                    {night.pulls.map((p) => (
                      <PullBar
                        key={p.number}
                        pull={p}
                        difficulty={difficulty}
                        isBest={p.number === bestNumber}
                        tooltipSide={p.number / total > 0.6 ? "right" : "left"}
                      />
                    ))}
                  </div>
                  <span
                    className="mt-1.5 truncate text-[10px] text-slate-500 dark:text-slate-400 font-montserrat"
                    title={`${formatNight(night.start_at)}: ${night.pulls.length} pulls`}
                  >
                    {formatShortNight(night.start_at)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

const PullBar: FC<{
  pull: BossPull;
  difficulty: PullDifficulty;
  isBest: boolean;
  tooltipSide: "left" | "right";
}> = ({ pull, difficulty, isBest, tooltipSide }) => (
  <a
    href={pull.wcl_url}
    target="_blank"
    rel="noopener noreferrer"
    aria-label={`Pull ${pull.number}: ${pullResult(pull)}. Open in Warcraft Logs`}
    // The link spans the full chart height so thin bars are easy to hit.
    className="group relative flex-1 min-w-1 max-w-4 h-full flex flex-col justify-end focus:outline-none"
  >
    {pull.kill ? (
      <span className="flex justify-center pb-0.5">
        <span className="w-4 h-4 shrink-0 rounded-full bg-emerald-600 text-white flex items-center justify-center ring-2 ring-white dark:ring-slate-950">
          <Check className="w-3 h-3" strokeWidth={3} />
        </span>
      </span>
    ) : (
      <span
        className={`relative block w-full rounded-t ${DIFF_FILL[difficulty]} opacity-85 group-hover:opacity-100 group-focus-visible:opacity-100`}
        style={{ height: `${Math.max(pull.percent, 0.5)}%` }}
      >
        {isBest && (
          <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 whitespace-nowrap text-[10px] font-semibold text-slate-700 dark:text-slate-200 font-montserrat">
            {pull.percent.toFixed(1)}%
          </span>
        )}
      </span>
    )}
    <span className="absolute inset-x-0 top-0 bottom-0 group-hover:bg-slate-400/10 group-focus-visible:bg-slate-400/15 rounded pointer-events-none" />

    {/* Tooltip */}
    <span
      className={`hidden group-hover:block group-focus-visible:block absolute top-2 z-10 w-44 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg px-3 py-2 text-left font-montserrat pointer-events-none ${
        tooltipSide === "left" ? "left-full ml-1" : "right-full mr-1"
      }`}
    >
      <span className="block text-[11px] text-slate-500 dark:text-slate-400">
        Pull {pull.number} · {formatClock(pull.start_at)}
      </span>
      <span className="block text-sm font-bold text-slate-900 dark:text-white">
        {pull.kill ? "Kill" : `${pull.percent.toFixed(1)}%`}
      </span>
      {!pull.kill && pull.phase_name && (
        <span className="block text-xs text-slate-600 dark:text-slate-300 truncate">
          {pull.phase_name}
        </span>
      )}
      <span className="block text-[11px] text-slate-500 dark:text-slate-400">
        {formatPullLength(pull.duration_seconds)}
        {pull.item_level > 0 && ` · ilvl ${pull.item_level.toFixed(1)}`}
      </span>
    </span>
  </a>
);

// The same pulls as a table, newest night first (doubles as the chart's
// accessible text view).
const PullList: FC<{ nights: BossNight[] }> = ({ nights }) => {
  const newestFirst = [...nights].reverse();
  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 overflow-hidden">
      <h2 className="px-4 pt-4 pb-2 text-[11px] font-semibold uppercase tracking-widest text-slate-500 dark:text-slate-400 font-montserrat">
        Pulls by night
      </h2>
      {newestFirst.map((night, i) => (
        <details
          key={night.start_at}
          open={i === 0}
          className="group border-t border-slate-100 dark:border-slate-800/70"
        >
          <summary className="flex items-center gap-3 px-4 py-2.5 cursor-pointer list-none hover:bg-slate-50 dark:hover:bg-slate-900/60 font-montserrat">
            <ChevronRight className="w-4 h-4 text-slate-400 transition-transform group-open:rotate-90" />
            <span className="flex-1 text-sm font-semibold text-slate-900 dark:text-white">
              {formatNight(night.start_at)}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {night.pulls.length} {night.pulls.length === 1 ? "pull" : "pulls"}
              {night.kills > 0
                ? ` · ${night.kills} ${night.kills === 1 ? "kill" : "kills"}`
                : night.best_percent != null
                  ? ` · best ${night.best_percent.toFixed(1)}%`
                  : ""}
            </span>
          </summary>
          <table className="w-full text-sm font-montserrat">
            <thead>
              <tr className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="text-left font-semibold pl-11 pr-2 py-1.5">Pull</th>
                <th className="text-left font-semibold px-2 py-1.5">Start</th>
                <th className="text-left font-semibold px-2 py-1.5">Result</th>
                <th className="text-right font-semibold px-2 py-1.5">Length</th>
                <th className="text-right font-semibold px-2 py-1.5 hidden sm:table-cell">ilvl</th>
                <th className="px-4 py-1.5"><span className="sr-only">Log</span></th>
              </tr>
            </thead>
            <tbody>
              {night.pulls.map((p) => (
                <tr key={p.number} className="border-t border-slate-100 dark:border-slate-800/50">
                  <td className="pl-11 pr-2 py-1.5 tabular-nums text-slate-500 dark:text-slate-400">
                    #{p.number}
                  </td>
                  <td className="px-2 py-1.5 tabular-nums text-slate-600 dark:text-slate-300">
                    {formatClock(p.start_at)}
                  </td>
                  <td className="px-2 py-1.5">
                    {p.kill ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                        <Check className="w-4 h-4" /> Kill
                      </span>
                    ) : (
                      <span className="tabular-nums text-slate-900 dark:text-white" title={p.phase_name || undefined}>
                        {pullResult(p)}
                      </span>
                    )}
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-slate-600 dark:text-slate-300">
                    {formatPullLength(p.duration_seconds)}
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-slate-500 dark:text-slate-400 hidden sm:table-cell">
                    {p.item_level > 0 ? p.item_level.toFixed(1) : "—"}
                  </td>
                  <td className="px-4 py-1.5 text-right">
                    <a
                      href={p.wcl_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-cyan-600 dark:text-cyan-400 hover:underline"
                    >
                      Log <ExternalLink className="w-3 h-3" />
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      ))}
    </section>
  );
};

export default BossPulls;
