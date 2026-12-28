import { useCallback, useReducer } from "react";
import type { Tab } from "./planTypes";

// ── Editor document state ──────────────────────────────────────────────────────
//
// Everything that's part of the saved plan (slides, their shapes, the name)
// lives here, and every change goes through `commit`, so:
//  - edits are immutable — nothing mutates a slide in place,
//  - undo/redo come for free (last HISTORY_LIMIT changes),
//  - `dirty` says whether there's anything unsaved.
//
// UI-only state (selection, active tool, open menus) stays in the component.

const HISTORY_LIMIT = 50;
// Rapid edits with the same key (typing a label, dragging an opacity slider)
// merge into one undo step if they arrive within this window.
const COALESCE_MS = 1000;

type Doc = { tabs: Tab[]; name: string };

type State = {
  doc: Doc;
  active: number;
  past: Doc[];
  future: Doc[];
  dirty: boolean;
  lastKey: string | null;
  lastAt: number;
};

type CommitOptions = {
  /** Merge with the previous commit if it had the same key and was recent. */
  coalesceKey?: string;
  /** Switch to this slide as part of the change. */
  active?: number;
};

type Action =
  | { type: "commit"; update: (doc: Doc) => Doc; opts: CommitOptions; now: number }
  | { type: "setActive"; index: number }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "saved"; at: Doc };

const clampActive = (i: number, tabs: Tab[]) =>
  Math.max(0, Math.min(i, tabs.length - 1));

const reducer = (state: State, action: Action): State => {
  switch (action.type) {
    case "commit": {
      const next = action.update(state.doc);
      if (next === state.doc) return state;
      const { coalesceKey } = action.opts;
      const merge =
        coalesceKey !== undefined &&
        coalesceKey === state.lastKey &&
        action.now - state.lastAt < COALESCE_MS;
      return {
        doc: next,
        active: clampActive(action.opts.active ?? state.active, next.tabs),
        past: merge ? state.past : [...state.past, state.doc].slice(-HISTORY_LIMIT),
        future: [],
        dirty: true,
        lastKey: coalesceKey ?? null,
        lastAt: action.now,
      };
    }
    case "setActive":
      return { ...state, active: clampActive(action.index, state.doc.tabs), lastKey: null };
    case "undo": {
      if (state.past.length === 0) return state;
      const prev = state.past[state.past.length - 1];
      return {
        ...state,
        doc: prev,
        active: clampActive(state.active, prev.tabs),
        past: state.past.slice(0, -1),
        future: [state.doc, ...state.future],
        dirty: true,
        lastKey: null,
      };
    }
    case "redo": {
      if (state.future.length === 0) return state;
      const [next, ...rest] = state.future;
      return {
        ...state,
        doc: next,
        active: clampActive(state.active, next.tabs),
        past: [...state.past, state.doc],
        future: rest,
        dirty: true,
        lastKey: null,
      };
    }
    case "saved":
      // Only clear `dirty` if nothing changed while the save was in flight.
      return { ...state, dirty: state.doc === action.at ? false : state.dirty };
  }
};

export const usePlanEditor = (initialTabs: Tab[], initialName: string, startDirty = false) => {
  const [state, dispatch] = useReducer(reducer, undefined, () => ({
    doc: { tabs: initialTabs, name: initialName },
    active: 0,
    past: [],
    future: [],
    dirty: startDirty,
    lastKey: null,
    lastAt: 0,
  }));

  /** Replace the slides. Use an updater; never mutate the array you're given. */
  const updateTabs = useCallback(
    (update: (tabs: Tab[]) => Tab[], opts: CommitOptions = {}) =>
      dispatch({
        type: "commit",
        update: (doc) => {
          const tabs = update(doc.tabs);
          return tabs === doc.tabs ? doc : { ...doc, tabs };
        },
        opts,
        now: Date.now(),
      }),
    [],
  );

  /** Replace one slide's fields. */
  const updateTab = useCallback(
    (index: number, update: (tab: Tab) => Tab, opts: CommitOptions = {}) =>
      updateTabs((tabs) => tabs.map((t, i) => (i === index ? update(t) : t)), opts),
    [updateTabs],
  );

  const setName = useCallback(
    (name: string) =>
      dispatch({
        type: "commit",
        update: (doc) => (doc.name === name ? doc : { ...doc, name }),
        opts: { coalesceKey: "plan-name" },
        now: Date.now(),
      }),
    [],
  );

  return {
    tabs: state.doc.tabs,
    name: state.doc.name,
    doc: state.doc,
    active: state.active,
    dirty: state.dirty,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    updateTabs,
    updateTab,
    setName,
    setActive: useCallback((index: number) => dispatch({ type: "setActive", index }), []),
    undo: useCallback(() => dispatch({ type: "undo" }), []),
    redo: useCallback(() => dispatch({ type: "redo" }), []),
    /** Call with the `doc` that was sent, once the save succeeds. */
    markSaved: useCallback((at: Doc) => dispatch({ type: "saved", at }), []),
  };
};

export type PlanEditor = ReturnType<typeof usePlanEditor>;
