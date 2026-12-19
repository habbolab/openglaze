import { find, walk } from "./model.js";
import { disclose } from "./dom.js";

export const SOURCE_THEMES = new Set(["Volter", "Ubuntu", "Misc", "Illumina Light", "Illumina Dark"]);

// Picks the style each node gets in the target theme; nodes whose current style is in no known theme are skipped.
export const themeChanges = (nodes, theme, skinOf) => {
  const styles = [];
  let skipped = 0;
  for (const node of nodes) {
    if (node.tag === "layout") continue;
    const skin = skinOf(node);
    if (!skin?.styles.length) continue;
    const raw = (node.attrs.style ?? "").trim() || String(skin.live?.style ?? 0);
    const from = /^\d+$/.test(raw) ? Number(raw) : null;
    const known = skin.styles.find((item) => item.style === from);
    if (known?.theme === theme) continue;
    if (!SOURCE_THEMES.has(known?.theme)) {
      skipped++;
      continue;
    }
    const to = skin.convert(theme, from);
    if (to !== from && skin.styles.some((item) => item.style === to && item.theme === theme)) styles.push([node, String(to)]);
  }
  return { styles, skipped };
};

export const createTheme = (ctx, { toggle, bar, target }) => {
  const { app, stage } = ctx;
  disclose(toggle, bar);
  const convert = (theme, whole) => {
    if (!stage.ready) return ctx.say("Starting", true);
    const nodes = new Set();
    for (const id of whole ? [app.layout.id] : app.selection) {
      const found = find(app.layout, id);
      if (found) walk(found.node, (node) => void nodes.add(node));
    }
    const { styles, skipped } = themeChanges(nodes, theme, (node) => stage.themeSkin(node.id, node.tag));
    const note = skipped ? `, ${skipped} skipped` : "";
    if (!styles.length) return ctx.say(`No change${note}`);
    ctx.commit(() => {
      for (const [node, style] of styles) {
        node.attrs.style = style;
        delete node.attrs.color;
      }
    });
    ctx.say(`${theme}: ${styles.length} converted${note}`);
  };
  return {
    convertTheme: () => convert(target.value, bar.querySelector('[name="theme-scope"]:checked').value === "layout"),
  };
};
