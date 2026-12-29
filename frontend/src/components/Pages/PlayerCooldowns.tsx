import { useState, type FC, type ReactNode } from "react";
import { ExternalLink, RefreshCw, Skull } from "lucide-react";
import {
  useNightPlayerCooldowns,
  type CooldownBenchmarkPlayer,
  type CooldownKind,
  type CooldownPhase,
  type CooldownPull,
  type CooldownSpell,
  type PlayerReviewData,
} from "../../api/queryHooks";
import Alert from "../Alert";
import {
  DIFF_LABEL,
  DIFF_TEXT,
  formatClockSeconds,
  wclAbilityIcon,
} from "../Progression/progressionUi";

const label =
  "text-[11px] font-semibold uppercase tracking-widest text-slate-500 dark:text-slate-400 font-montserrat";
const card =
  "rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950";
const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

// The timeline is drawn at least this wide (it scrolls on small screens);
// icons closer than ICON_PX on it are stacked.
const TIMELINE_MIN_PX = 900;
const ICON_PX = 20;

type Pulls = PlayerReviewData["pulls"];
type KindFilter = "all" | CooldownKind;

const pill = (active: boolean) =>
  `h-8 px-3 rounded-lg text-sm font-montserrat whitespace-nowrap border ${
    active
      ? "bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white"
      : "bg-white text-slate-700 border-slate-300 hover:border-slate-400 dark:bg-slate-950 dark:text-slate-300 dark:border-slate-700"
  }`;

const phaseAt = (phases: CooldownPhase[], t: number) =>
  phases.find((p) => t >= p.start && t < p.end) ?? phases.at(-1);

const phaseNote = (phases: CooldownPhase[], t: number) => {
  const p = phaseAt(phases, t);
  if (!p || !p.label) return "";
  return ` · ${p.label}, ${formatClockSeconds(Math.max(t - p.start, 0))} in`;
};

const median = (xs: number[]) => {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// The furthest pull: the kill, else the lowest % remaining.
const bestPull = (pulls: CooldownPull[]) =>
  pulls.find((p) => p.kill) ??
  [...pulls].sort((a, b) => a.percent - b.percent)[0];

export const PlayerCooldowns: FC<{
  teamId: number;
  nightId: number;
  name: string;
  pulls: Pulls;
}> = ({ teamId, nightId, name, pulls }) => {
  // Bosses this player was in tonight, in the order they were pulled.
  const bosses: {
    key: string;
    encounterId: number;
    difficulty: Pulls[number]["difficulty"];
    name: string;
    icon: string;
  }[] = [];
  for (const p of pulls) {
    const key = `${p.encounter_id}-${p.difficulty}`;
    if (p.present && !bosses.some((b) => b.key === key)) {
      bosses.push({
        key,
        encounterId: p.encounter_id,
        difficulty: p.difficulty,
        name: p.boss_name,
        icon: p.boss_icon,
      });
    }
  }
  const [bossKey, setBossKey] = useState<string | null>(null);
  const [pullNumber, setPullNumber] = useState<number | null>(null);
  const [kind, setKind] = useState<KindFilter>("all");
  // Default to the last boss of the night: usually the one being progressed.
  const boss = bosses.find((b) => b.key === bossKey) ?? bosses.at(-1);

  const { data, isLoading, isError } = useNightPlayerCooldowns(
    teamId,
    nightId,
    name,
    boss?.encounterId ?? 0,
    boss?.difficulty ?? "",
  );

  if (!boss) return null;

  let body: ReactNode;
  if (isLoading) {
    body = (
      <p className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400 font-montserrat">
        <RefreshCw className="w-4 h-4 animate-spin" />
        Loading casts and top logs from Warcraft Logs…
      </p>
    );
  } else if (isError || !data) {
    body = (
      <Alert type="danger" title="Couldn't load cooldowns">
        Something went wrong. Try again in a moment.
      </Alert>
    );
  } else if (!data.supported) {
    body = (
      <p className="text-sm text-slate-500 font-montserrat">
        There's no cooldown list for this spec yet.
      </p>
    );
  } else if (data.pulls.length === 0) {
    body = (
      <p className="text-sm text-slate-500 font-montserrat">
        No pulls of this boss for this player.
      </p>
    );
  } else {
    const pull =
      data.pulls.find((p) => p.number === pullNumber) ?? bestPull(data.pulls);
    body = (
      <CooldownBody
        data={data}
        pull={pull}
        onPull={setPullNumber}
        kind={kind}
      />
    );
  }

  return (
    <section className={`${card} p-4 flex flex-col gap-4`}>
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className={`flex-1 ${label}`}>Cooldowns</h2>
        <span className="text-[11px] text-slate-400 dark:text-slate-500 font-montserrat">
          major and defensive cooldowns · compared with top{" "}
          {data?.metric === "hps" ? "HPS" : "DPS"} logs of the same spec
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1.5 overflow-x-auto">
          {bosses.map((b) => (
            <button
              key={b.key}
              type="button"
              onClick={() => {
                setBossKey(b.key);
                setPullNumber(null);
              }}
              className={`${pill(b.key === boss.key)} inline-flex items-center gap-1.5`}
            >
              <img src={b.icon} alt="" className="w-4 h-4 rounded" />
              {b.name}
              <span
                className={
                  b.key === boss.key ? "opacity-80" : DIFF_TEXT[b.difficulty]
                }
              >
                {DIFF_LABEL[b.difficulty].charAt(0)}
              </span>
            </button>
          ))}
        </div>
        <div className="flex-1" />
        <div className="flex gap-1" role="group" aria-label="Cooldown type">
          {(
            [
              ["all", "All"],
              ["major", "Major"],
              ["defensive", "Defensives"],
            ] as [KindFilter, string][]
          ).map(([k, l]) => (
            <button
              key={k}
              type="button"
              onClick={() => setKind(k)}
              className={pill(kind === k)}
              aria-pressed={kind === k}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      {data?.warnings.map((w) => (
        <Alert key={w} type="warning" title="Some data is missing">
          {w}
        </Alert>
      ))}
      {body}
    </section>
  );
};

const CooldownBody: FC<{
  data: NonNullable<ReturnType<typeof useNightPlayerCooldowns>["data"]>;
  pull: CooldownPull;
  onPull: (n: number) => void;
  kind: KindFilter;
}> = ({ data, pull, onPull, kind }) => {
  const spells = data.spells.filter((s) => kind === "all" || s.kind === kind);
  const byId = new Map(spells.map((s) => [String(s.id), s]));
  const bench = data.benchmark ?? [];
  const maxDur = Math.max(
    pull.duration_seconds,
    ...bench.map((b) => b.duration_seconds),
    1,
  );

  return (
    <>
      <div
        className="flex gap-1 overflow-x-auto pb-1"
        role="group"
        aria-label="Pull"
      >
        {data.pulls.map((p) => (
          <button
            key={p.number}
            type="button"
            onClick={() => onPull(p.number)}
            aria-pressed={p.number === pull.number}
            title={p.kill ? "Kill" : `Wipe at ${p.percent.toFixed(1)}%`}
            className={`${pill(p.number === pull.number)} shrink-0 tabular-nums`}
          >
            #{p.number}
            <span className="ml-1 text-xs opacity-70">
              {p.kill ? "Kill" : `${p.percent.toFixed(0)}%`}
            </span>
          </button>
        ))}
      </div>

      <div className="overflow-x-auto">
        <div
          style={{ minWidth: TIMELINE_MIN_PX + 180 }}
          className="flex flex-col gap-1"
        >
          <Axis maxDur={maxDur} />
          <TimelineRow
            title={`Pull ${pull.number}`}
            sub={pull.kill ? "Kill" : `Wipe at ${pull.percent.toFixed(1)}%`}
            href={pull.wcl_url}
            highlight
            duration={pull.duration_seconds}
            maxDur={maxDur}
            phases={pull.phases}
            casts={pull.casts}
            spells={byId}
            diedAt={pull.died_at_seconds}
            readyAtDeath={pull.ready_at_death
              .map((id) => data.spells.find((s) => s.id === id)?.name)
              .filter((n): n is string => !!n)}
          />
          {data.benchmark === null ? (
            <p className="text-xs text-slate-500 font-montserrat py-2">
              Top logs couldn't be loaded.
            </p>
          ) : bench.length === 0 ? (
            <p className="text-xs text-slate-500 font-montserrat py-2">
              No ranked logs for this spec on this boss yet.
            </p>
          ) : (
            bench.map((b) => (
              <BenchRow
                key={`${b.name}-${b.server}`}
                b={b}
                maxDur={maxDur}
                spells={byId}
                metric={data.metric}
              />
            ))
          )}
        </div>
      </div>

      <UsageTable data={data} pull={pull} spells={spells} />
    </>
  );
};

const Axis: FC<{ maxDur: number }> = ({ maxDur }) => {
  const step = maxDur > 480 ? 120 : 60;
  const ticks: number[] = [];
  for (let t = 0; t <= maxDur; t += step) ticks.push(t);
  return (
    <div className="flex">
      <div className="w-44 shrink-0" />
      <div className="relative flex-1 h-4">
        {ticks.map((t) => (
          <span
            key={t}
            className="absolute -translate-x-1/2 text-[10px] tabular-nums text-slate-400 dark:text-slate-500 font-montserrat"
            style={{ left: `${(t / maxDur) * 100}%` }}
          >
            {formatClockSeconds(t)}
          </span>
        ))}
      </div>
    </div>
  );
};

const BenchRow: FC<{
  b: CooldownBenchmarkPlayer;
  maxDur: number;
  spells: Map<string, CooldownSpell>;
  metric: string;
}> = ({ b, maxDur, spells, metric }) => (
  <TimelineRow
    title={b.name}
    sub={`${compact.format(b.amount)} ${metric.toUpperCase()}${b.item_level ? ` · ilvl ${b.item_level.toFixed(0)}` : ""}`}
    href={b.wcl_url}
    duration={b.duration_seconds}
    maxDur={maxDur}
    phases={b.phases}
    casts={b.casts}
    spells={spells}
  />
);

const TimelineRow: FC<{
  title: string;
  sub: string;
  href: string;
  highlight?: boolean;
  duration: number;
  maxDur: number;
  phases: CooldownPhase[];
  casts: Record<string, number[]>;
  spells: Map<string, CooldownSpell>;
  diedAt?: number | null;
  readyAtDeath?: string[];
}> = ({
  title,
  sub,
  href,
  highlight,
  duration,
  maxDur,
  phases,
  casts,
  spells,
  diedAt,
  readyAtDeath,
}) => {
  // Stack icons that would overlap into lanes.
  const items: { t: number; spell: CooldownSpell }[] = [];
  for (const [id, times] of Object.entries(casts)) {
    const spell = spells.get(id);
    if (spell) for (const t of times) items.push({ t, spell });
  }
  items.sort((a, b) => a.t - b.t);
  const gap = (ICON_PX / TIMELINE_MIN_PX) * maxDur;
  const laneEnd: number[] = [];
  const placed = items.map((it) => {
    let lane = laneEnd.findIndex((end) => it.t >= end);
    if (lane === -1) {
      lane = laneEnd.length;
      laneEnd.push(0);
    }
    laneEnd[lane] = it.t + gap;
    return { ...it, lane };
  });
  const lanes = Math.max(laneEnd.length, 1);
  const pct = (t: number) => `${(Math.min(t, maxDur) / maxDur) * 100}%`;

  const deathTip =
    diedAt != null
      ? `Died at ${formatClockSeconds(diedAt)}${phaseNote(phases, diedAt)}. ${
          readyAtDeath && readyAtDeath.length > 0
            ? `Ready then: ${readyAtDeath.join(", ")}.`
            : "No tracked defensive was ready."
        }`
      : "";

  return (
    <div
      className={`flex items-stretch rounded-lg ${highlight ? "bg-sky-50/60 dark:bg-sky-950/30" : ""}`}
    >
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="w-44 shrink-0 px-2 py-1 flex flex-col justify-center min-w-0 group"
        title="Open in Warcraft Logs"
      >
        <span
          className={`flex items-center gap-1 text-sm font-montserrat truncate ${
            highlight
              ? "font-bold text-slate-900 dark:text-white"
              : "text-slate-700 dark:text-slate-300"
          }`}
        >
          <span className="truncate">{title}</span>
          <ExternalLink className="w-3 h-3 shrink-0 opacity-0 group-hover:opacity-60" />
        </span>
        <span className="text-[11px] text-slate-500 dark:text-slate-400 font-montserrat tabular-nums truncate">
          {sub}
        </span>
      </a>
      <div
        className="relative flex-1 my-1"
        style={{ height: lanes * (ICON_PX + 2) + 14 }}
      >
        {/* Pull length */}
        <div
          className="absolute inset-y-0 left-0 rounded bg-slate-50 dark:bg-slate-900"
          style={{ width: pct(duration) }}
        />
        {/* Phases */}
        {phases.map((p, i) =>
          p.label ? (
            <div
              key={`${p.start}-${i}`}
              className={`absolute inset-y-0 overflow-hidden border-l border-slate-300 dark:border-slate-700 ${
                p.intermission
                  ? "bg-amber-100/70 dark:bg-amber-900/25"
                  : i % 2
                    ? "bg-slate-100 dark:bg-slate-800/60"
                    : ""
              }`}
              style={{
                left: pct(p.start),
                width: `calc(${pct(p.end)} - ${pct(p.start)})`,
              }}
              title={`${p.name || p.label}: ${formatClockSeconds(p.start)}–${formatClockSeconds(p.end)}`}
            >
              <span className="absolute top-0 left-1 text-[9px] leading-3 font-semibold text-slate-500 dark:text-slate-400 font-montserrat whitespace-nowrap">
                {p.label}
              </span>
            </div>
          ) : null,
        )}
        {/* After death */}
        {diedAt != null && (
          <div
            className="absolute inset-y-0 bg-slate-900/10 dark:bg-black/40 rounded-r"
            style={{
              left: pct(diedAt),
              width: `calc(${pct(duration)} - ${pct(diedAt)})`,
            }}
          />
        )}
        {/* Casts */}
        {placed.map(({ t, spell, lane }, i) => {
          const tip = `${spell.name} · ${formatClockSeconds(t)}${phaseNote(phases, t)}`;
          return (
            <img
              key={`${spell.id}-${t}-${i}`}
              src={wclAbilityIcon(spell.icon)}
              alt={tip}
              title={tip}
              className={`absolute rounded ring-2 ${
                spell.kind === "defensive"
                  ? "ring-emerald-500"
                  : "ring-white dark:ring-slate-950"
              }`}
              style={{
                left: pct(t),
                top: 12 + lane * (ICON_PX + 2),
                width: ICON_PX - 4,
                height: ICON_PX - 4,
                transform: "translateX(-50%)",
              }}
            />
          );
        })}
        {diedAt != null && (
          <span
            className="absolute top-0 -translate-x-1/2 text-red-500"
            style={{ left: pct(diedAt) }}
            title={deathTip}
            aria-label={deathTip}
          >
            <Skull className="w-3.5 h-3.5" />
          </span>
        )}
      </div>
    </div>
  );
};

const UsageTable: FC<{
  data: NonNullable<ReturnType<typeof useNightPlayerCooldowns>["data"]>;
  pull: CooldownPull;
  spells: CooldownSpell[];
}> = ({ data, pull, spells }) => {
  const deaths = data.pulls.filter((p) => p.died_at_seconds != null);
  const bench = data.benchmark ?? [];
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm font-montserrat">
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <th className="py-1.5 pr-3 font-semibold">Cooldown</th>
            <th
              className="py-1.5 px-3 font-semibold text-right"
              title="Typical gap between casts in top logs, or the listed cooldown"
            >
              Cooldown
            </th>
            <th className="py-1.5 px-3 font-semibold text-right">
              Pull {pull.number}
            </th>
            <th className="py-1.5 px-3 font-semibold text-right">All pulls</th>
            <th className="py-1.5 px-3 font-semibold text-right">Top logs</th>
            <th className="py-1.5 pl-3 font-semibold text-right">
              Ready when you died
            </th>
          </tr>
        </thead>
        <tbody>
          {spells.map((s) => {
            const id = String(s.id);
            const here = pull.uses[id];
            let used = 0;
            let possible = 0;
            for (const p of data.pulls) {
              used += p.uses[id]?.used ?? 0;
              possible += p.uses[id]?.possible ?? 0;
            }
            const benchCounts = bench.map((b) => b.casts[id]?.length ?? 0);
            const benchLen = median(bench.map((b) => b.duration_seconds));
            const ready = deaths.filter((p) =>
              p.ready_at_death.includes(s.id),
            ).length;
            return (
              <tr
                key={s.id}
                className="border-t border-slate-100 dark:border-slate-800"
              >
                <td className="py-1.5 pr-3">
                  <span className="flex items-center gap-2">
                    <img
                      src={wclAbilityIcon(s.icon)}
                      alt=""
                      className="w-5 h-5 rounded"
                    />
                    <span className="text-slate-900 dark:text-white">
                      {s.name}
                    </span>
                    <span
                      className={`text-[10px] uppercase tracking-wider ${
                        s.kind === "defensive"
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-slate-400"
                      }`}
                    >
                      {s.kind === "defensive" ? "Defensive" : "Major"}
                    </span>
                  </span>
                </td>
                <td
                  className="py-1.5 px-3 text-right tabular-nums text-slate-600 dark:text-slate-300"
                  title={
                    s.cooldown_source === "top_logs"
                      ? "Typical gap between casts in top logs"
                      : "Listed cooldown"
                  }
                >
                  {s.cooldown_source === "top_logs" ? "~" : ""}
                  {formatClockSeconds(s.cooldown_seconds)}
                  {s.charges > 1 ? ` ×${s.charges}` : ""}
                </td>
                <td className="py-1.5 px-3 text-right tabular-nums text-slate-900 dark:text-white">
                  {here ? `${here.used} of ${here.possible}` : "—"}
                </td>
                <td className="py-1.5 px-3 text-right tabular-nums text-slate-600 dark:text-slate-300">
                  {used} of {possible}
                </td>
                <td
                  className="py-1.5 px-3 text-right tabular-nums text-slate-600 dark:text-slate-300"
                  title="Median casts per kill in the top logs"
                >
                  {bench.length > 0
                    ? `${median(benchCounts)} in ${formatClockSeconds(benchLen)}`
                    : "—"}
                </td>
                <td className="py-1.5 pl-3 text-right tabular-nums text-slate-600 dark:text-slate-300">
                  {s.kind === "defensive" && deaths.length > 0
                    ? `${ready} of ${deaths.length}`
                    : "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-2 text-[11px] text-slate-400 dark:text-slate-500 font-montserrat">
        "Of" counts how many casts fit in the time alive: the charges at the
        pull, then one per cooldown. Cooldowns marked ~ are the typical gap
        between casts in the top logs, since talents shorten many of them.
      </p>
    </div>
  );
};

export default PlayerCooldowns;
