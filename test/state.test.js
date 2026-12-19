import "./dom.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { parse } from "../src/model.js";
import { cached, COALESCE, createApp, HISTORY, holds, num, remember, SNAP_STEP, step, tops } from "../src/state.js";

const layout = () => parse(`<layout name="s"><window><frame name="f"><children><container name="c"><children><text name="t"/></children></container><text name="u"/></children></frame></window></layout>`);
const ids = (root) => {
  const out = {};
  const visit = (node) => ((out[node.attrs.name] = node.id), (node.kids ?? []).forEach(visit));
  visit(root);
  return out;
};

test("tops drops the layout and anything inside another selected node", () => {
  const root = layout();
  const { f, c, t, u } = ids(root);
  assert.deepEqual(tops(root, [t, c, u]), [c, u]);
  assert.deepEqual(tops(root, [t, f]), [f]);
  assert.deepEqual(tops(root, ["gone", u]), [u]);
  assert.deepEqual(tops(root, [root.id, u]), []);
});

test("createApp reads the stored grid", () => {
  assert.equal(createApp().snap, SNAP_STEP);
  assert.equal(createApp().grid, 1);
  const legacy = createApp({ grid: 4 });
  assert.equal(legacy.snap, 4);
  assert.equal(legacy.grid, 4);
  const on = createApp({ grid: true, snap: 12 });
  assert.equal(on.grid, 12);
  on.gridOn = false;
  assert.equal(on.grid, 1);
});

test("keyed edits within the window share one undo step", () => {
  const app = createApp();
  app.layout = layout();
  app.selected = app.layout.id;
  app.selection = [app.selected];
  remember(app, "name", 1000);
  remember(app, "name", 1000 + COALESCE - 1);
  assert.equal(app.history.length, 1);
  remember(app, "name", 1000 + 3 * COALESCE);
  remember(app, null, 1000 + 3 * COALESCE);
  remember(app, null, 1000 + 3 * COALESCE);
  assert.equal(app.history.length, 4);
});

test("history is capped and undo and redo swap states", () => {
  const app = createApp();
  app.layout = layout();
  app.selection = [(app.selected = app.layout.id)];
  for (let n = 0; n < HISTORY + 5; n++) remember(app, null, n);
  assert.equal(app.history.length, HISTORY);
  const before = app.layout;
  app.layout.attrs.name = "changed";
  assert.equal(step(app, app.history, app.future), true);
  assert.equal(app.layout.attrs.name, "s");
  assert.equal(app.future.length, 1);
  assert.equal(step(app, app.future, app.history), true);
  assert.equal(app.layout.attrs.name, "changed");
  assert.notEqual(app.layout, before);
  assert.equal(step(app, [], app.future), false);
});

test("num and holds", () => {
  assert.equal(num("12"), 12);
  assert.equal(num("x"), 0);
  assert.equal(num(undefined), 0);
  assert.equal(holds({ tag: "container" }), true);
  assert.equal(holds({ tag: "text" }), false);
  assert.equal(holds({ tag: "text", kids: [] }), true);
});

test("cached remakes only when a key changes", () => {
  let made = 0;
  const keys = [0, {}];
  const get = cached(() => [...keys], () => ++made);
  assert.equal(get(), 1);
  assert.equal(get(), 1);
  keys[0]++;
  assert.equal(get(), 2);
  keys[1] = {};
  assert.equal(get(), 3);
  assert.equal(get(), 3);
});
