import "./dom.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { lineOf, nodeAtLine } from "../src/lines.js";
import { parse, serialize } from "../src/model.js";

const layout = parse(`<layout name="l"><window><frame name="f"><children><text name="t"><variables><var key="a" value="1"/></variables></text></children></frame></window></layout>`);
const marked = serialize(layout, { mark: true });
const lines = marked.split("\n");
const frame = layout.kids[0];
const text = frame.kids[0];
const at = (pattern) => lines.findIndex((line) => pattern.test(line));

test("lineOf finds the opening line of a node", () => {
  assert.equal(lineOf(marked, frame.id), at(/<frame /));
  assert.equal(lineOf(marked, text.id), at(/<text /));
  assert.equal(lineOf(marked, "missing"), -1);
});

test("lineOf skips the unmarked layout", () => {
  assert.equal(lineOf(marked, layout.id), -1);
});

test("nodeAtLine maps unmarked lines to their owner", () => {
  assert.equal(nodeAtLine(marked, at(/<text /), "root"), text.id);
  assert.equal(nodeAtLine(marked, at(/<var /), "root"), text.id);
  assert.equal(nodeAtLine(marked, at(/<\/text>/), "root"), text.id);
  assert.equal(nodeAtLine(marked, at(/<children>/), "root"), frame.id);
  assert.equal(nodeAtLine(marked, at(/<\/frame>/), "root"), frame.id);
  assert.equal(nodeAtLine(marked, at(/<layout /), "root"), "root");
  assert.equal(nodeAtLine(marked, lines.length + 5, "root"), null);
});
