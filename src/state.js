import { clone, walk } from "./model.js";
import { HOLDERS } from "./schema.js";

export const HISTORY = 200;
export const COALESCE = 1000;
export const SNAP_STEP = 8;
export const SNAP_MAX = 100;

export const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
export const holds = (node) => node.tag === "layout" || node.kids != null || HOLDERS.has(node.tag);

export const tops = (layout, ids) => {
  const wanted = new Set(ids);
  const found = new Set();
  walk(layout, (node) => {
    if (!wanted.has(node.id)) return;
    if (node !== layout) found.add(node.id);
    return false;
  });
  return ids.filter((id) => found.has(id));
};

export const cached = (keys, make) => {
  let seen = null;
  let value;
  return () => {
    const now = keys();
    if (!seen || now.some((key, at) => key !== seen[at])) [seen, value] = [now, make()];
    return value;
  };
};

export const createApp = (stored = {}) => {
  const grid = stored.grid ?? false;
  return {
    layout: null,
    selected: null,
    selection: [],
    history: [],
    future: [],
    last: { key: null, time: 0 },
    dragging: false,
    snap: Math.max(1, Math.round(stored.snap ?? (grid > 1 ? grid : SNAP_STEP))),
    gridOn: grid === true || grid > 1,
    get grid() {
      return this.gridOn ? this.snap : 1;
    },
    name: "layout.xml",
    handle: null,
    saved: "",
  };
};

export const forget = (app) => {
  app.last = { key: null, time: 0 };
};

export const snapshot = (app) => ({ layout: clone(app.layout), selected: app.selected, selection: [...app.selection] });

export const remember = (app, key, now = Date.now()) => {
  if (!(key && app.last.key === key && now - app.last.time < COALESCE)) {
    app.history.push(snapshot(app));
    if (app.history.length > HISTORY) app.history.shift();
    app.future = [];
  }
  app.last = { key, time: now };
};

export const step = (app, from, to) => {
  const state = from.pop();
  if (!state) return false;
  to.push(snapshot(app));
  app.layout = state.layout;
  app.selected = state.selected;
  app.selection = state.selection ?? [state.selected];
  forget(app);
  return true;
};
