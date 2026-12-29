import { Fragment, useState, type FC, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { ChevronRight, ExternalLink, RefreshCw, ScanSearch, Skull, UserRound } from "lucide-react";
import { useDocumentTitle, useTeam } from "../../hooks";
import {
  useTeamReviewNight,
  useTeamReviewNights,
  type NightSummary,
  type ReviewBoss,
  type ReviewDeath,
  type ReviewPull,
} from "../../api/queryHooks";
import Alert from "../Alert";
import {
  DIFF_LABEL,
  DIFF_TEXT,
  formatClockSeconds,
  formatDuration,
  wclAbilityIcon,
  wclSpecIcon,
} from "../Progression/progressionUi";

const formatNightDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

const formatClock = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

const label = "text-[11px] font-semibold uppercase tracking-widest text-slate-500 dark:text-slate-400 font-montserrat";
const card = "rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950";

export const Reviews: FC = () => {
  useDocumentTitle("Reviews");
  const { nightId } = useParams();
  const navigate = useNavigate();
  const { team } = useTeam();
  const teamId = team?.team_id ?? -1;
  const nights = useTeamReviewNights(teamId);

  if (!team) {
    return (
      <Shell>
        <Empty title="No team selected">Join or create a team to review raid nights.</Empty>
      </Shell>
    );
  }
  if (nights.isLoading) {
    return (
      <Shell>
        <div className="h-16 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
        <div className="h-96 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
      </Shell>
    );
  }
  if (nights.isError || !nights.data) {
    return (
      <Shell>
        <Alert type="danger" title="Couldn't load raid nights">
          Something went wrong. Try again in a moment.
        </Alert>
      </Shell>
    );
  }

  const list = nights.data.nights;
  if (list.length === 0) {
    return (
      <Shell>
        <Empty title="No raid nights yet">
          Reviews are built from your guild's Warcraft Logs reports. Open the{" "}
          <Link to="/progress" className="text-cyan-600 dark:text-cyan-400 underline">
            Progress
          </Link>{" "}
          page to sync them; Heroic and Mythic nights show up here once they have.
        </Empty>
      </Shell>
    );
  }

  const selectedId = Number(nightId);
  if (!nightId || !list.some((n) => n.id === selectedId)) {
    return <Navigate to={`/reviews/${list[0].id}`} replace />;
  }

  return (
    <Shell>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-48">
          <p className={label}>Raid night review</p>
          <h1 className="font-montserrat text-2xl lg:text-3xl font-bold text-black dark:text-white">
            What happened, pull by pull
          </h1>
        </div>
        {/* Small screens: pick the night from a list */}
        <select
          aria-label="Raid night"
          value={selectedId}
          onChange={(e) => navigate(`/reviews/${e.target.value}`)}
          className="lg:hidden h-10 px-3 rounded-lg border text-sm bg-white border-slate-300 text-slate-900 dark:bg-slate-950 dark:border-slate-700 dark:text-white"
        >
          {list.map((n) => (
            <option key={n.id} value={n.id}>
              {formatNightDate(n.start_at)} · {n.pulls} pulls
            </option>
          ))}
        </select>
      </div>

      <div className="flex gap-5 items-start">
        <NightList nights={list} selectedId={selectedId} />
        <div className="flex-1 min-w-0">
          <NightView teamId={teamId} nightId={selectedId} summary={list.find((n) => n.id === selectedId)!} />
        </div>
      </div>
    </Shell>
  );
};

const Shell: FC<{ children: ReactNode }> = ({ children }) => (
  <div className="w-full max-w-7xl mx-auto px-3 py-4 lg:px-8 lg:py-6 flex flex-col gap-5">{children}</div>
);

const Empty: FC<{ title: string; children: ReactNode }> = ({ title, children }) => (
  <div className="flex flex-col items-center text-center gap-3 py-16 px-6 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-800">
    <ScanSearch className="w-10 h-10 text-cyan-500" />
    <h2 className="font-montserrat text-xl font-bold text-black dark:text-white">{title}</h2>
    <p className="font-montserrat text-sm text-slate-600 dark:text-slate-400 max-w-md">{children}</p>
  </div>
);

const NightList: FC<{ nights: NightSummary[]; selectedId: number }> = ({ nights, selectedId }) => (
  <nav aria-label="Raid nights" className="hidden lg:flex flex-col gap-1 w-64 shrink-0 sticky top-4">
    {nights.map((n) => {
      const active = n.id === selectedId;
      return (
        <Link
          key={n.id}
          to={`/reviews/${n.id}`}
          aria-current={active ? "page" : undefined}
          className={`rounded-lg px-3 py-2 border transition-colors font-montserrat ${
            active
              ? "border-cyan-500/50 bg-cyan-50 dark:bg-cyan-950/40"
              : "border-transparent hover:bg-slate-100 dark:hover:bg-slate-900"
          }`}
        >
          <span className="block text-sm font-semibold text-slate-900 dark:text-white">
            {formatNightDate(n.start_at)}
          </span>
          <span className="block text-xs text-slate-500 dark:text-slate-400">
            {n.pulls} pulls{n.kills > 0 && ` · ${n.kills} ${n.kills === 1 ? "kill" : "kills"}`}
          </span>
          <span className="block text-xs text-slate-500 dark:text-slate-400 truncate">
            {n.bosses.map((b) => b.name).join(", ")}
          </span>
        </Link>
      );
    })}
  </nav>
);

const NightView: FC<{ teamId: number; nightId: number; summary: NightSummary }> = ({
  teamId,
  nightId,
  summary,
}) => {
  const { data, isLoading, isError } = useTeamReviewNight(teamId, nightId);

  const header = (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 mb-4">
      <h2 className="font-montserrat text-xl font-bold text-black dark:text-white">
        {formatNightDate(summary.start_at)}
      </h2>
      <Link
        to={`/reviews/${nightId}/player`}
        className="sm:order-last sm:ml-auto inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-cyan-500/50 text-sm font-semibold font-montserrat text-cyan-700 dark:text-cyan-300 hover:bg-cyan-50 dark:hover:bg-cyan-950/40"
      >
        <UserRound className="w-4 h-4" />
        My night
      </Link>
      <span className="text-sm text-slate-500 dark:text-slate-400 font-montserrat tabular-nums">
        {formatClock(summary.start_at)} – {formatClock(summary.end_at)} · {summary.pulls} pulls ·{" "}
        {formatDuration(summary.combat_seconds)} in combat
        {summary.kills > 0 && ` · ${summary.kills} ${summary.kills === 1 ? "kill" : "kills"}`}
      </span>
    </div>
  );

  if (isLoading) {
    return (
      <>
        {header}
        <p className="flex items-center gap-2 mb-3 text-sm text-slate-500 dark:text-slate-400 font-montserrat">
          <RefreshCw className="w-4 h-4 animate-spin" />
          Loading deaths from Warcraft Logs. The first look at a night takes a few seconds.
        </p>
        <div className="h-96 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
      </>
    );
  }
  if (isError || !data) {
    return (
      <>
        {header}
        <Alert type="danger" title="Couldn't load this night">
          Something went wrong. Try again in a moment.
        </Alert>
      </>
    );
  }

  return (
    <>
      {header}
      <div className="flex flex-col gap-5">
        {data.warnings.map((w) => (
          <Alert key={w} type="warning" title="Some data is missing">
            {w}
          </Alert>
        ))}
        {data.bosses.map((b) => (
          <BossReview key={`${b.boss_id}-${b.difficulty}`} boss={b} nightId={nightId} />
        ))}
      </div>
    </>
  );
};

const BossReview: FC<{ boss: ReviewBoss; nightId: number }> = ({ boss, nightId }) => {
  const wipes = boss.pulls.length - boss.kills;
  const firstPull = boss.pulls[0]?.number;
  const lastPull = boss.pulls[boss.pulls.length - 1]?.number;

  return (
    <section className={`${card} overflow-hidden`}>
      <header className="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
        <img src={boss.icon_img_url} alt="" className="w-10 h-10 rounded-md object-cover" />
        <div className="flex-1 min-w-40">
          <h3 className="font-montserrat text-lg font-bold text-black dark:text-white leading-tight">
            {boss.name}{" "}
            <span className={`text-sm font-semibold ${DIFF_TEXT[boss.difficulty]}`}>
              {DIFF_LABEL[boss.difficulty]}
            </span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-montserrat tabular-nums">
            Pulls {firstPull === lastPull ? `#${firstPull}` : `#${firstPull}–${lastPull}`} ·{" "}
            {boss.pulls.length} tonight
            {boss.kills > 0
              ? ` · ${boss.kills === 1 ? "Killed" : `${boss.kills} kills`}`
              : boss.best_percent != null && ` · best ${boss.best_percent.toFixed(1)}%`}
          </p>
        </div>
        <Link
          to={`/progress/boss/${boss.boss_id}?difficulty=${boss.difficulty}`}
          className="text-xs font-semibold font-montserrat text-cyan-600 dark:text-cyan-400 hover:underline"
        >
          All pulls on this boss
        </Link>
      </header>

      <div className="grid md:grid-cols-3 gap-px bg-slate-200 dark:bg-slate-800">
        <Insight title="First deaths by cause">
          <RankedBars
            rows={boss.first_death_abilities.map((a) => ({
              key: String(a.ability_id),
              icon: wclAbilityIcon(a.icon),
              name: a.name,
              value: a.count,
            }))}
          />
        </Insight>
        <Insight title="Deaths by player" aside="first / total">
          <RankedBars
            rows={boss.players.map((p) => ({
              key: p.player,
              icon: wclSpecIcon(p.spec),
              name: p.player,
              to: `/reviews/${nightId}/player/${encodeURIComponent(p.player)}`,
              value: p.first_deaths,
              suffix: ` / ${p.deaths}`,
            }))}
          />
        </Insight>
        <Insight title="Wipes ended in" aside={wipes > 0 ? `${wipes} wipes` : undefined}>
          <RankedBars
            rows={boss.wipe_phases.map((p) => ({
              key: p.label,
              name: p.name ? `${p.label} · ${p.name}` : p.label,
              value: p.count,
            }))}
          />
        </Insight>
      </div>

      <PullTable pulls={boss.pulls} />
    </section>
  );
};

const Insight: FC<{ title: string; aside?: string; children: ReactNode }> = ({
  title,
  aside,
  children,
}) => (
  <div className="bg-white dark:bg-slate-950 p-4">
    <div className="flex items-baseline gap-2 mb-2">
      <h4 className={`flex-1 ${label}`}>{title}</h4>
      {aside && <span className="text-[11px] text-slate-400 dark:text-slate-500 font-montserrat">{aside}</span>}
    </div>
    {children}
  </div>
);

type BarRow = { key: string; icon?: string; name: string; to?: string; value: number; suffix?: string };

// Short ranked list with a magnitude bar per row; top 5 unless expanded.
// Rows arrive already ranked from the server.
const RankedBars: FC<{ rows: BarRow[] }> = ({ rows }) => {
  const [showAll, setShowAll] = useState(false);
  if (rows.length === 0) {
    return <p className="text-sm text-slate-400 dark:text-slate-500 font-montserrat">Nothing here</p>;
  }
  const sorted = rows;
  const max = Math.max(...sorted.map((r) => r.value), 1);
  const visible = showAll ? sorted : sorted.slice(0, 5);
  return (
    <ul className="flex flex-col gap-1.5">
      {visible.map((r) => (
        <li key={r.key} className="flex items-center gap-2 text-sm font-montserrat">
          {r.icon !== undefined &&
            (r.icon ? (
              <img src={r.icon} alt="" className="w-5 h-5 rounded shrink-0" loading="lazy" />
            ) : (
              <span className="w-5 h-5 rounded bg-slate-200 dark:bg-slate-800 shrink-0" />
            ))}
          <div className="flex-1 min-w-0">
            {r.to ? (
              <Link to={r.to} className="block truncate text-slate-800 dark:text-slate-200 hover:underline">
                {r.name}
              </Link>
            ) : (
              <span className="block truncate text-slate-800 dark:text-slate-200">{r.name}</span>
            )}
            <span className="block h-1 mt-0.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <span
                className="block h-full rounded-full bg-cyan-600 dark:bg-cyan-500"
                style={{ width: `${(r.value / max) * 100}%` }}
              />
            </span>
          </div>
          <span className="tabular-nums text-slate-900 dark:text-white font-semibold">
            {r.value}
            {r.suffix && <span className="font-normal text-slate-500 dark:text-slate-400">{r.suffix}</span>}
          </span>
        </li>
      ))}
      {sorted.length > 5 && (
        <li>
          <button
            type="button"
            onClick={() => setShowAll((s) => !s)}
            className="text-xs font-semibold font-montserrat text-cyan-600 dark:text-cyan-400 hover:underline"
          >
            {showAll ? "Show fewer" : `Show all ${sorted.length}`}
          </button>
        </li>
      )}
    </ul>
  );
};

const pullResult = (p: ReviewPull) => {
  if (p.kill) return "Kill";
  const phase = p.phase_label;
  return `${p.percent.toFixed(1)}%${phase ? ` · ${phase}` : ""}`;
};

const PullTable: FC<{ pulls: ReviewPull[] }> = ({ pulls }) => {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm font-montserrat">
        <thead>
          <tr className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 border-t border-slate-200 dark:border-slate-800">
            <th className="w-8" />
            <th className="text-left font-semibold px-2 py-2">Pull</th>
            <th className="text-left font-semibold px-2 py-2 hidden sm:table-cell">Start</th>
            <th className="text-left font-semibold px-2 py-2">Result</th>
            <th className="text-right font-semibold px-2 py-2 hidden sm:table-cell">Length</th>
            <th className="text-left font-semibold px-2 py-2">First death</th>
            <th className="text-right font-semibold px-2 py-2">Deaths</th>
            <th className="px-3 py-2">
              <span className="sr-only">Log</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {pulls.map((p) => {
            const isOpen = open === p.number;
            const first = p.deaths.filter((d) => d.first);
            return (
              <Fragment key={p.number}>
                <tr
                  onClick={() => setOpen(isOpen ? null : p.number)}
                  className="border-t border-slate-100 dark:border-slate-800/70 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-900/60"
                >
                  <td className="pl-3 py-2">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-label={`${isOpen ? "Hide" : "Show"} deaths for pull ${p.number}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpen(isOpen ? null : p.number);
                      }}
                      className="flex text-slate-400"
                    >
                      <ChevronRight className={`w-4 h-4 transition-transform ${isOpen ? "rotate-90" : ""}`} />
                    </button>
                  </td>
                  <td className="px-2 py-2 tabular-nums text-slate-500 dark:text-slate-400">#{p.number}</td>
                  <td className="px-2 py-2 tabular-nums text-slate-600 dark:text-slate-300 hidden sm:table-cell">
                    {formatClock(p.start_at)}
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap">
                    <span
                      title={p.phase_name || undefined}
                      className={`tabular-nums ${
                        p.kill ? "font-semibold text-emerald-600 dark:text-emerald-400" : "text-slate-900 dark:text-white"
                      }`}
                    >
                      {pullResult(p)}
                    </span>
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums text-slate-600 dark:text-slate-300 hidden sm:table-cell">
                    {formatClockSeconds(p.duration_seconds)}
                  </td>
                  <td className="px-2 py-2 min-w-48">
                    {!p.deaths_loaded ? (
                      <span className="text-xs text-slate-400">Not loaded</span>
                    ) : first.length === 0 ? (
                      <span className="text-xs text-slate-400">No deaths</span>
                    ) : (
                      <FirstDeath deaths={first} />
                    )}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums text-slate-600 dark:text-slate-300">
                    {p.deaths_loaded ? p.deaths.length : "—"}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <a
                      href={p.wcl_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 text-xs text-cyan-600 dark:text-cyan-400 hover:underline"
                    >
                      Log <ExternalLink className="w-3 h-3" />
                    </a>
                  </td>
                </tr>
                {isOpen && (
                  <tr className="bg-slate-50 dark:bg-slate-900/40">
                    <td />
                    <td colSpan={7} className="px-2 py-2">
                      <DeathList deaths={p.deaths} />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

const FirstDeath: FC<{ deaths: ReviewDeath[] }> = ({ deaths }) => {
  const d = deaths[0];
  return (
    <span className="flex items-center gap-1.5 min-w-0">
      <img src={wclSpecIcon(d.spec)} alt="" className="w-4 h-4 rounded-sm shrink-0" loading="lazy" />
      <span className="font-medium text-slate-900 dark:text-white truncate">{d.player}</span>
      {deaths.length > 1 && (
        <span
          className="text-xs text-slate-500 dark:text-slate-400"
          title={deaths.slice(1).map((x) => x.player).join(", ")}
        >
          +{deaths.length - 1}
        </span>
      )}
      <span className="text-slate-400">·</span>
      {d.ability_icon && (
        <img src={wclAbilityIcon(d.ability_icon)} alt="" className="w-4 h-4 rounded-sm shrink-0" loading="lazy" />
      )}
      <span className="text-slate-600 dark:text-slate-300 truncate">{d.ability_name}</span>
      <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
        {formatClockSeconds(d.at_seconds)}
      </span>
    </span>
  );
};

const DeathList: FC<{ deaths: ReviewDeath[] }> = ({ deaths }) => {
  if (deaths.length === 0) {
    return <p className="text-xs text-slate-500 dark:text-slate-400">Nobody died.</p>;
  }
  return (
    <ol className="grid sm:grid-cols-2 xl:grid-cols-3 gap-x-6 gap-y-1">
      {deaths.map((d, i) => (
        <li key={i} className="flex items-center gap-1.5 text-xs min-w-0">
          <span className="w-9 tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
            {formatClockSeconds(d.at_seconds)}
          </span>
          {d.first && <Skull className="w-3 h-3 text-red-500 shrink-0" aria-label="First death" />}
          <img src={wclSpecIcon(d.spec)} alt="" className="w-4 h-4 rounded-sm shrink-0" loading="lazy" />
          <span className="font-medium text-slate-900 dark:text-white truncate">{d.player}</span>
          <span className="text-slate-400">·</span>
          <span className="text-slate-600 dark:text-slate-300 truncate">{d.ability_name}</span>
        </li>
      ))}
    </ol>
  );
};

export default Reviews;
