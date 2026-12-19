import { snap } from "./canvas.js";
import { find, fresh, make, parse, pathOf, serialize, walk } from "./model.js";
import { markup, names, PALETTE } from "./palette.js";
import { template } from "./schema.js";
import { preferred, spot } from "./arrange.js";
import { forget, holds, num, tops } from "./state.js";

export const ROOT_SPOT = 40;
export const FRAME_INSET = 10;
export const FRAME_EXTRA = { width: 24, height: 64 };
export const COPY_OFFSET = 8;
const boundsOf = (key) => [`${key}_min`, `${key}_max`];

const FIELDS = new Set(["input", "password", "checkbox", "radiobutton"]);
const TARGETS = new Set(["frame", "container", "background", "border"]);
const target = (node) => node.tag === "layout" || node.tag === "frame" || (TARGETS.has(node.tag) && !node.kids?.some((kid) => FIELDS.has(kid.tag)));

export const takenNames = (layout) => {
  const taken = new Set();
  walk(layout, (node) => {
    if (node.attrs.name) taken.add(node.attrs.name);
  });
  return taken;
};

export const freeName = (base, taken) => {
  let n = 1;
  while (taken.has(`${base}${n}`)) n++;
  return `${base}${n}`;
};

export const renamed = (copy, taken, always) =>
  walk(copy, (node) => {
    if (!node.attrs.name) return;
    if (always || taken.has(node.attrs.name)) node.attrs.name = freeName(node.attrs.name.replace(/\d+$/, ""), taken);
    taken.add(node.attrs.name);
  });

export const assetVar = (node, name) => {
  node.vars ??= [];
  const found = node.vars.find((item) => item.key === "asset_uri");
  if (found) Object.assign(found, { value: name, type: "String" });
  else node.vars.unshift({ key: "asset_uri", value: name, type: "String" });
};

export const createEdits = (ctx) => {
  const { app, stage, tree } = ctx;
  let dragFuture = null;
  const copyOffset = () => (app.grid > 1 ? app.grid * 2 : COPY_OFFSET);

  const container = () => {
    const found = ctx.current();
    if (!found) return { parent: app.layout, after: null };
    if (target(found.node)) return { parent: found.node, after: null };
    let { node, parent } = found;
    while (parent && !target(parent)) ({ node, parent } = { node: parent, parent: find(app.layout, parent.id)?.parent });
    return { parent: parent ?? app.layout, after: node };
  };

  const place = (made, { parent, after = null, point = null, focus = made } = container()) => {
    let grow = 0;
    if (point) {
      const origin = parent === app.layout ? { x: 0, y: 0 } : stage.origin(parent.id) ?? { x: 0, y: 0 };
      made.attrs.x = String(Math.max(0, snap(point.x - origin.x, app.grid)));
      made.attrs.y = String(Math.max(0, snap(point.y - origin.y, app.grid)));
    } else if (parent === app.layout) {
      if (made.attrs.x == null || made.attrs.y == null) Object.assign(made.attrs, { x: String(ROOT_SPOT), y: String(ROOT_SPOT) });
    } else if (after || made.attrs.x == null || made.attrs.y == null) {
      const at = spot(made, parent, stage.origin(parent.id), preferred(parent, after));
      Object.assign(made.attrs, { x: String(at.x), y: String(at.y) });
      grow = at.grow ?? 0;
    }
    made.attrs = { x: made.attrs.x, y: made.attrs.y, ...made.attrs };
    ctx.commit(() => {
      if (grow) {
        const { attrs } = parent;
        const height = String(num(attrs.height) + grow);
        for (const bound of boundsOf("height")) if (attrs[bound] != null && attrs[bound] === attrs.height) attrs[bound] = height;
        attrs.height = height;
      }
      parent.kids ??= [];
      if (after) parent.kids.splice(parent.kids.indexOf(after) + 1, 0, made);
      else parent.kids.push(made);
      app.selected = focus.id;
      app.selection = [focus.id];
      tree.collapsed.delete(parent.id);
      ctx.reveal(parent.id);
    });
  };

  const fromPalette = (entry) => {
    const taken = takenNames(app.layout);
    let n = 1;
    while (names(entry, `${entry.base}${n}`).some((name) => taken.has(name))) n++;
    const made = parse(markup(entry, `${entry.base}${n}`)).kids[0];
    if (entry.key !== "frame") {
      delete made.attrs.x;
      delete made.attrs.y;
    }
    return made;
  };
  const paletteEntry = (key) => PALETTE.find((item) => item.key === key);

  const framed = (made) => {
    const frame = fromPalette(paletteEntry("frame"));
    Object.assign(made.attrs, { x: String(FRAME_INSET), y: String(FRAME_INSET) });
    frame.attrs.width = String(Math.max(num(frame.attrs.width), num(made.attrs.width) + FRAME_EXTRA.width));
    frame.attrs.height = String(Math.max(num(frame.attrs.height), num(made.attrs.height) + FRAME_EXTRA.height));
    frame.kids = [made];
    return frame;
  };

  const placeInside = (made, { focusInner = false } = {}) => {
    const into = container();
    if (into.parent !== app.layout) return place(made, into);
    const frame = framed(made);
    place(frame, { parent: app.layout, focus: focusInner ? made : frame });
  };

  const applyShapes = (list, final) => {
    if (!app.dragging) {
      dragFuture = app.future;
      ctx.remember(null);
      app.dragging = true;
    }
    for (const shape of list) {
      const found = find(app.layout, shape.id);
      if (!found) continue;
      const { attrs } = found.node;
      for (const key of ["x", "y", "width", "height"]) {
        const value = String(shape[key]);
        if (key === "width" || key === "height") for (const bound of boundsOf(key)) if (attrs[bound] != null && attrs[bound] === attrs[key] && attrs[key] !== value) attrs[bound] = value;
        if (attrs[key] !== value && (attrs[key] != null || shape[key] !== 0)) attrs[key] = value;
      }
    }
    if (final) app.dragging = false;
    forget(app);
    ctx.update({ inspect: final, rows: final, text: true });
  };

  const remove = () => {
    const ids = tops(app.layout, app.selection);
    if (!ids.length) return;
    const first = find(app.layout, ids[0]);
    const siblings = first.parent.kids;
    const at = siblings.indexOf(first.node);
    ctx.commit(() => {
      for (const id of ids) {
        const found = find(app.layout, id);
        found.parent.kids.splice(found.parent.kids.indexOf(found.node), 1);
      }
      app.selected = (siblings[at] ?? siblings[at - 1] ?? first.parent).id;
      app.selection = [app.selected];
    });
  };

  return {
    container,
    place,
    fromPalette,
    framed,
    applyShapes,
    remove,
    insert(entry) {
      const made = fromPalette(entry);
      if (entry.key === "frame") return place(made, { parent: app.layout });
      placeInside(made);
    },
    drop(key, point, hits) {
      const entry = paletteEntry(key);
      if (!entry) return;
      const made = fromPalette(entry);
      const holder = entry.key === "frame" ? null : [...hits].reverse().map((id) => find(app.layout, id)?.node).find((node) => node && holds(node));
      place(entry.key === "frame" || holder ? made : framed(made), { parent: holder ?? app.layout, point });
    },
    insertAsset({ name, size }) {
      const made = fromPalette(paletteEntry("static_bitmap"));
      assetVar(made, name);
      if (size) Object.assign(made.attrs, { width: String(size.width), height: String(size.height) });
      placeInside(made, { focusInner: true });
    },
    add(tag) {
      const shape = template(tag);
      const made = make(tag, { ...shape.attrs, name: freeName(tag, takenNames(app.layout)) }, { vars: shape.vars, kids: shape.kids });
      place(made, tag === "frame" ? { parent: app.layout } : container());
    },
    duplicate() {
      const ids = tops(app.layout, app.selection);
      if (!ids.length) return;
      const taken = takenNames(app.layout);
      const by = copyOffset();
      const copies = ids.map((id) => {
        const found = find(app.layout, id);
        const copy = fresh(found.node);
        renamed(copy, taken, true);
        copy.attrs.x = String(num(copy.attrs.x) + by);
        copy.attrs.y = String(num(copy.attrs.y) + by);
        return { found, copy };
      });
      ctx.commit(() => {
        for (const { found, copy } of copies) found.parent.kids.splice(found.parent.kids.indexOf(found.node) + 1, 0, copy);
        app.selection = copies.map(({ copy }) => copy.id);
        app.selected = app.selection.at(-1);
      });
    },
    move(by) {
      const found = ctx.current();
      if (!found?.parent) return;
      const siblings = found.parent.kids;
      const at = siblings.indexOf(found.node);
      const to = Math.max(0, Math.min(siblings.length - 1, at + by));
      if (to === at) return;
      ctx.commit(() => {
        siblings.splice(at, 1);
        siblings.splice(to, 0, found.node);
      });
    },
    moveTo(id, targetId, zone) {
      const ids = tops(app.layout, app.selection.includes(id) ? app.selection : [id]);
      const goal = find(app.layout, targetId);
      if (!ids.length || !goal || ids.some((other) => pathOf(find(app.layout, other).node, targetId))) return;
      let parent = goal.node;
      if (zone !== "inside") {
        if (!goal.parent) return;
        parent = goal.parent;
      } else if (!holds(parent)) return;
      const origin = parent === app.layout ? { x: 0, y: 0 } : stage.origin(parent.id);
      const shapes = ids.map((other) => ({ id: other, rect: stage.rect(other), moved: find(app.layout, other).parent !== parent }));
      ctx.commit(() => {
        const nodes = ids.map((other) => find(app.layout, other).node);
        for (const node of nodes) {
          const from = find(app.layout, node.id).parent.kids;
          from.splice(from.indexOf(node), 1);
        }
        parent.kids ??= [];
        const index = zone === "inside" ? parent.kids.length : parent.kids.indexOf(goal.node) + (zone === "after" ? 1 : 0);
        parent.kids.splice(index, 0, ...nodes);
        for (const { id: other, rect, moved } of shapes) {
          if (!moved || !rect || !origin) continue;
          const node = find(app.layout, other).node;
          node.attrs.x = String(Math.round(rect.x - origin.x));
          node.attrs.y = String(Math.round(rect.y - origin.y));
        }
        tree.collapsed.delete(parent.id);
        app.selection = ids;
        app.selected = ids.includes(app.selected) ? app.selected : ids[0];
      });
    },
    cancelShapes() {
      if (!app.dragging) return;
      app.dragging = false;
      const state = app.history.pop();
      if (state) Object.assign(app, { layout: state.layout, selected: state.selected, selection: state.selection, future: dragFuture ?? app.future });
      forget(app);
      ctx.update();
    },
    nudge(dx, dy) {
      const ids = tops(app.layout, app.selection);
      if (!ids.length) return;
      ctx.remember("nudge");
      for (const id of ids) {
        const { node } = find(app.layout, id);
        node.attrs.x = String(num(node.attrs.x) + dx);
        node.attrs.y = String(num(node.attrs.y) + dy);
      }
      ctx.update({ rows: false });
    },
    resize(dw, dh) {
      const ids = app.selection.filter((id) => id !== app.layout.id);
      if (!ids.length) return;
      ctx.remember("resize");
      for (const id of ids) {
        const { attrs } = find(app.layout, id).node;
        for (const [key, by] of [["width", dw], ["height", dh]]) {
          if (!by) continue;
          const value = String(Math.max(1, num(attrs[key]) + by));
          for (const bound of boundsOf(key)) if (attrs[bound] != null && attrs[bound] === attrs[key]) attrs[bound] = value;
          attrs[key] = value;
        }
      }
      ctx.update({ rows: false });
    },
    clip() {
      const ids = tops(app.layout, app.selection);
      if (!ids.length) return null;
      const holder = make("layout", { name: "clipboard", width: "0", height: "0", version: "0.1" });
      holder.kids = ids.map((id) => find(app.layout, id).node);
      return serialize(holder);
    },
    paste(text) {
      let made;
      try {
        made = parse(text).kids ?? [];
      } catch {
        return false;
      }
      if (!made.length) return false;
      const taken = takenNames(app.layout);
      const copies = made.map((node) => {
        const copy = fresh(node);
        renamed(copy, taken, false);
        return copy;
      });
      const into = copies.every((copy) => copy.tag === "frame") ? { parent: app.layout } : container();
      const by = copyOffset();
      for (const copy of copies)
        while (into.parent.kids?.some((kid) => kid.attrs.x === copy.attrs.x && kid.attrs.y === copy.attrs.y)) {
          copy.attrs.x = String(num(copy.attrs.x) + by);
          copy.attrs.y = String(num(copy.attrs.y) + by);
        }
      ctx.commit(() => {
        const { parent, after } = into;
        parent.kids ??= [];
        parent.kids.splice(after ? parent.kids.indexOf(after) + 1 : parent.kids.length, 0, ...copies);
        app.selection = copies.map((copy) => copy.id);
        app.selected = app.selection.at(-1);
        tree.collapsed.delete(parent.id);
        ctx.reveal(parent.id);
      });
      return true;
    },
  };
};
