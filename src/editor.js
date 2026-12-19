import { h } from "./dom.js";

const INDENT = "  ";

export class CodeEditor {
  constructor(el, { onChange, onRun, label = "Code" }) {
    this.onChange = onChange;
    this.onRun = onRun;
    this.lines = h("pre", { class: "code-lines", "aria-hidden": "true" });
    this.area = h("textarea", { class: "code-area", spellcheck: "false", wrap: "off", "aria-label": label });
    this.el = h("div", { class: "code" }, this.lines, this.area);
    el.append(this.el);
    this.count = 0;
    this.release = false;
    this.area.addEventListener("input", () => {
      this.number();
      this.onChange?.(this.area.value);
    });
    this.area.addEventListener("scroll", () => (this.lines.scrollTop = this.area.scrollTop));
    this.area.addEventListener("keydown", (event) => this.key(event));
    this.number();
  }

  get value() {
    return this.area.value;
  }

  set value(text) {
    this.area.value = text;
    this.number();
  }

  get placeholder() {
    return this.area.placeholder;
  }

  set placeholder(text) {
    if (this.area.placeholder === text) return;
    this.area.placeholder = text;
    this.number();
  }

  number() {
    const count = (this.area.value || this.area.placeholder).split("\n").length;
    if (count !== this.count) {
      this.count = count;
      this.lines.textContent = Array.from({ length: count }, (_, at) => at + 1).join("\n") + "\n\n";
    }
    this.lines.scrollTop = this.area.scrollTop;
  }

  insert(text, start = this.area.selectionStart, end = this.area.selectionEnd) {
    this.area.setSelectionRange(start, end);
    if (!document.execCommand("insertText", false, text)) {
      this.area.setRangeText(text, start, end, "end");
      this.area.dispatchEvent(new Event("input"));
    }
  }

  key(event) {
    if (event.isComposing) return;
    const area = this.area;
    const { selectionStart: start, selectionEnd: end, value } = area;
    const release = this.release;
    this.release = event.key === "Escape";
    if (release && event.key === "Tab") return;
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      return this.onRun?.();
    }
    if (event.key === "Enter" && !event.altKey) {
      event.preventDefault();
      const line = value.slice(value.lastIndexOf("\n", start - 1) + 1, start);
      const indent = /^\s*/.exec(line)[0] + (/[{[(]\s*$/.test(line) ? INDENT : "");
      return this.insert(`\n${indent}`);
    }
    if (event.key !== "Tab" || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    const from = value.lastIndexOf("\n", start - 1) + 1;
    const multi = value.slice(start, end).includes("\n");
    if (!event.shiftKey && !multi) return this.insert(INDENT);
    const to = end > from && value[end - 1] === "\n" ? end - 1 : end;
    const block = value.slice(from, to);
    const rows = block.split("\n");
    const changed = rows.map((row) => (event.shiftKey ? row.replace(/^ {1,2}|^\t/, "") : row ? INDENT + row : row));
    const first = changed[0].length - rows[0].length;
    const total = changed.join("\n").length - block.length;
    this.insert(changed.join("\n"), from, to);
    area.setSelectionRange(Math.max(from, start + first), end + total);
  }
}
