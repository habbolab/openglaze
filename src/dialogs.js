import { h } from "./dom.js";

export const matcher = (query) => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return (text) => words.every((word) => text.toLowerCase().includes(word));
};

export const layoutName = (item) => item.name.replace(/_xml$/, "");

export const empty = (text) => h("div", { class: "examples-empty", text });

export const itemButton = (text, onclick, extra = "") => h("button", { type: "button", class: `examples-item${extra}`, text, onclick });

export const group = (title, buttons) => h("section", { class: "examples-group" }, h("h3", { text: title }), buttons);

export const bindSearch = (search, list, render) => {
  search.addEventListener("input", render);
  search.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    list.querySelector(".examples-item")?.click();
  });
};

export const showModal = (dialog, search) => {
  if (dialog.open) return;
  dialog.showModal();
  search.select();
};

export const openLayout = (ctx, dialog) =>
  ctx.guarded(async (item) => {
    if (!ctx.discard()) return;
    const name = layoutName(item);
    ctx.load(item.text, { name: `${name}.xml` });
    dialog.close();
    ctx.say(name);
  });
