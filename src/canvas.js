import { h } from "./dom.js";

const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const PALETTE_TYPE = "application/x-glaze-palette";
const THRESHOLD = 3;

export class Canvas {
  constructor(stage, host) {
    this.stage = stage;
    this.host = host;
    this.grid = h("div", { class: "stage-grid", hidden: true });
    this.hover = h("div", { class: "stage-hover", hidden: true });
    this.boxes = h("div", { class: "stage-boxes" });
    this.bounds = h("div", { class: "stage-bounds" });
    this.showBounds = false;
    this.layer = h("div", { class: "stage-layer" }, this.bounds, this.grid, this.hover, this.boxes);
    stage.el.append(this.layer);
    this.drag = null;
    this.hovered = null;
    this.pending = null;
    this.interactive = false;
    this.layer.addEventListener("pointerdown", (event) => this.down(event));
    this.layer.addEventListener("pointermove", (event) => this.move(event));
    this.layer.addEventListener("pointerup", (event) => this.up(event));
    this.layer.addEventListener("pointercancel", (event) => this.up(event, true));
    this.layer.addEventListener("pointerleave", () => this.drag || (this.hovered = null));
    this.layer.addEventListener("dblclick", (event) => {
      if (this.at(event).length) host.edit(host.selection().primary);
    });
    this.layer.addEventListener("dragover", (event) => {
      if (!event.dataTransfer?.types.includes(PALETTE_TYPE)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      this.hovered = this.at(event).at(-1) ?? null;
    });
    this.layer.addEventListener("drop", (event) => {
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
      ids = [this.host.selection().primary];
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
    this.drag = { mode, x0: event.clientX, y0: event.clientY, items, moved: false, last: null };
  }

  snap(value) {
    const grid = this.host.grid();
    return grid > 1 ? Math.round(value / grid) * grid : Math.round(value);
  }

  shape(item, mode, dx, dy) {
    let { x, y, width, height } = item;
    if (mode === "move") return { id: item.id, x: this.snap(x + dx), y: this.snap(y + dy), width, height };
    if (mode.includes("e")) width = Math.max(1, this.snap(x + width + dx) - x);
    if (mode.includes("s")) height = Math.max(1, this.snap(y + height + dy) - y);
    if (mode.includes("w")) {
      const left = Math.min(x + width - 1, this.snap(x + dx));
      width += x - left;
      x = left;
    }
    if (mode.includes("n")) {
      const top = Math.min(y + height - 1, this.snap(y + dy));
      height += y - top;
      y = top;
    }
    return { id: item.id, x, y, width, height };
  }

  move(event) {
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
    drag.last = drag.items.map((item) => this.shape(item, drag.mode, sx / scale, sy / scale));
    if (this.pending) return;
    this.pending = requestAnimationFrame(() => {
      this.pending = null;
      if (this.drag?.last) this.host.apply(this.drag.last, false);
    });
  }

  up(event, cancel = false) {
    const drag = this.drag;
    if (!drag) return;
    this.drag = null;
    if (this.layer.hasPointerCapture(event.pointerId)) this.layer.releasePointerCapture(event.pointerId);
    cancelAnimationFrame(this.pending);
    this.pending = null;
    if (drag.moved && drag.last && !cancel) this.host.apply(drag.last, true);
  }

  place(el, rect, scale) {
    el.style.left = `${rect.x * scale}px`;
    el.style.top = `${rect.y * scale}px`;
    el.style.width = `${Math.max(1, rect.width * scale)}px`;
    el.style.height = `${Math.max(1, rect.height * scale)}px`;
  }

  draw() {
    if (!this.stage.ready) {
      this.hover.hidden = true;
      this.grid.hidden = true;
      for (const box of this.boxes.children) box.hidden = true;
      return;
    }
    const scale = this.stage.scale();
    const { ids, primary } = this.host.selection();
    const shown = ids.map((id) => ({ id, rect: this.stage.rect(id) })).filter((item) => item.rect);
    while (this.boxes.children.length < shown.length)
      this.boxes.append(h("div", { class: "stage-box" }, HANDLES.map((mode) => h("div", { class: `stage-handle is-${mode}`, dataset: { mode } }))));
    [...this.boxes.children].forEach((box, index) => {
      const item = shown[index];
      box.hidden = !item;
      if (!item) return;
      this.place(box, item.rect, scale);
      box.classList.toggle("is-primary", item.id === primary);
      box.classList.toggle("has-handles", shown.length === 1 && !this.interactive);
      box.classList.toggle("is-short", item.rect.height * scale < 30);
      box.classList.toggle("is-narrow", item.rect.width * scale < 30);
    });
    const all = this.showBounds ? this.host.all().map((id) => this.stage.rect(id)).filter(Boolean) : [];
    while (this.bounds.children.length < all.length) this.bounds.append(h("div", { class: "stage-bound" }));
    [...this.bounds.children].forEach((box, index) => {
      box.hidden = !all[index];
      if (all[index]) this.place(box, all[index], scale);
    });
    const hovered = this.hovered && !ids.includes(this.hovered) ? this.stage.rect(this.hovered) : null;
    this.hover.hidden = !hovered;
    if (hovered) this.place(this.hover, hovered, scale);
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
