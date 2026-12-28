import { createContext } from "react";
import type { Shape } from "./planTypes";

// ── Scale baking ───────────────────────────────────────────────────────────────
//
// Invariant: a stored Shape always has scaleX === scaleY === 1. Size lives in
// the type's own dimension fields (width/height, radiusX/radiusY, points,
// fontSize) instead.
//
// Why: each shape's onTransformEnd folds the Konva node's scale into those
// dimension fields. If a stored scaleX/scaleY is ever != 1 (old group
// transforms wrote them), the next full re-render applies that scale AGAIN on
// top of the already-enlarged dimensions — so the shape grows a little more
// every time it's resized or re-selected. That was the "ballooning" bug.

const MIN_DIM = 5;
const MIN_LABEL = 8;

const scalePoints = (points: number[], sx: number, sy: number) =>
  points.map((p, i) => (i % 2 === 0 ? p * sx : p * sy));

/**
 * Returns `shape` with a (sx, sy) scale folded into its real dimensions and
 * scaleX/scaleY reset to 1.
 */
export const bakeScale = (shape: Shape, sx: number, sy: number): Shape => {
  const ax = Math.abs(sx);
  const ay = Math.abs(sy);
  const uniform = Math.min(ax, ay);
  const next: Shape = { ...shape, scaleX: 1, scaleY: 1 };

  switch (shape.type) {
    case "rect":
    case "img":
      next.width = Math.max(MIN_DIM, (shape.width ?? 40) * ax);
      next.height = Math.max(MIN_DIM, (shape.height ?? 40) * ay);
      break;
    case "circle":
      next.radiusX = Math.max(MIN_DIM, (shape.radiusX ?? 20) * ax);
      next.radiusY = Math.max(MIN_DIM, (shape.radiusY ?? 20) * ay);
      break;
    case "ring":
      // Rings only render as circles, so they scale uniformly.
      next.radiusX = Math.max(MIN_DIM, (shape.radiusX ?? 40) * uniform);
      next.radiusY = next.radiusX;
      next.ringWidth = Math.max(2, (shape.ringWidth ?? 10) * uniform);
      break;
    case "triangle":
    case "right triangle":
    case "line":
      if (shape.points) next.points = scalePoints(shape.points, sx, sy);
      break;
    case "text":
      next.fontSize = Math.max(MIN_LABEL, (shape.fontSize ?? 24) * Math.max(ax, ay));
      break;
  }

  if (shape.type !== "text") {
    next.labelFontSize = Math.max(MIN_LABEL, (shape.labelFontSize ?? 14) * uniform);
  }
  return next;
};

const isUnscaled = (s: Shape) =>
  (s.scaleX ?? 1) === 1 && (s.scaleY ?? 1) === 1;

/**
 * Repairs shapes saved with a leftover scale. Visual size is preserved: the
 * stored scale is folded into the dimensions exactly as it would have rendered.
 * Text never rendered its scale, so for text it's simply dropped.
 */
export const normalizeShape = (s: Shape): Shape => {
  if (isUnscaled(s)) return s;
  if (s.type === "text") return { ...s, scaleX: 1, scaleY: 1 };
  return bakeScale(s, s.scaleX ?? 1, s.scaleY ?? 1);
};

export const normalizeShapes = (shapes: Shape[]): Shape[] =>
  shapes.every(isUnscaled) ? shapes : shapes.map(normalizeShape);

// ── Z-order ────────────────────────────────────────────────────────────────────
//
// Shapes paint in array order, so index = stacking order (last = front).

export type ZOrderAction = "front" | "forward" | "backward" | "back";

export const reorderShapes = (
  shapes: Shape[],
  ids: Set<string>,
  action: ZOrderAction,
): Shape[] => {
  if (ids.size === 0) return shapes;
  const picked = shapes.filter((s) => ids.has(s.id));
  const rest = shapes.filter((s) => !ids.has(s.id));

  if (action === "front") return [...rest, ...picked];
  if (action === "back") return [...picked, ...rest];

  // forward/backward: swap each selected shape one step past its neighbour,
  // walking in the direction of travel so adjacent selected shapes move as a
  // block instead of leapfrogging each other.
  const next = [...shapes];
  if (action === "forward") {
    for (let i = next.length - 2; i >= 0; i--) {
      if (ids.has(next[i].id) && !ids.has(next[i + 1].id)) {
        [next[i], next[i + 1]] = [next[i + 1], next[i]];
      }
    }
  } else {
    for (let i = 1; i < next.length; i++) {
      if (ids.has(next[i].id) && !ids.has(next[i - 1].id)) {
        [next[i], next[i - 1]] = [next[i - 1], next[i]];
      }
    }
  }
  return next;
};

// ── Canvas zoom ─────────────────────────────────────────────────────────────────

/**
 * The editor canvas is drawn at a fixed 1280×720 and scaled to fit the window
 * with CSS `zoom`. Konva doesn't know about that zoom, so a "10px" anchor can
 * end up 5px on screen. Provide the zoom here so handles stay a constant,
 * clickable size on screen.
 */
export const CanvasZoomContext = createContext(1);

/** Name of the top-layer group that transformers are portaled into. */
export const TRANSFORMER_LAYER = "transformer-layer";
