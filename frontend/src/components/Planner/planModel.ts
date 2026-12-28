import { v4 as uuid } from "uuid";
import type { RaidData } from "../../data/raids";
import type { Shape, Tab } from "./planTypes";
import { normalizeShapes } from "./shapeUtils";

// ── Loading and saving raid plans ──────────────────────────────────────────────
//
// Every place that reads RaidPlan.content goes through loadTabs(), and the
// editor writes through saveTabs(). That keeps old plans working:
//
//  - Content stays an array of slides. No version field, no DB migration.
//  - Unknown fields on a slide are preserved, so nothing written by a newer
//    (or older) build is lost on a round trip.
//  - Slide ids are never regenerated — Prep links to /tab/:tabId.
//  - Plans saved before this rework stored each slide's Konva `ref`, which
//    serialised the whole stage into the JSON. It's dropped on load and never
//    written again, so an old plan sheds that bloat on its next save.
//  - Shapes saved with a leftover scaleX/scaleY are repaired (see bakeScale).
//  - The boss is resolved by NAME first. raidIndex/bossIndex are positions in
//    data/raids.ts, which shift whenever a raid or boss is inserted; they're
//    only a fallback, then rewritten to the resolved positions.
//  - backgroundSrc is what gets drawn. If that map has since been renamed or
//    removed from raids.ts, the slide still shows the stored image.

type RawSlide = Partial<Tab> & { ref?: unknown; [key: string]: unknown };

const asNumber = (v: unknown, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? v : fallback;

const asString = (v: unknown, fallback = "") =>
  typeof v === "string" ? v : fallback;

export type BossLocation = { raidIndex: number; bossIndex: number } | null;

/** Finds a boss by name, then by stored position if that still names a boss. */
export const resolveBoss = (
  raidData: RaidData,
  bossName: string,
  raidIndex?: number,
  bossIndex?: number,
): BossLocation => {
  if (bossName) {
    for (let r = 0; r < raidData.length; r++) {
      const b = raidData[r].bosses.findIndex((boss) => boss.name === bossName);
      if (b !== -1) return { raidIndex: r, bossIndex: b };
    }
  }
  if (
    raidIndex !== undefined &&
    bossIndex !== undefined &&
    raidData[raidIndex]?.bosses[bossIndex] &&
    !bossName
  ) {
    return { raidIndex, bossIndex };
  }
  return null;
};

const loadShape = (raw: unknown): Shape | null => {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Shape;
  if (typeof s.type !== "string") return null;
  return {
    ...s,
    id: asString(s.id) || uuid(),
    x: asNumber(s.x, 0),
    y: asNumber(s.y, 0),
    scaleX: asNumber(s.scaleX, 1),
    scaleY: asNumber(s.scaleY, 1),
    rotation: asNumber(s.rotation, 0),
    opacity: asNumber(s.opacity, 1),
    strokeWidth: asNumber(s.strokeWidth, 0),
    stroke: asString(s.stroke),
    fill: asString(s.fill),
  };
};

export const loadTab = (raw: unknown, raidData: RaidData): Tab | null => {
  if (!raw || typeof raw !== "object") return null;
  // Drop the serialised Konva ref; keep every other field, known or not.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { ref: _ref, ...rest } = raw as RawSlide;

  const boss = asString(rest.boss);
  const storedRaid = asNumber(rest.raidIndex, 0);
  const storedBoss = asNumber(rest.bossIndex, 0);
  const located = resolveBoss(raidData, boss, storedRaid, storedBoss);
  const raidIndex = located?.raidIndex ?? storedRaid;
  const bossIndex = located?.bossIndex ?? storedBoss;

  const backgroundSrc = asString(rest.backgroundSrc);
  const backgrounds = located
    ? raidData[raidIndex].bosses[bossIndex].backgrounds
    : [];
  const bgFound = backgrounds.findIndex((b) => b.src === backgroundSrc);

  const shapes = Array.isArray(rest.shapes)
    ? rest.shapes.map(loadShape).filter((s): s is Shape => s !== null)
    : [];

  const tab: Tab = {
    ...(rest as object),
    id: asString(rest.id) || uuid(),
    shapes: normalizeShapes(shapes),
    backgroundSrc,
    boss,
    raidIndex,
    bossIndex,
    backgroundIndex: bgFound !== -1 ? bgFound : asNumber(rest.backgroundIndex, 0),
  };
  if (typeof rest.name === "string" && rest.name.trim()) {
    tab.name = rest.name;
  } else {
    delete tab.name;
  }
  return tab;
};

/** Parses RaidPlan.content from any era into slides the editor and viewers can use. */
export const loadTabs = (content: unknown, raidData: RaidData): Tab[] => {
  if (!Array.isArray(content)) return [];
  return content
    .map((raw) => loadTab(raw, raidData))
    .filter((t): t is Tab => t !== null);
};

/** What gets sent to the API. Never includes a ref, always plain JSON. */
export const saveTabs = (tabs: Tab[]): Tab[] =>
  tabs.map((tab) => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { ref: _ref, ...rest } = tab as Tab & { ref?: unknown };
    return JSON.parse(JSON.stringify(rest)) as Tab;
  });

export const slideLabel = (tab: Pick<Tab, "name">, index: number) =>
  tab.name?.trim() || `Slide ${index + 1}`;

/** A blank first slide for a new plan: the first boss and its first map. */
export const newPlanTab = (raidData: RaidData): Tab => {
  const boss = raidData[0].bosses[0];
  return {
    id: uuid(),
    shapes: [],
    backgroundSrc: boss.backgrounds[0]?.src ?? "",
    boss: boss.name,
    raidIndex: 0,
    bossIndex: 0,
    backgroundIndex: 0,
  };
};
