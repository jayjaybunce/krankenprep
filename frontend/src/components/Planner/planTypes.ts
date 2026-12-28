export type AllowedShapes =
  | "rect"
  | "circle"
  | "triangle"
  | "right triangle"
  | "ring"
  | "img"
  | "line"
  | "text";

export type Shape = {
  type: AllowedShapes;
  x: number;
  y: number;
  id: string;
  scaleX: number;
  scaleY: number;
  height?: number;
  stroke: string;
  strokeWidth: number;
  width?: number;
  rotation: number;
  fill: string;
  src?: string | null;
  opacity: number;
  radiusX?: number;
  radiusY?: number;
  points?: number[]; // For line drawing
  text?: string; // For text elements
  fontSize?: number; // For text elements
  fontFamily?: string; // For text elements
  locked?: boolean; // For locking shapes
  labelFontSize?: number; // Font size for shape label, scales with shape transforms
  ringWidth?: number; // For ring shape: thickness (outerRadius - innerRadius)
};

/**
 * One slide of a raid plan, exactly as it is stored in RaidPlan.content.
 *
 * Compatibility contract (see planModel.ts): fields may be ADDED (optional)
 * but never renamed or removed, and `id` never changes once created — Prep
 * deep links reference slides by id.
 */
export type Tab = {
  id: string;
  shapes: Shape[];
  backgroundSrc: string;
  raidIndex: number;
  bossIndex: number;
  backgroundIndex: number;
  boss: string;
  /** Optional slide name. Plans saved before names existed have none. */
  name?: string;
};

export const CANVAS_WIDTH = 1280;
export const CANVAS_HEIGHT = 720;
