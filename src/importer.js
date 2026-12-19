import { layoutsOf } from "./layouts.js";
import { bindSearch, empty, group, itemButton, layoutName, matcher, openLayout, showModal } from "./dialogs.js";

export const createImporter = (ctx, { dialog, search, list, file, refresh }) => {
  const { stage } = ctx;
  const importer = {
    dialog,
    bundle: null,
    items: [],
    windows: [],
    get source() {
      return dialog.querySelector('[name="import-source"]:checked').value;
    },
    set source(value) {
      dialog.querySelector(`[name="import-source"][value="${value}"]`).checked = true;
    },
    open(source) {
      if (source) this.source = source;
      showModal(dialog, search);
      if (this.source === "client") this.windows = stage.openWindows();
      this.render();
    },
    async read(picked) {
      const bundle = picked.name.replace(/\.hab$/i, "");
      const items = await layoutsOf(picked.bytes, bundle);
      Object.assign(this, { bundle, items });
      search.value = "";
      this.open("bundle");
    },
    render() {
      const client = this.source === "client";
      file.hidden = client;
      refresh.hidden = !client;
      const matches = matcher(search.value);
      if (client) {
        const shown = this.windows.filter((item) => matches(item.name));
        const exact = search.value.trim();
        const deep = exact && !shown.some((item) => item.name === exact) ? stage.findWindow(exact) : null;
        if (deep) shown.unshift({ name: exact, win: deep });
        const note = !stage.ready ? "Starting" : this.windows.length ? "No match" : "No windows";
        list.replaceChildren(...(shown.length ? [] : [empty(note)]),
          ...shown.map((item) => itemButton(item.name || "unnamed", () => this.capture(item), item.visible === false ? " is-off" : "")));
        return;
      }
      const shown = this.items.filter((item) => matches(item.name));
      const note = !this.bundle ? "No bundle" : this.items.length ? "No match" : "No layouts";
      list.replaceChildren(...(shown.length ? [] : [empty(note)]),
        ...(shown.length ? [group(this.bundle, shown.map((item) => itemButton(layoutName(item), () => this.pick(item))))] : []));
    },
    pick: openLayout(ctx, dialog),
    capture: ctx.guarded(async (item) => {
      if (item.win.disposed) throw new Error("Window closed");
      const text = stage.capture(item.win);
      if (!ctx.discard()) return;
      const name = item.name.replace(/[^\w.-]+/g, "_") || "window";
      ctx.load(text, { name: `${name}.xml` });
      dialog.close();
      ctx.say(name);
    }),
  };
  bindSearch(search, list, () => importer.render());
  for (const radio of dialog.querySelectorAll('[name="import-source"]'))
    radio.addEventListener("change", () => {
      search.value = "";
      importer.open();
    });
  return importer;
};
