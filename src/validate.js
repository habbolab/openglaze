import { decode, walk } from "./model.js";
import { ATTRIBUTES } from "./schema.js";

const KNOWN = new Set(ATTRIBUTES);
const meets = (rect, area) => rect.x < area.x + area.width && area.x < rect.x + rect.width && rect.y < area.y + area.height && area.y < rect.y + rect.height;

export const validate = (layout, { rect, origin, skin }) => {
  const problems = new Map();
  const say = (node, text) => problems.set(node.id, [...(problems.get(node.id) ?? []), text]);
  for (const root of layout.kids ?? []) {
    const named = new Map();
    walk(root, (node) => {
      const name = node.attrs.name && decode(node.attrs.name);
      if (name) named.set(name, [...(named.get(name) ?? []), node]);
    });
    for (const [name, nodes] of named) if (nodes.length > 1) for (const node of nodes) say(node, `duplicate name ${name}`);
  }
  walk(layout, (node, parent) => {
    if (node === layout) return;
    for (const key of Object.keys(node.attrs)) if (!KNOWN.has(key)) say(node, key === "threshold" ? "threshold: use treshold" : `${key} is ignored`);
    const live = skin(node);
    const style = node.attrs.style?.trim();
    if (live?.styles.length && /^\d+$/.test(style ?? "") && !live.styles.some((item) => String(item.style) === style) && live.themeOf(Number(style)) === "None") say(node, `no style ${style} for ${node.tag}`);
    if (live?.props) {
      const read = new Set(live.props.map((prop) => prop.key));
      for (const v of node.vars ?? []) if (v.key && !v.raw && !read.has(v.key)) say(node, `${v.key} is not read by ${node.tag}`);
    }
    if (parent === layout) return;
    const own = rect(node.id);
    const area = origin(parent.id);
    if (own && area && own.width && own.height && area.width && area.height && !meets(own, area)) say(node, "outside its parent");
  });
  return problems;
};
