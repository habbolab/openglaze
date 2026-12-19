import { h } from "./dom.js";
import { decode, encode } from "./model.js";
import { ATTRIBUTES, CAPTIONED, DYNAMIC_STYLES, KINDS, PARAM_FLAGS, PARAM_GROUPS, PARAM_KNOWN, STATES, TYPES, VAR_TYPES } from "./schema.js";

const ENCODED = new Set(["caption", "name", "tags"]);
const LAYOUT = { name: "string", width: "int", height: "int", version: "string" };
const PATTERNS = { int: /^-?\d+$/, uint: /^(\d+|0x[\da-f]+)$/i, number: /^-?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i };
const STEPS = { int: 1, uint: 1, number: 0.1 };
const THEMES = ["Volter", "Ubuntu", "Misc", "Illumina Light", "Illumina Dark", "Icon", "Legacy border", "None"];
const MAX = Number.MAX_SAFE_INTEGER;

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
const valid = (kind, text) => !text || text.startsWith("$") || !PATTERNS[kind] || PATTERNS[kind].test(text);
const paramsOf = (raw) => {
  const text = String(raw ?? "").trim();
  if (!text) return 0;
  return PATTERNS.uint.test(text) && Number(text) <= 0xffffffff ? Number(text) : null;
};
const hints = (live) => {
  if (!live) return {};
  const { limits } = live;
  return {
    style: String(live.style),
    color: `0x${(live.color >>> 0).toString(16).padStart(8, "0")}`,
    blend: String(Math.round(live.blend * 1000) / 1000),
    treshold: String(live.treshold),
    background: String(live.background),
    clipping: String(live.clipping),
    visible: "true",
    width_min: limits.minWidth > -MAX ? String(limits.minWidth) : null,
    height_min: limits.minHeight > -MAX ? String(limits.minHeight) : null,
    width_max: limits.maxWidth < MAX ? String(limits.maxWidth) : null,
    height_max: limits.maxHeight < MAX ? String(limits.maxHeight) : null,
  };
};

export class Inspector {
  constructor(el, { onChange, skin = () => null, states = () => 0, onState = () => {} }) {
    this.onChange = onChange;
    this.skin = skin;
    this.states = states;
    this.onState = onState;
    this.closed = new Set();
    this.el = h("div", { class: "inspector" });
    el.append(this.el);
  }

  set(node, key, value, coalesce = true) {
    this.onChange((target) => {
      if (value === "" || value == null) delete target.attrs[key];
      else target.attrs[key] = ENCODED.has(key) ? encode(value) : String(value);
    }, coalesce ? `${this.node.id}:${key}` : null);
  }

  kind(key) {
    return (this.node.tag === "layout" ? LAYOUT[key] : KINDS[key]) ?? "string";
  }

  field(key, { label = key, wide = false, onInput = null } = {}) {
    const node = this.node;
    const raw = node.attrs[key];
    const shown = raw == null ? "" : ENCODED.has(key) ? decode(raw) : raw;
    const kind = this.kind(key);
    const hint = this.hints[key] ?? null;
    const wrap = (...controls) => h("label", { class: `field${wide ? " wide" : ""}` }, h("span", { text: label }), ...controls);
    let control;
    if (kind === "boolean" || kind === "dynamic") {
      const values = kind === "boolean" ? ["true", "false"] : DYNAMIC_STYLES;
      const options = shown && !values.includes(shown) ? [shown, ...values] : values;
      control = h("select", { onchange: () => this.set(node, key, control.value, false) },
        h("option", { value: "", text: hint != null ? `(${hint})` : "" }), options.map((value) => h("option", { value, text: value })));
      control.value = shown;
    } else if (kind === "color") {
      const swatch = h("input", { type: "color", class: `swatch${shown.trim() ? "" : " is-empty"}`, "aria-label": `${label} picker`, value: hexOf(raw ?? hint), oninput: () => {
        control.value = withRgb(control.value || hint, swatch.value);
        swatch.classList.remove("is-empty");
        this.set(node, key, control.value);
      } });
      control = h("input", { type: "text", value: shown, placeholder: hint, spellcheck: false, oninput: () => {
        swatch.value = hexOf(control.value || hint);
        swatch.classList.toggle("is-empty", !control.value.trim());
        this.set(node, key, control.value);
      } });
      control.dataset.key = key;
      return wrap(h("span", { class: "with-swatch" }, swatch, control));
    } else if (STEPS[kind]) {
      const check = () => control.classList.toggle("is-bad", !valid(kind, control.value.trim()));
      const input = () => {
        check();
        this.set(node, key, control.value.trim());
        onInput?.(control.value.trim());
      };
      control = h("input", { type: "text", inputmode: kind === "number" ? "decimal" : "numeric", class: "number", value: shown, placeholder: hint, spellcheck: false, oninput: input, onkeydown: (event) => {
        const step = { ArrowUp: 1, ArrowDown: -1 }[event.key];
        const text = control.value.trim() || hint || "0";
        if (!step || text.startsWith("$") || !PATTERNS[kind].test(text) || /^0x/i.test(text)) return;
        event.preventDefault();
        const next = Number(text) + step * STEPS[kind] * (event.shiftKey ? 10 : 1);
        if (kind === "uint" && next < 0) return;
        control.value = String(Math.round(next * 1000) / 1000);
        input();
      } });
      check();
    } else {
      control = h("input", { type: "text", value: shown, placeholder: hint, spellcheck: false, oninput: () => this.set(node, key, control.value) });
    }
    control.dataset.key = key;
    return wrap(control);
  }

  group(title, ...children) {
    const box = h("details", { class: "group", open: !this.closed.has(title), ontoggle: () => (box.open ? this.closed.delete(title) : this.closed.add(title)) },
      h("summary", { text: title }), ...children);
    return box;
  }

  render(node) {
    this.node = node;
    this.el.replaceChildren();
    if (!node) return;
    this.hints = {};
    if (node.tag === "layout") return this.el.append(
      h("div", { class: "inspector-head" }, h("strong", { text: "layout" })),
      h("section", { class: "group" }, h("div", { class: "grid" }, this.field("name", { wide: true }), this.field("width"), this.field("height"), this.field("version"))),
      this.attributes(node, Object.keys(LAYOUT)),
    );
    const skin = this.skin(node);
    this.hints = hints(skin?.live);
    this.props = skin?.props ?? [];
    this.el.append(
      h("div", { class: "inspector-head" }, this.typeSelect(node)),
      this.group("Common properties", h("div", { class: "grid" },
        this.field("name", { wide: true }),
        CAPTIONED.has(node.tag) || node.attrs.caption != null ? this.field("caption", { wide: true }) : null,
        this.field("x"), this.field("y"), this.field("width"), this.field("height"),
        this.field("width_min"), this.field("width_max"), this.field("height_min"), this.field("height_max"),
        this.styleFields(node, skin),
        this.field("dynamic_style", { wide: true }),
        this.field("color", { wide: true }),
        this.field("blend"), this.field("treshold"),
        this.field("background"), this.field("clipping"),
        this.field("visible"), this.field("id"),
        this.field("tags", { wide: true }),
      )),
      this.flags(node),
      this.preview(node),
      this.attributes(node, ATTRIBUTES),
      this.variables(node),
    );
  }

  styleFields(node, skin) {
    if (!skin?.styles.length) return this.field("style", { wide: true });
    const raw = node.attrs.style ?? "";
    const current = raw.trim() || this.hints.style || "0";
    const known = skin.styles.find((item) => String(item.style) === current);
    const themes = THEMES.filter((theme) => skin.styles.some((item) => item.theme === theme));
    const theme = h("select", { "aria-label": "Theme", onchange: () => this.set(node, "style", String(skin.convert(theme.value, Number(current))), false) },
      known ? null : h("option", { value: "", text: "" }), themes.map((name) => h("option", { value: name, text: name })));
    theme.value = known?.theme ?? "";
    theme.disabled = !/^\d+$/.test(current);
    const style = h("select", { onchange: () => this.set(node, "style", style.value, false) },
      h("option", { value: "", text: this.hints.style != null ? `(${this.hints.style})` : "" }),
      raw && !skin.styles.some((item) => String(item.style) === raw) ? h("option", { value: raw, text: raw }) : null,
      themes.map((name) => h("optgroup", { label: name }, skin.styles.filter((item) => item.theme === name).map((item) => h("option", { value: String(item.style), text: item.intent === String(item.style) ? item.intent : `${item.style} ${item.intent}` })))));
    style.value = raw;
    style.dataset.key = "style";
    return [
      h("label", { class: "field wide" }, h("span", { text: "theme" }), theme),
      h("label", { class: "field wide" }, h("span", { text: "style" }), style),
    ];
  }

  flags(node) {
    const groups = PARAM_GROUPS.map((group) => {
      const select = h("select", { onchange: () => write((read() & ~group.mask) | Number(select.value)) });
      return { group, select };
    });
    const checks = PARAM_FLAGS.map((flag) => {
      const box = h("input", { type: "checkbox", onchange: () => write(box.checked ? read() | flag.value : read() & ~flag.bit) });
      return { flag, box, row: h("label", { class: "flag", title: `${flag.name} ${flag.value}` }, box, h("span", { text: flag.name.replaceAll("_", " ") })) };
    });
    const other = h("span", { class: "flag-other" });
    const read = () => paramsOf(node.attrs.params) ?? 0;
    const write = (value) => this.set(node, "params", String(value >>> 0), false);
    const paint = (raw) => {
      const value = paramsOf(raw);
      const bits = value ?? 0;
      for (const { group, select } of groups) {
        const part = (bits & group.mask) >>> 0;
        const options = group.options.some(([v]) => v === part) ? group.options : [...group.options, [part, String(part)]];
        select.replaceChildren(...options.map(([v, text]) => h("option", { value: String(v), text })));
        select.value = String(part);
        select.disabled = value == null;
      }
      for (const { flag, box } of checks) {
        box.checked = (bits & flag.bit) !== 0;
        box.disabled = value == null;
      }
      const rest = (bits & ~PARAM_KNOWN) >>> 0;
      other.textContent = rest ? `+${rest}` : "";
      other.title = rest ? `0x${rest.toString(16)}` : "";
    };
    paint(node.attrs.params);
    return this.group("Flags",
      h("div", { class: "grid" },
        h("div", { class: "field wide params" }, this.field("params", { onInput: paint }), other),
        groups.map(({ group, select }) => h("label", { class: "field" }, h("span", { text: group.label }), select))),
      h("div", { class: "flags" }, checks.map((item) => item.row)));
  }

  preview(node) {
    const mask = this.states(node);
    return this.group("State", h("div", { class: "flags" }, STATES.map(([name, bit]) => h("label", { class: "flag" },
      h("input", { type: "checkbox", checked: (mask & bit) !== 0, onchange: (event) => this.onState(node, bit, event.target.checked) }), h("span", { text: name })))));
  }

  attributes(node, known) {
    const extra = Object.keys(node.attrs).filter((key) => !known.includes(key));
    const addKey = h("input", { type: "text", placeholder: "attribute", "aria-label": "Attribute", spellcheck: false });
    const addAttribute = () => {
      const key = addKey.value.trim();
      if (!/^[A-Za-z_][\w.-]*$/.test(key) || node.attrs[key] != null) return;
      this.onChange((target) => {
        target.attrs[key] = "";
      }, null, { focus: key });
    };
    addKey.addEventListener("keydown", (event) => event.key === "Enter" && addAttribute());
    return this.group("Attributes",
      h("div", { class: "grid" }, extra.map((key) => h("div", { class: "removable" }, this.field(key, { wide: true }), h("button", { type: "button", class: "icon", text: "x", title: "Remove", "aria-label": `Remove ${key}`, onclick: () => this.onChange((target) => {
        delete target.attrs[key];
      }) })))),
      h("div", { class: "add-row" }, addKey, h("button", { type: "button", text: "Add", onclick: addAttribute })));
  }

  focus(what, { select = false } = {}) {
    const target = what.startsWith("var:") ? this.el.querySelector(`[data-var="${what.slice(4)}"]`) : this.el.querySelector(`[data-key="${what}"]`);
    target?.closest("details")?.setAttribute("open", "");
    target?.focus();
    if (select) target?.select?.();
  }

  typeSelect(node) {
    const types = TYPES.includes(node.tag) ? TYPES : [node.tag, ...TYPES];
    const select = h("select", { class: "type", "aria-label": "Type", onchange: () => this.onChange((target) => {
      target.tag = select.value;
    }) }, types.map((type) => h("option", { value: type, text: type })));
    select.value = node.tag;
    return select;
  }

  variables(node) {
    const list = node.vars ?? [];
    const known = new Map(this.props.map((prop) => [prop.key, prop]));
    const used = new Set(list.map((v) => v.key));
    const unused = this.props.filter((prop) => !used.has(prop.key));
    const keys = h("datalist", { id: "var-keys" }, unused.map((prop) => h("option", { value: prop.key })));
    const lists = [];
    const rows = list.map((v, index) => {
      if (v.raw) return h("div", { class: "var-row raw", text: v.raw.comment != null ? "<!---->" : `<${v.raw.tag}>` });
      const prop = known.get(v.key);
      const edit = (field, value, coalesce = true) => this.onChange((target) => {
        target.vars[index][field] = value;
        const found = field === "key" && known.get(value);
        if (found && VAR_TYPES.includes(found.type)) target.vars[index].type = found.type;
      }, coalesce ? `${node.id}:var:${index}:${field}` : null);
      const key = h("input", { type: "text", value: v.key, title: v.key, spellcheck: false, list: "var-keys", class: prop || !this.props.length ? null : "is-unknown", dataset: { var: String(index) }, placeholder: "key", "aria-label": `Key ${index + 1}`, oninput: () => {
        edit("key", key.value);
        const found = known.get(key.value);
        if (found && VAR_TYPES.includes(found.type)) type.value = found.type;
        key.classList.toggle("is-unknown", Boolean(this.props.length && !found));
      } });
      const range = prop?.range ?? (prop?.type === "Boolean" || v.type === "Boolean" ? ["true", "false"] : null);
      if (range) lists.push(h("datalist", { id: `var-range-${index}` }, range.map((item) => h("option", { value: item }))));
      const value = h("input", { type: "text", value: v.value, spellcheck: false, list: range ? `var-range-${index}` : null, placeholder: prop?.value || "value", "aria-label": `Value ${index + 1}`, oninput: () => {
        if (swatch) swatch.value = hexOf(value.value || prop?.value);
        edit("value", value.value);
      } });
      const swatch = v.type === "hex" ? h("input", { type: "color", class: "swatch", "aria-label": `Value ${index + 1} picker`, value: hexOf(v.value || prop?.value), oninput: () => {
        value.value = withRgb(value.value || prop?.value, swatch.value);
        edit("value", value.value);
      } }) : null;
      const types = VAR_TYPES.includes(v.type) ? VAR_TYPES : [v.type ?? "", ...VAR_TYPES];
      const type = h("select", { "aria-label": `Type ${index + 1}`, onchange: () => edit("type", type.value || null, false) }, types.map((t) => h("option", { value: t, text: t })));
      type.value = v.type ?? "";
      const remove = h("button", { type: "button", class: "icon", text: "x", title: "Remove", "aria-label": `Remove ${v.key || index + 1}`, onclick: () => this.onChange((target) => {
        target.vars.splice(index, 1);
        if (!target.vars.length) target.vars = null;
      }) });
      return h("div", { class: "var-row" }, key, swatch ? h("span", { class: "with-swatch" }, swatch, value) : value, type, remove);
    });
    const push = (item) => this.onChange((target) => {
      target.vars ??= [];
      target.vars.push(item);
    }, null, { focus: `var:${list.length}` });
    const pick = unused.length ? h("select", { "aria-label": "Variable", onchange: () => {
      const prop = known.get(pick.value);
      if (prop) push({ key: prop.key, value: prop.value, type: prop.type });
    } }, h("option", { value: "", text: "Known" }), unused.map((prop) => h("option", { value: prop.key, text: prop.key }))) : null;
    const add = h("button", { type: "button", text: "Add", onclick: () => push({ key: "", value: "", type: "String" }) });
    return this.group("Variables", keys, lists, h("div", { class: "vars" }, rows), h("div", { class: "add-row" }, pick, add));
  }
}
