import type { ProgressionDifficulty } from "../../api/queryHooks";

export const DIFFICULTIES: ProgressionDifficulty[] = ["normal", "heroic", "mythic"];
export const DIFF_LABEL: Record<ProgressionDifficulty, string> = {
  normal: "Normal",
  heroic: "Heroic",
  mythic: "Mythic",
};
export const DIFF_SHORT: Record<ProgressionDifficulty, string> = {
  normal: "N",
  heroic: "H",
  mythic: "M",
};
export const DIFF_TEXT: Record<ProgressionDifficulty, string> = {
  normal: "text-emerald-600 dark:text-emerald-400",
  heroic: "text-violet-600 dark:text-violet-400",
  mythic: "text-orange-600 dark:text-orange-400",
};

export const formatFullDate = (iso: string) =>
  new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

export const timeAgo = (iso: string) => {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  return `${hours} hr${hours === 1 ? "" : "s"} ago`;
};

export const formatDuration = (seconds: number) => {
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  if (h === 0) return `${m}m`;
  return `${h}h ${m.toString().padStart(2, "0")}m`;
};

export type PullDifficulty = "heroic" | "mythic";
export const PULL_DIFFICULTIES: PullDifficulty[] = ["heroic", "mythic"];

// Bar fills per difficulty (checked for contrast and colour-blind
// separation on the light and dark surfaces).
export const DIFF_FILL: Record<PullDifficulty, string> = {
  heroic: "bg-violet-600 dark:bg-violet-500",
  mythic: "bg-orange-600",
};


// Warcraft Logs icon assets.
export const wclAbilityIcon = (icon: string) =>
  icon ? `https://assets.rpglogs.com/img/warcraft/abilities/${icon}` : "";
export const wclSpecIcon = (spec: string) =>
  spec ? `https://assets.rpglogs.com/img/warcraft/icons/${spec}.jpg` : "";

// "1:23" from seconds.
export const formatClockSeconds = (seconds: number) => {
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, "0")}`;
};
