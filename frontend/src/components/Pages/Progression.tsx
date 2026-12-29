import { useState, type FC, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Check, ExternalLink, RefreshCw, Trophy } from "lucide-react";
import { useDocumentTitle, useTeam } from "../../hooks";
import {
  useRefreshTeamProgression,
  useTeamProgression,
  type ProgressionDifficulty,
  type ProgressionRaid,
  type KillRank,
  type PullStats,
  type PullSyncStatus,
  type RankTriple,
  type TeamProgression,
} from "../../api/queryHooks";
import Alert from "../Alert";
import {
  DIFFICULTIES,
  DIFF_LABEL,
  DIFF_SHORT,
  DIFF_TEXT,
  PULL_DIFFICULTIES,
  formatDuration,
  formatFullDate,
  phaseLabel,
  timeAgo,
  type PullDifficulty,
} from "../Progression/progressionUi";

// The difficulty a raid is currently being progressed on: the highest one
// with any kill, or the next one up once that's fully cleared.
const progDifficulty = (raid: ProgressionRaid): ProgressionDifficulty => {
  const total = raid.bosses.length;
  for (let i = DIFFICULTIES.length - 1; i >= 0; i--) {
    const diff = DIFFICULTIES[i];
    const killed = raid.killed[diff] ?? 0;
    if (killed > 0) {
      return killed >= total && i < DIFFICULTIES.length - 1
        ? DIFFICULTIES[i + 1]
        : diff;
    }
  }
  return "normal";
};

export const Progression: FC = () => {
  useDocumentTitle("Progress");
  const { team } = useTeam();
  const teamId = team?.team_id ?? -1;
  const { data, isLoading, isError } = useTeamProgression(teamId);
  const refresh = useRefreshTeamProgression(teamId);

  if (!team) {
    return (
      <PageShell>
        <EmptyCard title="No team selected">
          Join or create a team to see your guild's progression.
        </EmptyCard>
      </PageShell>
    );
  }

  if (isLoading) {
    return (
      <PageShell>
        <div className="h-16 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
        <div className="grid md:grid-cols-2 gap-4">
          <div className="h-36 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
          <div className="h-36 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
        </div>
        <div className="h-80 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
      </PageShell>
    );
  }

  if (isError || !data) {
    return (
      <PageShell>
        <Alert type="danger" title="Couldn't load progression">
          Something went wrong loading your guild's progression. Try again in a
          moment.
        </Alert>
      </PageShell>
    );
  }

  if (data.status === "not_configured") {
    return (
      <PageShell>
        <EmptyCard title="Link your guild">
          Progression is read from your guild's Raider.IO page. Add the guild's
          Raider.IO link (for example{" "}
          <code className="text-xs">raider.io/guilds/us/illidan/YourGuild</code>
          ) in{" "}
          <Link to="/team/settings" className="text-cyan-600 dark:text-cyan-400 underline">
            team settings
          </Link>
          .
        </EmptyCard>
      </PageShell>
    );
  }

  return (
    <PageShell>
      <Header
        data={data}
        onRefresh={() => refresh.mutate()}
        isRefreshing={refresh.isPending}
      />

      {data.warnings.map((w) => (
        <Alert key={w} type="warning" title="Some data is missing">
          {w}
        </Alert>
      ))}

      <div className="grid md:grid-cols-2 gap-4">
        <RaiderIORankings rankings={data.raiderio_rankings} />
        <WCLRankings rankings={data.wcl_rankings} />
      </div>

      {data.raids.map((raid) => (
        <RaidProgress
          key={raid.id}
          raid={raid}
          realmName={data.guild?.realm ?? "Realm"}
          regionName={(data.guild?.region ?? "Region").toUpperCase()}
        />
      ))}
    </PageShell>
  );
};

const PageShell: FC<{ children: ReactNode }> = ({ children }) => (
  <div className="w-full max-w-6xl mx-auto px-3 py-4 lg:px-8 lg:py-6 flex flex-col gap-5">
    {children}
  </div>
);

const EmptyCard: FC<{ title: string; children: ReactNode }> = ({ title, children }) => (
  <div className="flex flex-col items-center text-center gap-3 py-16 px-6 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-800">
    <Trophy className="w-10 h-10 text-amber-500" />
    <h2 className="font-montserrat text-xl font-bold text-black dark:text-white">{title}</h2>
    <p className="font-montserrat text-sm text-slate-600 dark:text-slate-400 max-w-md">
      {children}
    </p>
  </div>
);

const Card: FC<{ title: string; aside?: ReactNode; children: ReactNode }> = ({
  title,
  aside,
  children,
}) => (
  <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-4">
    <div className="flex items-center gap-2 mb-3">
      <h2 className="flex-1 text-[11px] font-semibold uppercase tracking-widest text-slate-500 dark:text-slate-400 font-montserrat">
        {title}
      </h2>
      {aside}
    </div>
    {children}
  </section>
);

const ExternalButton: FC<{ href: string; children: ReactNode }> = ({ href, children }) => (
  <a
    href={href}
    target="_blank"
    rel="noopener noreferrer"
    className="h-9 inline-flex items-center gap-1.5 px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-semibold font-montserrat text-slate-700 dark:text-slate-300 hover:text-black dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
  >
    {children}
    <ExternalLink className="w-3.5 h-3.5" />
  </a>
);

const Header: FC<{
  data: TeamProgression;
  onRefresh: () => void;
  isRefreshing: boolean;
}> = ({ data, onRefresh, isRefreshing }) => (
  <header className="flex flex-wrap items-center gap-3">
    <div className="flex-1 min-w-48">
      <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-500 dark:text-slate-400 font-montserrat">
        {data.season_name} progression
      </p>
      <h1 className="font-montserrat text-2xl lg:text-3xl font-bold text-black dark:text-white">
        {data.guild?.name}
      </h1>
      <p className="text-sm text-slate-500 dark:text-slate-400 font-montserrat">
        {data.guild?.realm} · {data.guild?.region}
      </p>
      {data.pull_sync && <div className="mt-1"><PullSyncLine sync={data.pull_sync} /></div>}
    </div>
    <div className="flex flex-wrap items-center gap-2">
      {data.guild?.raiderio_url && (
        <ExternalButton href={data.guild.raiderio_url}>Raider.IO</ExternalButton>
      )}
      {data.guild?.wcl_url && (
        <ExternalButton href={data.guild.wcl_url}>Warcraft Logs</ExternalButton>
      )}
      <button
        type="button"
        onClick={onRefresh}
        disabled={isRefreshing}
        title={`Updated ${formatFullDate(data.fetched_at)}`}
        className="h-9 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-montserrat text-slate-500 dark:text-slate-400 hover:text-black dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-60"
      >
        <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
        Updated {timeAgo(data.fetched_at)}
      </button>
    </div>
  </header>
);

const RankRow: FC<{ label: ReactNode; rank: RankTriple | null | undefined }> = ({
  label,
  rank,
}) => (
  <div className="flex items-baseline gap-3 py-1.5">
    <span className="w-20 shrink-0 text-xs font-semibold font-montserrat">{label}</span>
    {rank ? (
      <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-sm font-montserrat text-slate-700 dark:text-slate-300">
        <RankCell name="World" value={rank.world} />
        <RankCell name="Region" value={rank.region} />
        <RankCell name="Realm" value={rank.realm} />
      </div>
    ) : (
      <span className="text-sm text-slate-400 dark:text-slate-500 font-montserrat">Unranked</span>
    )}
  </div>
);

const RankCell: FC<{ name: string; value: number | null }> = ({ name, value }) => (
  <span>
    <span className="text-xs text-slate-400 dark:text-slate-500 mr-1">{name}</span>
    <span className="font-semibold tabular-nums">
      {value != null ? `#${value.toLocaleString()}` : "—"}
    </span>
  </span>
);

const RaiderIORankings: FC<{ rankings: TeamProgression["raiderio_rankings"] }> = ({
  rankings,
}) => (
  <Card title="Raider.IO rankings">
    {rankings.length === 0 ? (
      <p className="text-sm text-slate-500 dark:text-slate-400 font-montserrat">
        No Raider.IO rankings yet.
      </p>
    ) : (
      <div className="flex flex-col gap-3">
        {rankings.map((r) => (
          <div key={r.label}>
            {rankings.length > 1 && (
              <p className="text-xs font-semibold text-slate-900 dark:text-white font-montserrat mb-1">
                {r.label}
              </p>
            )}
            {[...DIFFICULTIES].reverse().map((d) => (
              <RankRow
                key={d}
                label={<span className={DIFF_TEXT[d]}>{DIFF_LABEL[d]}</span>}
                rank={r.difficulties[d]}
              />
            ))}
          </div>
        ))}
      </div>
    )}
  </Card>
);

const WCLRankings: FC<{ rankings: TeamProgression["wcl_rankings"] }> = ({ rankings }) => (
  <Card
    title="Warcraft Logs rankings"
    aside={
      <span className="text-[11px] text-slate-400 dark:text-slate-500 font-montserrat">
        Highest difficulty
      </span>
    }
  >
    {rankings.length === 0 ? (
      <p className="text-sm text-slate-500 dark:text-slate-400 font-montserrat">
        No Warcraft Logs rankings yet.
      </p>
    ) : (
      <div className="flex flex-col gap-3">
        {rankings.map((r) => (
          <div key={r.label}>
            {rankings.length > 1 && (
              <p className="text-xs font-semibold text-slate-900 dark:text-white font-montserrat mb-1">
                {r.label}
              </p>
            )}
            <RankRow label="Progress" rank={r.progress} />
            {r.speed && <RankRow label="Speed" rank={r.speed} />}
          </div>
        ))}
      </div>
    )}
  </Card>
);


const RaidProgress: FC<{
  raid: ProgressionRaid;
  realmName: string;
  regionName: string;
}> = ({ raid, realmName, regionName }) => {
  const total = raid.bosses.length;
  const current = progDifficulty(raid);
  const [diff, setDiff] = useState<PullDifficulty>(
    current === "mythic" ? "mythic" : "heroic",
  );
  const hasPulls = raid.bosses.some((b) => b.pulls && Object.keys(b.pulls).length > 0);

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 overflow-hidden">
      <div className="relative px-4 py-3 border-b border-slate-200 dark:border-slate-800">
        {raid.splash_img_url && (
          <div
            className="absolute inset-0 bg-cover bg-center opacity-25 pointer-events-none"
            style={{ backgroundImage: `url(${raid.splash_img_url})` }}
          />
        )}
        <div className="relative flex flex-wrap items-center gap-x-4 gap-y-2">
          <h2 className="flex-1 min-w-40 font-montserrat text-lg font-bold text-black dark:text-white">
            {raid.name}
          </h2>
          <div className="flex gap-3 font-montserrat text-sm font-bold tabular-nums">
            {DIFFICULTIES.map((d) => (
              <span key={d} className={DIFF_TEXT[d]} title={DIFF_LABEL[d]}>
                {raid.killed[d] ?? 0}/{total} {DIFF_SHORT[d]}
              </span>
            ))}
          </div>
          <div
            role="radiogroup"
            aria-label="Pull stats difficulty"
            className="flex rounded-lg border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900/80 p-0.5"
          >
            {PULL_DIFFICULTIES.map((d) => (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={diff === d}
                onClick={() => setDiff(d)}
                className={`px-2.5 h-7 rounded-md text-xs font-semibold font-montserrat transition-colors ${
                  diff === d
                    ? `bg-slate-200 dark:bg-slate-700 ${DIFF_TEXT[d]}`
                    : "text-slate-500 dark:text-slate-400 hover:text-black dark:hover:text-white"
                }`}
              >
                {DIFF_LABEL[d]}
              </button>
            ))}
          </div>
        </div>
      </div>

      <table className="w-full text-sm font-montserrat">
        <thead>
          <tr className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <th className="text-left font-semibold px-4 py-2">Boss</th>
            <th className="font-semibold px-2 py-2 text-center hidden sm:table-cell">Kills</th>
            <th className="font-semibold px-2 py-2 text-right">Pulls</th>
            <th className="font-semibold px-2 py-2 text-right">Best</th>
            <th className="font-semibold px-2 py-2 text-right hidden sm:table-cell">Time</th>
            <th className="font-semibold px-4 py-2 text-right hidden md:table-cell">Kill rank</th>
          </tr>
        </thead>
        <tbody>
          {raid.bosses.map((boss) => {
            const stats = boss.pulls?.[diff];
            const killedAt = boss.kills[diff];
            return (
              <tr key={boss.id} className="border-t border-slate-100 dark:border-slate-800/70">
                <td className="px-4 py-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={boss.icon_img_url}
                      alt=""
                      className="w-8 h-8 rounded-md object-cover shrink-0"
                    />
                    <Link
                      to={`/progress/boss/${boss.id}?difficulty=${diff}`}
                      className="truncate text-slate-900 dark:text-white font-medium hover:underline"
                    >
                      {boss.name}
                    </Link>
                  </div>
                </td>
                <td className="px-2 py-2 hidden sm:table-cell">
                  <div className="flex justify-center gap-1">
                    {DIFFICULTIES.map((d) => (
                      <KillBadge key={d} difficulty={d} at={boss.kills[d]} />
                    ))}
                  </div>
                </td>
                <td className="px-2 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">
                  {stats ? stats.pulls.toLocaleString() : <Dash />}
                </td>
                <td className="px-2 py-2 text-right whitespace-nowrap">
                  <BestCell stats={stats} killedAt={killedAt} diff={diff} />
                </td>
                <td className="px-2 py-2 text-right tabular-nums text-slate-500 dark:text-slate-400 hidden sm:table-cell">
                  {stats && stats.time_spent_seconds > 0 ? (
                    <span title={stats.pulls_to_kill ? "Time spent in pulls up to the first kill" : "Time spent in pulls"}>
                      {formatDuration(stats.time_spent_seconds)}
                    </span>
                  ) : (
                    <Dash />
                  )}
                </td>
                <td className="px-4 py-2 text-right whitespace-nowrap hidden md:table-cell">
                  <KillRankCell
                    killed={killedAt != null || (stats?.pulls_to_kill ?? null) != null}
                    loggedKill={(stats?.kills ?? 0) > 0}
                    rank={boss.kill_ranks?.[diff]}
                    realmName={realmName}
                    regionName={regionName}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!hasPulls && (
        <p className="px-4 py-2 border-t border-slate-100 dark:border-slate-800/70 text-xs text-slate-500 dark:text-slate-400">
          No pulls from Warcraft Logs yet. Pull counts appear once the guild's
          logs for this raid have synced.
        </p>
      )}
    </section>
  );
};

const rankText = (n: number | null) => (n != null ? `#${n.toLocaleString()}` : "1000+");

// Realm rank on top (the one nearly every guild has), region and world
// below. Warcraft Logs lists only the first 1000 guilds, hence "1000+".
const KillRankCell: FC<{
  killed: boolean;
  loggedKill: boolean;
  rank: KillRank | undefined;
  realmName: string;
  regionName: string;
}> = ({ killed, loggedKill, rank, realmName, regionName }) => {
  if (!killed) return <Dash />;
  if (!rank && !loggedKill) {
    return (
      <span
        className="text-xs text-slate-400 dark:text-slate-500"
        title="Ranks come from Warcraft Logs, and this kill isn't in your guild's logs"
      >
        No log
      </span>
    );
  }
  if (!rank) {
    return (
      <span className="text-xs text-slate-400 dark:text-slate-500" title="Looked up on the next sync">
        Pending
      </span>
    );
  }
  if (rank.realm == null && rank.region == null && rank.world == null) {
    return (
      <span
        className="text-xs text-slate-400 dark:text-slate-500"
        title="This kill isn't in the first 1000 of the Warcraft Logs rankings"
      >
        Unranked
      </span>
    );
  }
  return (
    <span
      className="inline-flex flex-col items-end leading-tight tabular-nums"
      title="First-kill order on Warcraft Logs"
    >
      <span className="text-sm font-semibold text-slate-900 dark:text-white">
        {rankText(rank.realm)}{" "}
        <span className="text-xs font-normal text-slate-500 dark:text-slate-400">{realmName}</span>
      </span>
      <span className="text-[11px] text-slate-500 dark:text-slate-400">
        {rankText(rank.region)} {regionName} · {rankText(rank.world)} World
      </span>
    </span>
  );
};

const Dash: FC = () => <span className="text-slate-300 dark:text-slate-700">—</span>;

const KillBadge: FC<{ difficulty: ProgressionDifficulty; at: string | null }> = ({
  difficulty,
  at,
}) => (
  <span
    title={
      at
        ? `${DIFF_LABEL[difficulty]} killed ${formatFullDate(at)}`
        : `${DIFF_LABEL[difficulty]} not killed`
    }
    className={`w-6 h-6 inline-flex items-center justify-center rounded text-[11px] font-bold ${
      at
        ? `${DIFF_TEXT[difficulty]} bg-slate-100 dark:bg-slate-800`
        : "text-slate-300 dark:text-slate-700"
    }`}
  >
    {DIFF_SHORT[difficulty]}
  </span>
);

const BestCell: FC<{
  stats: PullStats | undefined;
  killedAt: string | null;
  diff: PullDifficulty;
}> = ({ stats, killedAt, diff }) => {
  const killed = killedAt != null || (stats?.pulls_to_kill ?? null) != null;
  if (killed) {
    const firstKill = killedAt ?? stats?.first_kill_at ?? null;
    return (
      <span
        title={firstKill ? `First kill ${formatFullDate(firstKill)}` : undefined}
        className={`inline-flex items-center gap-1 font-semibold ${DIFF_TEXT[diff]}`}
      >
        <Check className="w-4 h-4" />
        {stats?.pulls_to_kill ? `Pull ${stats.pulls_to_kill}` : "Killed"}
      </span>
    );
  }
  if (!stats || stats.best_percent == null) return <Dash />;
  const phase = phaseLabel(stats.best_phase, stats.best_is_intermission);
  return (
    <span className="tabular-nums">
      <span className="font-semibold text-slate-900 dark:text-white">
        {stats.best_percent.toFixed(1)}%
      </span>
      {phase && (
        <span
          title={stats.best_phase_name || undefined}
          className="ml-1.5 text-xs text-slate-500 dark:text-slate-400"
        >
          {phase}
        </span>
      )}
    </span>
  );
};

const PullSyncLine: FC<{ sync: PullSyncStatus }> = ({ sync }) => {
  let text: string;
  switch (sync.status) {
    case "syncing":
      text = "Syncing pulls from Warcraft Logs…";
      break;
    case "failed":
      text = sync.last_synced_at
        ? `Couldn't sync pulls; showing pulls from ${timeAgo(sync.last_synced_at)}`
        : "Couldn't sync pulls from Warcraft Logs. Retrying in a few minutes.";
      break;
    case "ok":
      text = sync.last_synced_at
        ? `Pulls synced ${timeAgo(sync.last_synced_at)}`
        : "Pulls synced";
      break;
    default:
      text = "Pulls not synced yet";
  }
  return (
    <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-montserrat">
      {sync.status === "syncing" && <RefreshCw className="w-3 h-3 animate-spin" />}
      {text}
    </p>
  );
};

export default Progression;
