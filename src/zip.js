const CRC_POLY = 0xedb88320;
const LOCAL_SIGNATURE = 0x04034b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const END_SIGNATURE = 0x06054b50;
const LOCAL_SIZE = 30;
const CENTRAL_SIZE = 46;
const END_SIZE = 22;
const VERSION = 20;
const UTF8_NAMES = 0x0800;
const DOS_EPOCH = 1980;

const TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? CRC_POLY ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export const crc32 = (bytes) => {
  let crc = 0xffffffff;
  for (let at = 0; at < bytes.length; at++) crc = TABLE[(crc ^ bytes[at]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};

const dosTime = (date) => ({
  time: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
  date: (Math.max(0, date.getFullYear() - DOS_EPOCH) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
});

export const zip = (entries, when = new Date()) => {
  const encoder = new TextEncoder();
  const stamp = dosTime(when);
  const files = entries.map(({ name, data }) => {
    const bytes = typeof data == "string" ? encoder.encode(data) : new Uint8Array(data);
    return { name: encoder.encode(name), bytes, crc: crc32(bytes) };
  });
  const size = files.reduce((sum, file) => sum + LOCAL_SIZE + file.name.length + file.bytes.length + CENTRAL_SIZE + file.name.length, END_SIZE);
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  let at = 0;
  const header = (signature, file, central, offset) => {
    view.setUint32(at, signature, true);
    at += 4;
    if (central) {
      view.setUint16(at, VERSION, true);
      at += 2;
    }
    view.setUint16(at, VERSION, true);
    view.setUint16(at + 2, UTF8_NAMES, true);
    view.setUint16(at + 4, 0, true);
    view.setUint16(at + 6, stamp.time, true);
    view.setUint16(at + 8, stamp.date, true);
    view.setUint32(at + 10, file.crc, true);
    view.setUint32(at + 14, file.bytes.length, true);
    view.setUint32(at + 18, file.bytes.length, true);
    view.setUint16(at + 22, file.name.length, true);
    view.setUint16(at + 24, 0, true);
    at += 26;
    if (central) {
      view.setUint16(at, 0, true);
      view.setUint16(at + 2, 0, true);
      view.setUint16(at + 4, 0, true);
      view.setUint32(at + 6, 0, true);
      view.setUint32(at + 10, offset, true);
      at += 14;
    }
    out.set(file.name, at);
    at += file.name.length;
  };
  const offsets = files.map((file) => {
    const offset = at;
    header(LOCAL_SIGNATURE, file, false);
    out.set(file.bytes, at);
    at += file.bytes.length;
    return offset;
  });
  const start = at;
  files.forEach((file, index) => header(CENTRAL_SIGNATURE, file, true, offsets[index]));
  view.setUint32(at, END_SIGNATURE, true);
  view.setUint16(at + 4, 0, true);
  view.setUint16(at + 6, 0, true);
  view.setUint16(at + 8, files.length, true);
  view.setUint16(at + 10, files.length, true);
  view.setUint32(at + 12, at - start, true);
  view.setUint32(at + 16, start, true);
  view.setUint16(at + 20, 0, true);
  return out;
};
