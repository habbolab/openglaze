import { decode, walk } from "./model.js";
import { zip } from "./zip.js";

const BUTTONS = new Set(["button", "button_thick", "button_icon", "iconbutton", "tab_button", "link"]);
const INPUTS = new Set(["input", "password"]);
const CHECKS = new Set(["checkbox", "radiobutton"]);
const MENUS = new Set(["dropmenu", "droplist"]);
const AUTO = new Set(["header_button_close"]);

const quote = (value) => JSON.stringify(String(value));
const plain = (caption) => {
  const text = decode(caption).trim();
  return text && !/^\$\{.*\}$/.test(text) ? text : "";
};

export const slug = (value, fallback = "window") => String(value ?? "").trim().toLowerCase().replace(/\.xml$/i, "").replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "") || fallback;
export const fileSlug = (value, fallback = "extension") => String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9_.-]+/g, "-").replace(/^[-._]+|[-._]+$/g, "") || fallback;

export const windowName = (layout, file = "") => slug(decode(layout.attrs.name) || file);
export const layoutPath = (layout, file) => `windows/${windowName(layout, file)}.xml`;

export const titleOf = (layout) => {
  const frame = layout.kids?.find((node) => node.tag === "frame");
  return plain(frame?.attrs.caption) || plain(layout.attrs.name) || "Window";
};

export const controls = (layout) => {
  const found = { buttons: [], inputs: [], checks: [], menus: [] };
  const seen = new Set();
  walk(layout, (node) => {
    const name = decode(node.attrs.name);
    if (!name || seen.has(name) || AUTO.has(name)) return;
    const group = BUTTONS.has(node.tag) ? "buttons" : INPUTS.has(node.tag) ? "inputs" : CHECKS.has(node.tag) ? "checks" : MENUS.has(node.tag) ? "menus" : null;
    if (!group) return;
    seen.add(name);
    found[group].push(name);
  });
  return found;
};

export const snippet = (layout, file) => {
  const path = layoutPath(layout, file);
  const title = titleOf(layout);
  const { buttons, inputs, checks, menus } = controls(layout);
  const lines = [
    "const ext = oc.extension();",
    "",
    'if (typeof ext.ui.layout != "function") throw new Error("ext.ui.layout is missing: this openclient is too old");',
    "",
    `const win = ext.ui.layout(ext.layouts[${quote(path)}], { menu: ${quote(title)}, command: ${quote(`:${windowName(layout, file)}`)} });`,
  ];
  for (const name of buttons) lines.push("", `win.click(${quote(name)}, () => {`, "});");
  for (const name of inputs) lines.push("", `win.on(${quote(name)}, "change", () => {`, `  const text = win.value(${quote(name)});`, "});");
  for (const name of checks) lines.push("", `win.on(${quote(name)}, "select", () => {`, "});", `win.on(${quote(name)}, "WE_UNSELECTED", () => {`, "});");
  for (const name of menus) lines.push("", `win.on(${quote(name)}, "select", () => {`, "});");
  lines.push("", "win.open();", "");
  return lines.join("\n");
};

export const uses = (script) =>
  [
    [/\bext\.packets\b/, "packets"],
    [/\bext\.(packets|game)\.(send|whisper|say|shout)\s*\(/, "send"],
    [/\bext\.game\b/, "game"],
    [/\bext\.storage\b|\bpersist\s*:\s*(true|["\x27`])/, "storage"],
  ].filter(([test]) => test.test(script)).map(([, name]) => name);

export const manifest = ({ name, version, script, path, id }) => ({
  ...(id ? { id } : {}),
  name,
  version,
  uses: uses(script),
  files: [`${fileSlug(name)}.js`],
  layouts: [path],
});

export const bundle = ({ name, version, script, path, xml, id }) => {
  const meta = manifest({ name, version, script, path, id });
  const folder = fileSlug(name);
  return {
    name: `${folder}.zip`,
    bytes: zip([
      { name: `${folder}/extension.json`, data: `${JSON.stringify(meta, null, 1)}\n` },
      { name: `${folder}/${meta.files[0]}`, data: script },
      { name: `${folder}/${path}`, data: xml },
    ]),
  };
};
