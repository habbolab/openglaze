import { MARK } from "./model.js";

const MARKED = new RegExp(`${MARK}(n\\d+)"`);
const markOf = (line) => MARKED.exec(line ?? "")?.[1];
const indent = (line) => line.search(/\S/);

export const lineOf = (marked, id) => marked.split("\n").findIndex((line) => line.includes(`${MARK}${id}"`));

// Lines of a marked document that carry no mark (closing tags, <children>, <variables>, comments) belong to the nearest
// less indented line above that has one; a closing tag first jumps to its own opening line.
export const nodeAtLine = (marked, index, fallback) => {
  const lines = marked.split("\n");
  if (!lines[index]) return null;
  if (markOf(lines[index])) return markOf(lines[index]);
  let limit = indent(lines[index]);
  if (/^\s*<\//.test(lines[index]))
    for (let at = index - 1; at >= 0; at--) {
      const depth = indent(lines[at]);
      if (depth < 0 || depth > limit) continue;
      if (markOf(lines[at])) return markOf(lines[at]);
      index = at;
      limit = depth;
      break;
    }
  for (let at = index - 1; at >= 0; at--) {
    const depth = indent(lines[at]);
    if (depth < 0 || depth >= limit) continue;
    if (markOf(lines[at])) return markOf(lines[at]);
    limit = depth;
  }
  return fallback;
};
