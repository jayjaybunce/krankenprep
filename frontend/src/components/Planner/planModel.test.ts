import { describe, expect, it } from "vitest";
import type { RaidData } from "../../data/raids";
import { loadTabs, saveTabs, resolveBoss, slideLabel } from "./planModel";

// Fixtures shaped like plans saved by the pre-rework editor: each slide still
// carries its serialised Konva `ref`, shapes may carry a leftover scale, and
// raidIndex/bossIndex were whatever data/raids.ts looked like at save time.

const raidData: RaidData = [
  {
    raidName: "Raid A",
    bosses: [
      {
        name: "New Boss Inserted Later",
        backgrounds: [{ name: "Room", src: "/a/new/room.png" }],
        npcIcons: [],
        spellIcons: [],
      },
      {
        name: "Ula'tek",
        backgrounds: [
          { name: "Platform", src: "/a/ulatek/platform.png" },
          { name: "Left", src: "/a/ulatek/left.png" },
        ],
        npcIcons: [],
        spellIcons: [],
      },
    ],
  },
];

const oldSlide = (overrides: Record<string, unknown> = {}) => ({
  id: "slide-1",
  boss: "Ula'tek",
  // Saved when Ula'tek was the FIRST boss — a boss was inserted before it since.
  raidIndex: 0,
  bossIndex: 0,
  backgroundIndex: 1,
  backgroundSrc: "/a/ulatek/left.png",
  ref: { current: '{"attrs":{"width":1280},"className":"Stage","children":[]}' },
  shapes: [
    {
      type: "rect",
      id: "r1",
      x: 10,
      y: 20,
      width: 40,
      height: 20,
      scaleX: 2,
      scaleY: 2,
      rotation: 0,
      fill: "white",
      stroke: "white",
      strokeWidth: 0,
      opacity: 0.7,
    },
    {
      type: "img",
      id: "i1",
      x: 100,
      y: 100,
      width: 40,
      height: 40,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      fill: "white",
      stroke: "white",
      strokeWidth: 0,
      opacity: 1,
      src: "/skull.png",
      text: "MT",
    },
  ],
  ...overrides,
});

describe("loadTabs — plans saved before the rework", () => {
  it("drops the serialised ref and never writes it back", () => {
    const [tab] = loadTabs([oldSlide()], raidData);
    expect("ref" in tab).toBe(false);
    expect(JSON.stringify(saveTabs([tab]))).not.toContain('"ref"');
  });

  it("keeps slide ids exactly (Prep deep links use them)", () => {
    const tabs = loadTabs([oldSlide(), oldSlide({ id: "slide-2" })], raidData);
    expect(tabs.map((t) => t.id)).toEqual(["slide-1", "slide-2"]);
  });

  it("resolves the boss by name when raids.ts positions have shifted", () => {
    const [tab] = loadTabs([oldSlide()], raidData);
    expect(tab.raidIndex).toBe(0);
    expect(tab.bossIndex).toBe(1);
    expect(tab.backgroundIndex).toBe(1);
    expect(tab.backgroundSrc).toBe("/a/ulatek/left.png");
  });

  it("still shows the stored map when the boss or map is no longer listed", () => {
    const [tab] = loadTabs(
      [oldSlide({ boss: "Removed Boss", backgroundSrc: "/old/map.png" })],
      raidData,
    );
    expect(tab.backgroundSrc).toBe("/old/map.png");
    expect(resolveBoss(raidData, tab.boss, tab.raidIndex, tab.bossIndex)).toBeNull();
  });

  it("bakes leftover scale into real dimensions at the same visual size", () => {
    const [tab] = loadTabs([oldSlide()], raidData);
    const rect = tab.shapes.find((s) => s.id === "r1")!;
    expect(rect.scaleX).toBe(1);
    expect(rect.scaleY).toBe(1);
    expect(rect.width).toBe(80);
    expect(rect.height).toBe(40);
  });

  it("preserves fields it doesn't know about", () => {
    const [tab] = loadTabs([oldSlide({ futureField: { a: 1 } })], raidData);
    expect((tab as unknown as { futureField: unknown }).futureField).toEqual({ a: 1 });
  });

  it("falls back to 'Slide N' for slides with no name", () => {
    const [a, b] = loadTabs([oldSlide(), oldSlide({ id: "s2", name: "P1 Soaks" })], raidData);
    expect(a.name).toBeUndefined();
    expect(slideLabel(a, 0)).toBe("Slide 1");
    expect(slideLabel(b, 1)).toBe("P1 Soaks");
  });

  it("tolerates junk content without throwing", () => {
    expect(loadTabs(null, raidData)).toEqual([]);
    expect(loadTabs([null, 3, { shapes: "nope" }], raidData)).toHaveLength(1);
  });

  it("round-trips: load → save → load is stable", () => {
    const once = saveTabs(loadTabs([oldSlide()], raidData));
    const twice = saveTabs(loadTabs(once, raidData));
    expect(twice).toEqual(once);
  });
});
