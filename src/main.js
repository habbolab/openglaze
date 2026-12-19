import { Canvas, sizeOf, snap, union } from "./canvas.js";
import { h } from "./dom.js";
import { bundle, layoutPath, manifest, snippet, titleOf } from "./export.js";
import { Workbench } from "./extension.js";
import { Gallery } from "./gallery.js";
import { copyText, download, openBundle, openFile, readDropped, saveFile } from "./files.js";
import { Stage } from "./host.js";
import { Inspector } from "./inspector.js";
import { layoutsOf, readLayouts } from "./layouts.js";
import { MARK, atPath, clone, decode, find, fresh, make, parse, pathOf, serialize, visibleOf, walk } from "./model.js";
import { markup, names, PALETTE, PALETTE_TYPE } from "./palette.js";
import { COMMON, HOLDERS, STATES, TYPES, template } from "./schema.js";
import { STARTER } from "./starter.js";
import { Tree } from "./tree.js";
import { validate } from "./validate.js";

const HOTELS = { com: "English", nl: "Nederlands", de: "Deutsch", fr: "Français", it: "Italiano", es: "Español", fi: "Suomi", "com.br": "Português", "com.tr": "Türkçe" };
const DRAFT = "openglaze.draft";
const HOTEL = "openglaze.hotel";
const GRID = "openglaze.grid";
const SNAP = "openglaze.snap";
const BACKDROP = "openglaze.backdrop";
const EXTENSION = "openglaze.extension";
const SCRIPT = "openglaze.script";
const INSTALLED = "openglaze.installed";
const BOUNDS = "openglaze.bounds";
const LOCALISE = "openglaze.localise";
const TAGS = "openglaze.tags";
const HISTORY = 200;
const COALESCE = 1000;

const store = {
  get: (key, fallback = null) => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback;
    } catch {
      return fallback;
    }
  },
  set: (key, value) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  },
};

const storedGrid = store.get(GRID, false);
const app = {
  layout: null,
  selected: null,
  selection: [],
  history: [],
  future: [],
  last: { key: null, time: 0 },
  dragging: false,
  snap: Math.max(1, Math.round(store.get(SNAP, storedGrid > 1 ? storedGrid : 8))),
  gridOn: storedGrid === true || storedGrid > 1,
  get grid() {
    return this.gridOn ? this.snap : 1;
  },
  name: "layout.xml",
  handle: null,
  saved: "",
};

const $ = (selector) => document.querySelector(selector);
const status = $("#status");
const problem = $("#problem");
const paint = (text, bad) => {
  status.textContent = text;
  status.classList.toggle("is-bad", bad);
};
let resting = ["", false];
let sayTimer = 0;
const rest = (text, bad = false) => {
  resting = [text, bad];
  clearTimeout(sayTimer);
  paint(text, bad);
};
const say = (text, bad = false) => {
  clearTimeout(sayTimer);
  paint(text, bad);
  sayTimer = setTimeout(() => paint(...resting), bad ? 6000 : 3000);
};
const fault = (error) => {
  problem.textContent = error ? String(error.message ?? error) : "";
  problem.hidden = !error;
};

const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const holds = (node) => node.tag === "layout" || node.kids != null || HOLDERS.has(node.tag);
const tops = (ids) => ids.filter((id) => id !== app.layout.id && find(app.layout, id) && !ids.some((other) => other !== id && find(app.layout, other) && pathOf(find(app.layout, other).node, id)));

const stageHost = $("#stage");
const stage = new Stage(stageHost, {
  onSelect: (id) => select(id),
  onStatus: rest,
  onError: fault,
  onReady: () => {
    inspector.render(current()?.node);
    check();
    if (examples.dialog.open) examples.open();
    if (importer.dialog.open) importer.open();
    if (gallery.open) gallery.show();
    return workbench.ready(store.get(INSTALLED, null));
  },
  onConsole: (level, args, uncaught) => workbench.console(level, args, uncaught),
});
const shapesOf = (ids, mode) =>
  (mode === "move" ? tops(ids) : ids.filter((id) => id !== app.layout.id)).map((id) => {
    const { node, parent } = find(app.layout, id);
    const root = parent === app.layout ? stage.root(id) : null;
    return { id, x: root ? root.x : num(node.attrs.x), y: root ? root.y : num(node.attrs.y), width: num(node.attrs.width), height: num(node.attrs.height) };
  });
const areaOf = (id) => {
  const parent = find(app.layout, id)?.parent;
  if (!parent) return null;
  if (parent === app.layout) {
    const desktop = stage.glaze?.desktop();
    return desktop ? { x: 0, y: 0, width: desktop.width, height: desktop.height } : null;
  }
  return stage.origin(parent.id);
};
const canvas = new Canvas(stage, {
  selection: () => ({ ids: app.selection, primary: app.selected }),
  grid: () => app.grid,
  all: () => {
    const ids = [];
    walk(app.layout, (node) => node === app.layout || ids.push(node.id));
    return ids;
  },
  pick: (id, additive) => {
    if (additive || !app.selection.includes(id)) select(id, additive);
    else if (app.selected !== id) {
      app.selected = id;
      update({ text: false });
    }
  },
  clear: () => select(app.layout.id),
  edit: (id) => {
    select(id);
    inspector.focus(find(app.layout, id)?.node.attrs.caption != null ? "caption" : "name", { select: true });
  },
  items: shapesOf,
  apply: (list, final) => applyShapes(list, final),
  cancel: () => cancelShapes(),
  area: areaOf,
  targets: (ids) => {
    const found = find(app.layout, ids[0]);
    if (!found) return null;
    const boxes = (found.parent.kids ?? []).filter((node) => !ids.includes(node.id) && stage.shown(node.id)).map((node) => stage.rect(node.id)).filter(Boolean);
    return { boxes, edges: [...boxes, areaOf(ids[0]), found.parent !== app.layout && stage.rect(found.parent.id)].filter(Boolean) };
  },
  insert: (key, point, hits) => drop(key, point, hits),
}, $("#readout"));
const tree = new Tree($("#tree"), {
  onSelect: (id, additive) => select(id, additive),
  onDrop: (id, target, zone) => moveTo(id, target, zone),
  onPeek: (id, visible) => {
    const node = find(app.layout, id)?.node;
    if (node) stage.setPeek(id, visible === visibleOf(node) ? null : visible);
  },
  shown: (node) => stage.peek.get(node.id) ?? visibleOf(node),
});
const inspector = new Inspector($("#inspector"), {
  onChange: (mutate, key, options) => change(mutate, key, options),
  skin: (node) => stage.skin(node.id, node.tag),
});
const source = $("#source");
const sourceError = $("#source-error");
const sourcePanel = $('[data-panel="xml"]');

const current = () => (app.selected ? find(app.layout, app.selected) : null);
const xml = () => serialize(app.layout);

const lineOf = (id) => serialize(app.layout, { mark: true }).split("\n").findIndex((line) => line.includes(`${MARK}${id}"`));
const revealSource = () => {
  if (sourcePanel.hidden || document.activeElement === source || source.value !== xml()) return;
  const line = lineOf(app.selected);
  if (line < 0) return;
  const lines = source.value.split("\n");
  const start = lines.slice(0, line).reduce((sum, text) => sum + text.length + 1, 0);
  source.setSelectionRange(start, start + lines[line].length);
  const height = parseFloat(getComputedStyle(source).lineHeight) || 18;
  source.scrollTop = Math.max(0, line * height - source.clientHeight / 3);
  source.scrollLeft = 0;
};
const nodeAtLine = (index) => {
  const lines = serialize(app.layout, { mark: true }).split("\n");
  const indent = (line) => line.search(/\S/);
  const markOf = (line) => new RegExp(`${MARK}(n\\d+)"`).exec(line ?? "")?.[1];
  if (!lines[index]) return null;
  if (markOf(lines[index])) return markOf(lines[index]);
  let limit = indent(lines[index]);
  if (/^\s*<\//.test(lines[index]))
    for (let at = index - 1; at >= 0; at--) {
      const depth = indent(lines[at]);
      if (depth < 0 || depth > limit) continue;
      if (markOf(lines[at])) return markOf(lines[at]);
      index = at;
      limit = depth;
      break;
    }
  for (let at = index - 1; at >= 0; at--) {
    const depth = indent(lines[at]);
    if (depth < 0 || depth >= limit) continue;
    if (markOf(lines[at])) return markOf(lines[at]);
    limit = depth;
  }
  return app.layout.id;
};

const problemsBox = $("#problems");
let checkTimer = 0;
function check() {
  clearTimeout(checkTimer);
  checkTimer = setTimeout(() => {
    if (!stage.ready || app.dragging) return;
    const problems = validate(app.layout, { rect: (id) => stage.rect(id), origin: (id) => stage.origin(id), skin: (node) => stage.skin(node.id, node.tag) });
    tree.mark(problems);
    const items = [...problems].flatMap(([id, texts]) => texts.map((text) => ({ id, text })));
    problemsBox.hidden = !items.length;
    $("#problems-head").textContent = `Warnings ${items.length}`;
    $("#problems-list").replaceChildren(...items.map(({ id, text }) => {
      const node = find(app.layout, id)?.node;
      return h("button", { type: "button", onclick: () => select(id) }, h("span", { class: "tree-name", text: node?.attrs.name ? decode(node.attrs.name) : `[${node?.tag}]` }), h("span", { text }));
    }));
  }, 250);
}

let renderTimer = 0;
let draftTimer = 0;
let inspected = false;
const reinspect = () => {
  const active = document.activeElement;
  const at = inspector.el.contains(active) ? (active.dataset.var != null ? `var:${active.dataset.var}` : active.dataset.key) : null;
  inspector.render(current()?.node);
  if (at) inspector.focus(at);
};
const update = ({ inspect = true, text = true, rows = true } = {}) => {
  if (!find(app.layout, app.selected)) app.selected = app.layout.kids?.[0]?.id ?? app.layout.id;
  app.selection = app.selection.filter((id) => find(app.layout, id));
  if (!app.selection.includes(app.selected)) app.selection = [app.selected];
  if (stage.force.id !== app.selected) forceState(true);
  const found = current();
  if (rows) tree.render(app.layout, app.selection, app.selected);
  if (inspect) {
    inspector.render(found?.node);
    inspected = true;
  }
  const serialized = xml();
  if (text && document.activeElement !== source) {
    source.value = serialized;
    sourceError.hidden = true;
  }
  if (!renderTimer)
    renderTimer = setTimeout(() => {
      renderTimer = 0;
      if (stage.render(app.layout) && inspected) reinspect();
      inspected = false;
      check();
    }, 30);
  const dirty = serialized !== app.saved;
  $("#file-name").textContent = `${app.name}${dirty ? " *" : ""}`;
  document.title = `${app.name}${dirty ? " *" : ""} - openGlaze`;
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => store.set(DRAFT, { xml: serialized, name: app.name, saved: app.saved }), 300);
  refreshExport();
  refreshScript();
  refreshArrange();
};

const snapshot = () => ({ layout: clone(app.layout), selected: app.selected, selection: [...app.selection] });
const remember = (key) => {
  const now = Date.now();
  if (!(key && app.last.key === key && now - app.last.time < COALESCE)) {
    app.history.push(snapshot());
    if (app.history.length > HISTORY) app.history.shift();
    app.future = [];
  }
  app.last = { key, time: now };
};

const change = (mutate, key = null, { focus = null } = {}) => {
  const found = current();
  if (!found) return;
  remember(key);
  mutate(found.node);
  update({ inspect: !key });
  if (focus) inspector.focus(focus);
};

const commit = (run) => {
  remember(null);
  run();
  update();
  revealSource();
};

const reveal = (id) => {
  const path = pathOf(app.layout, id) ?? [];
  const ids = [];
  path.reduce((node, index) => (ids.push(node.id), node.kids[index]), app.layout);
  tree.reveal(ids);
};

const select = (id, additive = false) => {
  if (!find(app.layout, id)) return;
  if (additive && id !== app.layout.id) {
    const rest = app.selection.filter((other) => other !== app.layout.id);
    app.selection = rest.includes(id) ? rest.filter((other) => other !== id) : [...rest, id];
    if (!app.selection.length) app.selection = [id];
    app.selected = app.selection.includes(id) ? id : app.selection.at(-1);
  } else {
    if (id === app.selected && app.selection.length === 1) return;
    app.selection = [id];
    app.selected = id;
  }
  reveal(id);
  app.last = { key: null, time: 0 };
  update({ text: false });
  revealSource();
};

const step = (from, to) => {
  const state = from.pop();
  if (!state) return;
  to.push(snapshot());
  app.layout = state.layout;
  app.selected = state.selected;
  app.selection = state.selection ?? [state.selected];
  app.last = { key: null, time: 0 };
  update();
};
const undo = () => step(app.history, app.future);
const redo = () => step(app.future, app.history);

const load = (text, { name = "layout.xml", handle = null, saved = null } = {}) => {
  const layout = parse(text);
  app.layout = layout;
  app.selected = layout.kids?.[0]?.id ?? layout.id;
  app.selection = [app.selected];
  app.history = [];
  app.future = [];
  app.name = name;
  app.handle = handle;
  app.saved = saved ?? serialize(layout);
  tree.collapsed.clear();
  stage.clearPreview();
  update();
};

const guarded = (run) => async (...args) => {
  try {
    await run(...args);
  } catch (error) {
    say(String(error.message ?? error), true);
  }
};

const takenNames = () => {
  const taken = new Set();
  walk(app.layout, (node) => {
    if (node.attrs.name) taken.add(node.attrs.name);
  });
  return taken;
};
const freeName = (base, taken = takenNames()) => {
  let n = 1;
  while (taken.has(`${base}${n}`)) n++;
  return `${base}${n}`;
};

const FIELDS = new Set(["input", "password", "checkbox", "radiobutton"]);
const TARGETS = new Set(["frame", "container", "background", "border"]);
const target = (node) => node.tag === "layout" || node.tag === "frame" || (TARGETS.has(node.tag) && !node.kids?.some((kid) => FIELDS.has(kid.tag)));

const container = () => {
  const found = current();
  if (!found) return { parent: app.layout, after: null };
  if (target(found.node)) return { parent: found.node, after: null };
  let { node, parent } = found;
  while (parent && !target(parent)) ({ node, parent } = { node: parent, parent: find(app.layout, parent.id)?.parent });
  return { parent: parent ?? app.layout, after: node };
};

const spot = (made, parent, preferred) => {
  const room = stage.origin(parent.id);
  const area = room ? { width: Math.round(room.width), height: Math.round(room.height) } : { width: num(parent.attrs.width), height: num(parent.attrs.height) };
  const width = num(made.attrs.width);
  const height = num(made.attrs.height);
  const boxes = (parent.kids ?? []).map((kid) => ({ x: num(kid.attrs.x), y: num(kid.attrs.y), width: num(kid.attrs.width), height: num(kid.attrs.height) }));
  const fits = ({ x, y }) => x >= 0 && y >= 0 && x + width <= area.width && y + height <= area.height;
  const free = ({ x, y }) => boxes.every((box) => x >= box.x + box.width || x + width <= box.x || y >= box.y + box.height || y + height <= box.y);
  const x = Math.max(0, Math.min(preferred.x, area.width - width));
  if (parent.tag === "frame") {
    const y = free({ x, y: preferred.y }) ? preferred.y : Math.max(10, ...boxes.map((box) => box.y + box.height + 6));
    return { x, y, grow: Math.max(0, y + height + 10 - area.height) };
  }
  const tries = [preferred, { x: 10, y: 10 }, ...boxes.flatMap((box) => [{ x: box.x, y: box.y + box.height + 6 }, { x: box.x + box.width + 6, y: box.y }])];
  return tries.find((at) => fits(at) && free(at)) ?? { x, y: Math.max(0, Math.min(preferred.y, area.height - height)) };
};

const place = (made, { parent, after = null, point = null, focus = made } = container()) => {
  let grow = 0;
  if (point) {
    const origin = parent === app.layout ? { x: 0, y: 0 } : stage.origin(parent.id) ?? { x: 0, y: 0 };
    made.attrs.x = String(Math.max(0, snap(point.x - origin.x, app.grid)));
    made.attrs.y = String(Math.max(0, snap(point.y - origin.y, app.grid)));
  } else if (parent === app.layout) {
    if (made.attrs.x == null || made.attrs.y == null) Object.assign(made.attrs, { x: "40", y: "40" });
  } else if (after || made.attrs.x == null || made.attrs.y == null) {
    const last = parent.kids?.at(-1);
    const preferred = after
      ? { x: num(after.attrs.x), y: num(after.attrs.y) + num(after.attrs.height) + 6 }
      : last ? { x: Math.min(...parent.kids.map((kid) => num(kid.attrs.x))), y: Math.max(...parent.kids.map((kid) => num(kid.attrs.y) + num(kid.attrs.height))) + 6 } : { x: 10, y: 10 };
    const at = spot(made, parent, preferred);
    Object.assign(made.attrs, { x: String(at.x), y: String(at.y) });
    grow = at.grow ?? 0;
  }
  const ordered = { x: made.attrs.x, y: made.attrs.y, ...made.attrs };
  made.attrs = ordered;
  commit(() => {
    if (grow) {
      const { attrs } = parent;
      const height = String(num(attrs.height) + grow);
      for (const bound of ["height_min", "height_max"]) if (attrs[bound] != null && attrs[bound] === attrs.height) attrs[bound] = height;
      attrs.height = height;
    }
    parent.kids ??= [];
    if (after) parent.kids.splice(parent.kids.indexOf(after) + 1, 0, made);
    else parent.kids.push(made);
    app.selected = focus.id;
    app.selection = [focus.id];
    tree.collapsed.delete(parent.id);
    reveal(parent.id);
  });
};

const fromPalette = (entry) => {
  const taken = takenNames();
  let n = 1;
  while (names(entry, `${entry.base}${n}`).some((name) => taken.has(name))) n++;
  const made = parse(markup(entry, `${entry.base}${n}`)).kids[0];
  if (entry.key !== "frame") {
    delete made.attrs.x;
    delete made.attrs.y;
  }
  return made;
};

const framed = (made) => {
  const frame = fromPalette(PALETTE.find((item) => item.key === "frame"));
  Object.assign(made.attrs, { x: "10", y: "10" });
  frame.attrs.width = String(Math.max(num(frame.attrs.width), num(made.attrs.width) + 24));
  frame.attrs.height = String(Math.max(num(frame.attrs.height), num(made.attrs.height) + 64));
  frame.kids = [made];
  return frame;
};

const insert = (entry) => {
  const made = fromPalette(entry);
  if (entry.key === "frame") return place(made, { parent: app.layout });
  const into = container();
  if (into.parent === app.layout) return place(framed(made), { parent: app.layout });
  place(made, into);
};

const drop = (key, point, hits) => {
  const entry = PALETTE.find((item) => item.key === key);
  if (!entry) return;
  const made = fromPalette(entry);
  const holder = entry.key === "frame" ? null : [...hits].reverse().map((id) => find(app.layout, id)?.node).find((node) => node && holds(node));
  place(entry.key === "frame" || holder ? made : framed(made), { parent: holder ?? app.layout, point });
};

const assetVar = (node, name) => {
  node.vars ??= [];
  const found = node.vars.find((item) => item.key === "asset_uri");
  if (found) Object.assign(found, { value: name, type: "String" });
  else node.vars.unshift({ key: "asset_uri", value: name, type: "String" });
};

const gallery = new Gallery($("#gallery"), {
  client: () => stage.client,
  live: (name) => stage.hasAsset(name),
  canSet: () => current()?.node.tag === "static_bitmap",
  onInsert: ({ name, size }) => {
    const made = fromPalette(PALETTE.find((item) => item.key === "static_bitmap"));
    assetVar(made, name);
    if (size) Object.assign(made.attrs, { width: String(size.width), height: String(size.height) });
    const into = container();
    if (into.parent === app.layout) place(framed(made), { parent: app.layout, focus: made });
    else place(made, into);
    say(name);
  },
  onSet: ({ name, size }) => {
    change((node) => {
      assetVar(node, name);
      if (size) Object.assign(node.attrs, { width: String(size.width), height: String(size.height) });
    });
    say(name);
  },
});

const add = (tag) => {
  const shape = template(tag);
  const made = make(tag, { ...shape.attrs, name: freeName(tag) }, { vars: shape.vars, kids: shape.kids });
  place(made, tag === "frame" ? { parent: app.layout } : container());
};

const duplicate = () => {
  const ids = tops(app.selection);
  if (!ids.length) return;
  const taken = takenNames();
  const by = app.grid > 1 ? app.grid * 2 : 8;
  const copies = ids.map((id) => {
    const found = find(app.layout, id);
    const copy = fresh(found.node);
    walk(copy, (node) => {
      if (!node.attrs.name) return;
      node.attrs.name = freeName(node.attrs.name.replace(/\d+$/, ""), taken);
      taken.add(node.attrs.name);
    });
    copy.attrs.x = String(num(copy.attrs.x) + by);
    copy.attrs.y = String(num(copy.attrs.y) + by);
    return { found, copy };
  });
  commit(() => {
    for (const { found, copy } of copies) found.parent.kids.splice(found.parent.kids.indexOf(found.node) + 1, 0, copy);
    app.selection = copies.map(({ copy }) => copy.id);
    app.selected = app.selection.at(-1);
  });
};

const remove = () => {
  const ids = tops(app.selection);
  if (!ids.length) return;
  const first = find(app.layout, ids[0]);
  const siblings = first.parent.kids;
  const at = siblings.indexOf(first.node);
  commit(() => {
    for (const id of ids) {
      const found = find(app.layout, id);
      found.parent.kids.splice(found.parent.kids.indexOf(found.node), 1);
    }
    app.selected = (siblings[at] ?? siblings[at - 1] ?? first.parent).id;
    app.selection = [app.selected];
  });
};

const move = (by) => {
  const found = current();
  if (!found?.parent) return;
  const siblings = found.parent.kids;
  const at = siblings.indexOf(found.node);
  const to = Math.max(0, Math.min(siblings.length - 1, at + by));
  if (to === at) return;
  commit(() => {
    siblings.splice(at, 1);
    siblings.splice(to, 0, found.node);
  });
};

const moveTo = (id, targetId, zone) => {
  const ids = tops(app.selection.includes(id) ? app.selection : [id]);
  const target = find(app.layout, targetId);
  if (!ids.length || !target || ids.some((other) => pathOf(find(app.layout, other).node, targetId))) return;
  let parent = target.node;
  if (zone !== "inside") {
    if (!target.parent) return;
    parent = target.parent;
  } else if (!holds(parent)) return;
  const origin = parent === app.layout ? { x: 0, y: 0 } : stage.origin(parent.id);
  const shapes = ids.map((other) => ({ id: other, rect: stage.rect(other), moved: find(app.layout, other).parent !== parent }));
  commit(() => {
    const nodes = ids.map((other) => find(app.layout, other).node);
    for (const node of nodes) {
      const from = find(app.layout, node.id).parent.kids;
      from.splice(from.indexOf(node), 1);
    }
    parent.kids ??= [];
    const index = zone === "inside" ? parent.kids.length : parent.kids.indexOf(target.node) + (zone === "after" ? 1 : 0);
    parent.kids.splice(index, 0, ...nodes);
    for (const { id: moved, rect, moved: reparented } of shapes) {
      if (!reparented || !rect || !origin) continue;
      const node = find(app.layout, moved).node;
      node.attrs.x = String(Math.round(rect.x - origin.x));
      node.attrs.y = String(Math.round(rect.y - origin.y));
    }
    tree.collapsed.delete(parent.id);
    app.selection = ids;
    app.selected = ids.includes(app.selected) ? app.selected : ids[0];
  });
};

let dragFuture = null;
const applyShapes = (list, final) => {
  if (!app.dragging) {
    dragFuture = app.future;
    remember(null);
    app.dragging = true;
  }
  for (const shape of list) {
    const found = find(app.layout, shape.id);
    if (!found) continue;
    const { attrs } = found.node;
    for (const key of ["x", "y", "width", "height"]) {
      const value = String(shape[key]);
      if (key === "width" || key === "height")
        for (const bound of [`${key}_min`, `${key}_max`]) if (attrs[bound] != null && attrs[bound] === attrs[key] && attrs[key] !== value) attrs[bound] = value;
      if (attrs[key] !== value && (attrs[key] != null || shape[key] !== 0)) attrs[key] = value;
    }
  }
  if (final) app.dragging = false;
  app.last = { key: null, time: 0 };
  update({ inspect: final, rows: final, text: true });
};

const placed = () => shapesOf(app.selection, "move").map((item) => ({ ...item, rect: stage.rect(item.id) })).filter((item) => item.rect);
const arrange = (list) => {
  const moved = list.filter((item) => item.x !== item.from.x || item.y !== item.from.y);
  if (moved.length) applyShapes(moved, true);
};
const align = (axis, at) => {
  const items = placed();
  const box = items.length > 1 ? union(items.map((item) => item.rect)) : items.length ? areaOf(items[0].id) : null;
  if (!box) return;
  const size = sizeOf(axis);
  arrange(items.map((item) => ({ ...item, from: item, [axis]: item[axis] + Math.round(box[axis] + (box[size] - item.rect[size]) * at - item.rect[axis]) })));
};
const treeOrder = () => {
  const order = new Map();
  walk(app.layout, (node) => {
    order.set(node.id, order.size);
  });
  return order;
};
const distribute = (axis) => {
  const size = sizeOf(axis);
  const order = treeOrder();
  const centre = (item) => item.rect[axis] + item.rect[size] / 2;
  const by = (key) => (a, b) => key(a) - key(b) || order.get(a.id) - order.get(b.id);
  const items = placed().sort(by((item) => item.rect[axis]));
  if (items.length < 3) return;
  const box = union(items.map((item) => item.rect));
  const gap = (box[size] - items.reduce((sum, item) => sum + item.rect[size], 0)) / (items.length - 1);
  const to = (item, start) => ({ ...item, from: item, [axis]: item[axis] + Math.round(start) - Math.round(item.rect[axis]) });
  if (gap < 0) {
    const ordered = items.sort(by(centre));
    const first = centre(ordered[0]);
    const step = (centre(ordered.at(-1)) - first) / (ordered.length - 1);
    return arrange(ordered.map((item, index) => to(item, first + step * index - item.rect[size] / 2)));
  }
  let at = box[axis];
  arrange(items.map((item) => {
    const start = at;
    at += item.rect[size] + gap;
    return to(item, start);
  }));
};
const arrangeButtons = [...document.querySelectorAll('[data-action^="align-"], [data-action^="center-"], [data-action^="distribute-"]')];
function refreshArrange() {
  const count = tops(app.selection).length;
  for (const button of arrangeButtons) button.disabled = button.dataset.action.startsWith("distribute-") ? count < 3 : !count;
}

const cancelShapes = () => {
  if (!app.dragging) return;
  app.dragging = false;
  const state = app.history.pop();
  if (state) Object.assign(app, { layout: state.layout, selected: state.selected, selection: state.selection, future: dragFuture ?? app.future });
  app.last = { key: null, time: 0 };
  update();
};

const nudge = (dx, dy) => {
  const ids = tops(app.selection);
  if (!ids.length) return;
  remember("nudge");
  for (const id of ids) {
    const { node } = find(app.layout, id);
    node.attrs.x = String(num(node.attrs.x) + dx);
    node.attrs.y = String(num(node.attrs.y) + dy);
  }
  update({ rows: false });
};

const resize = (dw, dh) => {
  const ids = app.selection.filter((id) => id !== app.layout.id);
  if (!ids.length) return;
  remember("resize");
  for (const id of ids) {
    const { attrs } = find(app.layout, id).node;
    for (const [key, by] of [["width", dw], ["height", dh]]) {
      if (!by) continue;
      const value = String(Math.max(1, num(attrs[key]) + by));
      for (const bound of [`${key}_min`, `${key}_max`]) if (attrs[bound] != null && attrs[bound] === attrs[key]) attrs[bound] = value;
      attrs[key] = value;
    }
  }
  update({ rows: false });
};

const fileName = (name) => (/\.xml$/i.test(name) ? name : `${name}.xml`);
const discard = () => xml() === app.saved || confirm("Discard changes?");

const examples = {
  dialog: $("#examples"),
  search: $("#examples-search"),
  list: $("#examples-list"),
  items: null,
  loading: null,
  note: "Starting",
  open() {
    if (!this.dialog.open) {
      this.dialog.showModal();
      this.search.select();
    }
    this.render();
    if (this.items || this.loading || !stage.client) return;
    this.loading = readLayouts(stage.client, (done, total) => {
      this.note = `Loading ${done}/${total}`;
      if (!this.items) this.render();
    }).then((items) => {
      this.items = items;
      this.render();
    }, () => {
      this.loading = null;
      this.note = "No layouts";
      this.render();
    });
  },
  render() {
    const words = this.search.value.toLowerCase().split(/\s+/).filter(Boolean);
    const shown = (this.items ?? []).filter((item) => words.every((word) => `${item.bundle} ${item.name}`.toLowerCase().includes(word)));
    const groups = Map.groupBy(shown, (item) => item.bundle);
    this.list.replaceChildren(...(shown.length ? [] : [h("div", { class: "examples-empty", text: !this.items ? this.note : this.items.length ? "No match" : "No layouts" })]),
      ...[...groups].map(([bundle, items]) => h("section", { class: "examples-group" }, h("h3", { text: bundle }),
        items.map((item) => h("button", { type: "button", class: "examples-item", text: item.name.replace(/_xml$/, ""), onclick: () => this.pick(item) })))));
  },
  pick: guarded(async (item) => {
    if (!discard()) return;
    const name = item.name.replace(/_xml$/, "");
    load(item.text, { name: `${name}.xml` });
    examples.dialog.close();
    say(name);
  }),
};
examples.search.addEventListener("input", () => examples.render());
examples.search.addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  examples.list.querySelector(".examples-item")?.click();
});

const importer = {
  dialog: $("#import"),
  search: $("#import-search"),
  list: $("#import-list"),
  file: $("#import-file"),
  refresh: $("#import-refresh"),
  bundle: null,
  items: [],
  windows: [],
  get source() {
    return this.dialog.querySelector('[name="import-source"]:checked').value;
  },
  set source(value) {
    this.dialog.querySelector(`[name="import-source"][value="${value}"]`).checked = true;
  },
  open(source) {
    if (source) this.source = source;
    if (!this.dialog.open) {
      this.dialog.showModal();
      this.search.select();
    }
    if (this.source === "client") this.windows = stage.openWindows();
    this.render();
  },
  async read(file) {
    const bundle = file.name.replace(/\.hab$/i, "");
    const items = await layoutsOf(file.bytes, bundle);
    Object.assign(this, { bundle, items });
    this.search.value = "";
    this.open("bundle");
  },
  render() {
    const client = this.source === "client";
    this.file.hidden = client;
    this.refresh.hidden = !client;
    const words = this.search.value.toLowerCase().split(/\s+/).filter(Boolean);
    const matches = (text) => words.every((word) => text.toLowerCase().includes(word));
    if (client) {
      const shown = this.windows.filter((item) => matches(item.name));
      const exact = this.search.value.trim();
      const deep = exact && !shown.some((item) => item.name === exact) ? stage.findWindow(exact) : null;
      if (deep) shown.unshift({ name: exact, win: deep });
      const empty = !stage.ready ? "Starting" : this.windows.length ? "No match" : "No windows";
      this.list.replaceChildren(...(shown.length ? [] : [h("div", { class: "examples-empty", text: empty })]),
        ...shown.map((item) => h("button", { type: "button", class: `examples-item${item.visible === false ? " is-off" : ""}`, text: item.name || "unnamed", onclick: () => this.capture(item) })));
      return;
    }
    const shown = this.items.filter((item) => matches(item.name));
    const empty = !this.bundle ? "No bundle" : this.items.length ? "No match" : "No layouts";
    this.list.replaceChildren(...(shown.length ? [] : [h("div", { class: "examples-empty", text: empty })]),
      ...(shown.length ? [h("section", { class: "examples-group" }, h("h3", { text: this.bundle }),
        shown.map((item) => h("button", { type: "button", class: "examples-item", text: item.name.replace(/_xml$/, ""), onclick: () => this.pick(item) })))] : []));
  },
  pick: guarded(async (item) => {
    if (!discard()) return;
    const name = item.name.replace(/_xml$/, "");
    load(item.text, { name: `${name}.xml` });
    importer.dialog.close();
    say(name);
  }),
  capture: guarded(async (item) => {
    if (item.win.disposed) throw new Error("Window closed");
    const text = stage.capture(item.win);
    if (!discard()) return;
    const name = item.name.replace(/[^\w.-]+/g, "_") || "window";
    load(text, { name: `${name}.xml` });
    importer.dialog.close();
    say(name);
  }),
};
importer.search.addEventListener("input", () => importer.render());
importer.search.addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  importer.list.querySelector(".examples-item")?.click();
});
for (const radio of importer.dialog.querySelectorAll('[name="import-source"]')) radio.addEventListener("change", () => {
  importer.search.value = "";
  importer.open();
});

const meta = { name: "", version: "", ...store.get(EXTENSION, {}) };
const extName = $("#ext-name");
const extVersion = $("#ext-version");
const exportPanel = $('[data-panel="export"]');
const exportFiles = $("#export-files");
const exportJs = $("#export-js");
const scriptPanel = $('[data-panel="extension"]');
extName.value = meta.name;
extVersion.value = meta.version;
const jsSnippet = () => snippet(app.layout, app.name);
const pack = () => ({
  name: meta.name || titleOf(app.layout),
  version: meta.version || "1.0.0",
  script: workbench.script.trim() ? workbench.script : jsSnippet(),
  path: layoutPath(app.layout, app.name),
  xml: xml(),
});
let scripted = "";
function refreshScript() {
  if (scriptPanel.hidden) return;
  const inputs = `${app.name}\n${xml()}`;
  if (inputs === scripted) return;
  scripted = inputs;
  workbench.editor.placeholder = jsSnippet();
}
function refreshExport() {
  if (exportPanel.hidden) return;
  const parts = pack();
  const files = manifest(parts);
  extName.placeholder = titleOf(app.layout);
  exportFiles.replaceChildren(...["extension.json", files.files[0], parts.path].map((file) => h("li", {}, h("code", { text: file }))));
  exportFiles.children[1].append(h("span", { class: "export-from", text: workbench.script.trim() ? "Extension" : "JS" }));
  exportJs.value = jsSnippet();
}
for (const input of [extName, extVersion])
  input.addEventListener("input", () => {
    meta.name = extName.value.trim();
    meta.version = extVersion.value.trim();
    store.set(EXTENSION, meta);
    refreshExport();
  });

let scriptTimer = 0;
let tryBefore = null;
const workbench = new Workbench({
  code: $("#code"),
  log: $("#log"),
  state: $("#run-state"),
  stage,
  pack,
  onScript: (text) => {
    clearTimeout(scriptTimer);
    scriptTimer = setTimeout(() => store.set(SCRIPT, text), 300);
  },
  onRunning: (id) => {
    store.set(INSTALLED, id);
    if (id) {
      tryBefore ??= tryToggle.checked;
      tryToggle.checked = true;
    } else if (tryBefore != null) {
      tryToggle.checked = tryBefore;
      tryBefore = null;
    }
    canvas.setInteractive(tryToggle.checked);
  },
});
workbench.script = store.get(SCRIPT, "");
const copied = async (text) => say((await copyText(text)) ? "Copied" : "Copy failed");

const actions = {
  new: () => discard() && load(STARTER, { name: "layout.xml" }),
  open: guarded(async () => {
    const file = await openFile();
    if (file) load(file.text, file);
  }),
  save: guarded(async (as = false) => {
    const text = xml();
    const done = await saveFile({ name: fileName(app.layout.attrs.name ?? app.name.replace(/\.xml$/i, "")), handle: app.handle, text, as });
    if (!done) return;
    Object.assign(app, { name: done.name, handle: done.handle, saved: text });
    update({ inspect: false, text: false });
    say("Saved");
  }),
  examples: () => examples.open(),
  import: () => importer.open(),
  images: () => gallery.show(),
  "import-file": guarded(async () => {
    const file = await openBundle();
    if (file) await importer.read(file);
  }),
  "import-refresh": () => importer.open(),
  undo,
  redo,
  add: () => add(typeSelect.value),
  duplicate,
  delete: remove,
  up: () => move(-1),
  down: () => move(1),
  "copy-xml": guarded(() => copied(xml())),
  "copy-js": guarded(() => copied(jsSnippet())),
  zip: guarded(() => {
    const { name, bytes } = bundle(pack());
    download(name, new Blob([bytes], { type: "application/zip" }));
    say(name);
  }),
  run: () => workbench.run(),
  stop: () => workbench.stop(),
  "from-layout": () => {
    const made = jsSnippet();
    if (workbench.script.trim() && workbench.script !== made && !confirm("Replace the script?")) return;
    workbench.script = made;
    store.set(SCRIPT, made);
  },
  "clear-log": () => workbench.clear(),
  "align-left": () => align("x", 0),
  "center-x": () => align("x", 0.5),
  "align-right": () => align("x", 1),
  "align-top": () => align("y", 0),
  "center-y": () => align("y", 0.5),
  "align-bottom": () => align("y", 1),
  "distribute-x": () => distribute("x"),
  "distribute-y": () => distribute("y"),
  "backdrop-image": () => backdropFile.click(),
  "backdrop-clear": () => setBackdrop({ color: null, image: null, opacity: 1 }),
  "state-clear": () => forceState(true),
  "theme-convert": () => convertTheme(themeTarget.value, themeBar.querySelector('[name="theme-scope"]:checked').value === "layout"),
  expand: () => tree.expand(true),
  collapse: () => tree.expand(false),
  png: guarded(async () => {
    const id = app.selected === app.layout.id ? app.layout.kids?.[0]?.id : app.selected;
    const blob = id ? await stage.shot(id) : null;
    if (!blob) return say("Nothing to save", true);
    const node = find(app.layout, id).node;
    const name = `${(node.attrs.name ? decode(node.attrs.name) : app.name.replace(/\.xml$/i, "")).replace(/[^\w.-]+/g, "_")}.png`;
    download(name, blob);
    say(name);
  }),
};

const treeSearch = $("#tree-search");
treeSearch.addEventListener("input", () => tree.search(treeSearch.value));
treeSearch.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && treeSearch.value) {
    event.stopPropagation();
    treeSearch.value = "";
    tree.search("");
  } else if (event.key === "Enter" || event.key === "ArrowDown") {
    event.preventDefault();
    const first = tree.list.querySelector(`.tree-row:not(.is-context):not([data-id="${app.layout.id}"])`);
    if (first) select(first.dataset.id);
    tree.list.focus();
  }
});
const tagsToggle = $("#tree-tags");
tagsToggle.checked = store.get(TAGS, false);
tree.tags = tagsToggle.checked;
tagsToggle.addEventListener("change", () => {
  store.set(TAGS, tagsToggle.checked);
  tree.showTags(tagsToggle.checked);
});

const hotelSelect = $("#hotel");
hotelSelect.append(...Object.entries(HOTELS).map(([hotel, name]) => h("option", { value: hotel, text: name, title: `habbo.${hotel}` })));
hotelSelect.value = store.get(HOTEL, "com");
if (!hotelSelect.value) hotelSelect.value = "com";
hotelSelect.addEventListener("change", () => {
  store.set(HOTEL, hotelSelect.value);
  stage.load(hotelSelect.value);
});

const localiseToggle = $("#localise");
localiseToggle.checked = store.get(LOCALISE, true);
stage.setLocalised(localiseToggle.checked);
localiseToggle.addEventListener("change", () => {
  store.set(LOCALISE, localiseToggle.checked);
  stage.setLocalised(localiseToggle.checked);
});

const gridToggle = $("#grid");
const snapInput = $("#snap");
gridToggle.checked = app.gridOn;
snapInput.value = String(app.snap);
gridToggle.addEventListener("change", () => {
  app.gridOn = gridToggle.checked;
  store.set(GRID, app.gridOn);
});
snapInput.addEventListener("input", () => {
  const size = Math.round(Number(snapInput.value));
  if (!(size >= 1 && size <= 100)) return;
  app.snap = size;
  store.set(SNAP, size);
});
snapInput.addEventListener("change", () => (snapInput.value = String(app.snap)));

const backdropColor = $("#backdrop");
const backdropOpacity = $("#backdrop-opacity");
const backdropFile = h("input", { type: "file", accept: "image/*", hidden: true });
document.body.append(backdropFile);
const backdrop = { color: store.get(BACKDROP, null), image: null, opacity: 1 };
const setBackdrop = (next) => {
  if ("image" in next && backdrop.image && backdrop.image !== next.image) URL.revokeObjectURL(backdrop.image);
  if ("color" in next && next.color !== backdrop.color) store.set(BACKDROP, next.color);
  Object.assign(backdrop, next);
  stageHost.style.background = backdrop.color ?? "";
  backdropColor.value = backdrop.color ?? getComputedStyle(stageHost).getPropertyValue("--stage-paper").trim();
  backdropOpacity.value = String(Math.round(backdrop.opacity * 100));
  $("#backdrop-fade").hidden = !backdrop.image;
  $("#backdrop-clear").hidden = !backdrop.color && !backdrop.image;
  canvas.setImage(backdrop.image, backdrop.opacity);
};
setBackdrop({});
backdropColor.addEventListener("input", () => setBackdrop({ color: backdropColor.value }));
backdropOpacity.addEventListener("input", () => setBackdrop({ opacity: Number(backdropOpacity.value) / 100 }));
backdropFile.addEventListener("change", () => {
  const file = backdropFile.files[0];
  backdropFile.value = "";
  if (file) setBackdrop({ image: URL.createObjectURL(file), opacity: backdrop.opacity });
});

const boundsToggle = $("#bounds");
boundsToggle.checked = store.get(BOUNDS, false);
canvas.setBounds(boundsToggle.checked);
boundsToggle.addEventListener("change", () => {
  store.set(BOUNDS, boundsToggle.checked);
  canvas.setBounds(boundsToggle.checked);
});

const stateToggle = $("#state-toggle");
const stateBar = $("#state-bar");
const stateBoxes = STATES.map(([, bit]) => h("input", { type: "checkbox", value: String(bit), onchange: () => forceState() }));
$("#state-flags").append(...STATES.map(([name], at) => h("label", { class: "bar-field" }, stateBoxes[at], h("span", { text: name }))));
function forceState(reset = false) {
  if (reset) for (const box of stateBoxes) box.checked = false;
  const mask = stateBoxes.reduce((sum, box) => (box.checked ? sum | Number(box.value) : sum), 0);
  const whole = stateBar.querySelector('[name="state-scope"]:checked').value === "window";
  stage.setState({ id: app.selected, whole, mask });
  stateToggle.classList.toggle("is-on", mask !== 0);
}
stateToggle.addEventListener("click", () => {
  stateBar.hidden = !stateBar.hidden;
  stateToggle.setAttribute("aria-expanded", String(!stateBar.hidden));
});
for (const radio of stateBar.querySelectorAll('[name="state-scope"]')) radio.addEventListener("change", () => forceState());

const SOURCE_THEMES = new Set(["Volter", "Ubuntu", "Misc", "Illumina Light", "Illumina Dark"]);
const themeToggle = $("#theme-toggle");
const themeBar = $("#theme-bar");
const themeTarget = $("#theme-target");
themeToggle.addEventListener("click", () => {
  themeBar.hidden = !themeBar.hidden;
  themeToggle.setAttribute("aria-expanded", String(!themeBar.hidden));
});
const convertTheme = (theme, whole) => {
  if (!stage.ready) return say("Starting", true);
  const nodes = new Set();
  for (const id of whole ? [app.layout.id] : app.selection) {
    const found = find(app.layout, id);
    if (found) walk(found.node, (node) => void nodes.add(node));
  }
  const styles = [];
  let skipped = 0;
  for (const node of nodes) {
    if (node.tag === "layout") continue;
    const skin = stage.themeSkin(node.id, node.tag);
    if (!skin?.styles.length) continue;
    const raw = (node.attrs.style ?? "").trim() || String(skin.live?.style ?? 0);
    const from = /^\d+$/.test(raw) ? Number(raw) : null;
    const known = skin.styles.find((item) => item.style === from);
    if (known?.theme === theme) continue;
    if (!SOURCE_THEMES.has(known?.theme)) {
      skipped++;
      continue;
    }
    const to = skin.convert(theme, from);
    if (to !== from && skin.styles.some((item) => item.style === to && item.theme === theme)) styles.push([node, String(to)]);
  }
  const note = skipped ? `, ${skipped} skipped` : "";
  if (!styles.length) return say(`No change${note}`);
  commit(() => {
    for (const [node, style] of styles) {
      node.attrs.style = style;
      delete node.attrs.color;
    }
  });
  say(`${theme}: ${styles.length} converted${note}`);
};

const tryToggle = $("#try");
tryToggle.addEventListener("change", () => canvas.setInteractive(tryToggle.checked));

const typeSelect = $("#add-type");
typeSelect.append(
  h("optgroup", { label: "Common" }, COMMON.map((type) => h("option", { value: type, text: type }))),
  h("optgroup", { label: "All" }, TYPES.filter((type) => !COMMON.includes(type)).map((type) => h("option", { value: type, text: type }))),
);

$("#palette").append(...PALETTE.map((entry) => h("button", {
  type: "button",
  class: "palette-item",
  draggable: "true",
  text: entry.label,
  title: entry.key,
  onclick: () => insert(entry),
  ondragstart: (event) => {
    event.dataTransfer.effectAllowed = "copy";
    event.dataTransfer.setData(PALETTE_TYPE, entry.key);
  },
})));

for (const button of document.querySelectorAll("[data-action]"))
  button.addEventListener("click", (event) => {
    const name = button.dataset.action;
    if (name === "save-as") return actions.save(true);
    if (name === "up" || name === "down") return move((name === "up" ? -1 : 1) * (event.shiftKey ? Infinity : 1));
    actions[name]?.();
  });

const tabs = [...document.querySelectorAll("[data-tab]")];
for (const tab of tabs) {
  tab.addEventListener("keydown", (event) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    const to = by ? tabs[(tabs.indexOf(tab) + by + tabs.length) % tabs.length] : { Home: tabs[0], End: tabs.at(-1) }[event.key];
    if (!to) return;
    event.preventDefault();
    to.focus();
    to.click();
  });
  tab.addEventListener("click", () => {
    for (const other of tabs) {
      other.setAttribute("aria-selected", String(other === tab));
      other.tabIndex = other === tab ? 0 : -1;
    }
    for (const panel of document.querySelectorAll("[data-panel]")) panel.hidden = panel.dataset.panel !== tab.dataset.tab;
    $(".panes").classList.toggle("is-wide", tab.dataset.tab === "extension");
    refreshExport();
    refreshScript();
    if (tab.dataset.tab === "xml") {
      source.value = xml();
      revealSource();
    }
  });
}

let sourceTimer = 0;
const applySource = () => {
  clearTimeout(sourceTimer);
  sourceTimer = 0;
  let layout;
  try {
    layout = parse(source.value);
  } catch (error) {
    sourceError.textContent = error.message;
    sourceError.hidden = false;
    return;
  }
  sourceError.hidden = true;
  if (serialize(layout) === xml()) return;
  const path = pathOf(app.layout, app.selected) ?? [];
  remember("source");
  app.layout = layout;
  app.selected = (atPath(layout, path) ?? layout.kids?.[0] ?? layout).id;
  app.selection = [app.selected];
  update({ text: false });
};
source.addEventListener("input", () => {
  clearTimeout(sourceTimer);
  sourceTimer = setTimeout(applySource, 400);
});
source.addEventListener("blur", () => {
  if (sourceTimer) applySource();
  if (sourceError.hidden) source.value = xml();
});
const followCaret = () => {
  if (source.value !== xml()) return;
  const id = nodeAtLine(source.value.slice(0, source.selectionStart).split("\n").length - 1);
  if (id && id !== app.selected) select(id);
};
source.addEventListener("click", followCaret);
source.addEventListener("keyup", (event) => /^(Arrow|Page|Home|End)/.test(event.key) && followCaret());

const typing = (target) => target instanceof HTMLElement && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable);
addEventListener("keydown", (event) => {
  const mod = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();
  if (examples.dialog.open || importer.dialog.open || gallery.open) return;
  if (mod && key === "s") {
    event.preventDefault();
    return actions.save(event.shiftKey);
  }
  if (mod && key === "o") {
    event.preventDefault();
    return actions.open();
  }
  if (typing(event.target)) return;
  if (mod && key === "z") {
    event.preventDefault();
    return event.shiftKey ? redo() : undo();
  }
  if (mod && key === "y") {
    event.preventDefault();
    return redo();
  }
  if (mod && key === "d") {
    event.preventDefault();
    return duplicate();
  }
  if (event.key === "Delete" || event.key === "Backspace") {
    event.preventDefault();
    return remove();
  }
  if (event.key === "Escape") {
    if (canvas.cancel()) return;
    const parent = current()?.parent;
    if (parent) select(parent.id);
    return;
  }
  const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
  if (arrows && (event.target === document.body || event.target === stageHost)) {
    event.preventDefault();
    const by = event.shiftKey ? (app.snap > 1 ? app.snap : 10) : 1;
    if (event.altKey) resize(arrows[0] * by, arrows[1] * by);
    else nudge(arrows[0] * by, arrows[1] * by);
  }
});

const clip = () => {
  const ids = tops(app.selection);
  if (!ids.length) return null;
  const holder = make("layout", { name: "clipboard", width: "0", height: "0", version: "0.1" });
  holder.kids = ids.map((id) => find(app.layout, id).node);
  return serialize(holder);
};
const paste = (text) => {
  let made;
  try {
    made = parse(text).kids ?? [];
  } catch {
    return false;
  }
  if (!made.length) return false;
  const taken = takenNames();
  const copies = made.map((node) => {
    const copy = fresh(node);
    walk(copy, (item) => {
      if (!item.attrs.name) return;
      if (taken.has(item.attrs.name)) item.attrs.name = freeName(item.attrs.name.replace(/\d+$/, ""), taken);
      taken.add(item.attrs.name);
    });
    return copy;
  });
  const into = copies.every((copy) => copy.tag === "frame") ? { parent: app.layout } : container();
  const by = app.grid > 1 ? app.grid * 2 : 8;
  for (const copy of copies)
    while (into.parent.kids?.some((kid) => kid.attrs.x === copy.attrs.x && kid.attrs.y === copy.attrs.y)) {
      copy.attrs.x = String(num(copy.attrs.x) + by);
      copy.attrs.y = String(num(copy.attrs.y) + by);
    }
  commit(() => {
    const { parent, after } = into;
    parent.kids ??= [];
    parent.kids.splice(after ? parent.kids.indexOf(after) + 1 : parent.kids.length, 0, ...copies);
    app.selection = copies.map((copy) => copy.id);
    app.selected = app.selection.at(-1);
    tree.collapsed.delete(parent.id);
    reveal(parent.id);
  });
  return true;
};
const clipboard = (event) => {
  if (examples.dialog.open || importer.dialog.open || gallery.open || typing(event.target) || String(getSelection()).trim()) return;
  if (event.type === "paste") {
    if (paste(event.clipboardData.getData("text/plain"))) event.preventDefault();
    return;
  }
  const text = clip();
  if (!text) return;
  event.preventDefault();
  event.clipboardData.setData("text/plain", text);
  if (event.type === "cut") remove();
  say(event.type === "cut" ? "Cut" : "Copied");
};
for (const type of ["copy", "cut", "paste"]) document.addEventListener(type, clipboard);

addEventListener("dragover", (event) => event.preventDefault());
addEventListener("drop", guarded(async (event) => {
  event.preventDefault();
  const file = await readDropped(event);
  if (file?.bytes) await importer.read(file);
  else if (file && discard()) load(file.text, file);
}));

const draft = store.get(DRAFT);
try {
  if (draft?.xml) load(draft.xml, { name: draft.name, saved: draft.saved ?? "" });
  else load(STARTER);
} catch {
  load(STARTER);
}
stage.load(hotelSelect.value);

globalThis.openglaze = { app, stage, canvas, workbench, load, xml, select, undo, redo, pack };
