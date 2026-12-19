import { readLayouts } from "./layouts.js";
import { bindSearch, empty, group, itemButton, layoutName, matcher, openLayout, showModal } from "./dialogs.js";

export const createExamples = (ctx, { dialog, search, list }) => {
  const examples = {
    dialog,
    items: null,
    loading: null,
    note: "Starting",
    failed: 0,
    open() {
      showModal(dialog, search);
      this.render();
      if (this.items || this.loading || !ctx.stage.client) return;
      this.loading = readLayouts(ctx.stage.client, (done, total, failed) => {
        this.note = `Loading ${done}/${total}`;
        this.failed = failed;
        if (!this.items) this.render();
      }).then((items) => {
        this.items = items;
        this.render();
        if (this.failed) ctx.say(`Bundles failed: ${this.failed}`, true);
      }, () => {
        this.loading = null;
        this.note = "No layouts";
        this.render();
      });
    },
    render() {
      const matches = matcher(search.value);
      const shown = (this.items ?? []).filter((item) => matches(`${item.bundle} ${item.name}`));
      const groups = Map.groupBy(shown, (item) => item.bundle);
      list.replaceChildren(...(shown.length ? [] : [empty(!this.items ? this.note : this.items.length ? "No match" : "No layouts")]),
        ...[...groups].map(([bundle, items]) => group(bundle, items.map((item) => itemButton(layoutName(item), () => this.pick(item))))));
    },
    pick: openLayout(ctx, dialog),
  };
  bindSearch(search, list, () => examples.render());
  return examples;
};
