import { clear, h } from "./dom.js";
import { decode, encode } from "./model.js";
import { ATTRIBUTES, CAPTIONED, TYPES, VAR_TYPES } from "./schema.js";

const ENCODED = new Set(["caption", "name", "tags"]);
const NUMBERS = new Set(["x", "y", "width", "height", "params", "style", "width_min", "width_max", "height_min", "height_max", "treshold", "id"]);
const BOOLEANS = new Set(["background", "visible", "clipping"]);
const LAYOUT = ["name", "width", "height", "version"];

const hexOf = (value) => {
  const text = String(value ?? "").trim();
  const number = /^0x/i.test(text) ? parseInt(text.slice(2), 16) : Number(text);
  return Number.isFinite(number) ? `#${(number % 0x1000000).toString(16).padStart(6, "0")}` : "#000000";
};
const withRgb = (value, rgb) => {
  const text = String(value ?? "").trim();
  const digits = /^0x/i.test(text) ? text.slice(2) : "";
  const alpha = digits.length > 6 ? digits.slice(0, digits.length - 6) : "ff";
  return `0x${alpha}${rgb.slice(1)}`;
};

export class Inspector {
  constructor(el, { onChange }) {
    this.onChange = onChange;
    this.el = h("div", { class: "inspector" });
    el.append(this.el);
  }

  set(node, key, value, coalesce = true) {
    this.onChange((target) => {
      if (value === "" || value == null) delete target.attrs[key];
      else target.attrs[key] = ENCODED.has(key) ? encode(value) : String(value);
    }, coalesce ? `${this.node.id}:${key}` : null);
  }

  field(key, { label = key, wide = false } = {}) {
    const node = this.node;
    const raw = node.attrs[key];
    const shown = raw == null ? "" : ENCODED.has(key) ? decode(raw) : raw;
    let control;
    if (BOOLEANS.has(key)) {
      control = h("select", { onchange: () => this.set(node, key, control.value, false) },
        h("option", { value: "", text: "" }), h("option", { value: "true", text: "true" }), h("option", { value: "false", text: "false" }));
      control.value = shown;
    } else if (NUMBERS.has(key) && node.tag !== "layout" || key === "width" || key === "height") {
      control = h("input", { type: "text", inputmode: "numeric", class: "number", value: shown, spellcheck: false, oninput: () => this.set(node, key, control.value), onkeydown: (event) => {
        const step = { ArrowUp: 1, ArrowDown: -1 }[event.key];
        if (!step || !/^-?\d+$/.test(control.value.trim() || "0")) return;
        event.preventDefault();
        control.value = String(Number(control.value || 0) + step * (event.shiftKey ? 10 : 1));
        this.set(node, key, control.value);
      } });
    } else if (key === "color") {
      const swatch = h("input", { type: "color", class: `swatch${shown.trim() ? "" : " is-empty"}`, value: hexOf(raw), oninput: () => {
        control.value = withRgb(control.value || raw, swatch.value);
        swatch.classList.remove("is-empty");
        this.set(node, key, control.value);
      } });
      control = h("input", { type: "text", value: shown, spellcheck: false, oninput: () => {
        swatch.value = hexOf(control.value);
        swatch.classList.toggle("is-empty", !control.value.trim());
        this.set(node, key, control.value);
      } });
      return h("label", { class: `field${wide ? " wide" : ""}` }, h("span", { text: label }), h("span", { class: "with-swatch" }, swatch, control));
    } else {
      control = h("input", { type: "text", value: shown, spellcheck: false, oninput: () => this.set(node, key, control.value) });
    }
    control.dataset.key = key;
    return h("label", { class: `field${wide ? " wide" : ""}` }, h("span", { text: label }), control);
  }

  render(node) {
    this.node = node;
    clear(this.el);
    if (!node) return;
    const layout = node.tag === "layout";
    const known = layout ? LAYOUT : ATTRIBUTES;
    const head = layout
      ? h("div", { class: "inspector-head" }, h("strong", { text: "layout" }))
      : h("div", { class: "inspector-head" }, this.typeSelect(node));
    const main = layout
      ? [this.field("name", { wide: true }), this.field("width"), this.field("height"), this.field("version")]
      : [
        this.field("name", { wide: true }),
        CAPTIONED.has(node.tag) || node.attrs.caption != null ? this.field("caption", { wide: true }) : null,
        this.field("x"), this.field("y"), this.field("width"), this.field("height"),
        this.field("params"), this.field("style"),
        this.field("color", { wide: true }),
        this.field("background"), this.field("visible"),
      ];
    const shownKeys = new Set(layout ? LAYOUT : ["name", "caption", "x", "y", "width", "height", "params", "style", "color", "background", "visible"]);
    const extra = Object.keys(node.attrs).filter((key) => !shownKeys.has(key));
    const missing = known.filter((key) => !shownKeys.has(key) && node.attrs[key] == null);
    const addKey = h("input", { type: "text", list: "attribute-names", placeholder: "attribute", spellcheck: false });
    const addAttribute = () => {
      const key = addKey.value.trim();
      if (!/^[A-Za-z_][\w.-]*$/.test(key) || node.attrs[key] != null) return;
      this.onChange((target) => {
        target.attrs[key] = "";
      }, null, { focus: key });
    };
    addKey.addEventListener("keydown", (event) => event.key === "Enter" && addAttribute());
    this.el.append(
      head,
      h("section", { class: "group" }, h("div", { class: "grid" }, main)),
      h("section", { class: "group" },
        h("h3", { text: "Attributes" }),
        h("div", { class: "grid" }, extra.map((key) => h("div", { class: "removable" }, this.field(key, { wide: true }), h("button", { type: "button", class: "icon", text: "x", title: "Remove", onclick: () => this.onChange((target) => {
          delete target.attrs[key];
        }) })))),
        h("div", { class: "add-row" }, addKey, h("button", { type: "button", text: "Add", onclick: addAttribute })),
        h("datalist", { id: "attribute-names" }, missing.map((key) => h("option", { value: key }))),
      ),
      this.variables(node),
    );
  }

  focus(what, { select = false } = {}) {
    const target = what.startsWith("var:") ? this.el.querySelector(`[data-var="${what.slice(4)}"]`) : this.el.querySelector(`[data-key="${what}"]`);
    target?.focus();
    if (select) target?.select?.();
  }

  typeSelect(node) {
    const types = TYPES.includes(node.tag) ? TYPES : [node.tag, ...TYPES];
    const select = h("select", { class: "type", onchange: () => this.onChange((target) => {
      target.tag = select.value;
    }) }, types.map((type) => h("option", { value: type, text: type })));
    select.value = node.tag;
    return select;
  }

  variables(node) {
    const list = node.vars ?? [];
    const rows = list.map((v, index) => {
      if (v.raw) return h("div", { class: "var-row raw", text: `<${v.raw.tag}>` });
      const edit = (field, value, coalesce = true) => this.onChange((target) => {
        target.vars[index][field] = value;
      }, coalesce ? `${node.id}:var:${index}:${field}` : null);
      const key = h("input", { type: "text", value: v.key, title: v.key, spellcheck: false, dataset: { var: String(index) }, placeholder: "key", oninput: () => edit("key", key.value) });
      const value = h("input", { type: "text", value: v.value, spellcheck: false, placeholder: "value", oninput: () => edit("value", value.value) });
      const types = VAR_TYPES.includes(v.type) ? VAR_TYPES : [v.type ?? "", ...VAR_TYPES];
      const type = h("select", { onchange: () => edit("type", type.value || null, false) }, types.map((t) => h("option", { value: t, text: t })));
      type.value = v.type ?? "";
      const remove = h("button", { type: "button", class: "icon", text: "x", title: "Remove", onclick: () => this.onChange((target) => {
        target.vars.splice(index, 1);
        if (!target.vars.length) target.vars = null;
      }) });
      return h("div", { class: "var-row" }, key, value, type, remove);
    });
    const add = h("button", { type: "button", text: "Add", onclick: () => this.onChange((target) => {
      target.vars ??= [];
      target.vars.push({ key: "", value: "", type: "String" });
    }, null, { focus: `var:${list.length}` }) });
    return h("section", { class: "group" }, h("h3", { text: "Variables" }), h("div", { class: "vars" }, rows), h("div", { class: "add-row" }, add));
  }
}
