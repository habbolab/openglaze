import { h } from "./dom.js";
import { decode, walk } from "./model.js";
import { HOLDERS } from "./schema.js";

const TYPE = "application/x-glaze-node";

const CLIP = 24;
const INDENT = 14;
const INDENT_BASE = 6;
const clip = (text, size = CLIP) => (text.length > size ? `${text.slice(0, size)}...` : text);
const tagsOf = (node) => (node.attrs.tags ? decode(node.attrs.tags).split(",").map((tag) => tag.trim()).filter(Boolean) : []);

const partsOf = (node) => ({
  name: node.attrs.name ? decode(node.attrs.name) : "",
  tag: `[${node.tag}]`,
  caption: node.attrs.caption && node.tag !== "layout" ? decode(node.attrs.caption) : "",
});

const label = ({ name, tag, caption }, tags) => [
  name ? h("span", { class: "tree-name", text: name }) : null,
  h("span", { class: "tree-tag", text: tag }),
  caption ? h("span", { class: "tree-caption", text: clip(caption) }) : null,
  tags.length ? h("span", { class: "tree-tags", text: tags.join(", ") }) : null,
];

const matches = (node, words) => {
  const text = [node.tag, node.attrs.name, node.attrs.caption, node.attrs.tags].filter(Boolean).map(decode).join(" ").toLowerCase();
  return words.every((word) => text.includes(word));
};

export class Tree {
  constructor(el, { onSelect, onDrop, onPeek, shown }) {
    this.onSelect = onSelect;
    this.onDrop = onDrop;
    this.onPeek = onPeek;
    this.shown = shown;
    this.dragged = null;
    this.collapsed = new Set();
    this.words = [];
    this.tags = false;
    this.problems = new Map();
    this.list = h("div", { class: "tree", tabindex: "0", role: "tree", "aria-label": "Layout", "aria-multiselectable": true });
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
      this.dropMark(row, row ? this.zone(row, event) : null);
      if (!row || row.dataset.id === this.dragged) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
    });
    this.list.addEventListener("dragleave", (event) => !this.list.contains(event.relatedTarget) && this.dropMark(null));
    this.list.addEventListener("drop", (event) => {
      const row = event.target.closest?.(".tree-row");
      const dragged = this.dragged;
      this.dropMark(null);
      if (!dragged || !row) return;
      event.preventDefault();
      event.stopPropagation();
      this.onDrop(dragged, row.dataset.id, this.zone(row, event));
    });
    this.list.addEventListener("dragend", () => {
      this.dragged = null;
      this.dropMark(null);
    });
  }

  zone(row, event) {
    if (row.dataset.id === this.layout?.id) return "inside";
    const box = row.getBoundingClientRect();
    const at = (event.clientY - box.top) / box.height;
    if (row.dataset.holder === "true") return at < 0.25 ? "before" : at > 0.75 ? "after" : "inside";
    return at < 0.5 ? "before" : "after";
  }

  dropMark(row, zone) {
    for (const old of this.list.querySelectorAll("[data-drop]")) delete old.dataset.drop;
    if (row && zone && row.dataset.id !== this.dragged) row.dataset.drop = zone;
  }

  render(layout, selected, primary = selected?.[0]) {
    this.layout = layout;
    this.chosen = new Set(selected);
    this.selected = primary;
    this.list.replaceChildren();
    this.rows = [];
    const searching = this.words.length > 0;
    const hits = new Set();
    const direct = new Set();
    if (searching) {
      const visit = (node) => {
        const kids = (node.kids ?? []).filter(visit);
        const hit = node !== layout && matches(node, this.words);
        if (hit) direct.add(node.id);
        if (hit || kids.length) hits.add(node.id);
        return hit || kids.length;
      };
      visit(layout);
    }
    const add = (node, depth, position = 1, size = 1) => {
      const kids = (node.kids ?? []).filter((kid) => !searching || hits.has(kid.id));
      const open = searching || !this.collapsed.has(node.id);
      const toggle = kids.length && !searching
        ? h("button", { class: "tree-toggle", type: "button", tabindex: "-1", "aria-hidden": true, text: open ? "-" : "+", onclick: (event) => {
          event.stopPropagation();
          this.toggle(node.id, !open);
        } })
        : h("span", { class: "tree-toggle" });
      const problems = this.problems.get(node.id);
      const parts = partsOf(node);
      const base = [parts.name, parts.tag, parts.caption].filter(Boolean).join(" ");
      const eye = node === layout ? null : h("input", { type: "checkbox", class: "tree-eye", tabindex: "-1", title: "Visible", "aria-label": "Visible", checked: this.shown(node), onclick: (event) => event.stopPropagation(), onchange: (event) => this.onPeek(node.id, event.target.checked) });
      const row = h("div", {
        class: `tree-row${this.chosen.has(node.id) ? " is-selected" : ""}${node.id === primary ? " is-primary" : ""}${node.attrs.visible === "false" ? " is-hidden" : ""}${searching && !direct.has(node.id) ? " is-context" : ""}${problems ? " has-problem" : ""}`,
        id: `tree-${node.id}`,
        role: "treeitem",
        "aria-selected": this.chosen.has(node.id),
        "aria-level": depth + 1,
        "aria-setsize": size,
        "aria-posinset": position,
        "aria-expanded": kids.length && !searching ? open : null,
        draggable: node.id !== layout.id && !searching ? "true" : null,
        dataset: { id: node.id, holder: String(node.kids != null || HOLDERS.has(node.tag)), base },
        style: `padding-left: ${INDENT_BASE + depth * INDENT}px`,
        title: [base, ...(problems ?? [])].join("\n"),
        onclick: (event) => this.onSelect(node.id, event.shiftKey || event.ctrlKey || event.metaKey),
      }, toggle, label(parts, this.tags ? tagsOf(node) : []), eye);
      this.list.append(row);
      this.rows.push(node.id);
      if (open) kids.forEach((kid, index) => add(kid, depth + 1, index + 1, kids.length));
    };
    add(layout, 0);
    if (searching && hits.size === 0) this.list.append(h("div", { class: "tree-empty", text: "No match" }));
    this.list.setAttribute("aria-activedescendant", `tree-${primary}`);
    this.list.querySelector(".is-primary")?.scrollIntoView({ block: "nearest" });
  }

  refresh() {
    if (this.layout) this.render(this.layout, [...this.chosen], this.selected);
  }

  search(text) {
    this.words = text.toLowerCase().split(/\s+/).filter(Boolean);
    this.refresh();
  }

  showTags(on) {
    this.tags = on;
    this.refresh();
  }

  expand(open) {
    this.collapsed.clear();
    if (!open)
      walk(this.layout, (node) => {
        if (node !== this.layout && node.kids?.length) this.collapsed.add(node.id);
      });
    this.refresh();
  }

  mark(problems) {
    this.problems = problems;
    for (const row of this.list.querySelectorAll(".tree-row")) {
      const found = problems.get(row.dataset.id);
      row.classList.toggle("has-problem", Boolean(found));
      row.title = [row.dataset.base, ...(found ?? [])].join("\n");
    }
  }

  reveal(ids) {
    for (const id of ids) this.collapsed.delete(id);
  }

  toggle(id, open) {
    if (open) this.collapsed.delete(id);
    else this.collapsed.add(id);
    this.refresh();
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
    else if (!event.key.startsWith("Arrow")) return;
    event.preventDefault();
  }
}
