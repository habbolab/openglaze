import assert from "node:assert/strict";
import { test } from "node:test";
import { crc32, zip } from "../src/zip.js";

const read = (bytes) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  const end = bytes.length - 22;
  assert.equal(view.getUint32(end, true), 0x06054b50);
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  assert.equal(view.getUint32(end + 12, true), end - at);
  const files = [];
  for (let n = 0; n < count; n++) {
    assert.equal(view.getUint32(at, true), 0x02014b50);
    const flags = view.getUint16(at + 8, true);
    const crc = view.getUint32(at + 16, true);
    const size = view.getUint32(at + 20, true);
    const length = view.getUint16(at + 28, true);
    const offset = view.getUint32(at + 42, true);
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + length));
    assert.equal(view.getUint32(offset, true), 0x04034b50);
    assert.equal(view.getUint32(offset + 14, true), crc);
    const local = view.getUint16(offset + 26, true);
    const data = bytes.subarray(offset + 30 + local, offset + 30 + local + size);
    files.push({ name, flags, crc, data });
    at += 46 + length;
  }
  return files;
};

test("crc32 matches the standard check value", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
  assert.equal(crc32(new Uint8Array()), 0);
});

test("zip stores every entry with its name, CRC and bytes", () => {
  const bytes = zip([
    { name: "a/extension.json", data: "{}\n" },
    { name: "a/ü.js", data: "console.log(1);" },
    { name: "a/raw.bin", data: new Uint8Array([0, 1, 2, 255]) },
  ], new Date(2026, 0, 2, 3, 4, 6));
  const files = read(bytes);
  assert.deepEqual(files.map((file) => file.name), ["a/extension.json", "a/ü.js", "a/raw.bin"]);
  for (const file of files) {
    assert.equal(file.flags, 0x0800);
    assert.equal(file.crc, crc32(file.data));
  }
  assert.equal(new TextDecoder().decode(files[1].data), "console.log(1);");
  assert.deepEqual([...files[2].data], [0, 1, 2, 255]);
  const view = new DataView(bytes.buffer);
  assert.equal(view.getUint16(10, true), (3 << 11) | (4 << 5) | 3);
  assert.equal(view.getUint16(12, true), ((2026 - 1980) << 9) | (1 << 5) | 2);
});

test("an empty zip is only the end record", () => {
  const bytes = zip([]);
  assert.equal(bytes.length, 22);
  assert.deepEqual(read(bytes), []);
});
