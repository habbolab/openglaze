import assert from "node:assert/strict";
import { test } from "node:test";
import { themeChanges } from "../src/theme.js";

const skin = {
  styles: [{ style: 3, theme: "Volter" }, { style: 30, theme: "Ubuntu" }, { style: 9, theme: "Icon" }],
  convert: (theme, from) => (theme === "Ubuntu" && from === 3 ? 30 : from),
};
const node = (style) => ({ tag: "button", attrs: style == null ? {} : { style: String(style) } });

test("themeChanges converts known styles and skips the rest", () => {
  const nodes = [{ tag: "layout", attrs: {} }, node(3), node(30), node(9), node(null)];
  const { styles, skipped } = themeChanges(nodes, "Ubuntu", () => ({ ...skin, live: { style: 3 } }));
  assert.deepEqual(styles, [[nodes[1], "30"], [nodes[4], "30"]]);
  assert.equal(skipped, 1);
  assert.deepEqual(themeChanges([node(3)], "Ubuntu", () => null), { styles: [], skipped: 0 });
});
