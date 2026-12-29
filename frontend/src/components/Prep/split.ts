// Share of the row's width a side-docked raid plan may take.
export const MIN_SPLIT = 0.3;
export const MAX_SPLIT = 0.7;
export const DEFAULT_SPLIT = 0.5;

export const clampSplit = (value: number) =>
  Math.min(MAX_SPLIT, Math.max(MIN_SPLIT, value));
