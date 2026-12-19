import { clear, h } from "./dom.js";
import { decode } from "./model.js";
import { HOLDERS } from "./schema.js";

const TYPE = "application/x-glaze-node";

const label = (node) => {
  if (node.tag === "layout") return [h("span", { class: "tree-tag", text: "layout" }), node.attrs.name ? h("span", { class: "tree-name", text: decode(node.attrs.name) }) : null];
  const caption = node.attrs.caption ? decode(node.attrs.caption) : "";
  return [
    h("span", { class: "tree-tag", text: node.tag }),
    node.attrs.name ? h("span", { class: "tree-name", text: decode(node.attrs.name) }) : null,
    caption ? h("span", { class: "tree-caption", text: caption.length > 24 ? `${caption.slice(0, 24)}...` : caption }) : null,
  ];
};

export class Tree {
  constructor(el, { onSelect, onDrop }) {
    this.onSelect = onSelect;
    this.onDrop = onDrop;
    this.dragged = null;
    this.collapsed = new Set();
    this.list = h("div", { class: "tree", tabindex: "0", role: "tree" });
    el.append(this.list);
    this.rows = [];
    this.list.addEventListener("keydown", (event) => this.key(event));
    this.list.addEventListener("dragstart", (event) => {
      const row = event.target.closest?.(".tree-row");
      if (!row || row.dataset.id === this.layout?.id) return event.preventDefault();
      this.dragged = row.dataset.id;
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData(TYPE, row.dataset.id);
    });
    this.list.addEventListener("dragover", (event) => {
      if (!this.dragged) return;
      const row = event.target.closest?.(".tree-row");
      this.mark(row, row ? this.zone(row, event) : null);
      if (!row || row.dataset.id === this.dragged) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
    });
    this.list.addEventListener("dragleave", (event) => !this.list.contains(event.relatedTarget) && this.mark(null));
    this.list.addEventListener("drop", (event) => {
      const row = event.target.closest?.(".tree-row");
      const dragged = this.dragged;
      this.mark(null);
      if (!dragged || !row) return;
      event.preventDefault();
      event.stopPropagation();
      this.onDrop(dragged, row.dataset.id, this.zone(row, event));
    });
    this.list.addEventListener("dragend", () => {
      this.dragged = null;
      this.mark(null);
    });
  }

  zone(row, event) {
    if (row.dataset.id === this.layout?.id) return "inside";
    const box = row.getBoundingClientRect();
    const at = (event.clientY - box.top) / box.height;
    if (row.dataset.holder === "true") return at < 0.25 ? "before" : at > 0.75 ? "after" : "inside";
    return at < 0.5 ? "before" : "after";
  }

  mark(row, zone) {
    for (const old of this.list.querySelectorAll("[data-drop]")) delete old.dataset.drop;
    if (row && zone && row.dataset.id !== this.dragged) row.dataset.drop = zone;
  }

  render(layout, selected, primary = selected?.[0]) {
    this.layout = layout;
    this.chosen = new Set(selected);
    this.selected = primary;
    clear(this.list);
    this.rows = [];
    const add = (node, depth) => {
      const kids = node.kids ?? [];
      const open = !this.collapsed.has(node.id);
      const toggle = kids.length
        ? h("button", { class: "tree-toggle", type: "button", tabindex: "-1", text: open ? "-" : "+", onclick: (event) => {
          event.stopPropagation();
          open ? this.collapsed.add(node.id) : this.collapsed.delete(node.id);
          this.render(this.layout, [...this.chosen], this.selected);
        } })
        : h("span", { class: "tree-toggle" });
      const row = h("div", {
        class: `tree-row${this.chosen.has(node.id) ? " is-selected" : ""}${node.id === primary ? " is-primary" : ""}${node.attrs.visible === "false" ? " is-hidden" : ""}`,
        role: "treeitem",
        "aria-selected": String(this.chosen.has(node.id)),
        "aria-level": String(depth + 1),
        "aria-expanded": kids.length ? String(open) : null,
        draggable: node.id !== layout.id ? "true" : null,
        dataset: { id: node.id, holder: String(node.kids != null || HOLDERS.has(node.tag)) },
        style: `padding-left: ${6 + depth * 14}px`,
        title: [node.tag, node.attrs.name && decode(node.attrs.name), node.attrs.caption && decode(node.attrs.caption)].filter(Boolean).join(" "),
        onclick: (event) => this.onSelect(node.id, event.shiftKey || event.ctrlKey || event.metaKey),
      }, toggle, label(node));
      this.list.append(row);
      this.rows.push(node.id);
      if (open) for (const kid of kids) add(kid, depth + 1);
    };
    add(layout, 0);
    this.list.querySelector(".is-primary")?.scrollIntoView({ block: "nearest" });
  }

  reveal(ids) {
    for (const id of ids) this.collapsed.delete(id);
  }

  toggle(id, open) {
    if (open) this.collapsed.delete(id);
    else this.collapsed.add(id);
    this.render(this.layout, [...this.chosen], this.selected);
  }

  key(event) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const at = this.rows.indexOf(this.selected);
    const row = this.list.querySelector(`[data-id="${this.selected}"]`);
    const expanded = row?.getAttribute("aria-expanded");
    if (event.key === "ArrowDown" && at < this.rows.length - 1) this.onSelect(this.rows[at + 1]);
    else if (event.key === "ArrowUp" && at > 0) this.onSelect(this.rows[at - 1]);
    else if (event.key === "Home" && at > 0) this.onSelect(this.rows[0]);
    else if (event.key === "End" && at < this.rows.length - 1) this.onSelect(this.rows.at(-1));
    else if (event.key === "ArrowRight" && expanded === "false") this.toggle(this.selected, true);
    else if (event.key === "ArrowLeft" && expanded === "true") this.toggle(this.selected, false);
    else if (/^Arrow(Left|Right|Up|Down)$/.test(event.key)) {}
    else return;
    event.preventDefault();
  }
}
