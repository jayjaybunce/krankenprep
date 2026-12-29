import { createContext } from "react";
import type { MarkdownSize } from "../data/noteTypography";
import { DEFAULT_THEME_ID, type ThemeId } from "../data/noteThemes";

export type { MarkdownSize };
export type LayoutMode = "split" | "notes";
// Where an open raid plan sits on desktop. Mobile always uses "top".
export type RaidplanDock = "side" | "top";

export type PrepPreferencesState = {
  markdownSize: MarkdownSize;
  setMarkdownSize: (size: MarkdownSize) => void;
  markdownTheme: ThemeId;
  setMarkdownTheme: (theme: ThemeId) => void;
  layoutMode: LayoutMode;
  setLayoutMode: (mode: LayoutMode) => void;
  raidplanDock: RaidplanDock;
  setRaidplanDock: (dock: RaidplanDock) => void;
  // Share of the width the raid plan gets when docked to the side (0-1).
  raidplanSplit: number;
  setRaidplanSplit: (split: number) => void;
};

export const PrepPreferencesContext = createContext<PrepPreferencesState>({
  markdownSize: "medium",
  setMarkdownSize: () => {},
  markdownTheme: DEFAULT_THEME_ID,
  setMarkdownTheme: () => {},
  layoutMode: "split",
  setLayoutMode: () => {},
  raidplanDock: "side",
  setRaidplanDock: () => {},
  raidplanSplit: 0.5,
  setRaidplanSplit: () => {},
});
