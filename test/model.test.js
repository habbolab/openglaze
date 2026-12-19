import "./dom.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { atPath, decode, encode, find, fresh, MARK, make, parse, pathOf, serialize, visibleOf, walk } from "../src/model.js";

const SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<!--before-->
<layout name="sample" width="300" height="200" version="0.1">
  <window>
    <!--about the frame-->
    <frame x="10" y="10" width="300" height="200" name="main" caption="Hi &amp; bye&#10;">
      <children>
        <text x="5" y="5" width="100" height="17" name="label" caption="Text">
          <variables>
            <var key="bold" value="true" type="Boolean"/>
            <var key="odd" value="1" extra="x"/>
          </variables>
        </text>
        <!--tail inside children-->
      </children>
      <unknown a="1">
        <inner>text</inner>
      </unknown>
    </frame>
  </window>
</layout>
<!--after-->
`;

test("a layout survives parse and serialize unchanged", () => {
  const layout = parse(SAMPLE);
  assert.equal(serialize(layout), SAMPLE);
  assert.equal(serialize(parse(serialize(layout))), SAMPLE);
});

test("parse keeps comments, raw parts and odd vars", () => {
  const layout = parse(SAMPLE);
  assert.deepEqual(layout.notes, ["before"]);
  assert.deepEqual(layout.trail, ["after"]);
  const frame = layout.kids[0];
  assert.deepEqual(frame.notes, ["about the frame"]);
  assert.equal(frame.attrs.caption, "Hi & bye\n");
  assert.deepEqual(frame.parts.find((part) => part.kind === "kids").tail, ["tail inside children"]);
  assert.equal(frame.parts.find((part) => part.kind === "raw").raw.tag, "unknown");
  const [bold, odd] = frame.kids[0].vars;
  assert.deepEqual(bold, { key: "bold", value: "true", type: "Boolean" });
  assert.equal(odd.raw.attrs.extra, "x");
});

test("a bare window or element is wrapped in a layout", () => {
  const window = parse(`<window><frame name="a" width="10" height="20"/><frame name="b"/></window>`);
  assert.equal(window.tag, "layout");
  assert.deepEqual(window.kids.map((node) => node.attrs.name), ["a", "b"]);
  assert.equal(window.attrs.width, "10");
  const single = parse(`<frame name="solo"/>`);
  assert.equal(single.kids[0].attrs.name, "solo");
  assert.match(serialize(single), /<window>\n\s+<frame name="solo"\/>/);
});

test("parse rejects empty and broken documents", () => {
  assert.throws(() => parse("  "), /empty document/);
  assert.throws(() => parse("<layout><window></layout>"));
});

test("marks tag every element but the layout", () => {
  const layout = parse(SAMPLE);
  const marked = serialize(layout, { mark: true });
  const frame = layout.kids[0];
  assert.match(marked, new RegExp(`<frame [^>]*tags="${MARK}${frame.id}"`));
  assert.doesNotMatch(marked, /<layout [^>]*tags=/);
  assert.doesNotMatch(serialize(layout), new RegExp(MARK));
});

test("find, pathOf and atPath agree", () => {
  const layout = parse(SAMPLE);
  const text = layout.kids[0].kids[0];
  assert.equal(find(layout, text.id).parent, layout.kids[0]);
  assert.deepEqual(pathOf(layout, text.id), [0, 0]);
  assert.equal(atPath(layout, [0, 0]), text);
  assert.equal(atPath(layout, [3]), null);
  assert.equal(find(layout, "missing"), null);
  const order = [];
  walk(layout, (node, parent, depth) => void order.push([node.tag, depth]));
  assert.deepEqual(order, [["layout", 0], ["frame", 1], ["text", 2]]);
});

test("fresh copies get new ids and keep content", () => {
  const layout = parse(SAMPLE);
  const copy = fresh(layout.kids[0]);
  assert.notEqual(copy.id, layout.kids[0].id);
  assert.notEqual(copy.kids[0].id, layout.kids[0].kids[0].id);
  assert.equal(serialize(layout, { only: copy }), serialize(layout));
});

test("make, visibleOf, encode and decode", () => {
  const node = make("text", { visible: "false" });
  assert.equal(visibleOf(node), false);
  assert.equal(visibleOf(make("text")), true);
  assert.equal(decode(encode("100%")), "100%");
  assert.equal(decode("a%20b"), "a b");
});
