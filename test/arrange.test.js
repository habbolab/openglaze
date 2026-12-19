import assert from "node:assert/strict";
import { test } from "node:test";
import { aligned, distributed, GAP, MARGIN, moved, preferred, spot } from "../src/arrange.js";

const node = (tag, x, y, width, height) => ({ tag, attrs: { x: String(x), y: String(y), width: String(width), height: String(height) } });
const item = (id, x, width) => ({ id, x, y: 0, width, height: 10, rect: { x, y: 0, width, height: 10 } });

test("aligned moves each item to the edge or centre of the box", () => {
  const items = [item("a", 10, 20), item("b", 50, 10)];
  const box = { x: 10, y: 0, width: 50, height: 10 };
  assert.deepEqual(aligned(items, box, "x", 0).map((one) => one.x), [10, 10]);
  assert.deepEqual(aligned(items, box, "x", 1).map((one) => one.x), [40, 50]);
  assert.deepEqual(aligned(items, box, "x", 0.5).map((one) => one.x), [25, 30]);
  assert.deepEqual(moved(aligned(items, box, "x", 0)).map((one) => one.id), ["b"]);
});

test("distributed makes the gaps equal", () => {
  const order = new Map([["a", 0], ["b", 1], ["c", 2]]);
  const result = distributed([item("c", 100, 10), item("a", 0, 10), item("b", 20, 10)], "x", order);
  assert.deepEqual(result.map((one) => [one.id, one.x]), [["a", 0], ["b", 50], ["c", 100]]);
  assert.deepEqual(distributed([item("a", 0, 10), item("b", 5, 10)], "x", order), []);
});

test("distributed spaces centres when items overlap too much", () => {
  const order = new Map([["a", 0], ["b", 1], ["c", 2]]);
  const result = distributed([item("a", 0, 40), item("b", 5, 40), item("c", 20, 40)], "x", order);
  assert.deepEqual(result.map((one) => one.x), [0, 10, 20]);
});

test("preferred goes under the element or the content", () => {
  const parent = { tag: "container", attrs: {}, kids: [node("text", 20, 10, 50, 20), node("text", 5, 40, 50, 10)] };
  assert.deepEqual(preferred(parent, parent.kids[0]), { x: 20, y: 30 + GAP });
  assert.deepEqual(preferred(parent, null), { x: 5, y: 50 + GAP });
  assert.deepEqual(preferred({ attrs: {}, kids: [] }, null), { x: MARGIN, y: MARGIN });
});

test("spot finds a free place and grows frames", () => {
  const made = node("text", 0, 0, 40, 20);
  const box = { tag: "container", attrs: { width: "100", height: "100" }, kids: [node("text", 10, 10, 40, 20)] };
  assert.deepEqual(spot(made, box, null, { x: 10, y: 10 }), { x: 10, y: 10 + 20 + GAP });
  const full = { tag: "container", attrs: { width: "40", height: "20" }, kids: [node("text", 0, 0, 40, 20)] };
  assert.deepEqual(spot(made, full, null, { x: 0, y: 0 }), { x: 0, y: 0 });
  const frame = { tag: "frame", attrs: { width: "100", height: "50" }, kids: [node("text", 10, 10, 40, 20)] };
  assert.deepEqual(spot(made, frame, { width: 100, height: 50 }, { x: 10, y: 10 }), { x: 10, y: 36, grow: 36 + 20 + MARGIN - 50 });
});
