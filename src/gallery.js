import { h } from "./dom.js";
import { pngSize, readImages } from "./layouts.js";

const PREVIEW = 200;
const ZOOM_MAX = 4;

const drop = (img) => {
  if (img.url) URL.revokeObjectURL(img.url);
  img.url = null;
  img.removeAttribute("src");
};

const showImage = (img, bytes) => {
  if (!img.isConnected) return;
  drop(img);
  img.url = URL.createObjectURL(new Blob([bytes], { type: "image/png" }));
  img.onload = img.onerror = () => {
    URL.revokeObjectURL(img.url);
    img.url = null;
  };
  img.src = img.url;
};

const dropAll = (root) => {
  for (const img of root.querySelectorAll("img")) if (img.url) drop(img);
};

export class Gallery {
  constructor(dialog, { client, live, canSet, onInsert, onSet, onFailed }) {
    Object.assign(this, { dialog, client, live, canSet, onInsert, onSet, onFailed });
    this.search = dialog.querySelector("#gallery-search");
    this.count = dialog.querySelector("#gallery-count");
    this.all = dialog.querySelector("#gallery-all");
    this.list = dialog.querySelector("#gallery-list");
    this.image = dialog.querySelector("#gallery-image");
    this.name = dialog.querySelector("#gallery-name");
    this.meta = dialog.querySelector("#gallery-meta");
    this.set = dialog.querySelector("#gallery-set");
    this.insert = dialog.querySelector("#gallery-insert");
    this.items = null;
    this.loading = null;
    this.picked = null;
    this.note = "Starting";
    this.seen = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        this.seen.unobserve(entry.target);
        const img = entry.target.querySelector("img");
        entry.target.item.data().then((bytes) => showImage(img, bytes), () => {});
      }
    }, { root: this.list, rootMargin: "200px" });
    this.search.addEventListener("input", () => this.render());
    this.all.addEventListener("change", () => this.render());
    this.search.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      if (this.picked) this.insert.click();
      else this.list.querySelector(".gallery-tile")?.click();
    });
    this.insert.addEventListener("click", () => this.picked && this.done(this.onInsert));
    this.set.addEventListener("click", () => this.picked && this.canSet() && this.done(this.onSet));
    dialog.addEventListener("close", () => this.clear());
  }

  get open() {
    return this.dialog.open;
  }

  show() {
    if (!this.dialog.open) {
      this.dialog.showModal();
      this.search.select();
      this.render();
    }
    this.preview();
    const win = this.client();
    if (this.items || this.loading || !win) return;
    let failed = 0;
    this.loading = readImages(win, (done, total, count) => {
      this.note = `Loading ${done}/${total}`;
      failed = count;
      if (!this.items && this.dialog.open) this.render();
    }).then((items) => {
      this.items = items.sort((a, b) => a.bundle.localeCompare(b.bundle) || a.name.localeCompare(b.name));
      if (this.dialog.open) this.render();
      if (failed) this.onFailed?.(failed);
    }, () => {
      this.loading = null;
      this.note = "No images";
      this.render();
    });
  }

  render() {
    this.seen.disconnect();
    dropAll(this.list);
    const words = this.search.value.toLowerCase().split(/\s+/).filter(Boolean);
    const shown = (this.items ?? []).filter((item) => (this.all.checked || this.live(item.name)) && words.every((word) => `${item.bundle} ${item.name}`.toLowerCase().includes(word)));
    if (this.picked && !shown.includes(this.picked)) this.pick(null);
    this.count.textContent = this.items ? String(shown.length) : "";
    const tiles = [];
    const groups = [...Map.groupBy(shown, (item) => item.bundle)].map(([bundle, items]) => h("section", { class: "examples-group" }, h("h3", { text: bundle }),
      h("div", { class: "gallery-grid" }, items.map((item) => {
        const tile = h("button", { type: "button", class: `gallery-tile${item === this.picked ? " is-on" : ""}${this.live(item.name) ? "" : " is-off"}`, title: item.name, onclick: () => this.pick(item, tile), ondblclick: () => this.done(this.onInsert) },
          h("span", { class: "gallery-thumb" }, h("img", { alt: "", draggable: "false" })), h("span", { class: "gallery-label", text: item.name }));
        tile.item = item;
        tiles.push(tile);
        return tile;
      }))));
    this.list.replaceChildren(...(shown.length ? groups : [h("div", { class: "examples-empty", text: !this.items ? this.note : this.items.length ? "No match" : "No images" })]));
    for (const tile of tiles) this.seen.observe(tile);
  }

  async pick(item, tile = null) {
    this.picked = item;
    for (const other of this.list.querySelectorAll(".gallery-tile.is-on")) other.classList.remove("is-on");
    tile?.classList.add("is-on");
    drop(this.image);
    this.image.removeAttribute("style");
    this.preview();
    if (!item) return;
    const bytes = await item.data().catch(() => null);
    if (!bytes || this.picked !== item) return;
    item.size ??= pngSize(bytes);
    this.preview();
    const { width = 0, height = 0 } = item.size ?? {};
    const scale = Math.max(1, Math.min(ZOOM_MAX, Math.floor(Math.min(PREVIEW / width, PREVIEW / height))));
    if (width) Object.assign(this.image.style, { width: `${width * scale}px`, height: `${height * scale}px` });
    showImage(this.image, bytes);
  }

  preview() {
    const item = this.picked;
    this.name.textContent = item?.name ?? "";
    this.meta.textContent = item ? [item.bundle, item.size && `${item.size.width} x ${item.size.height}`, !this.live(item.name) && "Not on stage"].filter(Boolean).join("\n") : "";
    this.insert.disabled = !item;
    this.set.hidden = !this.canSet();
    this.set.disabled = !item;
  }

  async done(run) {
    const item = this.picked;
    if (!item) return;
    if (!item.size) {
      const bytes = await item.data().catch(() => null);
      if (bytes) item.size = pngSize(bytes);
    }
    this.dialog.close();
    run(item);
  }

  clear() {
    this.seen.disconnect();
    dropAll(this.list);
    this.list.replaceChildren();
    drop(this.image);
    this.picked = null;
  }
}
