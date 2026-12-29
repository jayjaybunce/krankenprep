import { useEffect, useRef, useState, type FC } from "react";
import { createPortal } from "react-dom";
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  MapPinned,
  Maximize2,
  Minimize2,
  PanelRight,
  PanelTop,
  X,
} from "lucide-react";
import PlanViewer from "../Pages/PlanViewer";
import type { RaidPlan } from "../../api/queryHooks";

type RaidplanPanelProps = {
  shareId: string;
  planData?: RaidPlan;
  isLoading: boolean;
  // The tab a note link asked for. Later tab clicks stay local (see below).
  initialTabId?: string;
  onClose: () => void;
  // "side": a column beside the notes, full height. "top": pinned above them.
  dock: "side" | "top";
  // Omitted where only one dock makes sense (mobile).
  onToggleDock?: () => void;
  // Mobile: the plan scrolls with the page instead of being pinned, so it
  // can use the full width (no height cap needed).
  inline?: boolean;
};

// The plan is 16:9 and PlanViewer scales to its container's width, so the
// height is capped by capping the width. ~56px allows for the tab row.
const PINNED_MAX_WIDTH = "min(100%, calc((45vh - 56px) * 16 / 9))";
// Side dock: as wide as the column allows, unless that would overflow the
// column's height (very wide, short windows).
const SIDE_MAX_WIDTH = "min(100%, calc((100vh - 140px) * 16 / 9))";
const FULLSCREEN_MAX_WIDTH = "min(100%, calc((100dvh - 120px) * 16 / 9))";

const LoadingSkeleton = () => (
  <div className="flex flex-col gap-2">
    <div className="flex flex-row gap-2 items-center">
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          className="h-8 w-10 rounded-xl bg-slate-200 dark:bg-slate-700 animate-pulse"
        />
      ))}
    </div>
    <div className="aspect-video w-full rounded-lg bg-slate-200 dark:bg-slate-700 animate-pulse" />
  </div>
);

const HeaderButton: FC<{
  label: string;
  onClick?: () => void;
  href?: string;
  children: React.ReactNode;
}> = ({ label, onClick, href, children }) => {
  const className =
    "p-1.5 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors";
  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={label}
        title={label}
        className={className}
      >
        {children}
      </a>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={className}
    >
      {children}
    </button>
  );
};

// Opens when a raidplan link in a note is clicked, without moving the reader's
// place in the notes. Two docks:
// - side (desktop default): its own column beside the notes, resizable.
// - top: pinned above the notes, which scroll underneath; height-capped and
//   collapsible to its header.
// Either way, Full screen shows it at the largest size the window allows.
export const RaidplanPanel: FC<RaidplanPanelProps> = ({
  shareId,
  planData,
  isLoading,
  initialTabId,
  onClose,
  dock,
  onToggleDock,
  inline = false,
}) => {
  // The tab is kept in local state rather than the URL: navigating on every
  // tab click re-renders the whole Prep page, which remounts the notes'
  // markdown and restarts any GIFs in them. null = "use initialTabId".
  // Also lets the full-screen view open on the tab you were looking at.
  const [localTabId, setLocalTabId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  // Inline (mobile) only: whether the plan has scrolled up out of view, in
  // which case a floating button offers it full screen.
  const sectionRef = useRef<HTMLElement>(null);
  const [scrolledPast, setScrolledPast] = useState(false);

  // A newly clicked plan link always shows the new plan, open.
  const [prevShareId, setPrevShareId] = useState(shareId);
  if (shareId !== prevShareId) {
    setPrevShareId(shareId);
    setLocalTabId(null);
    setCollapsed(false);
  }

  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  useEffect(() => {
    const el = sectionRef.current;
    if (!inline || !el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) =>
        // Only once it's above the screen, not before it's been reached.
        setScrolledPast(!entry.isIntersecting && entry.boundingClientRect.top < 0),
      // Count the plan as gone once only a sliver is left under the top bar.
      { rootMargin: "-56px 0px 0px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [inline]);

  const externalUrl = planData
    ? `${window.location.origin}${planData.sequence}/${planData.share_id}`
    : undefined;

  const renderViewer = (maxWidth: string) =>
    isLoading ? (
      <div className="mx-auto w-full" style={{ maxWidth }}>
        <LoadingSkeleton />
      </div>
    ) : planData ? (
      <div className="mx-auto w-full" style={{ maxWidth }}>
        <PlanViewer
          viewUrl={`${planData.sequence}/${planData.share_id}`}
          onClose={onClose}
          onTabChange={setLocalTabId}
          tabs={planData.content}
          startingId={localTabId ?? initialTabId}
          showControls={false}
        />
      </div>
    ) : (
      <p className="p-3 text-sm text-slate-500 dark:text-slate-400 font-montserrat">
        This raid plan couldn't be loaded. It may have been deleted.
      </p>
    );

  const header = (
    <div className="flex items-center gap-1 pl-3 pr-1.5 py-1.5 shrink-0">
      <MapPinned className="w-4 h-4 text-cyan-500 shrink-0" />
      <span className="flex-1 min-w-0 truncate ml-1 text-sm font-semibold font-montserrat text-slate-900 dark:text-white">
        {planData?.name || "Raid plan"}
      </span>
      {externalUrl && (
        <HeaderButton label="Open in new tab" href={externalUrl}>
          <ExternalLink className="w-4 h-4" />
        </HeaderButton>
      )}
      {onToggleDock && !expanded && (
        <HeaderButton
          label={dock === "side" ? "Dock above notes" : "Dock beside notes"}
          onClick={onToggleDock}
        >
          {dock === "side" ? (
            <PanelTop className="w-4 h-4" />
          ) : (
            <PanelRight className="w-4 h-4" />
          )}
        </HeaderButton>
      )}
      {expanded ? (
        <HeaderButton label="Exit full screen" onClick={() => setExpanded(false)}>
          <Minimize2 className="w-4 h-4" />
        </HeaderButton>
      ) : (
        <>
          {dock === "top" && (
            <HeaderButton
              label={collapsed ? "Show raid plan" : "Collapse raid plan"}
              onClick={() => setCollapsed((c) => !c)}
            >
              {collapsed ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronUp className="w-4 h-4" />
              )}
            </HeaderButton>
          )}
          <HeaderButton label="Full screen" onClick={() => setExpanded(true)}>
            <Maximize2 className="w-4 h-4" />
          </HeaderButton>
        </>
      )}
      <HeaderButton label="Close raid plan" onClick={onClose}>
        <X className="w-4 h-4" />
      </HeaderButton>
    </div>
  );

  return (
    <>
      {dock === "side" ? (
        <section
          aria-label="Raid plan"
          className="h-full flex flex-col min-h-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950"
        >
          {header}
          <div className="flex-1 min-h-0 overflow-y-auto px-2 pb-2">
            {expanded ? (
              <p className="p-3 text-sm text-slate-500 dark:text-slate-400 font-montserrat">
                Showing full screen.
              </p>
            ) : (
              renderViewer(SIDE_MAX_WIDTH)
            )}
          </div>
        </section>
      ) : (
        <section
          ref={sectionRef}
          aria-label="Raid plan"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 shadow-lg shadow-black/10 dark:shadow-black/40"
        >
          {header}
          {!collapsed && !expanded && (
            <div className="px-2 pb-2">{renderViewer(inline ? "100%" : PINNED_MAX_WIDTH)}</div>
          )}
        </section>
      )}

      {inline &&
        scrolledPast &&
        !expanded &&
        createPortal(
          <button
            type="button"
            onClick={() => setExpanded(true)}
            aria-label={`Open raid plan${planData?.name ? `: ${planData.name}` : ""} full screen`}
            className="fixed right-4 z-(--z-floating) inline-flex items-center gap-2 h-11 pl-3.5 pr-4 rounded-full border border-cyan-500/40 bg-white/95 dark:bg-slate-900/95 backdrop-blur shadow-lg shadow-black/20 dark:shadow-black/50 text-sm font-semibold font-montserrat text-slate-900 dark:text-white active:scale-95 transition-transform"
            style={{ bottom: "calc(1rem + env(safe-area-inset-bottom))" }}
          >
            <MapPinned className="w-4 h-4 text-cyan-500" />
            Raid plan
          </button>,
          document.body,
        )}

      {/* Portaled: the pinned card sits in a sticky, z-indexed wrapper, which
          would otherwise trap a fixed overlay beneath the app's top bar. */}
      {expanded &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Raid plan"
            className="fixed inset-0 z-(--z-modal) flex flex-col bg-neutral-50 dark:bg-neutral-950"
          >
            <div className="border-b border-slate-200 dark:border-slate-800">
              {header}
            </div>
            <div className="flex-1 min-h-0 overflow-auto p-2 lg:p-4 flex items-start">
              {renderViewer(FULLSCREEN_MAX_WIDTH)}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
};
