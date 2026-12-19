import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeParams, PARAM_KNOWN, template, TEMPLATES } from "../src/schema.js";

test("decodeParams splits groups, flags and unknown bits", () => {
  const frame = decodeParams(1073774593);
  assert.deepEqual(frame.groups, { hscale: 0, vscale: 0, halign: 0, valign: 0 });
  assert.deepEqual([...frame.flags].sort(), ["force_clipping", "input_event_processor", "mouse_dragging_target"]);
  assert.equal(frame.rest, 0);
  const button = decodeParams(131089);
  assert.deepEqual([...button.flags].sort(), ["expand_to_accommodate_children", "input_event_processor", "use_parent_graphic_context"]);
  const centred = decodeParams(192 | 3072 | 786432 | 3145728);
  assert.deepEqual(centred.groups, { hscale: 192, vscale: 3072, halign: 786432, valign: 3145728 });
  assert.equal(centred.flags.size, 0);
});

test("the top bit and unknown bits survive as unsigned", () => {
  const top = decodeParams(2147483648);
  assert.ok(top.flags.has("inherit_caption"));
  assert.equal(top.rest, 0);
  assert.equal(decodeParams(512).rest, 512);
  assert.equal(PARAM_KNOWN & 512, 0);
  assert.equal(decodeParams(0).flags.size, 0);
});

test("template copies so edits do not leak", () => {
  const made = template("static_bitmap");
  made.attrs.width = "1";
  made.vars[0].value = "x";
  assert.equal(TEMPLATES.static_bitmap.attrs.width, "40");
  assert.equal(TEMPLATES.static_bitmap.vars[0].value, "");
  assert.deepEqual(template("frame").kids, []);
  assert.equal(template("nonsense").attrs.style, "3");
});
