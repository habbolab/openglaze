const LAYOUT = /^\uFEFF?\s*(?:<\?xml[^>]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*<layout[\s>]/;
const PARALLEL = 6;
const MAGIC = "HAB\0";
const HEADER = 20;
const PACKED_AT = 8;
const PNG_IHDR = 12;
const PNG_WIDTH = 16;
const PNG_HEIGHT = 20;
const PNG_HEADER = 24;

const inflate = (bytes) => new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer().then((buffer) => new Uint8Array(buffer));

export const readHab = async (bytes) => {
  if (bytes.length < HEADER || String.fromCharCode(...bytes.subarray(0, MAGIC.length)) !== MAGIC) throw new Error("Not a bundle");
  const packed = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(PACKED_AT, true);
  const { entries = [] } = JSON.parse(new TextDecoder().decode(await inflate(bytes.subarray(HEADER, HEADER + packed))));
  const payload = bytes.subarray(HEADER + packed);
  return entries.map((entry) => ({
    name: entry.name,
    mimeType: entry.mimeType,
    data: () => {
      const stored = payload.subarray(entry.offset, entry.offset + entry.storedLength);
      return entry.compression === "deflate" ? inflate(stored) : Promise.resolve(stored);
    },
  }));
};

export const layoutsOf = async (bytes, bundle) => {
  const found = [];
  for (const entry of await readHab(bytes)) {
    if (!/xml/.test(entry.mimeType ?? "") || !/^[\w.-]+$/.test(entry.name)) continue;
    const text = new TextDecoder().decode(await entry.data());
    if (LAYOUT.test(text) && /<window[\s>]/.test(text)) found.push({ bundle, name: entry.name, text });
  }
  return found;
};

const eachBundle = async (win, read, progress) => {
  const names = (win.oc.release.config?.bundles ?? []).filter((name) => /\.hab$/.test(name)).sort();
  const found = names.map(() => []);
  let done = 0;
  let failed = 0;
  let next = 0;
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    while (next < names.length) {
      const at = next++;
      try {
        const response = await win.fetch(new URL(`bundles/${names[at]}`, win.location.href).href);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        found[at] = await read(new Uint8Array(await response.arrayBuffer()), names[at].replace(/\.hab$/, ""));
      } catch (error) {
        failed++;
        console.warn(`openglaze: ${names[at]}: ${error.message ?? error}`);
      } finally {
        progress?.(++done, names.length, failed);
      }
    }
  }));
  return found.flat();
};

export const readLayouts = (win, progress) => eachBundle(win, layoutsOf, progress);

export const imagesOf = async (bytes, bundle) => (await readHab(bytes)).filter((entry) => entry.mimeType === "image/png").map((entry) => ({ bundle, ...entry }));

export const readImages = (win, progress) => eachBundle(win, imagesOf, progress);

export const pngSize = (bytes) => {
  if (bytes.length < PNG_HEADER || String.fromCharCode(...bytes.subarray(PNG_IHDR, PNG_IHDR + 4)) !== "IHDR") return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(PNG_WIDTH), height: view.getUint32(PNG_HEIGHT) };
};
