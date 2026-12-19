const REVOKE_AFTER = 1000;
const TYPES = [{ description: "Habbo layout", accept: { "application/xml": [".xml"] } }];
const native = () => typeof globalThis.showOpenFilePicker == "function";

const pickUpload = (accept = ".xml,application/xml,text/xml") =>
  new Promise((done) => {
    const input = Object.assign(document.createElement("input"), { type: "file", accept });
    input.addEventListener("change", () => done(input.files[0] ?? null), { once: true });
    input.addEventListener("cancel", () => done(null), { once: true });
    input.click();
  });

export const openFile = async () => {
  if (native()) {
    try {
      const [handle] = await showOpenFilePicker({ types: TYPES, excludeAcceptAllOption: false });
      const file = await handle.getFile();
      return { name: file.name, handle, text: await file.text() };
    } catch (error) {
      if (error?.name === "AbortError") return null;
      throw error;
    }
  }
  const file = await pickUpload();
  return file ? { name: file.name, handle: null, text: await file.text() } : null;
};

export const openBundle = async () => {
  const file = await pickUpload(".hab");
  return file ? { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) } : null;
};

export const isBundle = (name) => /\.hab$/i.test(name);

export const readDropped = async (event) => {
  const item = [...(event.dataTransfer?.items ?? [])].find((entry) => entry.kind === "file");
  if (!item) return null;
  const file = item.getAsFile();
  const pending = item.getAsFileSystemHandle?.().catch(() => null);
  if (!file) return null;
  if (isBundle(file.name)) return { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
  const handle = await pending;
  return { name: file.name, handle: handle?.kind === "file" ? handle : null, text: await file.text() };
};

export const download = (name, data, type = "application/xml") => {
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }));
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER);
};

export const saveFile = async ({ name, handle, text, as = false }) => {
  if (handle && !as) {
    if ((await handle.queryPermission?.({ mode: "readwrite" })) !== "granted" && (await handle.requestPermission?.({ mode: "readwrite" })) !== "granted") throw new Error("no permission to write the file");
    const writable = await handle.createWritable();
    await writable.write(text);
    await writable.close();
    return { name: handle.name, handle };
  }
  if (typeof globalThis.showSaveFilePicker == "function") {
    try {
      const picked = await showSaveFilePicker({ suggestedName: name, types: TYPES });
      return saveFile({ name, handle: picked, text });
    } catch (error) {
      if (error?.name === "AbortError") return null;
      throw error;
    }
  }
  download(name, text);
  return { name, handle: null };
};

export const copyText = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = Object.assign(document.createElement("textarea"), { value: text });
    area.style.cssText = "position:fixed;opacity:0";
    document.body.append(area);
    area.select();
    const done = document.execCommand("copy");
    area.remove();
    return done;
  }
};
