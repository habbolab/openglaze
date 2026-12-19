import { Canvas } from "./canvas.js";
import { h } from "./dom.js";
import { bundle } from "./export.js";
import { createArrange } from "./arrange.js";
import { createEdits } from "./edits.js";
import { createExamples } from "./examples.js";
import { copyText, download, openBundle, openFile, saveFile } from "./files.js";
import { Stage } from "./host.js";
import { createImages } from "./images.js";
import { createImporter } from "./importer.js";
import { Inspector } from "./inspector.js";
import { bindKeys } from "./keys.js";
import { decode, find, parse, pathOf, serialize, visibleOf, walk } from "./model.js";
import { createPublish } from "./publish.js";
import { createSource } from "./source.js";
import { cached, createApp, forget, num, remember, step, tops } from "./state.js";
import { STARTER } from "./starter.js";
import { createStore, KEYS } from "./store.js";
import { createTheme } from "./theme.js";
import { createToolbar } from "./toolbar.js";
import { Tree } from "./tree.js";
import { validate } from "./validate.js";

const SAY_FOR = 3000;
const SAY_BAD_FOR = 6000;
const CHECK_DELAY = 250;
const RENDER_DELAY = 30;
const DRAFT_DELAY = 300;

const $ = (selector) => document.querySelector(selector);
const store = createStore();
const app = createApp({ grid: store.get(KEYS.grid, false), snap: store.get(KEYS.snap) });
const ctx = { app, store };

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
  sayTimer = setTimeout(() => paint(...resting), bad ? SAY_BAD_FOR : SAY_FOR);
};
const fault = (error) => {
  problem.textContent = error ? String(error.message ?? error) : "";
  problem.hidden = !error;
};
const guarded = (run) => async (...args) => {
  try {
    await run(...args);
  } catch (error) {
    say(String(error.message ?? error), true);
  }
};

let revision = 0;
const version = () => [revision, app.layout];
const xml = cached(version, () => serialize(app.layout));
const marked = cached(version, () => serialize(app.layout, { mark: true }));
const current = () => (app.selected ? find(app.layout, app.selected) : null);
const discard = () => xml() === app.saved || confirm("Discard changes?");
Object.assign(ctx, { say, rest, fault, guarded, xml, marked, current, discard });

const stageHost = $("#stage");
const stage = new Stage(stageHost, {});
const shapesOf = (ids, mode) =>
  (mode === "move" ? tops(app.layout, ids) : ids.filter((id) => id !== app.layout.id)).map((id) => {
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
  apply: (list, final) => ctx.applyShapes(list, final),
  cancel: () => ctx.cancelShapes(),
  area: areaOf,
  targets: (ids) => {
    const found = find(app.layout, ids[0]);
    if (!found) return null;
    const boxes = (found.parent.kids ?? []).filter((node) => !ids.includes(node.id) && stage.shown(node.id)).map((node) => stage.rect(node.id)).filter(Boolean);
    return { boxes, edges: [...boxes, areaOf(ids[0]), found.parent !== app.layout && stage.rect(found.parent.id)].filter(Boolean) };
  },
  insert: (key, point, hits) => ctx.drop(key, point, hits),
}, $("#readout"));
const tree = new Tree($("#tree"), {
  onSelect: (id, additive) => select(id, additive),
  onDrop: (id, target, zone) => ctx.moveTo(id, target, zone),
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
Object.assign(ctx, { stage, canvas, tree, inspector, shapesOf, areaOf });

const problemsBox = $("#problems");
let checkTimer = 0;
const check = () => {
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
  }, CHECK_DELAY);
};

let renderTimer = 0;
let draftTimer = 0;
let draftFailed = false;
let inspected = false;
const reinspect = () => {
  const active = document.activeElement;
  const at = inspector.el.contains(active) ? (active.dataset.var != null ? `var:${active.dataset.var}` : active.dataset.key) : null;
  inspector.render(current()?.node);
  if (at) inspector.focus(at);
};
const saveDraft = (serialized) => {
  const saved = store.set(KEYS.draft, { xml: serialized, name: app.name, saved: app.saved });
  if (!saved && !draftFailed) say("Draft not saved", true);
  draftFailed = !saved;
};
const update = ({ inspect = true, text = true, rows = true } = {}) => {
  revision++;
  if (!find(app.layout, app.selected)) app.selected = app.layout.kids?.[0]?.id ?? app.layout.id;
  app.selection = app.selection.filter((id) => find(app.layout, id));
  if (!app.selection.includes(app.selected)) app.selection = [app.selected];
  if (stage.force.id !== app.selected) ctx.forceState(true);
  const found = current();
  if (rows) tree.render(app.layout, app.selection, app.selected);
  if (inspect) {
    inspector.render(found?.node);
    inspected = true;
  }
  const serialized = xml();
  if (text) ctx.source.show(serialized);
  if (!renderTimer)
    renderTimer = setTimeout(() => {
      renderTimer = 0;
      if (stage.render(app.layout) && inspected) reinspect();
      inspected = false;
      check();
    }, RENDER_DELAY);
  const dirty = serialized !== app.saved;
  $("#file-name").textContent = `${app.name}${dirty ? " *" : ""}`;
  document.title = `${app.name}${dirty ? " *" : ""} - openGlaze`;
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => saveDraft(serialized), DRAFT_DELAY);
  ctx.refreshExport(serialized);
  ctx.refreshScript(serialized);
  ctx.refreshArrange();
};

const change = (mutate, key = null, { focus = null } = {}) => {
  const found = current();
  if (!found) return;
  remember(app, key);
  mutate(found.node);
  update({ inspect: !key });
  if (focus) inspector.focus(focus);
};

const commit = (run) => {
  remember(app, null);
  run();
  update();
  ctx.source.revealSource();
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
    const others = app.selection.filter((other) => other !== app.layout.id);
    app.selection = others.includes(id) ? others.filter((other) => other !== id) : [...others, id];
    if (!app.selection.length) app.selection = [id];
    app.selected = app.selection.includes(id) ? id : app.selection.at(-1);
  } else {
    if (id === app.selected && app.selection.length === 1) return;
    app.selection = [id];
    app.selected = id;
  }
  reveal(id);
  forget(app);
  update({ text: false });
  ctx.source.revealSource();
};

const undo = () => step(app, app.history, app.future) && update();
const redo = () => step(app, app.future, app.history) && update();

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

Object.assign(ctx, { update, change, commit, reveal, select, undo, redo, load, check, remember: (key) => remember(app, key) });
Object.assign(ctx, createEdits(ctx));
Object.assign(ctx, createArrange(ctx, [...document.querySelectorAll('[data-action^="align-"], [data-action^="center-"], [data-action^="distribute-"]')]));
ctx.source = createSource(ctx, { source: $("#source"), error: $("#source-error"), panel: $('[data-panel="xml"]') });
const toolbar = createToolbar(ctx, $);
ctx.forceState = toolbar.forceState;
const publish = createPublish(ctx, {
  name: $("#ext-name"),
  version: $("#ext-version"),
  exportPanel: $('[data-panel="export"]'),
  files: $("#export-files"),
  js: $("#export-js"),
  scriptPanel: $('[data-panel="extension"]'),
  code: $("#code"),
  log: $("#log"),
  state: $("#run-state"),
  tryToggle: toolbar.tryToggle,
});
const { workbench, pack, jsSnippet } = publish;
Object.assign(ctx, { workbench, refreshExport: publish.refreshExport, refreshScript: publish.refreshScript });
const examples = createExamples(ctx, { dialog: $("#examples"), search: $("#examples-search"), list: $("#examples-list") });
const importer = createImporter(ctx, { dialog: $("#import"), search: $("#import-search"), list: $("#import-list"), file: $("#import-file"), refresh: $("#import-refresh") });
const gallery = createImages(ctx, $("#gallery"));
const theme = createTheme(ctx, { toggle: $("#theme-toggle"), bar: $("#theme-bar"), target: $("#theme-target") });
Object.assign(ctx, { examples, importer, gallery });

Object.assign(stage, {
  onSelect: (id) => select(id),
  onStatus: rest,
  onError: fault,
  onReady: () => {
    inspector.render(current()?.node);
    check();
    if (examples.dialog.open) examples.open();
    if (importer.dialog.open) importer.open();
    if (gallery.open) gallery.show();
    return workbench.ready(store.get(KEYS.installed, null));
  },
  onConsole: (level, args, uncaught) => workbench.console(level, args, uncaught),
});

const copied = async (text) => say((await copyText(text)) ? "Copied" : "Copy failed");
const fileName = (name) => (/\.xml$/i.test(name) ? name : `${name}.xml`);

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
  add: () => ctx.add(toolbar.addType()),
  duplicate: ctx.duplicate,
  delete: ctx.remove,
  up: () => ctx.move(-1),
  down: () => ctx.move(1),
  "copy-xml": guarded(() => copied(xml())),
  "copy-js": guarded(() => copied(jsSnippet())),
  zip: guarded(() => {
    const { name, bytes } = bundle(pack());
    download(name, new Blob([bytes], { type: "application/zip" }));
    say(name);
  }),
  run: () => workbench.run(),
  stop: () => workbench.stop(),
  "from-layout": publish.fromLayout,
  "clear-log": () => workbench.clear(),
  "align-left": () => ctx.align("x", 0),
  "center-x": () => ctx.align("x", 0.5),
  "align-right": () => ctx.align("x", 1),
  "align-top": () => ctx.align("y", 0),
  "center-y": () => ctx.align("y", 0.5),
  "align-bottom": () => ctx.align("y", 1),
  "distribute-x": () => ctx.distribute("x"),
  "distribute-y": () => ctx.distribute("y"),
  "backdrop-image": toolbar.pickBackdrop,
  "backdrop-clear": toolbar.clearBackdrop,
  "state-clear": () => ctx.forceState(true),
  "theme-convert": theme.convertTheme,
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
ctx.actions = actions;

for (const button of document.querySelectorAll("[data-action]"))
  button.addEventListener("click", (event) => {
    const name = button.dataset.action;
    if (name === "save-as") return actions.save(true);
    if (name === "up" || name === "down") return ctx.move((name === "up" ? -1 : 1) * (event.shiftKey ? Infinity : 1));
    actions[name]?.();
  });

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
    publish.refreshExport();
    publish.refreshScript();
    if (tab.dataset.tab === "xml") ctx.source.open();
  });
}

bindKeys(ctx, stageHost);

const draft = store.get(KEYS.draft);
try {
  if (draft?.xml) load(draft.xml, { name: draft.name, saved: draft.saved ?? "" });
  else load(STARTER);
} catch {
  load(STARTER);
}
stage.load(toolbar.hotel());

globalThis.openglaze = { app, stage, canvas, workbench, load, xml, select, undo, redo, pack };
