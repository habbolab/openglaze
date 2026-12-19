let counter = 0;
const nextId = () => `n${++counter}`;

const ELEMENT = 1;
const TEXT = 3;
const COMMENT = 8;
const VAR_KEYS = new Set(["key", "value", "type"]);

const nodesOf = (element) => [...element.childNodes].filter((child) => child.nodeType === ELEMENT || child.nodeType === COMMENT);
const commentsOf = (list) => list.filter((child) => child.nodeType === COMMENT).map((child) => child.data);

const rawOf = (element) => {
  if (element.nodeType === COMMENT) return { comment: element.data };
  const items = nodesOf(element).map(rawOf);
  return {
    tag: element.tagName,
    attrs: Object.fromEntries([...element.attributes].map((a) => [a.name, a.value])),
    items,
    text: items.length ? "" : element.textContent.trim(),
  };
};

const varOf = (element) =>
  element.nodeType === ELEMENT && element.tagName === "var" && [...element.childNodes].every((child) => child.nodeType === TEXT && !child.data.trim()) && [...element.attributes].every((a) => VAR_KEYS.has(a.name))
    ? { key: element.getAttribute("key") ?? "", value: element.getAttribute("value") ?? "", type: element.getAttribute("type") }
    : { raw: rawOf(element) };

export const kidsTag = (node) => (node.tag === "layout" ? "window" : "children");

const kidsOf = (holder) => {
  const kids = [];
  let notes = [];
  for (const child of holder.childNodes) {
    if (child.nodeType === COMMENT) notes.push(child.data);
    if (child.nodeType !== ELEMENT) continue;
    const node = nodeOf(child);
    if (notes.length) node.notes = notes;
    notes = [];
    kids.push(node);
  }
  return { kids, tail: notes };
};

const partOf = (node, kind) => {
  let part = node.parts.find((p) => p.kind === kind);
  if (!part) node.parts.push((part = { kind }));
  return part;
};

const nodeOf = (element) => {
  const node = { id: nextId(), tag: element.tagName, attrs: {}, vars: null, kids: null, parts: [] };
  for (const a of element.attributes) node.attrs[a.name] = a.value;
  const holder = kidsTag(node);
  for (const child of element.childNodes) {
    if (child.nodeType !== ELEMENT && child.nodeType !== COMMENT) continue;
    if (child.nodeType === COMMENT) node.parts.push({ kind: "comment", text: child.data });
    else if (child.tagName === holder) {
      const { kids, tail } = kidsOf(child);
      node.kids ??= [];
      node.kids.push(...kids);
      const part = partOf(node, "kids");
      if (tail.length) part.tail = [...(part.tail ?? []), ...tail];
    } else if (child.tagName === "variables") {
      node.vars ??= [];
      node.vars.push(...nodesOf(child).map(varOf));
      partOf(node, "vars");
    } else node.parts.push({ kind: "raw", raw: rawOf(child) });
  }
  return node;
};

export const make = (tag, attrs = {}, { vars = null, kids = null } = {}) => ({ id: nextId(), tag, attrs: { ...attrs }, vars, kids, parts: [] });

const wrap = (roots, tail = [], attrs = {}) => {
  const first = roots[0];
  const layout = make("layout", {
    name: attrs.name ?? first?.attrs.name ?? "layout",
    width: attrs.width ?? first?.attrs.width ?? "0",
    height: attrs.height ?? first?.attrs.height ?? "0",
    version: "0.1",
  });
  layout.kids = roots;
  layout.parts.push(tail.length ? { kind: "kids", tail } : { kind: "kids" });
  return layout;
};

export const parse = (text) => {
  const source = String(text ?? "").replace(/^\uFEFF/, "").trim();
  if (!source) throw new Error("empty document");
  const dom = new DOMParser().parseFromString(source, "text/xml");
  const error = dom.querySelector("parsererror");
  if (error) throw new Error(error.textContent.replace(/\s+/g, " ").replace(/^This page contains the following errors:\s*/, "").replace(/Below is a rendering.*$/, "").trim());
  const top = dom.documentElement;
  const outside = [...dom.childNodes];
  const before = commentsOf(outside.slice(0, outside.indexOf(top)));
  const after = commentsOf(outside.slice(outside.indexOf(top) + 1));
  let layout;
  if (top.tagName === "layout") {
    layout = nodeOf(top);
    layout.kids ??= [];
  } else if (top.tagName === "window") {
    const { kids, tail } = kidsOf(top);
    layout = wrap(kids, tail);
  } else layout = wrap([nodeOf(top)]);
  if (before.length) layout.notes = before;
  if (after.length) layout.trail = after;
  return layout;
};

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "\n": "&#10;", "\r": "&#13;", "\t": "&#9;" };
export const escapeAttribute = (value) => String(value).replace(/[&<>"\n\r\t]/g, (c) => ESCAPES[c]);
const escapeText = (value) => String(value).replace(/[&<>]/g, (c) => ESCAPES[c]);

const attributes = (attrs) => Object.entries(attrs).map(([k, v]) => ` ${k}="${escapeAttribute(v)}"`).join("");
const pad = (depth) => "  ".repeat(depth);

const commentXml = (text, depth) => `${pad(depth)}<!--${text}-->\n`;
const notesXml = (notes, depth) => (notes ?? []).map((text) => commentXml(text, depth)).join("");

const rawXml = (raw, depth) => {
  if (raw.comment != null) return commentXml(raw.comment, depth);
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
    if (part.kind === "comment") return commentXml(part.text, depth + 1);
    if (part.kind === "kids") {
      const holder = kidsTag(node);
      const inner = `${(node.kids ?? []).map((kid) => nodeXml(kid, depth + 2, mark)).join("")}${notesXml(part.tail, depth + 2)}`;
      if (!inner) return node.tag === "layout" ? `${pad(depth + 1)}<${holder}/>\n` : "";
      return `${pad(depth + 1)}<${holder}>\n${inner}${pad(depth + 1)}</${holder}>\n`;
    }
    if (!node.vars?.length) return "";
    return `${pad(depth + 1)}<variables>\n${node.vars.map((v) => varXml(v, depth + 2)).join("")}${pad(depth + 1)}</variables>\n`;
  }).join("");
  return `${notesXml(node.notes, depth)}${body ? `${open}>\n${body}${pad(depth)}</${node.tag}>\n` : `${open}/>\n`}`;
};

export const serialize = (layout, { mark = false, only = null } = {}) => {
  const doc = only ? { ...layout, kids: [only] } : layout;
  return `<?xml version="1.0" encoding="UTF-8"?>\n${nodeXml(doc, 0, mark)}${notesXml(layout.trail, 0)}`;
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

export const visibleOf = (node) => node?.attrs.visible == null || node.attrs.visible === "true";

export const decode = (value) => unescape(String(value ?? ""));
export const encode = (value) => String(value).replace(/%/g, "%25");
