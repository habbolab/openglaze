let counter = 0;
const nextId = () => `n${++counter}`;

const elementsOf = (element) => [...element.children];

const rawOf = (element) => ({
  tag: element.tagName,
  attrs: Object.fromEntries([...element.attributes].map((a) => [a.name, a.value])),
  items: elementsOf(element).map(rawOf),
  text: element.children.length ? "" : element.textContent.trim(),
});

const varOf = (element) =>
  element.tagName === "var" && !element.children.length
    ? { key: element.getAttribute("key") ?? "", value: element.getAttribute("value") ?? "", type: element.getAttribute("type") }
    : { raw: rawOf(element) };

export const kidsTag = (node) => (node.tag === "layout" ? "window" : "children");

const nodeOf = (element) => {
  const node = { id: nextId(), tag: element.tagName, attrs: {}, vars: null, kids: null, parts: [] };
  for (const a of element.attributes) node.attrs[a.name] = a.value;
  const holder = kidsTag(node);
  for (const child of elementsOf(element)) {
    if (child.tagName === holder) {
      node.kids ??= [];
      node.kids.push(...elementsOf(child).map(nodeOf));
      if (!node.parts.some((p) => p.kind === "kids")) node.parts.push({ kind: "kids" });
    } else if (child.tagName === "variables") {
      node.vars ??= [];
      node.vars.push(...elementsOf(child).map(varOf));
      if (!node.parts.some((p) => p.kind === "vars")) node.parts.push({ kind: "vars" });
    } else node.parts.push({ kind: "raw", raw: rawOf(child) });
  }
  return node;
};

export const make = (tag, attrs = {}, { vars = null, kids = null } = {}) => ({ id: nextId(), tag, attrs: { ...attrs }, vars, kids, parts: [] });

const wrap = (roots, attrs = {}) => {
  const first = roots[0];
  const layout = make("layout", {
    name: attrs.name ?? first?.attrs.name ?? "layout",
    width: attrs.width ?? first?.attrs.width ?? "0",
    height: attrs.height ?? first?.attrs.height ?? "0",
    version: "0.1",
  });
  layout.kids = roots;
  layout.parts.push({ kind: "kids" });
  return layout;
};

export const parse = (text) => {
  const source = String(text ?? "").replace(/^﻿/, "").trim();
  if (!source) throw new Error("empty document");
  const dom = new DOMParser().parseFromString(source, "text/xml");
  const error = dom.querySelector("parsererror");
  if (error) throw new Error(error.textContent.replace(/\s+/g, " ").replace(/^This page contains the following errors:\s*/, "").replace(/Below is a rendering.*$/, "").trim());
  const top = dom.documentElement;
  if (top.tagName === "layout") {
    const layout = nodeOf(top);
    layout.kids ??= [];
    return layout;
  }
  if (top.tagName === "window") return wrap(elementsOf(top).map(nodeOf));
  return wrap([nodeOf(top)]);
};

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "\n": "&#10;", "\r": "&#13;", "\t": "&#9;" };
export const escapeAttribute = (value) => String(value).replace(/[&<>"\n\r\t]/g, (c) => ESCAPES[c]);
const escapeText = (value) => String(value).replace(/[&<>]/g, (c) => ESCAPES[c]);

const attributes = (attrs) => Object.entries(attrs).map(([k, v]) => ` ${k}="${escapeAttribute(v)}"`).join("");
const pad = (depth) => "  ".repeat(depth);

const rawXml = (raw, depth) => {
  const open = `${pad(depth)}<${raw.tag}${attributes(raw.attrs)}`;
  if (raw.items.length) return `${open}>\n${raw.items.map((item) => rawXml(item, depth + 1)).join("")}${pad(depth)}</${raw.tag}>\n`;
  if (raw.text) return `${open}>${escapeText(raw.text)}</${raw.tag}>\n`;
  return `${open}/>\n`;
};

const varXml = (v, depth) => (v.raw ? rawXml(v.raw, depth) : `${pad(depth)}<var key="${escapeAttribute(v.key)}" value="${escapeAttribute(v.value)}"${v.type == null ? "" : ` type="${escapeAttribute(v.type)}"`}/>\n`);

export const MARK = "glaze_";

const nodeXml = (node, depth, mark) => {
  const attrs = { ...node.attrs };
  if (mark && node.tag !== "layout") attrs.tags = [attrs.tags, `${MARK}${node.id}`].filter(Boolean).join(",");
  const open = `${pad(depth)}<${node.tag}${attributes(attrs)}`;
  const parts = [...node.parts];
  if (node.kids?.length && !parts.some((p) => p.kind === "kids")) parts.push({ kind: "kids" });
  if (node.vars?.length && !parts.some((p) => p.kind === "vars")) parts.push({ kind: "vars" });
  const body = parts.map((part) => {
    if (part.kind === "raw") return rawXml(part.raw, depth + 1);
    if (part.kind === "kids") {
      const holder = kidsTag(node);
      if (!node.kids?.length) return node.tag === "layout" ? `${pad(depth + 1)}<${holder}/>\n` : "";
      return `${pad(depth + 1)}<${holder}>\n${node.kids.map((kid) => nodeXml(kid, depth + 2, mark)).join("")}${pad(depth + 1)}</${holder}>\n`;
    }
    if (!node.vars?.length) return "";
    return `${pad(depth + 1)}<variables>\n${node.vars.map((v) => varXml(v, depth + 2)).join("")}${pad(depth + 1)}</variables>\n`;
  }).join("");
  return body ? `${open}>\n${body}${pad(depth)}</${node.tag}>\n` : `${open}/>\n`;
};

export const serialize = (layout, { mark = false, only = null } = {}) => {
  const doc = only ? { ...layout, kids: [only], parts: layout.parts.some((p) => p.kind === "kids") ? layout.parts : [...layout.parts, { kind: "kids" }] } : layout;
  return `<?xml version="1.0" encoding="UTF-8"?>\n${nodeXml(doc, 0, mark)}`;
};

export const walk = (node, visit, parent = null, depth = 0) => {
  if (visit(node, parent, depth) === false) return;
  for (const kid of node.kids ?? []) walk(kid, visit, node, depth + 1);
};

export const find = (root, id) => {
  let found = null;
  walk(root, (node, parent) => {
    if (node.id === id) found = { node, parent };
    return !found;
  });
  return found;
};

export const pathOf = (root, id) => {
  if (root.id === id) return [];
  for (const [index, kid] of (root.kids ?? []).entries()) {
    const rest = pathOf(kid, id);
    if (rest) return [index, ...rest];
  }
  return null;
};

export const atPath = (root, path) => path.reduce((node, index) => node?.kids?.[index] ?? null, root);

export const clone = (node) => structuredClone(node);

export const fresh = (node) => {
  const copy = clone(node);
  walk(copy, (n) => {
    n.id = nextId();
  });
  return copy;
};

export const decode = (value) => {
  try {
    return unescape(String(value ?? ""));
  } catch {
    return String(value ?? "");
  }
};
export const encode = (value) => String(value).replace(/%/g, "%25");
