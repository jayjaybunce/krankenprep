import { useState, type FC, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ExternalLink, RefreshCw, Skull } from "lucide-react";
import { useDocumentTitle, useTeam } from "../../hooks";
import {
  useNightPlayerReview,
  useNightPlayers,
  type NightPlayer,
  type PlayerReviewData,
  type PlayerRole,
} from "../../api/queryHooks";
import Alert from "../Alert";
import PlayerCooldowns from "./PlayerCooldowns";
import {
  DIFF_FILL,
  DIFF_LABEL,
  DIFF_TEXT,
  formatClockSeconds,
  formatDuration,
  wclAbilityIcon,
  wclSpecIcon,
} from "../Progression/progressionUi";

const label = "text-[11px] font-semibold uppercase tracking-widest text-slate-500 dark:text-slate-400 font-montserrat";
const card = "rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950";

const ROLE_LABEL: Record<PlayerRole, string> = { tank: "Tank", healer: "Healer", dps: "DPS" };
const ROLE_PLURAL: Record<PlayerRole, string> = { tank: "tanks", healer: "healers", dps: "DPS" };

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

// Warcraft Logs' parse colours, which WoW players read at a glance.
const parseColor = (pct: number) =>
  pct >= 100
    ? "text-amber-500"
    : pct >= 99
      ? "text-pink-500"
      : pct >= 95
        ? "text-orange-500"
        : pct >= 75
          ? "text-purple-600 dark:text-purple-400"
          : pct >= 50
            ? "text-blue-600 dark:text-blue-400"
            : pct >= 25
              ? "text-green-600 dark:text-green-400"
              : "text-slate-500";

export const PlayerReview: FC = () => {
  const { nightId, name } = useParams();
  const navigate = useNavigate();
  const { team } = useTeam();
  const teamId = team?.team_id ?? -1;
  const night = Number(nightId) || -1;
  const players = useNightPlayers(teamId, night);
  useDocumentTitle(name ? `${name} · Review` : "Player review");

  const back = (
    <Link
      to={`/reviews/${nightId}`}
      className="self-start inline-flex items-center gap-1.5 text-sm font-montserrat text-slate-500 dark:text-slate-400 hover:text-black dark:hover:text-white"
    >
      <ArrowLeft className="w-4 h-4" />
      Back to the night
    </Link>
  );

  if (!team) return <Shell>{back}</Shell>;
  if (players.isLoading) {
    return (
      <Shell>
        {back}
        <Loading />
      </Shell>
    );
  }
  if (players.isError || !players.data) {
    return (
      <Shell>
        {back}
        <Alert type="danger" title="Couldn't load this night">
          Something went wrong. Try again in a moment.
        </Alert>
      </Shell>
    );
  }

  const list = players.data.players;
  // No name: open the viewer's own character, or the first player.
  if (!name) {
    const target = players.data.me ?? list[0]?.name;
    if (target) return <Navigate to={`/reviews/${nightId}/player/${encodeURIComponent(target)}`} replace />;
    return (
      <Shell>
        {back}
        <p className="text-sm text-slate-500 font-montserrat">No players found in this night's logs.</p>
      </Shell>
    );
  }

  return (
    <Shell>
      <div className="flex flex-wrap items-center gap-3">
        {back}
        <div className="flex-1" />
        <PlayerPicker
          players={list}
          me={players.data.me}
          value={name}
          onChange={(n) => navigate(`/reviews/${nightId}/player/${encodeURIComponent(n)}`)}
        />
      </div>
      <PlayerBody teamId={teamId} nightId={night} name={name} />
    </Shell>
  );
};

const Shell: FC<{ children: ReactNode }> = ({ children }) => (
  <div className="w-full max-w-6xl mx-auto px-3 py-4 lg:px-8 lg:py-6 flex flex-col gap-5">{children}</div>
);

const Loading: FC = () => (
  <>
    <p className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400 font-montserrat">
      <RefreshCw className="w-4 h-4 animate-spin" />
      Loading stats from Warcraft Logs. The first look at a night takes a few seconds.
    </p>
    <div className="h-24 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
    <div className="h-72 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
  </>
);

const PlayerPicker: FC<{
  players: NightPlayer[];
  me: string | null;
  value: string;
  onChange: (name: string) => void;
}> = ({ players, me, value, onChange }) => {
  const current = players.find((p) => p.name.toLowerCase() === value.toLowerCase())?.name ?? value;
  return (
    <select
      aria-label="Player"
      value={current}
      onChange={(e) => onChange(e.target.value)}
      className="h-10 px-3 rounded-lg border text-sm bg-white border-slate-300 text-slate-900 dark:bg-slate-950 dark:border-slate-700 dark:text-white"
    >
      {(["tank", "healer", "dps"] as PlayerRole[]).map((role) => {
        const group = players.filter((p) => p.role === role);
        if (group.length === 0) return null;
        return (
          <optgroup key={role} label={ROLE_LABEL[role]}>
            {group.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}
                {p.name === me ? " (you)" : ""}
              </option>
            ))}
          </optgroup>
        );
      })}
    </select>
  );
};

const PlayerBody: FC<{ teamId: number; nightId: number; name: string }> = ({ teamId, nightId, name }) => {
  const { data, isLoading, isError, error } = useNightPlayerReview(teamId, nightId, name);
  if (isLoading) return <Loading />;
  if (isError || !data) {
    return (
      <Alert type="danger" title={error?.message === "not_found" ? "Player not found" : "Couldn't load this review"}>
        {error?.message === "not_found"
          ? "That player isn't in this night's logs."
          : "Something went wrong. Try again in a moment."}
      </Alert>
    );
  }
  const r = data;
  const alivePct = r.present_seconds > 0 ? (r.alive_seconds / r.present_seconds) * 100 : null;

  return (
    <>
      <header className="flex items-center gap-3">
        <img src={wclSpecIcon(r.player.spec)} alt="" className="w-12 h-12 rounded-lg" />
        <div>
          <h1 className="font-montserrat text-2xl lg:text-3xl font-bold text-black dark:text-white">
            {r.player.name}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 font-montserrat">
            {r.player.spec.replace("-", " ").replace(/([a-z])([A-Z])/g, "$1 $2")} · {ROLE_LABEL[r.player.role]}
            {r.player.item_level > 0 && ` · ilvl ${r.player.item_level.toFixed(1)}`}
          </p>
        </div>
      </header>

      {r.warnings.map((w) => (
        <Alert key={w} type="warning" title="Some data is missing">
          {w}
        </Alert>
      ))}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label="Pulls played" value={`${r.pulls_present} of ${r.night_pulls}`} />
        <Stat
          label="Deaths"
          value={r.deaths}
          sub={r.deaths > 0 ? `${r.first_deaths} first ${r.first_deaths === 1 ? "death" : "deaths"}` : undefined}
        />
        <Stat
          label="Time alive"
          value={alivePct != null ? `${alivePct.toFixed(0)}%` : "—"}
          sub={`${formatDuration(r.alive_seconds)} of ${formatDuration(r.present_seconds)}`}
        />
        <Stat
          label="Active time"
          value={r.active_percent != null ? `${r.active_percent.toFixed(1)}%` : "—"}
          sub={
            r.role_active_median != null
              ? `${ROLE_PLURAL[r.player.role]} median ${r.role_active_median.toFixed(1)}%`
              : undefined
          }
          title="Share of time alive spent casting"
        />
      </div>

      <SurvivalStrip pulls={r.pulls} />
      <PlayerCooldowns teamId={teamId} nightId={nightId} name={r.player.name} pulls={r.pulls} />
      <DamageTaken rows={r.damage_taken} role={r.player.role} />
      <div className="grid md:grid-cols-2 gap-5">
        <SpellCounts title="Interrupts" rows={r.interrupts} empty="No interrupts in these pulls." />
        <SpellCounts title="Dispels" rows={r.dispels} empty="No dispels in these pulls." />
      </div>
      <Parses parses={r.parses} />
    </>
  );
};

const Stat: FC<{ label: string; value: ReactNode; sub?: string; title?: string }> = ({
  label: l,
  value,
  sub,
  title,
}) => (
  <div className={`${card} px-4 py-3`} title={title}>
    <p className={label}>{l}</p>
    <p className="mt-1 font-montserrat text-2xl font-bold tabular-nums text-black dark:text-white">{value}</p>
    {sub && <p className="text-xs text-slate-500 dark:text-slate-400 font-montserrat tabular-nums">{sub}</p>}
  </div>
);

const Section: FC<{ title: string; aside?: ReactNode; children: ReactNode }> = ({ title, aside, children }) => (
  <section className={`${card} p-4`}>
    <div className="flex items-baseline gap-2 mb-3">
      <h2 className={`flex-1 ${label}`}>{title}</h2>
      {aside && <span className="text-[11px] text-slate-400 dark:text-slate-500 font-montserrat">{aside}</span>}
    </div>
    {children}
  </section>
);

// One bar per pull, grouped by boss: full height = alive to the end of the
// pull, shorter = died that far in (skull on top). Hollow = sat out.
const SurvivalStrip: FC<{ pulls: PlayerReviewData["pulls"] }> = ({ pulls }) => {
  const groups: { key: string; pulls: PlayerReviewData["pulls"] }[] = [];
  for (const p of pulls) {
    const key = `${p.boss_id}-${p.difficulty}`;
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.pulls.push(p);
    else groups.push({ key, pulls: [p] });
  }
  return (
    <Section title="Survival by pull" aside="Bar height = how far into the pull you lived · click to open the log">
      <div className="flex flex-col gap-4">
        {groups.map((g) => {
          const first = g.pulls[0];
          return (
            <div key={g.key}>
              <p className="flex items-center gap-2 mb-1.5 text-sm font-montserrat">
                <img src={first.boss_icon} alt="" className="w-5 h-5 rounded" />
                <span className="font-semibold text-slate-900 dark:text-white">{first.boss_name}</span>
                <span className={`text-xs font-semibold ${DIFF_TEXT[first.difficulty]}`}>
                  {DIFF_LABEL[first.difficulty]}
                </span>
              </p>
              <div className="overflow-x-auto pb-1">
                <div className="h-16 flex items-end gap-0.5" style={{ minWidth: g.pulls.length * 8 }}>
                  {g.pulls.map((p) => {
                    const frac = !p.present
                      ? 0
                      : p.died_at_seconds != null && p.duration_seconds > 0
                        ? Math.max(p.died_at_seconds / p.duration_seconds, 0.04)
                        : 1;
                    const tip = !p.present
                      ? `Pull ${p.number}: sat out`
                      : p.died_at_seconds != null
                        ? `Pull ${p.number}: died at ${formatClockSeconds(p.died_at_seconds)} of ${formatClockSeconds(p.duration_seconds)} to ${p.death_ability}${p.first_death ? " (first death)" : ""}`
                        : `Pull ${p.number}: alive to the end${p.kill ? " (kill)" : ` (wipe at ${p.percent.toFixed(1)}%)`}`;
                    return (
                      <a
                        key={p.number}
                        href={p.wcl_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={tip}
                        aria-label={tip}
                        className="group relative flex-1 min-w-1.5 max-w-4 h-full flex flex-col justify-end"
                      >
                        {p.present ? (
                          <>
                            {p.died_at_seconds != null && (
                              <Skull
                                className={`w-3 h-3 mx-auto mb-0.5 shrink-0 ${p.first_death ? "text-red-500" : "text-slate-400"}`}
                              />
                            )}
                            <span
                              className={`block w-full rounded-t ${
                                p.died_at_seconds != null ? DIFF_FILL[p.difficulty] : "bg-slate-300 dark:bg-slate-700"
                              } group-hover:opacity-80`}
                              style={{ height: `${frac * 100}%` }}
                            />
                          </>
                        ) : (
                          <span className="block w-full h-full rounded-t border border-dashed border-slate-300 dark:border-slate-700" />
                        )}
                      </a>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </Section>
  );
};

const DamageTaken: FC<{ rows: PlayerReviewData["damage_taken"]; role: PlayerRole }> = ({ rows, role }) => {
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? rows : rows.slice(0, 10);
  return (
    <Section title="Damage taken per pull" aside={`compared with the median of the raid's ${ROLE_PLURAL[role]}`}>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500 font-montserrat">No damage taken recorded.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm font-montserrat">
            <thead>
              <tr className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="text-left font-semibold py-1.5 pr-2">Ability</th>
                <th className="text-right font-semibold px-2 py-1.5">You</th>
                <th className="text-right font-semibold px-2 py-1.5">Median</th>
                <th className="text-right font-semibold pl-2 py-1.5">vs median</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((d) => {
                const ratio = d.role_median_per_pull > 0 ? d.per_pull / d.role_median_per_pull : null;
                return (
                  <tr key={d.ability_id} className="border-t border-slate-100 dark:border-slate-800/70">
                    <td className="py-1.5 pr-2">
                      <span className="flex items-center gap-2 min-w-0">
                        {d.icon ? (
                          <img src={wclAbilityIcon(d.icon)} alt="" className="w-5 h-5 rounded shrink-0" loading="lazy" />
                        ) : (
                          <span className="w-5 h-5 rounded bg-slate-200 dark:bg-slate-800 shrink-0" />
                        )}
                        <span className="truncate text-slate-900 dark:text-white">{d.name}</span>
                      </span>
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums font-semibold text-slate-900 dark:text-white">
                      {compact.format(d.per_pull)}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-slate-500 dark:text-slate-400">
                      {d.role_median_per_pull > 0 ? compact.format(d.role_median_per_pull) : "0"}
                    </td>
                    <td className="pl-2 py-1.5 text-right tabular-nums text-slate-700 dark:text-slate-300">
                      {ratio != null ? `×${ratio.toFixed(1)}` : "only you"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length > 10 && (
            <button
              type="button"
              onClick={() => setShowAll((s) => !s)}
              className="mt-2 text-xs font-semibold font-montserrat text-cyan-600 dark:text-cyan-400 hover:underline"
            >
              {showAll ? "Show fewer" : `Show all ${rows.length}`}
            </button>
          )}
        </div>
      )}
    </Section>
  );
};

const SpellCounts: FC<{ title: string; rows: PlayerReviewData["interrupts"]; empty: string }> = ({
  title,
  rows,
  empty,
}) => (
  <Section title={title} aside="you / raid">
    {rows.length === 0 ? (
      <p className="text-sm text-slate-500 font-montserrat">{empty}</p>
    ) : (
      <ul className="flex flex-col gap-1.5">
        {rows.slice(0, 8).map((s) => (
          <li key={s.ability_id} className="flex items-center gap-2 text-sm font-montserrat">
            {s.icon ? (
              <img src={wclAbilityIcon(s.icon)} alt="" className="w-5 h-5 rounded shrink-0" loading="lazy" />
            ) : (
              <span className="w-5 h-5 rounded bg-slate-200 dark:bg-slate-800 shrink-0" />
            )}
            <span className="flex-1 truncate text-slate-800 dark:text-slate-200">{s.name}</span>
            <span className="tabular-nums font-semibold text-slate-900 dark:text-white">
              {s.yours}
              <span className="font-normal text-slate-500 dark:text-slate-400"> / {s.raid_total}</span>
            </span>
          </li>
        ))}
      </ul>
    )}
  </Section>
);

const Parses: FC<{ parses: PlayerReviewData["parses"] }> = ({ parses }) => (
  <Section title="Kill parses" aside="Warcraft Logs rank %, kills only">
    {parses.length === 0 ? (
      <p className="text-sm text-slate-500 font-montserrat">No kills this night, so no parses.</p>
    ) : (
      <ul className="flex flex-col gap-1.5">
        {parses.map((p) => (
          <li key={`${p.boss_name}-${p.number}`} className="flex items-center gap-3 text-sm font-montserrat">
            <span className={`w-10 text-right text-lg font-bold tabular-nums ${parseColor(p.rank_percent)}`}>
              {Math.round(p.rank_percent)}
            </span>
            <span className="flex-1 min-w-0 truncate text-slate-900 dark:text-white">
              {p.boss_name}{" "}
              <span className={`text-xs font-semibold ${DIFF_TEXT[p.difficulty]}`}>{DIFF_LABEL[p.difficulty]}</span>
              <span className="text-xs text-slate-500 dark:text-slate-400"> · pull {p.number}</span>
            </span>
            <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {compact.format(p.amount)} {p.metric.toUpperCase()} · ilvl bracket {Math.round(p.bracket_percent)}
            </span>
            <a
              href={p.wcl_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-cyan-600 dark:text-cyan-400 hover:underline"
            >
              Log <ExternalLink className="w-3 h-3" />
            </a>
          </li>
        ))}
      </ul>
    )}
  </Section>
);

export default PlayerReview;
