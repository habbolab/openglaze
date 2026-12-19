const LAYOUT = /^\uFEFF?\s*(?:<\?xml[^>]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*<layout[\s>]/;
const PARALLEL = 6;

const inflate = (bytes) => new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer().then((buffer) => new Uint8Array(buffer));

export const readHab = async (bytes) => {
  if (bytes.length < 20 || String.fromCharCode(...bytes.subarray(0, 4)) !== "HAB\0") throw new Error("Not a bundle");
  const packed = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(8, true);
  const { entries = [] } = JSON.parse(new TextDecoder().decode(await inflate(bytes.subarray(20, 20 + packed))));
  const payload = bytes.subarray(20 + packed);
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
  let next = 0;
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    while (next < names.length) {
      const at = next++;
      try {
        const response = await win.fetch(new URL(`bundles/${names[at]}`, win.location.href).href);
        if (response.ok) found[at] = await read(new Uint8Array(await response.arrayBuffer()), names[at].replace(/\.hab$/, ""));
      } catch {
      } finally {
        progress?.(++done, names.length);
      }
    }
  }));
  return found.flat();
};

export const readLayouts = (win, progress) => eachBundle(win, layoutsOf, progress);

export const imagesOf = async (bytes, bundle) => (await readHab(bytes)).filter((entry) => entry.mimeType === "image/png").map((entry) => ({ bundle, ...entry }));

export const readImages = (win, progress) => eachBundle(win, imagesOf, progress);

export const pngSize = (bytes) => {
  if (bytes.length < 24 || bytes[12] !== 73 || bytes[13] !== 72) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
};
