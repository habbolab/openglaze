import "./dom.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { assetVar, freeName, renamed, takenNames } from "../src/edits.js";
import { parse } from "../src/model.js";

const names = (root) => {
  const out = [];
  const visit = (node) => (node.attrs.name && out.push(node.attrs.name), (node.kids ?? []).forEach(visit));
  visit(root);
  return out;
};

test("takenNames collects every name in the layout", () => {
  const root = parse(`<layout name="l"><window><frame name="f"><children><text name="t"/><text/></children></frame></window></layout>`);
  assert.deepEqual([...takenNames(root)].sort(), ["f", "l", "t"]);
});

test("freeName picks the first unused number", () => {
  assert.equal(freeName("text", new Set()), "text1");
  assert.equal(freeName("text", new Set(["text1", "text2", "text4"])), "text3");
});

test("renamed only renames clashes unless told to always rename", () => {
  const copy = () => parse(`<layout name="x"><window><container name="box1"><children><text name="label"/></children></container></window></layout>`).kids[0];
  const clash = copy();
  renamed(clash, new Set(["box1"]));
  assert.deepEqual(names(clash), ["box2", "label"]);
  const always = copy();
  const taken = new Set(["box1"]);
  renamed(always, taken, true);
  assert.deepEqual(names(always), ["box2", "label1"]);
  assert.ok(taken.has("box2") && taken.has("label1"));
});

test("assetVar sets or adds asset_uri first", () => {
  const node = { tag: "static_bitmap", attrs: {} };
  assetVar(node, "a");
  assert.deepEqual(node.vars, [{ key: "asset_uri", value: "a", type: "String" }]);
  node.vars.unshift({ key: "other", value: "1", type: "Int" });
  assetVar(node, "b");
  assert.deepEqual(node.vars, [{ key: "other", value: "1", type: "Int" }, { key: "asset_uri", value: "b", type: "String" }]);
});
