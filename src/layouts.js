const LAYOUT = /^\uFEFF?\s*(?:<\?xml[^>]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*<layout[\s>]/;
const PARALLEL = 6;

const inflate = (bytes) => new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer().then((buffer) => new Uint8Array(buffer));

export const readHab = async (bytes) => {
  if (bytes.length < 20 || String.fromCharCode(...bytes.subarray(0, 4)) !== "HAB\0") return [];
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

export const readLayouts = async (win, progress) => {
  const names = (win.oc.release.config?.bundles ?? []).filter((name) => /\.hab$/.test(name)).sort();
  const found = names.map(() => []);
  let done = 0;
  const read = async (file, at) => {
    const bundle = file.replace(/\.hab$/, "");
    try {
      const response = await win.fetch(new URL(`bundles/${file}`, win.location.href).href);
      if (!response.ok) return;
      for (const entry of await readHab(new Uint8Array(await response.arrayBuffer()))) {
        if (!/xml/.test(entry.mimeType ?? "") || !/^[\w.-]+$/.test(entry.name)) continue;
        const text = new TextDecoder().decode(await entry.data());
        if (LAYOUT.test(text) && /<window[\s>]/.test(text)) found[at].push({ bundle, name: entry.name, text });
      }
    } catch {
    } finally {
      progress?.(++done, names.length);
    }
  };
  let next = 0;
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    while (next < names.length) {
      const at = next++;
      await read(names[at], at);
    }
  }));
  return found.flat();
};
