import { disclose, h } from "./dom.js";
import { PALETTE, PALETTE_TYPE } from "./palette.js";
import { COMMON, STATES, TYPES } from "./schema.js";
import { SNAP_MAX } from "./state.js";
import { KEYS } from "./store.js";

export const HOTELS = { com: "English", nl: "Nederlands", de: "Deutsch", fr: "Français", it: "Italiano", es: "Español", fi: "Suomi", "com.br": "Português", "com.tr": "Türkçe" };
const DEFAULT_HOTEL = "com";
const PERCENT = 100;

const toggle = (box, store, key, fallback, apply) => {
  box.checked = store.get(key, fallback);
  apply(box.checked);
  box.addEventListener("change", () => {
    store.set(key, box.checked);
    apply(box.checked);
  });
};

export const createToolbar = (ctx, $) => {
  const { app, store, stage, canvas, tree } = ctx;

  const tags = $("#tree-tags");
  tags.checked = store.get(KEYS.tags, false);
  tree.tags = tags.checked;
  tags.addEventListener("change", () => {
    store.set(KEYS.tags, tags.checked);
    tree.showTags(tags.checked);
  });

  const hotel = $("#hotel");
  hotel.append(...Object.entries(HOTELS).map(([code, name]) => h("option", { value: code, text: name, title: `habbo.${code}` })));
  hotel.value = store.get(KEYS.hotel, DEFAULT_HOTEL);
  if (!hotel.value) hotel.value = DEFAULT_HOTEL;
  hotel.addEventListener("change", () => {
    store.set(KEYS.hotel, hotel.value);
    stage.load(hotel.value);
  });

  toggle($("#localise"), store, KEYS.localise, true, (on) => stage.setLocalised(on));

  const grid = $("#grid");
  const snapInput = $("#snap");
  grid.checked = app.gridOn;
  snapInput.value = String(app.snap);
  grid.addEventListener("change", () => {
    app.gridOn = grid.checked;
    store.set(KEYS.grid, app.gridOn);
  });
  snapInput.addEventListener("input", () => {
    const size = Math.round(Number(snapInput.value));
    if (!(size >= 1 && size <= SNAP_MAX)) return;
    app.snap = size;
    store.set(KEYS.snap, size);
  });
  snapInput.addEventListener("change", () => (snapInput.value = String(app.snap)));

  const stageHost = $("#stage");
  const color = $("#backdrop");
  const opacity = $("#backdrop-opacity");
  const file = h("input", { type: "file", accept: "image/*", hidden: true });
  document.body.append(file);
  const backdrop = { color: store.get(KEYS.backdrop, null), image: null, opacity: 1 };
  const setBackdrop = (next) => {
    if ("image" in next && backdrop.image && backdrop.image !== next.image) URL.revokeObjectURL(backdrop.image);
    if ("color" in next && next.color !== backdrop.color) store.set(KEYS.backdrop, next.color);
    Object.assign(backdrop, next);
    stageHost.style.background = backdrop.color ?? "";
    color.value = backdrop.color ?? getComputedStyle(stageHost).getPropertyValue("--stage-paper").trim();
    opacity.value = String(Math.round(backdrop.opacity * PERCENT));
    $("#backdrop-fade").hidden = !backdrop.image;
    $("#backdrop-clear").hidden = !backdrop.color && !backdrop.image;
    canvas.setImage(backdrop.image, backdrop.opacity);
  };
  setBackdrop({});
  color.addEventListener("input", () => setBackdrop({ color: color.value }));
  opacity.addEventListener("input", () => setBackdrop({ opacity: Number(opacity.value) / PERCENT }));
  file.addEventListener("change", () => {
    const picked = file.files[0];
    file.value = "";
    if (picked) setBackdrop({ image: URL.createObjectURL(picked), opacity: backdrop.opacity });
  });

  toggle($("#bounds"), store, KEYS.bounds, false, (on) => canvas.setBounds(on));

  const stateToggle = $("#state-toggle");
  const stateBar = $("#state-bar");
  const stateBoxes = STATES.map(([, bit]) => h("input", { type: "checkbox", value: String(bit), onchange: () => forceState() }));
  $("#state-flags").append(...STATES.map(([name], at) => h("label", { class: "bar-field" }, stateBoxes[at], h("span", { text: name }))));
  const forceState = (reset = false) => {
    if (reset) for (const box of stateBoxes) box.checked = false;
    const mask = stateBoxes.reduce((sum, box) => (box.checked ? sum | Number(box.value) : sum), 0);
    const whole = stateBar.querySelector('[name="state-scope"]:checked').value === "window";
    stage.setState({ id: app.selected, whole, mask });
    stateToggle.classList.toggle("is-on", mask !== 0);
  };
  disclose(stateToggle, stateBar);
  for (const radio of stateBar.querySelectorAll('[name="state-scope"]')) radio.addEventListener("change", () => forceState());

  const tryToggle = $("#try");
  tryToggle.addEventListener("change", () => canvas.setInteractive(tryToggle.checked));

  const typeSelect = $("#add-type");
  typeSelect.append(
    h("optgroup", { label: "Common" }, COMMON.map((type) => h("option", { value: type, text: type }))),
    h("optgroup", { label: "All" }, TYPES.filter((type) => !COMMON.includes(type)).map((type) => h("option", { value: type, text: type }))),
  );

  $("#palette").append(...PALETTE.map((entry) => h("button", {
    type: "button",
    class: "palette-item",
    draggable: "true",
    text: entry.label,
    title: entry.key,
    onclick: () => ctx.insert(entry),
    ondragstart: (event) => {
      event.dataTransfer.effectAllowed = "copy";
      event.dataTransfer.setData(PALETTE_TYPE, entry.key);
    },
  })));

  return {
    hotel: () => hotel.value,
    addType: () => typeSelect.value,
    pickBackdrop: () => file.click(),
    clearBackdrop: () => setBackdrop({ color: null, image: null, opacity: 1 }),
    forceState,
    tryToggle,
  };
};
