import { readDropped } from "./files.js";

export const BIG_NUDGE = 10;
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

const typing = (target) => target instanceof HTMLElement && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable);

export const bindKeys = (ctx, stageHost) => {
  const { app } = ctx;
  const modal = () => ctx.examples.dialog.open || ctx.importer.dialog.open || ctx.gallery.open;
  const shortcut = (event, run) => {
    event.preventDefault();
    return run();
  };

  addEventListener("keydown", (event) => {
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (modal()) return;
    if (mod && key === "s") return shortcut(event, () => ctx.actions.save(event.shiftKey));
    if (mod && key === "o") return shortcut(event, () => ctx.actions.open());
    if (typing(event.target)) return;
    if (mod && key === "z") return shortcut(event, () => (event.shiftKey ? ctx.redo() : ctx.undo()));
    if (mod && key === "y") return shortcut(event, ctx.redo);
    if (mod && key === "d") return shortcut(event, ctx.duplicate);
    if (event.key === "Delete" || event.key === "Backspace") return shortcut(event, ctx.remove);
    if (event.key === "Escape") {
      if (ctx.canvas.cancel()) return;
      const parent = ctx.current()?.parent;
      if (parent) ctx.select(parent.id);
      return;
    }
    const arrow = ARROWS[event.key];
    if (arrow && (event.target === document.body || event.target === stageHost)) {
      event.preventDefault();
      const by = event.shiftKey ? (app.snap > 1 ? app.snap : BIG_NUDGE) : 1;
      if (event.altKey) ctx.resize(arrow[0] * by, arrow[1] * by);
      else ctx.nudge(arrow[0] * by, arrow[1] * by);
    }
  });

  const clipboard = (event) => {
    if (modal() || typing(event.target) || String(getSelection()).trim()) return;
    if (event.type === "paste") {
      if (ctx.paste(event.clipboardData.getData("text/plain"))) event.preventDefault();
      return;
    }
    const text = ctx.clip();
    if (!text) return;
    event.preventDefault();
    event.clipboardData.setData("text/plain", text);
    if (event.type === "cut") ctx.remove();
    ctx.say(event.type === "cut" ? "Cut" : "Copied");
  };
  for (const type of ["copy", "cut", "paste"]) document.addEventListener(type, clipboard);

  addEventListener("dragover", (event) => event.preventDefault());
  addEventListener("drop", ctx.guarded(async (event) => {
    event.preventDefault();
    const file = await readDropped(event);
    if (file?.bytes) await ctx.importer.read(file);
    else if (file && ctx.discard()) ctx.load(file.text, file);
  }));
};
