import {
  createRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type FC,
  type MouseEvent as ReactMouseEvent,
  type RefObject,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { v4 as uuid } from "uuid";
import type Konva from "konva";
import type { Stage as StageType } from "konva/lib/Stage";
import type { KonvaEventObject } from "konva/lib/Node";
import { PlanTab } from "./PlanTab";
import { useCreateRaidplan, useUpdateRaidplan } from "../../api/mutationHooks";
import { useUser } from "../../hooks";
import type { RaidData } from "../../data/raids";
import { CANVAS_HEIGHT, CANVAS_WIDTH, type Shape, type Tab } from "./planTypes";
import { resolveBoss, saveTabs } from "./planModel";
import {
  bakeScale,
  CanvasZoomContext,
  normalizeShape,
  reorderShapes,
  type ZOrderAction,
} from "./shapeUtils";
import { usePlanEditor } from "./usePlanEditor";
import { TopBar, type SaveStatus } from "./editor/TopBar";
import { ToolRail, type Tool } from "./editor/ToolRail";
import { AssetDrawer } from "./editor/AssetDrawer";
import { SelectionBar, type Box } from "./editor/SelectionBar";
import { ContextMenu, type MenuItem } from "./editor/ContextMenu";
import { Inspector } from "./editor/Inspector";
import { SlideStrip } from "./editor/SlideStrip";
import { ShortcutSheet } from "./editor/ShortcutSheet";
import {
  ASSET_DRAG_MIME,
  colorField,
  makeImage,
  makeShape,
  type Asset,
  type ShapeKind,
} from "./editor/assets";

export type { Shape, Tab } from "./planTypes";

type PlannerProps = {
  initialTabs: Tab[];
  initialName: string;
  raidData: RaidData;
  mode: "create" | "edit" | "view";
  /** The saved plan, when there is one. */
  plan?: { id: number; shareId: string; editId: string; sequence: string; raid: string };
};

type Menu = { x: number; y: number; canvasX: number; canvasY: number; onShape: boolean };

const isTypingTarget = (target: EventTarget | null) => {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return (
    el.tagName === "INPUT" ||
    el.tagName === "TEXTAREA" ||
    el.tagName === "SELECT" ||
    el.isContentEditable
  );
};

/** Visual centre, used to paste a selection centred on the cursor. */
const visualCenter = (s: Shape) => {
  if (s.type === "rect" || s.type === "img") {
    return { cx: s.x + (s.width || 40) / 2, cy: s.y + (s.height || 40) / 2 };
  }
  return { cx: s.x, cy: s.y };
};

const Planner: FC<PlannerProps> = ({ initialTabs, initialName, raidData, mode, plan }) => {
  const isViewing = mode === "view";
  const navigate = useNavigate();
  const location = useLocation();
  const user = useUser();
  const editor = usePlanEditor(initialTabs, initialName);
  const { tabs, active, updateTab, updateTabs, setActive, undo, redo, markSaved } = editor;
  const tab = tabs[active];

  const bossLoc = resolveBoss(raidData, tab.boss, tab.raidIndex, tab.bossIndex);
  const boss = bossLoc ? raidData[bossLoc.raidIndex].bosses[bossLoc.bossIndex] : null;

  // ── UI state (not part of the saved plan, not in undo history) ─────────────
  const [tool, setTool] = useState<Tool>("select");
  const [shapeKind, setShapeKind] = useState<ShapeKind>("circle");
  const [drawColor, setDrawColor] = useState("#ffffff");
  const [drawThickness, setDrawThickness] = useState(4);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(() => window.innerWidth >= 1024);
  const [inspectorOverlay, setInspectorOverlay] = useState(false);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [clipboard, setClipboard] = useState<Shape[]>([]);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [box, setBox] = useState<Box | null>(null);
  const [interacting, setInteracting] = useState(false);
  const [zoom, setZoom] = useState(0.5);
  const [thumbTick, setThumbTick] = useState(0);
  const shiftRef = useRef(false);
  const pointerRef = useRef<{ x: number; y: number } | null>(null);
  const areaRef = useRef<HTMLDivElement>(null);

  // One stable Konva stage ref per slide id.
  const [stageRefs] = useState(() => new Map<string, RefObject<StageType | null>>());
  const stageRef = useCallback(
    (id: string) => {
      let r = stageRefs.get(id);
      if (!r) {
        r = createRef<StageType | null>();
        stageRefs.set(id, r);
      }
      return r;
    },
    [stageRefs],
  );

  // ── Selection ───────────────────────────────────────────────────────────────
  const selection = useMemo(() => {
    const ids = new Set(selectedIds);
    if (selectedId) ids.add(selectedId);
    return ids;
  }, [selectedId, selectedIds]);
  const selectedShapes = useMemo(
    () => tab.shapes.filter((s) => selection.has(s.id)),
    [tab.shapes, selection],
  );
  const selectionKey = [...selection].sort().join(",");

  const select = useCallback((ids: string[]) => {
    if (ids.length === 1) {
      setSelectedId(ids[0]);
      setSelectedIds([]);
    } else {
      setSelectedId(null);
      setSelectedIds(ids);
    }
  }, []);
  const clearSelection = useCallback(() => {
    setSelectedId(null);
    setSelectedIds([]);
    setInspectorOverlay(false);
  }, []);

  const handleShapeClick = (id: string | null) => {
    if (!id) {
      setSelectedId(null);
      return;
    }
    const shape = tab.shapes.find((s) => s.id === id);
    if (shiftRef.current) {
      // Locked shapes never join a multi-selection: the group can be dragged.
      if (shape?.locked) return;
      const current = [...selection].filter(
        (sid) => !tab.shapes.find((s) => s.id === sid)?.locked,
      );
      select(current.includes(id) ? current.filter((s) => s !== id) : [...current, id]);
    } else {
      select([id]);
    }
  };

  // ── Edits (all go through the editor so they're undoable) ──────────────────
  const setShapes = useCallback(
    (update: (shapes: Shape[]) => Shape[], opts?: { coalesceKey?: string }) =>
      updateTab(
        active,
        (t) => {
          const shapes = update(t.shapes);
          return shapes === t.shapes ? t : { ...t, shapes };
        },
        opts,
      ),
    [updateTab, active],
  );

  const addShapes = (shapes: Shape[]) => {
    setShapes((s) => [...s, ...shapes]);
    select(shapes.map((s) => s.id));
    setTool("select");
  };

  const centre = () => {
    const off = (tab.shapes.length % 5) * 16 - 32;
    return { x: CANVAS_WIDTH / 2 + off, y: CANVAS_HEIGHT / 2 + off };
  };

  const addAsset = (asset: Asset) => {
    const c = centre();
    addShapes([makeImage(asset, c.x, c.y)]);
  };

  const handleChange = (changed: Shape) =>
    setShapes((s) => s.map((x) => (x.id === changed.id ? changed : x)));

  const handleGroupTransform = (ids: string[], groupNode: Konva.Group) => {
    if (!groupNode) return;
    const transform = groupNode.getAbsoluteTransform();
    const decomposed = transform.decompose();
    const moved = tab.shapes.map((shape) => {
      if (!ids.includes(shape.id)) return shape;
      // Bake the group's (uniform) scale into each shape's own dimensions.
      // Never store it in scaleX/scaleY — that's what made shapes balloon.
      const b = normalizeShape(shape);
      const pos = transform.point({ x: b.x, y: b.y });
      return bakeScale(
        { ...b, x: pos.x, y: pos.y, rotation: b.rotation + decomposed.rotation },
        decomposed.scaleX,
        decomposed.scaleY,
      );
    });
    // Reset the group BEFORE committing, so shapes don't get the transform twice.
    groupNode.position({ x: 0, y: 0 });
    groupNode.rotation(0);
    groupNode.scale({ x: 1, y: 1 });
    setShapes(() => moved);
  };

  const patchSelected = (changes: Partial<Shape>, coalesceKey?: string) =>
    setShapes((s) => s.map((x) => (selection.has(x.id) ? { ...x, ...changes } : x)), {
      coalesceKey,
    });

  const applyColor = (color: string) =>
    setShapes((s) =>
      s.map((x) => {
        if (!selection.has(x.id)) return x;
        const field = colorField(x);
        return field ? { ...x, [field]: color } : x;
      }),
    );

  const arrange = (action: ZOrderAction) => setShapes((s) => reorderShapes(s, selection, action));

  const allLocked = selectedShapes.length > 0 && selectedShapes.every((s) => s.locked);
  const toggleLock = () => patchSelected({ locked: !allLocked });

  const duplicate = () => {
    if (!selectedShapes.length) return;
    addShapes(
      selectedShapes.map((s) => ({ ...s, id: uuid(), x: s.x + 20, y: s.y + 20, locked: false })),
    );
  };

  const remove = () => {
    if (!selectedShapes.length) return;
    setShapes((s) => s.filter((x) => !selection.has(x.id)));
    clearSelection();
  };

  const copy = () => setClipboard(selectedShapes);

  const paste = (at: { x: number; y: number } | null) => {
    if (!clipboard.length) return;
    let dx = 20;
    let dy = 20;
    if (at) {
      const c = clipboard.map(visualCenter);
      const cx = (Math.min(...c.map((p) => p.cx)) + Math.max(...c.map((p) => p.cx))) / 2;
      const cy = (Math.min(...c.map((p) => p.cy)) + Math.max(...c.map((p) => p.cy))) / 2;
      dx = at.x - cx;
      dy = at.y - cy;
    }
    addShapes(clipboard.map((s) => ({ ...s, id: uuid(), x: s.x + dx, y: s.y + dy })));
  };

  const nudge = (dx: number, dy: number) =>
    setShapes(
      (s) => s.map((x) => (selection.has(x.id) && !x.locked ? { ...x, x: x.x + dx, y: x.y + dy } : x)),
      { coalesceKey: "nudge:" + selectionKey },
    );

  const selectAll = () => select(tab.shapes.filter((s) => !s.locked).map((s) => s.id));

  const handleUndo = () => {
    undo();
    clearSelection();
  };
  const handleRedo = () => {
    redo();
    clearSelection();
  };

  // ── Boss, map, slides ───────────────────────────────────────────────────────
  const changeBoss = (raidIndex: number, bossIndex: number) => {
    const nb = raidData[raidIndex].bosses[bossIndex];
    updateTabs((ts) =>
      ts.map((t) => {
        const bi = t.backgroundIndex < nb.backgrounds.length ? t.backgroundIndex : 0;
        return {
          ...t,
          raidIndex,
          bossIndex,
          boss: nb.name,
          backgroundIndex: bi,
          backgroundSrc: nb.backgrounds[bi]?.src ?? t.backgroundSrc,
        };
      }),
    );
  };

  const changeMap = (i: number) => {
    if (!boss?.backgrounds[i]) return;
    updateTab(active, (t) => ({ ...t, backgroundIndex: i, backgroundSrc: boss.backgrounds[i].src }));
  };

  const goToSlide = (i: number) => {
    setActive(i);
    clearSelection();
    setMenu(null);
  };

  const renameSlide = (i: number, name: string) =>
    updateTab(i, (t) => {
      if ((t.name ?? "") === name) return t;
      const next = { ...t };
      if (name) next.name = name;
      else delete next.name;
      return next;
    });

  const moveSlide = (from: number, to: number) => {
    if (from === to || to < 0 || to >= tabs.length) return;
    const activeId = tabs[active].id;
    const next = [...tabs];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    updateTabs(() => next, { active: next.findIndex((t) => t.id === activeId) });
    clearSelection();
  };

  const copySlide = (i: number, keepName: boolean) => {
    const src = tabs[i];
    const copyTab: Tab = {
      ...src,
      id: uuid(), // a NEW id: Prep links to the original keep pointing at it
      shapes: src.shapes.map((s) => ({ ...s, id: uuid() })),
    };
    if (keepName && src.name) copyTab.name = `${src.name} (copy)`;
    else delete copyTab.name;
    updateTabs((ts) => [...ts.slice(0, i + 1), copyTab, ...ts.slice(i + 1)], { active: i + 1 });
    clearSelection();
  };

  const deleteSlide = (i: number) => {
    if (tabs.length <= 1) return;
    const activeId = tabs[active].id;
    const next = tabs.filter((_, j) => j !== i);
    const stillThere = next.findIndex((t) => t.id === activeId);
    updateTabs(() => next, { active: stillThere !== -1 ? stillThere : Math.max(0, i - 1) });
    clearSelection();
  };

  // ── Saving ──────────────────────────────────────────────────────────────────
  const { mutate: createRaidplan } = useCreateRaidplan();
  const { mutate: updateRaidplan } = useUpdateRaidplan(plan?.id);

  const save = () => {
    if (isViewing || saveStatus === "saving") return;
    const doc = editor.doc;
    const first = doc.tabs[0];
    const firstLoc = resolveBoss(raidData, first.boss, first.raidIndex, first.bossIndex);
    const raid = firstLoc ? raidData[firstLoc.raidIndex].raidName : (plan?.raid ?? "");
    const payload = {
      boss: first.boss,
      name: doc.name,
      user_id: user?.user?.id,
      content: saveTabs(doc.tabs),
      raid,
    };
    setSaveStatus("saving");
    const onError = () => setSaveStatus("error");
    if (mode === "create") {
      createRaidplan(
        { ...payload, sequence: location.pathname },
        {
          onSuccess: (res) => {
            markSaved(doc);
            setSaveStatus("saved");
            navigate(`${location.pathname.replace(/\/$/, "")}/${res.edit_id}`);
          },
          onError,
        },
      );
    } else {
      updateRaidplan(
        { ...payload, raidplan_id: plan?.id },
        {
          onSuccess: () => {
            markSaved(doc);
            setSaveStatus("saved");
            setLastSavedAt(Date.now());
          },
          onError,
        },
      );
    }
  };

  // Warn before closing the tab with unsaved changes.
  useEffect(() => {
    if (isViewing || !editor.dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isViewing, editor.dirty]);

  // ── Canvas sizing: fit width AND height of the available area ──────────────
  useLayoutEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setZoom(Math.max(0.2, Math.min(width / CANVAS_WIDTH, height / CANVAS_HEIGHT)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const frameW = CANVAS_WIDTH * zoom;
  const frameH = CANVAS_HEIGHT * zoom;

  const toCanvas = (clientX: number, clientY: number, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    return {
      x: ((clientX - r.left) / r.width) * CANVAS_WIDTH,
      y: ((clientY - r.top) / r.height) * CANVAS_HEIGHT,
    };
  };

  // ── Selection bar position: measured from the Konva nodes after render ─────
  useLayoutEffect(() => {
    const stage = stageRef(tab.id).current;
    const raf = requestAnimationFrame(() => {
      if (isViewing || selection.size === 0 || interacting || tool !== "select" || !stage) {
        setBox(null);
        return;
      }
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      selection.forEach((id) => {
        const node = stage.findOne((n: Konva.Node) => n.id() === id && n.name() === "shape");
        if (!node) return;
        const r = node.getClientRect();
        minX = Math.min(minX, r.x);
        minY = Math.min(minY, r.y);
        maxX = Math.max(maxX, r.x + r.width);
        maxY = Math.max(maxY, r.y + r.height);
      });
      setBox(
        minX === Infinity
          ? null
          : { x: minX * zoom, y: minY * zoom, width: (maxX - minX) * zoom, height: (maxY - minY) * zoom },
      );
    });
    return () => cancelAnimationFrame(raf);
  }, [tab, selection, interacting, tool, zoom, isViewing, stageRef]);

  // Hide the bar while a shape is being dragged or resized.
  useEffect(() => {
    const stage = stageRef(tab.id).current;
    if (!stage) return;
    stage.on("dragstart.kpsel transformstart.kpsel", () => setInteracting(true));
    stage.on("dragend.kpsel transformend.kpsel", () => setInteracting(false));
    return () => {
      stage.off(".kpsel");
    };
  }, [tab.id, stageRef]);

  // ── Slide thumbnails ────────────────────────────────────────────────────────
  useEffect(() => {
    // Re-render once more after images have had time to load.
    const t = setTimeout(() => setThumbTick((n) => n + 1), 2500);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    const t = setTimeout(() => {
      const next: Record<string, string> = {};
      tabs.forEach((slide) => {
        const stage = stageRef(slide.id).current;
        if (!stage) return;
        const transformers = stage.find("Transformer");
        transformers.forEach((tr) => tr.visible(false));
        try {
          next[slide.id] = stage.toDataURL({ pixelRatio: 0.26, mimeType: "image/jpeg", quality: 0.75 });
        } catch {
          // A cross-origin icon tainted the canvas: the strip falls back to the map image.
        } finally {
          transformers.forEach((tr) => tr.visible(true));
        }
      });
      setThumbs(next);
    }, 500);
    return () => clearTimeout(t);
  }, [tabs, thumbTick, stageRef]);

  // ── Context menu ────────────────────────────────────────────────────────────
  const handleContextMenu = (e: KonvaEventObject<PointerEvent>) => {
    e.evt.preventDefault();
    if (isViewing) return;
    const p = e.target.getStage()?.getPointerPosition();
    if (!p) return;
    const id = e.target.id();
    const shapeId = id && id !== "background" ? id : null;
    if (shapeId && !selection.has(shapeId)) select([shapeId]);
    if (!shapeId) clearSelection();
    setTool("select");
    setMenu({ x: p.x * zoom, y: p.y * zoom, canvasX: p.x, canvasY: p.y, onShape: !!shapeId });
  };

  const narrow = typeof window !== "undefined" && window.innerWidth < 1024;
  const menuItems: MenuItem[] = menu?.onShape
    ? [
        { label: "Duplicate", shortcut: "Ctrl/⌘ D", onSelect: duplicate },
        { label: "Copy", shortcut: "Ctrl/⌘ C", onSelect: copy },
        { label: "Paste", shortcut: "Ctrl/⌘ V", onSelect: () => paste({ x: menu.canvasX, y: menu.canvasY }), disabled: !clipboard.length },
        { divider: true },
        { label: "Bring to front", shortcut: "Ctrl/⌘ ⇧ ]", onSelect: () => arrange("front") },
        { label: "Bring forward", shortcut: "Ctrl/⌘ ]", onSelect: () => arrange("forward") },
        { label: "Send backward", shortcut: "Ctrl/⌘ [", onSelect: () => arrange("backward") },
        { label: "Send to back", shortcut: "Ctrl/⌘ ⇧ [", onSelect: () => arrange("back") },
        { divider: true },
        { label: allLocked ? "Unlock" : "Lock", shortcut: "Ctrl/⌘ L", onSelect: toggleLock },
        ...(narrow ? [{ label: "Edit details…", onSelect: () => setInspectorOverlay(true) }] : []),
        { divider: true },
        { label: "Delete", shortcut: "⌫", onSelect: remove, danger: true },
      ]
    : menu
      ? [
          { label: "Paste here", shortcut: "Ctrl/⌘ V", onSelect: () => paste({ x: menu.canvasX, y: menu.canvasY }), disabled: !clipboard.length },
          { divider: true },
          { label: "Add circle here", onSelect: () => addShapes([makeShape("circle", menu.canvasX, menu.canvasY)]) },
          { label: "Add rectangle here", onSelect: () => addShapes([makeShape("rect", menu.canvasX, menu.canvasY)]) },
          { label: "Add text here", onSelect: () => addShapes([makeShape("text", menu.canvasX, menu.canvasY)]) },
          { divider: true },
          { label: "Select all", shortcut: "Ctrl/⌘ A", onSelect: selectAll, disabled: !tab.shapes.length },
        ]
      : [];

  // ── Keyboard ────────────────────────────────────────────────────────────────
  const onKeyDown = (e: KeyboardEvent) => {
    if (helpOpen || isTypingTarget(e.target)) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    const has = selectedShapes.length > 0;

    if (mod && k === "s") {
      e.preventDefault();
      save();
      return;
    }
    if (e.key === "?") {
      setHelpOpen(true);
      return;
    }
    if (isViewing) return;

    if (mod) {
      if (k === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (k === "y") {
        e.preventDefault();
        handleRedo();
      } else if (k === "c" && has) {
        e.preventDefault();
        copy();
      } else if (k === "v" && clipboard.length) {
        e.preventDefault();
        paste(pointerRef.current);
      } else if (k === "d" && has) {
        e.preventDefault();
        duplicate();
      } else if (k === "a") {
        e.preventDefault();
        selectAll();
      } else if (k === "l" && has) {
        e.preventDefault();
        toggleLock();
      } else if ((e.code === "BracketRight" || e.code === "BracketLeft") && has) {
        e.preventDefault();
        const up = e.code === "BracketRight";
        arrange(e.shiftKey ? (up ? "front" : "back") : up ? "forward" : "backward");
      }
      return;
    }
    if (e.altKey) return;

    const step = e.shiftKey ? 10 : 1;
    switch (e.key) {
      case "Escape":
        if (menu) setMenu(null);
        else if (tool !== "select") setTool("select");
        else clearSelection();
        return;
      case "Delete":
      case "Backspace":
        if (has) {
          e.preventDefault();
          remove();
        }
        return;
      case "ArrowUp":
      case "ArrowDown":
      case "ArrowLeft":
      case "ArrowRight":
        if (!has) return;
        e.preventDefault();
        nudge(
          e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0,
          e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0,
        );
        return;
    }
    if (k === "v") setTool("select");
    else if (k === "p") setTool("draw");
    else if (k === "t") setTool("text");
    else if (k === "r") setTool("shape");
  };
  const keyHandler = useRef(onKeyDown);
  useEffect(() => {
    keyHandler.current = onKeyDown;
  });
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "Shift") shiftRef.current = true;
      keyHandler.current(e);
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === "Shift") shiftRef.current = false;
    };
    // Switching windows while holding Shift used to leave it stuck on.
    const blur = () => {
      shiftRef.current = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);

  // ── Canvas frame events ─────────────────────────────────────────────────────
  const onFrameDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!isViewing && e.dataTransfer.types.includes(ASSET_DRAG_MIME)) e.preventDefault();
  };
  const onFrameDrop = (e: DragEvent<HTMLDivElement>) => {
    const raw = e.dataTransfer.getData(ASSET_DRAG_MIME);
    if (!raw || isViewing) return;
    e.preventDefault();
    try {
      const asset = JSON.parse(raw) as Pick<Asset, "src" | "size">;
      const p = toCanvas(e.clientX, e.clientY, e.currentTarget);
      addShapes([makeImage(asset, p.x, p.y)]);
    } catch {
      // not one of ours
    }
  };
  const onPlace = (e: ReactMouseEvent<HTMLDivElement>) => {
    const p = toCanvas(e.clientX, e.clientY, e.currentTarget);
    addShapes([makeShape(tool === "text" ? "text" : shapeKind, p.x, p.y)]);
  };

  const placing = !isViewing && (tool === "text" || tool === "shape");
  let hint = "";
  if (!isViewing) {
    if (tool === "shape") hint = "Click the map to place it · Esc to cancel";
    else if (tool === "text") hint = "Click the map to add text · double-click text to edit it";
    else if (tool === "draw") hint = "Drag on the map to draw · Esc when done";
    else if (!tab.shapes.length) hint = "Add icons from the left, or pick a tool";
    else if (!selectedShapes.length) hint = "Click an item to edit it · right-click for more";
  }

  const selectionColor = (() => {
    if (!selectedShapes.length) return null;
    const fields = selectedShapes.map(colorField);
    if (fields.some((f) => f === null)) return null;
    const first = selectedShapes[0];
    return (fields[0] === "stroke" ? first.stroke : first.fill) || "#ffffff";
  })();

  const firstSelectedIndex = tab.shapes.findIndex((s) => selection.has(s.id));
  // Always mounted when editing so the canvas keeps the same size on select.
  const showInspector = !isViewing;
  const origin = window.location.origin;
  const sequence = plan?.sequence || "/plan";

  return (
    <div className="flex h-[calc(100dvh-3rem)] flex-col bg-slate-950 font-montserrat text-slate-200 lg:h-dvh">
      <TopBar
        isViewing={isViewing}
        planName={editor.name}
        onPlanName={editor.setName}
        raidData={raidData}
        bossLoc={bossLoc}
        bossName={tab.boss}
        backgroundSrc={tab.backgroundSrc}
        onBossChange={changeBoss}
        onMapChange={changeMap}
        canUndo={editor.canUndo}
        canRedo={editor.canRedo}
        onUndo={handleUndo}
        onRedo={handleRedo}
        dirty={editor.dirty}
        saveStatus={saveStatus}
        lastSavedAt={lastSavedAt}
        isNew={mode === "create"}
        onSave={save}
        viewUrl={plan ? `${origin}${sequence}/${plan.shareId}` : null}
        editUrl={plan && mode === "edit" ? `${origin}${sequence}/${plan.editId}` : null}
        onHelp={() => setHelpOpen(true)}
      />

      <div className="relative flex min-h-0 flex-1">
        {!isViewing && (
          <ToolRail
            tool={tool}
            onTool={(t) => {
              setTool(t);
              if (t !== "select") clearSelection();
            }}
            shapeKind={shapeKind}
            onShapeKind={setShapeKind}
            drawColor={drawColor}
            onDrawColor={setDrawColor}
            drawThickness={drawThickness}
            onDrawThickness={setDrawThickness}
            drawerOpen={drawerOpen}
            onToggleDrawer={() => setDrawerOpen((o) => !o)}
          />
        )}
        {!isViewing && drawerOpen && (
          <AssetDrawer
            boss={boss}
            bossName={tab.boss}
            onAdd={addAsset}
            onClose={() => setDrawerOpen(false)}
          />
        )}

        <main className="flex min-w-0 flex-1 flex-col bg-[#060b18]">
          <div ref={areaRef} className="relative min-h-0 flex-1 p-4">
            <div className="absolute inset-4 flex items-center justify-center">
              <div
                className="relative rounded-lg shadow-2xl shadow-black/60 ring-1 ring-slate-800"
                style={{ width: frameW, height: frameH }}
                onDragOver={onFrameDragOver}
                onDrop={onFrameDrop}
                onMouseMove={(e) => {
                  pointerRef.current = toCanvas(e.clientX, e.clientY, e.currentTarget);
                }}
                onMouseLeave={() => {
                  pointerRef.current = null;
                }}
              >
                <div className="overflow-hidden rounded-lg" style={{ zoom }}>
                  <CanvasZoomContext.Provider value={zoom}>
                    {tabs.map((t, i) => (
                      <PlanTab
                        key={t.id}
                        ref={stageRef(t.id)}
                        width={CANVAS_WIDTH}
                        height={CANVAS_HEIGHT}
                        isActive={i === active}
                        backgroundSrc={t.backgroundSrc}
                        shapes={t.shapes}
                        groupKey={0}
                        selectedId={isViewing || i !== active ? null : selectedId}
                        selectedIds={isViewing || i !== active ? [] : selectedIds}
                        setSelectedId={isViewing ? () => {} : handleShapeClick}
                        setSelectedIds={isViewing ? () => {} : setSelectedIds}
                        handleChange={isViewing ? () => {} : handleChange}
                        onGroupTransform={isViewing ? () => {} : handleGroupTransform}
                        handleContextMenu={handleContextMenu}
                        drawingMode={!isViewing && tool === "draw"}
                        onAddLine={(line) => setShapes((s) => [...s, { ...line, id: uuid() }])}
                        drawingColor={drawColor}
                        drawingThickness={drawThickness}
                      />
                    ))}
                  </CanvasZoomContext.Provider>
                </div>

                {placing && (
                  <div
                    className="absolute inset-0 z-10 cursor-crosshair rounded-lg"
                    onClick={onPlace}
                    aria-hidden="true"
                  />
                )}

                {box && !menu && (
                  <SelectionBar
                    box={box}
                    frameWidth={frameW}
                    color={selectionColor}
                    onColor={applyColor}
                    locked={allLocked}
                    onFront={() => arrange("front")}
                    onBack={() => arrange("back")}
                    onLock={toggleLock}
                    onDuplicate={duplicate}
                    onDelete={remove}
                    onMore={() =>
                      setMenu({
                        x: box.x + box.width / 2,
                        y: box.y + box.height + 12,
                        canvasX: (box.x + box.width / 2) / zoom,
                        canvasY: (box.y + box.height / 2) / zoom,
                        onShape: true,
                      })
                    }
                  />
                )}

                {menu && (
                  <ContextMenu
                    x={menu.x}
                    y={menu.y}
                    frameWidth={frameW}
                    frameHeight={frameH}
                    items={menuItems}
                    onClose={() => setMenu(null)}
                  />
                )}

                {hint && (
                  <div className="pointer-events-none absolute bottom-3 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full border border-slate-700 bg-slate-950/85 px-3.5 py-1.5 text-xs text-slate-200">
                    {hint}
                  </div>
                )}
              </div>
            </div>
          </div>

          <SlideStrip
            tabs={tabs}
            active={active}
            thumbs={thumbs}
            isViewing={isViewing}
            onSelect={goToSlide}
            onRename={renameSlide}
            onMove={moveSlide}
            onDuplicate={(i) => copySlide(i, true)}
            onDelete={deleteSlide}
            onAdd={() => copySlide(active, false)}
          />
        </main>

        {showInspector && (
          <Inspector
            shapes={selectedShapes}
            layer={{ index: firstSelectedIndex + 1, total: tab.shapes.length }}
            onUpdate={(changes) =>
              patchSelected(changes, `prop:${Object.keys(changes).join(",")}:${selectionKey}`)
            }
            onZOrder={arrange}
            onLock={toggleLock}
            onDuplicate={duplicate}
            onDelete={remove}
            onClose={() => setInspectorOverlay(false)}
            overlayOpen={inspectorOverlay && selectedShapes.length > 0}
          />
        )}
      </div>

      {helpOpen && <ShortcutSheet onClose={() => setHelpOpen(false)} />}
    </div>
  );
};

export default Planner;
