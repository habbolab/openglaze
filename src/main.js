import { Canvas } from "./canvas.js";
import { h } from "./dom.js";
import { bundle, layoutPath, manifest, snippet, titleOf } from "./export.js";
import { Workbench } from "./extension.js";
import { copyText, download, openFile, readDropped, saveFile } from "./files.js";
import { Stage } from "./host.js";
import { Inspector } from "./inspector.js";
import { readLayouts } from "./layouts.js";
import { MARK, atPath, clone, find, fresh, make, parse, pathOf, serialize, walk } from "./model.js";
import { markup, names, PALETTE } from "./palette.js";
import { COMMON, HOLDERS, TYPES, template } from "./schema.js";
import { STARTER } from "./starter.js";
import { Tree } from "./tree.js";

const HOTELS = ["com", "nl", "de", "fr", "it", "es", "fi", "com.br", "com.tr"];
const GRIDS = [1, 2, 4, 5, 8, 10, 16];
const DRAFT = "openglaze.draft";
const HOTEL = "openglaze.hotel";
const GRID = "openglaze.grid";
const EXTENSION = "openglaze.extension";
const SCRIPT = "openglaze.script";
const INSTALLED = "openglaze.installed";
const HISTORY = 200;
const COALESCE = 1000;
const PALETTE_TYPE = "application/x-glaze-palette";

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

const app = {
  layout: null,
  selected: null,
  selection: [],
  history: [],
  future: [],
  last: { key: null, time: 0 },
  dragging: false,
  grid: store.get(GRID, 1),
  name: "layout.xml",
  handle: null,
  saved: "",
};

const $ = (selector) => document.querySelector(selector);
const status = $("#status");
const problem = $("#problem");
const say = (text, bad = false) => {
  status.textContent = text;
  status.classList.toggle("is-bad", bad);
};
const fault = (error) => {
  problem.textContent = error ? String(error.message ?? error) : "";
  problem.hidden = !error;
};

const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const holds = (node) => node.tag === "layout" || node.kids != null || HOLDERS.has(node.tag);
const tops = (ids) => ids.filter((id) => id !== app.layout.id && find(app.layout, id) && !ids.some((other) => other !== id && find(app.layout, other) && pathOf(find(app.layout, other).node, id)));
const gridStep = () => (app.grid > 1 ? app.grid : 1);

const stage = new Stage($("#stage"), {
  onSelect: (id) => select(id),
  onStatus: say,
  onError: fault,
  onReady: () => {
    if (examples.dialog.open) examples.open();
    return workbench.ready(store.get(INSTALLED, null));
  },
  onConsole: (level, args, uncaught) => workbench.console(level, args, uncaught),
});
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
  items: (ids, mode) =>
    (mode === "move" ? tops(ids) : ids.filter((id) => id !== app.layout.id)).map((id) => {
      const { node, parent } = find(app.layout, id);
      const root = parent === app.layout ? stage.root(id) : null;
      return { id, x: root ? root.x : num(node.attrs.x), y: root ? root.y : num(node.attrs.y), width: num(node.attrs.width), height: num(node.attrs.height) };
    }),
  apply: (list, final) => applyShapes(list, final),
  area: (id) => {
    const parent = find(app.layout, id)?.parent;
    if (!parent) return null;
    if (parent === app.layout) {
      const desktop = stage.glaze?.desktop();
      return desktop ? { x: 0, y: 0, width: desktop.width, height: desktop.height } : null;
    }
    return stage.origin(parent.id);
  },
  insert: (key, point, hits) => drop(key, point, hits),
});
const tree = new Tree($("#tree"), {
  onSelect: (id, additive) => select(id, additive),
  onDrop: (id, target, zone) => moveTo(id, target, zone),
});
const inspector = new Inspector($("#inspector"), { onChange: (mutate, key, options) => change(mutate, key, options) });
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

let renderTimer = 0;
let draftTimer = 0;
const update = ({ inspect = true, text = true, rows = true } = {}) => {
  if (!find(app.layout, app.selected)) app.selected = app.layout.kids?.[0]?.id ?? app.layout.id;
  app.selection = app.selection.filter((id) => find(app.layout, id));
  if (!app.selection.includes(app.selected)) app.selection = [app.selected];
  const found = current();
  if (rows) tree.render(app.layout, app.selection, app.selected);
  if (inspect) inspector.render(found?.node);
  const serialized = xml();
  if (text && document.activeElement !== source) {
    source.value = serialized;
    sourceError.hidden = true;
  }
  if (!renderTimer)
    renderTimer = setTimeout(() => {
      renderTimer = 0;
      stage.render(app.layout);
    }, 30);
  const dirty = serialized !== app.saved;
  $("#file-name").textContent = `${app.name}${dirty ? " *" : ""}`;
  document.title = `${app.name}${dirty ? " *" : ""} - openGlaze`;
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => store.set(DRAFT, { xml: serialized, name: app.name, saved: app.saved }), 300);
  refreshExport();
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

const place = (made, { parent, after = null, point = null } = container()) => {
  let grow = 0;
  if (point) {
    const origin = parent === app.layout ? { x: 0, y: 0 } : stage.origin(parent.id) ?? { x: 0, y: 0 };
    const snap = (value) => Math.max(0, Math.round(value / gridStep()) * gridStep());
    made.attrs.x = String(snap(point.x - origin.x));
    made.attrs.y = String(snap(point.y - origin.y));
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
    app.selected = made.id;
    app.selection = [made.id];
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
  const to = at + by;
  if (to < 0 || to >= siblings.length) return;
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

const applyShapes = (list, final) => {
  if (!app.dragging) {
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

const meta = { name: "", version: "", ...store.get(EXTENSION, {}) };
const extName = $("#ext-name");
const extVersion = $("#ext-version");
const exportPanel = $('[data-panel="export"]');
const exportFiles = $("#export-files");
const exportJs = $("#export-js");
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
};

const hotelSelect = $("#hotel");
hotelSelect.append(...HOTELS.map((hotel) => h("option", { value: hotel, text: `habbo.${hotel}` })));
hotelSelect.value = store.get(HOTEL, "com");
hotelSelect.addEventListener("change", () => {
  store.set(HOTEL, hotelSelect.value);
  stage.load(hotelSelect.value);
});

const gridSelect = $("#grid");
gridSelect.append(...GRIDS.map((size) => h("option", { value: String(size), text: size > 1 ? `${size} px` : "Off" })));
gridSelect.value = String(GRIDS.includes(app.grid) ? app.grid : 1);
gridSelect.addEventListener("change", () => {
  app.grid = Number(gridSelect.value);
  store.set(GRID, app.grid);
});

const boundsToggle = $("#bounds");
boundsToggle.checked = store.get("openglaze.bounds", false);
canvas.setBounds(boundsToggle.checked);
boundsToggle.addEventListener("change", () => {
  store.set("openglaze.bounds", boundsToggle.checked);
  canvas.setBounds(boundsToggle.checked);
});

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
  button.addEventListener("click", () => {
    const name = button.dataset.action;
    if (name === "save-as") return actions.save(true);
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
    if (tab.dataset.tab === "extension" && !workbench.script.trim()) workbench.script = jsSnippet();
    if (tab.dataset.tab === "xml") {
      source.value = xml();
      revealSource();
    }
  });
}

let sourceTimer = 0;
source.addEventListener("input", () => {
  clearTimeout(sourceTimer);
  sourceTimer = setTimeout(() => {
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
  }, 400);
});
source.addEventListener("blur", () => sourceError.hidden && (source.value = xml()));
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
  if (examples.dialog.open) return;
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
    const parent = current()?.parent;
    if (parent) select(parent.id);
    return;
  }
  const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
  if (arrows && !event.target.closest?.(".tree, [role=tab]")) {
    event.preventDefault();
    const by = event.shiftKey ? (app.grid > 1 ? app.grid : 10) : 1;
    if (event.altKey) resize(arrows[0] * by, arrows[1] * by);
    else nudge(arrows[0] * by, arrows[1] * by);
  }
});

addEventListener("dragover", (event) => event.preventDefault());
addEventListener("drop", guarded(async (event) => {
  event.preventDefault();
  const file = await readDropped(event);
  if (file && discard()) load(file.text, file);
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
