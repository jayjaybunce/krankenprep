import { v4 as uuid } from "uuid";
import type { AllowedShapes, Shape } from "../planTypes";

export type Asset = { name: string; src: string; size: number };
export type AssetGroup = { group: string; items: Asset[] };

const icon = (name: string, src: string, size = 40): Asset => ({ name, src, size });

export const MARKERS: AssetGroup = {
  group: "Raid markers",
  items: [
    icon("Star", "/star.png"),
    icon("Circle", "/circle.png"),
    icon("Diamond", "/diamond.png"),
    icon("Triangle", "/triangle.png"),
    icon("Moon", "/moon.png"),
    icon("Square", "/square.png"),
    icon("Cross", "/cross.png"),
    icon("Skull", "/skull.png"),
  ],
};

export const ROLES: AssetGroup = {
  group: "Roles",
  items: [
    icon("Tank", "/tank.svg"),
    icon("Healer", "/healer.svg"),
    icon("Melee DPS", "/mdps.svg"),
    icon("Ranged DPS", "/rdps.svg"),
  ],
};

export const CLASSES: AssetGroup = {
  group: "Classes",
  items: [
    icon("Death Knight", "/deathknight.png"),
    icon("Demon Hunter", "/demonhunter.png"),
    icon("Druid", "/druid.png"),
    icon("Evoker", "/evoker.png"),
    icon("Hunter", "/hunter.png"),
    icon("Mage", "/mage.png"),
    icon("Monk", "/monk.png"),
    icon("Paladin", "/paladin.png"),
    icon("Priest", "/priest.png"),
    icon("Rogue", "/rogue.png"),
    icon("Shaman", "/shaman.png"),
    icon("Warlock", "/warlock.png"),
    icon("Warrior", "/warrior.png"),
  ],
};

/** Encounter NPCs are placed larger than spells, markers and class icons. */
export const NPC_ICON_SIZE = 80;

export type ShapeKind = "circle" | "rect" | "triangle" | "right triangle" | "ring";

export const SHAPE_KINDS: { kind: ShapeKind; label: string }[] = [
  { kind: "circle", label: "Circle" },
  { kind: "rect", label: "Rectangle" },
  { kind: "triangle", label: "Triangle" },
  { kind: "right triangle", label: "Right triangle" },
  { kind: "ring", label: "Ring" },
];

/** Quick colours shown in the floating selection bar and draw options. */
export const QUICK_COLORS: { name: string; value: string }[] = [
  { name: "White", value: "#ffffff" },
  { name: "Cyan", value: "#22d3ee" },
  { name: "Blue", value: "#3b82f6" },
  { name: "Green", value: "#22c55e" },
  { name: "Yellow", value: "#eab308" },
  { name: "Orange", value: "#f97316" },
  { name: "Red", value: "#ef4444" },
  { name: "Purple", value: "#a855f7" },
];

export const DRAW_THICKNESSES = [2, 4, 8, 15];

const base = {
  scaleX: 1,
  scaleY: 1,
  rotation: 0,
  stroke: "white",
  strokeWidth: 0,
  fill: "white",
};

/** A new shape of `kind`, centred on (x, y). Same defaults as the old toolbar, a little larger. */
export const makeShape = (kind: ShapeKind | "text", x: number, y: number): Shape => {
  const id = uuid();
  switch (kind) {
    case "circle":
      return { ...base, id, type: "circle", x, y, radiusX: 40, radiusY: 40, opacity: 0.7 };
    case "ring":
      return { ...base, id, type: "ring", x, y, radiusX: 40, radiusY: 40, ringWidth: 10, opacity: 0.7 };
    case "rect":
      return { ...base, id, type: "rect", x: x - 40, y: y - 40, width: 80, height: 80, opacity: 0.7 };
    case "triangle":
      return { ...base, id, type: "triangle", x, y, points: [0, -40, -34.64, 20, 34.64, 20], opacity: 0.7 };
    case "right triangle":
      return { ...base, id, type: "right triangle", x: x - 30, y: y - 30, points: [0, 0, 60, 60, 60, 0], opacity: 0.7 };
    case "text":
      return { ...base, id, type: "text", x, y, text: "Text", fontSize: 24, fontFamily: "Arial", opacity: 1 };
  }
};

/** An image shape (marker, role, class or encounter icon) centred on (x, y). */
export const makeImage = (asset: Pick<Asset, "src" | "size">, x: number, y: number): Shape => ({
  ...base,
  id: uuid(),
  type: "img",
  src: asset.src,
  x: x - asset.size / 2,
  y: y - asset.size / 2,
  width: asset.size,
  height: asset.size,
  opacity: 1,
});

const SHAPE_TYPES: AllowedShapes[] = ["rect", "circle", "triangle", "right triangle", "ring"];

/** Which field the quick colour sets for a shape, or null if colour doesn't apply (icons). */
export const colorField = (shape: Shape): "fill" | "stroke" | null => {
  if (SHAPE_TYPES.includes(shape.type) || shape.type === "text") return "fill";
  if (shape.type === "line") return "stroke";
  return null;
};

/** Human-readable name for the inspector header. */
export const shapeTitle = (shape: Shape): string => {
  if (shape.type === "img") {
    const all = [...MARKERS.items, ...ROLES.items, ...CLASSES.items];
    return all.find((a) => a.src === shape.src)?.name ?? "Icon";
  }
  if (shape.type === "line") return "Drawing";
  if (shape.type === "text") return "Text";
  return SHAPE_KINDS.find((k) => k.kind === shape.type)?.label ?? "Shape";
};

export const ASSET_DRAG_MIME = "application/x-krankenprep-asset";
