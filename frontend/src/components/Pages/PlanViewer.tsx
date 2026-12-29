import {
  createRef,
  useState,
  type CSSProperties,
  type FC,
  useRef,
  useLayoutEffect,
  useEffect,
  useMemo,
} from "react";
import { useTheme, usePrepPreferences } from "../../hooks";
import { PlanTab } from "../Planner/PlanTab";
import type { Tab } from "../Planner/planTypes";
import { loadTabs } from "../Planner/planModel";
import type { Stage as StageType } from "konva/lib/Stage";
import { ExternalLink, XIcon } from "lucide-react";
import { noteThemes, themeCssVars } from "../../data/noteThemes";

type PlanViewerProps = {
  viewUrl: string;
  tabs: Tab[];
  startingId?: string | null;
  onClose: () => void;
  onTabChange?: (tabId: string) => void;
  // Hide the built-in close / open-in-new-tab buttons when the host
  // (e.g. Prep's raidplan panel) provides its own.
  showControls?: boolean;
};

const PlanViewer: FC<PlanViewerProps> = ({
  tabs: rawTabs,
  startingId,
  onClose,
  onTabChange,
  viewUrl,
  showControls = true,
}) => {
  // Saved content from any era: drops stored refs, repairs shapes, keeps ids.
  // Boss lookup isn't needed just to view, so no raid data is passed.
  const tabs = useMemo(() => loadTabs(rawTabs, []), [rawTabs]);
  const stageRefs = useMemo(
    () => tabs.map(() => createRef<StageType | null>()),
    [tabs],
  );
  const index = useMemo(() => {
    if (startingId) {
      const index = tabs.findIndex((x) => x.id === startingId);
      if (index != -1) {
        return index;
      }
      return 0;
    }
    return 0;
  }, [tabs, startingId]);
  const [activeTab, setActiveTab] = useState(index);
  const { colorMode } = useTheme();
  const { markdownTheme } = usePrepPreferences();
  const noteTheme = noteThemes[markdownTheme];
  const isDark = colorMode === "dark";
  const palette = isDark ? noteTheme.dark : noteTheme.light;
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5); // Start with a reasonable default

  const handleTabClick = (index: number) => {
    setActiveTab(index);
    if (tabs[index]) {
      onTabChange?.(tabs[index].id);
    }
  };

  const baseH = 720;
  const baseW = 1280;

  useEffect(() => {
    if (startingId) {
      const index = tabs.findIndex((x) => x.id === startingId);
      if (index != -1) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setActiveTab(index);
      }
      setActiveTab(index);
    }
  }, [tabs, startingId]);

  useLayoutEffect(() => {
    const updateScale = () => {
      if (containerRef.current) {
        const containerWidth = containerRef.current.offsetWidth - 32;
        const newScale = containerWidth / baseW;
        setScale(newScale);
      }
    };

    // Use requestAnimationFrame to ensure DOM is ready
    const rafId = requestAnimationFrame(updateScale);

    // Follow the container, not just the window: in Prep's side panel the
    // available width changes when the panel opens/closes or the sidebar
    // collapses, none of which fire a window resize.
    const observer =
      typeof ResizeObserver !== "undefined" && containerRef.current
        ? new ResizeObserver(updateScale)
        : null;
    if (observer && containerRef.current) observer.observe(containerRef.current);

    window.addEventListener("resize", updateScale);
    return () => {
      window.removeEventListener("resize", updateScale);
      observer?.disconnect();
      cancelAnimationFrame(rafId);
    };
  }, [baseW]);

  return (
    <div className="flex justify-center items-start w-full">
      <div className="w-full max-w-[95vw]" ref={containerRef}>
        <div
          style={{ ...themeCssVars(palette), fontFamily: noteTheme.fonts.body } as CSSProperties}
          className={`bg-(--nt-card-bg) border border-(--nt-card-border) ${noteTheme.card.radius} ${noteTheme.card.shadow} p-3`}
        >
          <div className="flex flex-col gap-1">
            {/* Tabs Overlay - rendered after PlanTabs so it paints on top */}
            {/* Small screens: one compact row that scrolls sideways, so many
                tabs don't wrap into a tall block above the plan. */}
            <div className="z-20 flex flex-row gap-1.5 sm:gap-2 items-center flex-nowrap sm:flex-wrap overflow-x-auto sm:overflow-visible pb-1 sm:pb-0 sm:max-w-[calc(100%-2rem)]">
              {tabs &&
                tabs.map((tab, index) => (
                  <div
                    key={tab.id}
                    className={`
                            shrink-0 flex items-center gap-2 px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-lg sm:rounded-xl
                            border transition-all duration-200 cursor-pointer
                            backdrop-blur-md shadow-lg
                            ${
                              activeTab === index
                                ? "bg-(--nt-link)/20 border-(--nt-link) text-(--nt-link)"
                                : "bg-(--nt-card-bg) border-(--nt-card-border) text-(--nt-muted) hover:text-(--nt-body) hover:border-(--nt-link)"
                            }
                          `}
                    onClick={() => handleTabClick(index)}
                  >
                    <span className="text-base sm:text-xl font-medium">{index + 1}</span>
                    {tab.name && (
                      <span className="text-sm font-medium max-w-48 truncate">
                        {tab.name}
                      </span>
                    )}
                  </div>
                ))}
              {showControls && (
              <>
              <div
                className={`
                        flex items-center gap-2 px-4 py-2 rounded-xl
                        border transition-all duration-200 cursor-pointer
                        backdrop-blur-md shadow-lg
                        ${
                          colorMode === "dark"
                            ? "bg-red-500/20 border-red-500 text-red-400 hover:bg-red-500/30 shadow-red-500/20"
                            : "bg-red-50/90 border-red-400 text-red-600 hover:bg-red-100/90"
                        }
                      `}
                onClick={onClose}
              >
                <XIcon size={16} />
              </div>
              <a href={`${window.location.origin}${viewUrl}`} target="_blank">
                <div
                  className={`
                          flex items-center gap-2 px-4 py-2 rounded-xl
                          border transition-all duration-200 cursor-pointer
                          backdrop-blur-md shadow-lg
                          ${
                            colorMode === "dark"
                              ? "bg-red-500/20 border-red-500 text-red-400 hover:bg-red-500/30 shadow-red-500/20"
                              : "bg-red-50/90 border-red-400 text-red-600 hover:bg-red-100/90"
                          }
                        `}
                >
                  <ExternalLink size={16} />
                </div>
              </a>
              </>
              )}
            </div>
            {/* Canvas Area - View Only */}
            <div className="flex flex-row justify-center w-full">
              <div
                style={{
                  zoom: scale,
                }}
              >
                <div
                  className="relative z-10 mt-2"
                  // style={{
                  //   transformOrigin: "top left",
                  //   width: `${baseW}px`,
                  //   height: `${baseH}px`,
                  // }}
                >
                  {tabs?.map((tab, i) => {
                    return (
                      <PlanTab
                        height={baseH}
                        width={baseW}
                        key={tab.id}
                        ref={stageRefs[i]}
                        isActive={i === activeTab}
                        backgroundSrc={tab.backgroundSrc}
                        selectedId={null}
                        selectedIds={[]}
                        groupKey={0}
                        setSelectedId={() => {}}
                        setSelectedIds={() => {}}
                        shapes={tab?.shapes}
                        handleChange={() => {}}
                        onGroupTransform={() => {}}
                        handleContextMenu={() => {}}
                        drawingMode={false}
                        onAddLine={() => {}}
                        drawingColor="white"
                        drawingThickness={2}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PlanViewer;
