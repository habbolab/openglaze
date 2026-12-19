import "./dom.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { find, parse } from "../src/model.js";
import { validate } from "../src/validate.js";

const LAYOUT = parse(`<layout name="v"><window>
  <frame name="a" width="100" height="100">
    <children>
      <text name="dup" threshold="1" foo="2"/>
      <text name="dup" style="77"/>
      <text name="far"><variables><var key="bold" value="true"/><var key="nope" value="1"/></variables></text>
    </children>
  </frame>
  <frame name="b"><children><text name="dup"/></children></frame>
</window></layout>`);
const named = (name) => {
  const list = [];
  const visit = (node) => (node.attrs.name === name && list.push(node), (node.kids ?? []).forEach(visit));
  visit(LAYOUT);
  return list;
};
const rects = new Map([[named("far")[0].id, { x: 500, y: 500, width: 10, height: 10 }], [named("dup")[0].id, { x: 10, y: 10, width: 10, height: 10 }]]);
const origins = new Map([[named("a")[0].id, { x: 0, y: 0, width: 100, height: 100 }]]);
const skin = (node) => (node.tag === "text" ? { styles: [{ style: 3 }], themeOf: (style) => (style === 77 ? "None" : "Volter"), props: [{ key: "bold" }] } : null);
const problems = validate(LAYOUT, { rect: (id) => rects.get(id), origin: (id) => origins.get(id), skin });
const of = (name, index = 0) => problems.get(named(name)[index].id) ?? [];

test("duplicate names are reported within one window only", () => {
  assert.ok(of("dup", 0).includes("duplicate name dup"));
  assert.ok(of("dup", 1).includes("duplicate name dup"));
  assert.deepEqual(of("dup", 2), []);
});

test("unknown attributes and the threshold spelling", () => {
  assert.ok(of("dup").includes("threshold: use treshold"));
  assert.ok(of("dup").includes("foo is ignored"));
});

test("styles with no skin and variables the type does not read", () => {
  assert.ok(of("dup", 1).includes("no style 77 for text"));
  assert.deepEqual(of("far").filter((text) => text.includes("not read")), ["nope is not read by text"]);
});

test("a child wholly outside its parent", () => {
  assert.ok(of("far").includes("outside its parent"));
  assert.ok(!of("dup").includes("outside its parent"));
  assert.equal(find(LAYOUT, LAYOUT.id).node, LAYOUT);
  assert.equal(problems.has(LAYOUT.id), false);
});
