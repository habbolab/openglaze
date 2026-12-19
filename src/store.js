export const KEYS = {
  draft: "openglaze.draft",
  hotel: "openglaze.hotel",
  grid: "openglaze.grid",
  snap: "openglaze.snap",
  backdrop: "openglaze.backdrop",
  extension: "openglaze.extension",
  script: "openglaze.script",
  installed: "openglaze.installed",
  bounds: "openglaze.bounds",
  localise: "openglaze.localise",
  tags: "openglaze.tags",
};

export const createStore = (storage = globalThis.localStorage) => ({
  get: (key, fallback = null) => {
    try {
      return JSON.parse(storage.getItem(key) ?? "null") ?? fallback;
    } catch {
      return fallback;
    }
  },
  set: (key, value) => {
    try {
      storage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  },
});
