import type { FC, ReactNode } from "react";
import { LayoutGrid, MousePointer2, Pencil, Shapes, Type } from "lucide-react";
import { DRAW_THICKNESSES, QUICK_COLORS, SHAPE_KINDS, type ShapeKind } from "./assets";

export type Tool = "select" | "draw" | "text" | "shape";

type ToolRailProps = {
  tool: Tool;
  onTool: (tool: Tool) => void;
  shapeKind: ShapeKind;
  onShapeKind: (kind: ShapeKind) => void;
  drawColor: string;
  onDrawColor: (c: string) => void;
  drawThickness: number;
  onDrawThickness: (n: number) => void;
  drawerOpen: boolean;
  onToggleDrawer: () => void;
};

const ShapeGlyph: FC<{ kind: ShapeKind }> = ({ kind }) => {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 2 };
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      {kind === "circle" && <circle cx="8" cy="8" r="6" {...common} />}
      {kind === "rect" && <rect x="2" y="2" width="12" height="12" rx="1" {...common} />}
      {kind === "triangle" && <path d="M8 2 L14 14 L2 14 Z" {...common} />}
      {kind === "right triangle" && <path d="M2 2 L14 14 L2 14 Z" {...common} />}
      {kind === "ring" && (
        <>
          <circle cx="8" cy="8" r="6" {...common} />
          <circle cx="8" cy="8" r="3" {...common} />
        </>
      )}
    </svg>
  );
};

const RailButton: FC<{
  active?: boolean;
  label: string;
  shortcut?: string;
  onClick: () => void;
  children: ReactNode;
}> = ({ active, label, shortcut, onClick, children }) => (
  <button
    onClick={onClick}
    aria-label={shortcut ? `${label} (${shortcut})` : label}
    aria-pressed={active}
    title={shortcut ? `${label}  ${shortcut}` : label}
    className={`flex h-10 w-10 items-center justify-center rounded-lg transition-colors ${
      active
        ? "bg-cyan-500/15 text-cyan-400 ring-1 ring-cyan-500/50"
        : "text-slate-400 hover:bg-slate-800 hover:text-slate-100"
    }`}
  >
    {children}
  </button>
);

const Flyout: FC<{ title: string; children: ReactNode }> = ({ title, children }) => (
  <div className="absolute left-12 top-0 z-(--z-popover) w-44 rounded-xl border border-slate-700 bg-slate-900 p-2 shadow-2xl shadow-black/50 animate-in fade-in slide-in-from-left-1 duration-150">
    <div className="px-1.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
      {title}
    </div>
    {children}
  </div>
);

export const ToolRail: FC<ToolRailProps> = ({
  tool,
  onTool,
  shapeKind,
  onShapeKind,
  drawColor,
  onDrawColor,
  drawThickness,
  onDrawThickness,
  drawerOpen,
  onToggleDrawer,
}) => (
  <nav
    aria-label="Tools"
    className="flex w-14 shrink-0 flex-col items-center gap-1 border-r border-slate-800 bg-slate-950 py-2.5"
  >
    <RailButton label={drawerOpen ? "Hide icons" : "Show icons"} active={drawerOpen} onClick={onToggleDrawer}>
      <LayoutGrid size={19} />
    </RailButton>
    <div className="my-1.5 h-px w-7 bg-slate-800" />
    <RailButton label="Select" shortcut="V" active={tool === "select"} onClick={() => onTool("select")}>
      <MousePointer2 size={19} />
    </RailButton>

    <div className="relative">
      <RailButton label="Draw" shortcut="P" active={tool === "draw"} onClick={() => onTool(tool === "draw" ? "select" : "draw")}>
        <Pencil size={19} />
      </RailButton>
      {tool === "draw" && (
        <Flyout title="Pen">
          <div className="grid grid-cols-4 gap-1.5 p-1">
            {QUICK_COLORS.map((c) => (
              <button
                key={c.value}
                onClick={() => onDrawColor(c.value)}
                aria-label={c.name}
                title={c.name}
                className={`h-7 rounded-md border-2 ${
                  drawColor.toLowerCase() === c.value ? "border-cyan-400" : "border-slate-700"
                }`}
                style={{ backgroundColor: c.value }}
              />
            ))}
          </div>
          <div className="mt-1 grid grid-cols-4 gap-1.5 p-1">
            {DRAW_THICKNESSES.map((n) => (
              <button
                key={n}
                onClick={() => onDrawThickness(n)}
                aria-label={`${n}px`}
                title={`${n}px`}
                className={`flex h-7 items-center justify-center rounded-md border ${
                  drawThickness === n ? "border-cyan-400 bg-cyan-500/10" : "border-slate-700 hover:bg-slate-800"
                }`}
              >
                <span className="rounded-full bg-slate-200" style={{ width: Math.min(n, 12) + 2, height: Math.min(n, 12) + 2 }} />
              </button>
            ))}
          </div>
        </Flyout>
      )}
    </div>

    <RailButton label="Text" shortcut="T" active={tool === "text"} onClick={() => onTool(tool === "text" ? "select" : "text")}>
      <Type size={19} />
    </RailButton>

    <div className="relative">
      <RailButton label="Shapes" shortcut="R" active={tool === "shape"} onClick={() => onTool(tool === "shape" ? "select" : "shape")}>
        <Shapes size={19} />
      </RailButton>
      {tool === "shape" && (
        <Flyout title="Shape">
          <div className="flex flex-col gap-0.5">
            {SHAPE_KINDS.map(({ kind, label }) => (
              <button
                key={kind}
                onClick={() => onShapeKind(kind)}
                className={`flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-800 ${
                  shapeKind === kind ? "text-cyan-400" : "text-slate-200"
                }`}
              >
                <ShapeGlyph kind={kind} />
                {label}
              </button>
            ))}
          </div>
        </Flyout>
      )}
    </div>
  </nav>
);
