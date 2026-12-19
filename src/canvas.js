import { h } from "./dom.js";
import { PALETTE_TYPE } from "./palette.js";

const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const THRESHOLD = 3;
const GUIDE = 5;
const SMALL_BOX = 30;

export const snap = (value, grid) => (grid > 1 ? Math.round(value / grid) * grid : Math.round(value));

const flat = (rect) => `${Math.round(rect.x)}, ${Math.round(rect.y)}`;
export const union = (rects) => {
  const x = Math.min(...rects.map((rect) => rect.x));
  const y = Math.min(...rects.map((rect) => rect.y));
  return { x, y, width: Math.max(...rects.map((rect) => rect.x + rect.width)) - x, height: Math.max(...rects.map((rect) => rect.y + rect.height)) - y };
};

export const sizeOf = (axis) => (axis === "x" ? "width" : "height");
const end = (rect, axis) => rect[axis] + rect[sizeOf(axis)];
const sides = (rect, axis) => [rect[axis], rect[axis] + rect[sizeOf(axis)] / 2, end(rect, axis)];
const overlaps = (a, b, axis) => {
  const other = axis === "x" ? "y" : "x";
  return a[other] < end(b, other) && b[other] < end(a, other);
};
const middle = (a, b, axis) => {
  const other = axis === "x" ? "y" : "x";
  return (Math.max(a[other], b[other]) + Math.min(end(a, other), end(b, other))) / 2;
};

// The nearest boxes before and after rect on the same row, and the next ones out on each side.
const neighbours = (rect, boxes, axis, slack) => {
  const row = boxes.filter((box) => overlaps(box, rect, axis));
  const before = (edge) => row.filter((box) => end(box, axis) <= edge).sort((a, b) => end(b, axis) - end(a, axis))[0];
  const after = (edge) => row.filter((box) => box[axis] >= edge).sort((a, b) => a[axis] - b[axis])[0];
  const left = before(rect[axis] + slack);
  const right = after(end(rect, axis) - slack);
  return { left, right, far: left && before(left[axis]), next: right && after(end(right, axis)) };
};

// Returns the smallest shift within slack that lines one of the rect's own edges or centre up with a target's, or (when moving)
// centres it between its neighbours or repeats the gap next to it.
const pull = (rect, own, targets, axis, slack, spaced) => {
  const points = sides(rect, axis);
  const offers = targets.edges.flatMap((target) => sides(target, axis).flatMap((at) => own.map((index) => at - points[index])));
  if (spaced) {
    const { left, right, far, next } = neighbours(rect, targets.boxes, axis, slack);
    const size = rect[sizeOf(axis)];
    if (left && right) offers.push((end(left, axis) + right[axis] - size) / 2 - rect[axis]);
    if (left && far) offers.push(end(left, axis) + left[axis] - end(far, axis) - rect[axis]);
    if (right && next) offers.push(right[axis] - next[axis] + end(right, axis) - size - rect[axis]);
  }
  return offers.filter((offer) => Math.abs(offer) <= slack).sort((a, b) => Math.abs(a) - Math.abs(b))[0];
};

const guidesOf = (rect, targets, spaced) => {
  const marks = [];
  for (const axis of ["x", "y"]) {
    const mine = sides(rect, axis);
    const lines = new Set();
    for (const target of targets.edges) for (const at of sides(target, axis)) if (mine.some((point) => Math.abs(point - at) <= 0.5)) lines.add(at);
    for (const at of lines) marks.push({ kind: "line", axis, at });
    if (!spaced) continue;
    const { left, right, far, next } = neighbours(rect, targets.boxes, axis, 0);
    const gap = (a, b) => b[axis] - end(a, axis);
    const span = (a, b) => marks.push({ kind: "gap", axis, from: end(a, axis), to: b[axis], at: middle(a, b, axis) });
    const pairs = [];
    if (left && right && gap(left, rect) === gap(rect, right)) pairs.push([left, rect], [rect, right]);
    if (left && far && gap(far, left) === gap(left, rect)) pairs.push([far, left], [left, rect]);
    if (right && next && gap(rect, right) === gap(right, next)) pairs.push([rect, right], [right, next]);
    pairs.filter(([a, b], index) => gap(a, b) > 0 && pairs.findIndex(([c, d]) => c === a && d === b) === index).forEach(([a, b]) => span(a, b));
  }
  return marks;
};

export class Canvas {
  constructor(stage, host, readout) {
    this.stage = stage;
    this.host = host;
    this.grid = h("div", { class: "stage-grid", hidden: true });
    this.hover = h("div", { class: "stage-hover", hidden: true });
    this.boxes = h("div", { class: "stage-boxes" });
    this.bounds = h("div", { class: "stage-bounds" });
    this.showBounds = false;
    this.guides = h("div", { class: "stage-guides" });
    this.marked = "";
    this.layer = h("div", { class: "stage-layer" }, this.bounds, this.grid, this.hover, this.boxes, this.guides);
    stage.el.append(this.layer);
    this.image = h("img", { class: "stage-image", alt: "", hidden: true });
    stage.el.prepend(this.image);
    this.cursor = null;
    this.readout = { cursor: h("span"), local: h("span"), selection: h("span") };
    this.said = {};
    readout.append(...Object.entries(this.readout).map(([key, el]) => h("span", { class: "readout-item" }, h("span", { class: "readout-label", text: { cursor: "Cursor", local: "Local", selection: "Selection" }[key] }), el)));
    this.drag = null;
    this.hovered = null;
    this.pending = null;
    this.interactive = false;
    this.layer.addEventListener("pointerdown", (event) => this.down(event));
    this.layer.addEventListener("pointermove", (event) => this.move(event));
    this.layer.addEventListener("pointerup", () => this.up());
    this.layer.addEventListener("pointercancel", () => this.up(true));
    addEventListener("blur", () => this.cancel());
    this.layer.addEventListener("pointerleave", () => {
      this.cursor = null;
      if (!this.drag) this.hovered = null;
    });
    this.layer.addEventListener("dblclick", (event) => {
      if (this.at(event).length) host.edit(host.selection().primary);
    });
    this.layer.addEventListener("dragover", (event) => {
      if (!event.dataTransfer?.types.includes(PALETTE_TYPE)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      this.hovered = this.at(event).at(-1) ?? null;
    });
    this.layer.addEventListener("dragleave", (event) => this.layer.contains(event.relatedTarget) || (this.hovered = null));
    this.layer.addEventListener("drop", (event) => {
      this.hovered = null;
      const key = event.dataTransfer?.getData(PALETTE_TYPE);
      if (!key) return;
      event.preventDefault();
      event.stopPropagation();
      const point = this.point(event);
      host.insert(key, point, this.stage.hits(point.x, point.y));
    });
    const frame = () => {
      this.draw();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  setInteractive(on) {
    this.interactive = on;
    this.layer.classList.toggle("is-passive", on);
    this.hovered = null;
  }

  setBounds(on) {
    this.showBounds = on;
    if (!on) this.bounds.replaceChildren();
  }

  setImage(url, opacity = 1) {
    this.image.hidden = !url;
    if (url && this.image.getAttribute("src") !== url) this.image.src = url;
    if (!url) this.image.removeAttribute("src");
    this.image.style.opacity = String(opacity);
  }

  point(event) {
    const box = this.layer.getBoundingClientRect();
    const scale = this.stage.scale();
    return { x: (event.clientX - box.left) / scale, y: (event.clientY - box.top) / scale };
  }

  at(event) {
    if (!this.stage.ready) return [];
    const { x, y } = this.point(event);
    return this.stage.hits(x, y);
  }

  down(event) {
    if (event.button !== 0 || !this.stage.ready) return;
    event.preventDefault();
    if (document.activeElement !== document.body) document.activeElement?.blur?.();
    const handle = event.target.closest?.("[data-mode]");
    let mode = "move";
    let ids;
    if (handle) {
      mode = handle.dataset.mode;
      ids = [handle.closest(".stage-box").dataset.id];
    } else {
      const hits = this.at(event);
      const id = event.altKey ? hits.at(-2) ?? hits.at(-1) : hits.at(-1);
      if (!id) return this.host.clear();
      const additive = event.shiftKey || event.ctrlKey || event.metaKey;
      this.host.pick(id, additive);
      const { ids: selected } = this.host.selection();
      if (!selected.includes(id)) return;
      ids = selected;
    }
    const items = this.host.items(ids, mode);
    if (!items.length) return;
    this.layer.setPointerCapture(event.pointerId);
    const rects = items.map((item) => this.stage.rect(item.id));
    const targets = rects.every(Boolean) ? this.host.targets(items.map((item) => item.id)) : null;
    this.drag = { mode, pointer: event.pointerId, x0: event.clientX, y0: event.clientY, items, moved: false, last: null, rect: targets && union(rects), targets, marks: [] };
  }

  snap(value) {
    return snap(value, this.host.grid());
  }

  shape(item, mode, dx, dy, free = {}) {
    let { x, y, width, height } = item;
    const fx = (value) => (free.x ? Math.round(value) : this.snap(value));
    const fy = (value) => (free.y ? Math.round(value) : this.snap(value));
    if (mode === "move") return { id: item.id, x: fx(x + dx), y: fy(y + dy), width, height };
    if (mode.includes("e")) width = Math.max(1, fx(x + width + dx) - x);
    if (mode.includes("s")) height = Math.max(1, fy(y + height + dy) - y);
    if (mode.includes("w")) {
      const left = Math.min(x + width - 1, fx(x + dx));
      width += x - left;
      x = left;
    }
    if (mode.includes("n")) {
      const top = Math.min(y + height - 1, fy(y + dy));
      height += y - top;
      y = top;
    }
    return { id: item.id, x, y, width, height };
  }

  move(event) {
    this.cursor = this.point(event);
    const drag = this.drag;
    if (!drag) {
      if (!this.interactive) this.hovered = this.at(event).at(-1) ?? null;
      return;
    }
    const sx = event.clientX - drag.x0;
    const sy = event.clientY - drag.y0;
    if (!drag.moved && Math.hypot(sx, sy) < THRESHOLD) return;
    drag.moved = true;
    this.hovered = null;
    const scale = this.stage.scale();
    let dx = sx / scale;
    let dy = sy / scale;
    const free = {};
    const { mode, rect, targets } = drag;
    const guided = targets && !event.altKey;
    if (guided) {
      const moving = mode === "move";
      const raw = {
        x: moving || mode.includes("w") ? rect.x + dx : rect.x,
        y: moving || mode.includes("n") ? rect.y + dy : rect.y,
        width: rect.width + (moving ? 0 : mode.includes("e") ? dx : mode.includes("w") ? -dx : 0),
        height: rect.height + (moving ? 0 : mode.includes("s") ? dy : mode.includes("n") ? -dy : 0),
      };
      const own = (start, stop) => (moving ? [0, 1, 2] : mode.includes(start) ? [0] : mode.includes(stop) ? [2] : []);
      const ox = pull(raw, own("w", "e"), targets, "x", GUIDE / scale, moving);
      const oy = pull(raw, own("n", "s"), targets, "y", GUIDE / scale, moving);
      if (ox != null) [dx, free.x] = [dx + ox, true];
      if (oy != null) [dy, free.y] = [dy + oy, true];
    }
    drag.last = drag.items.map((item) => this.shape(item, mode, dx, dy, free));
    const [first, from] = [drag.last[0], drag.items[0]];
    drag.marks = guided
      ? guidesOf({ x: rect.x + first.x - from.x, y: rect.y + first.y - from.y, width: rect.width + first.width - from.width, height: rect.height + first.height - from.height }, targets, mode === "move")
      : [];
    if (this.pending) return;
    this.pending = requestAnimationFrame(() => {
      this.pending = null;
      if (this.drag?.last) this.host.apply(this.drag.last, false);
    });
  }

  up(cancel = false) {
    const drag = this.drag;
    if (!drag) return;
    this.drag = null;
    if (this.layer.hasPointerCapture(drag.pointer)) this.layer.releasePointerCapture(drag.pointer);
    cancelAnimationFrame(this.pending);
    this.pending = null;
    if (cancel) this.host.cancel();
    else if (drag.moved && drag.last) this.host.apply(drag.last, true);
  }

  cancel() {
    if (!this.drag) return false;
    this.up(true);
    return true;
  }

  place(el, rect, scale) {
    el.style.left = `${rect.x * scale}px`;
    el.style.top = `${rect.y * scale}px`;
    el.style.width = `${Math.max(1, rect.width * scale)}px`;
    el.style.height = `${Math.max(1, rect.height * scale)}px`;
  }

  say(key, text) {
    if (this.said[key] === text) return;
    this.said[key] = text;
    this.readout[key].textContent = text;
    this.readout[key].parentElement.hidden = !text;
  }

  status(shown, primary) {
    const cursor = this.interactive ? this.stage.pointer : this.cursor;
    const own = shown.find((item) => item.id === primary)?.rect;
    this.say("cursor", cursor ? flat(cursor) : "");
    this.say("local", cursor && own ? flat({ x: cursor.x - own.x, y: cursor.y - own.y }) : "");
    const box = shown.length ? union(shown.map((item) => item.rect)) : null;
    this.say("selection", box ? `${flat(box)}  ${Math.round(box.width)} × ${Math.round(box.height)}` : "");
  }

  mark(marks, scale) {
    const key = `${scale} ${JSON.stringify(marks)}`;
    if (key === this.marked) return;
    this.marked = key;
    this.guides.replaceChildren(...marks.map((mark) => {
      const across = mark.axis === "x" ? ["left", "top"] : ["top", "left"];
      if (mark.kind === "line") return h("div", { class: `stage-guide is-${mark.axis}`, style: `${across[0]}: ${Math.round(mark.at * scale)}px` });
      return h("div", { class: `stage-gap is-${mark.axis}`, style: `${across[0]}: ${Math.round(mark.from * scale)}px; ${sizeOf(mark.axis)}: ${Math.round((mark.to - mark.from) * scale)}px; ${across[1]}: ${Math.round(mark.at * scale)}px` }, h("span", { text: String(Math.round(mark.to - mark.from)) }));
    }));
  }

  draw() {
    if (this.image.naturalWidth) {
      const scale = this.stage.ready ? this.stage.scale() : 1;
      this.image.style.width = `${this.image.naturalWidth * scale}px`;
    }
    if (!this.stage.ready) {
      this.status([], null);
      this.hover.hidden = true;
      this.grid.hidden = true;
      this.mark([], 1);
      for (const box of [...this.boxes.children, ...this.bounds.children]) box.hidden = true;
      return;
    }
    const scale = this.stage.scale();
    const { ids, primary } = this.host.selection();
    const shown = ids.map((id) => ({ id, rect: this.stage.rect(id) })).filter((item) => item.rect);
    this.status(shown, primary);
    while (this.boxes.children.length < shown.length)
      this.boxes.append(h("div", { class: "stage-box" }, HANDLES.map((mode) => h("div", { class: `stage-handle is-${mode}`, dataset: { mode } }))));
    [...this.boxes.children].forEach((box, index) => {
      const item = shown[index];
      box.hidden = !item;
      if (!item) return;
      this.place(box, item.rect, scale);
      box.dataset.id = item.id;
      box.classList.toggle("is-primary", item.id === primary);
      box.classList.toggle("has-handles", shown.length === 1 && !this.interactive);
      box.classList.toggle("is-short", item.rect.height * scale < SMALL_BOX);
      box.classList.toggle("is-narrow", item.rect.width * scale < SMALL_BOX);
    });
    const all = this.showBounds ? this.host.all().map((id) => ({ rect: this.stage.rect(id), shown: this.stage.shown(id) })).filter((item) => item.rect) : [];
    while (this.bounds.children.length < all.length) this.bounds.append(h("div", { class: "stage-bound" }));
    [...this.bounds.children].forEach((box, index) => {
      const item = all[index];
      box.hidden = !item;
      if (!item) return;
      this.place(box, item.rect, scale);
      box.classList.toggle("is-hidden", !item.shown);
    });
    const hovered = this.hovered && !ids.includes(this.hovered) ? this.stage.rect(this.hovered) : null;
    this.hover.hidden = !hovered;
    if (hovered) this.place(this.hover, hovered, scale);
    this.mark(this.drag?.moved ? this.drag.marks : [], scale);
    const grid = this.host.grid();
    const first = this.drag?.moved ? this.drag.items[0] : null;
    const area = first && grid > 1 ? this.host.area(first.id) : null;
    this.grid.hidden = !area;
    if (area) {
      this.place(this.grid, area, scale);
      this.grid.style.backgroundSize = `${grid * scale}px ${grid * scale}px`;
    }
  }
}
