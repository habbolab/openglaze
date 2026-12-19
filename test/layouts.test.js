import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { imagesOf, layoutsOf, pngSize, readHab } from "../src/layouts.js";

const SAMPLE = new Uint8Array(readFileSync(new URL("fixtures/sample.hab", import.meta.url)));

test("readHab lists the entries and inflates them", async () => {
  const entries = await readHab(SAMPLE);
  assert.deepEqual(entries.map((entry) => [entry.name, entry.mimeType]), [["sample_xml", "text/xml"], ["manifest_xml", "text/xml"], ["tiny_png", "image/png"], ["x", "text/plain"]]);
  assert.equal(new TextDecoder().decode(await entries[3].data()), "x");
  assert.match(new TextDecoder().decode(await entries[0].data()), /<layout name="sample"/);
});

test("readHab rejects other files", async () => {
  await assert.rejects(readHab(new Uint8Array(40)), /Not a bundle/);
  await assert.rejects(readHab(new TextEncoder().encode("HAB")), /Not a bundle/);
});

test("layoutsOf keeps only window layouts", async () => {
  const found = await layoutsOf(SAMPLE, "sample");
  assert.deepEqual(found.map((item) => [item.bundle, item.name]), [["sample", "sample_xml"]]);
  assert.match(found[0].text, /<window>/);
});

test("imagesOf and pngSize", async () => {
  const [image] = await imagesOf(SAMPLE, "sample");
  assert.equal(image.name, "tiny_png");
  assert.deepEqual(pngSize(await image.data()), { width: 3, height: 2 });
  assert.equal(pngSize(new Uint8Array(30)), null);
  assert.equal(pngSize(new Uint8Array(8)), null);
});
