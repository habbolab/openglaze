import { atPath, parse, pathOf, serialize } from "./model.js";
import { lineOf, nodeAtLine } from "./lines.js";

export const SOURCE_DELAY = 400;
const LINE_HEIGHT = 18;
const REVEAL_AT = 1 / 3;

export const createSource = (ctx, { source, error, panel }) => {
  const { app } = ctx;
  let timer = 0;

  const reveal = () => {
    if (panel.hidden || document.activeElement === source || source.value !== ctx.xml()) return;
    const line = lineOf(ctx.marked(), app.selected);
    if (line < 0) return;
    const lines = source.value.split("\n");
    const start = lines.slice(0, line).reduce((sum, text) => sum + text.length + 1, 0);
    source.setSelectionRange(start, start + lines[line].length);
    const height = parseFloat(getComputedStyle(source).lineHeight) || LINE_HEIGHT;
    source.scrollTop = Math.max(0, line * height - source.clientHeight * REVEAL_AT);
    source.scrollLeft = 0;
  };

  const apply = () => {
    clearTimeout(timer);
    timer = 0;
    let layout;
    try {
      layout = parse(source.value);
    } catch (problem) {
      error.textContent = problem.message;
      error.hidden = false;
      return;
    }
    error.hidden = true;
    if (serialize(layout) === ctx.xml()) return;
    const path = pathOf(app.layout, app.selected) ?? [];
    ctx.remember("source");
    app.layout = layout;
    app.selected = (atPath(layout, path) ?? layout.kids?.[0] ?? layout).id;
    app.selection = [app.selected];
    ctx.update({ text: false });
  };

  const follow = () => {
    if (source.value !== ctx.xml()) return;
    const id = nodeAtLine(ctx.marked(), source.value.slice(0, source.selectionStart).split("\n").length - 1, app.layout.id);
    if (id && id !== app.selected) ctx.select(id);
  };

  source.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(apply, SOURCE_DELAY);
  });
  source.addEventListener("blur", () => {
    if (timer) apply();
    if (error.hidden) source.value = ctx.xml();
  });
  source.addEventListener("click", follow);
  source.addEventListener("keyup", (event) => /^(Arrow|Page|Home|End)/.test(event.key) && follow());

  return {
    revealSource: reveal,
    show(serialized) {
      if (document.activeElement === source) return;
      source.value = serialized;
      error.hidden = true;
    },
    open() {
      source.value = ctx.xml();
      reveal();
    },
  };
};
