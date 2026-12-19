const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unescape = (text) => text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, name) => (name[0] === "#" ? String.fromCodePoint(name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : Number(name.slice(1))) : ENTITIES[name] ?? all));

const text = (data) => ({ nodeType: 3, data, get textContent() {
  return data;
} });
const comment = (data) => ({ nodeType: 8, data });
const element = (tagName, attributes) => ({
  nodeType: 1,
  tagName,
  attributes,
  childNodes: [],
  getAttribute(name) {
    return attributes.find((a) => a.name === name)?.value ?? null;
  },
  get textContent() {
    return this.childNodes.map((child) => child.textContent ?? "").join("");
  },
});

const failed = (message) => {
  const error = element("parsererror", []);
  error.childNodes.push(text(message));
  return { childNodes: [error], documentElement: error, querySelector: (name) => (name === "parsererror" ? error : null) };
};

const TOKEN = /<!--([\s\S]*?)-->|<\?[\s\S]*?\?>|<\/([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)|(<)/y;
const ATTRIBUTE = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

export class DOMParser {
  parseFromString(source) {
    const doc = { childNodes: [] };
    const stack = [doc];
    TOKEN.lastIndex = 0;
    let found;
    while (TOKEN.lastIndex < source.length && (found = TOKEN.exec(source))) {
      const [, note, close, open, attrs, empty, chars, stray] = found;
      const top = stack.at(-1);
      if (stray) return failed(`unexpected < at ${found.index}`);
      if (note != null) top.childNodes.push(comment(note));
      else if (close) {
        if (top.tagName !== close) return failed(`mismatched </${close}>`);
        stack.pop();
      } else if (open) {
        const node = element(open, [...(attrs ?? "").matchAll(ATTRIBUTE)].map((a) => ({ name: a[1], value: unescape(a[2] ?? a[3]) })));
        top.childNodes.push(node);
        if (!empty) stack.push(node);
      } else if (chars != null) {
        if (stack.length === 1 && chars.trim()) return failed("text outside the root");
        if (stack.length > 1) top.childNodes.push(text(unescape(chars)));
      }
    }
    if (stack.length !== 1) return failed(`unclosed <${stack.at(-1).tagName}>`);
    const root = doc.childNodes.find((node) => node.nodeType === 1);
    if (!root) return failed("no root element");
    return { ...doc, documentElement: root, querySelector: () => null };
  }
}

globalThis.DOMParser ??= DOMParser;
