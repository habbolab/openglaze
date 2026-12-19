import { h } from "./dom.js";
import { MARK, find, serialize, visibleOf } from "./model.js";
import { STATES } from "./schema.js";

const POLL = 250;
const DEADLINE = 90000;
const ID = "openglaze";

const RAW = /(\$\{|%24%7B)([^}"]*?)(\}|%7D)/gi;
const propText = (prop) => {
  const { value, type } = prop;
  if (value == null) return "";
  if (type === "hex") return `0x${(Number(value) >>> 0).toString(16).padStart(8, "0")}`;
  if (type === "Array") return [...value].join(",");
  return typeof value == "object" ? "" : String(value);
};

const exists = (address) => fetch(address, { method: "HEAD", cache: "no-store" }).then((r) => r.ok).catch(() => false);

const helper = (win) => {
  const ext = () => win.oc.extension(ID);
  return {
    get ext() {
      return ext();
    },
    get ready() {
      const ui = ext().ui;
      return Boolean(ui?.windowManager && ui.desktop() && win.oc.waiting);
    },
    build: (xml) => ext().ui.build(xml),
    desktop: () => ext().ui.desktop(),
    rectangle(window) {
      const rect = { x: 0, y: 0, width: 0, height: 0 };
      window.getGlobalRectangle(rect);
      return rect;
    },
  };
};

const fonts = (base) => {
  if (document.querySelector("link[data-fonts]")) return;
  document.head.append(h("link", { rel: "stylesheet", href: `${base}extensions/start/fonts.css`, "data-fonts": "" }));
};

export class Stage {
  constructor(el, { onSelect, onStatus, onError, onReady, onConsole }) {
    this.onSelect = onSelect;
    this.onStatus = onStatus;
    this.onError = onError;
    this.onReady = onReady;
    this.onConsole = onConsole;
    this.hidden = false;
    this.localised = true;
    this.frame = h("iframe", { class: "stage-frame", title: "Client", tabindex: "-1" });
    this.el = h("div", { class: "stage" }, this.frame);
    el.append(this.el);
    this.layout = null;
    this.built = [];
    this.windows = new Map();
    this.skins = new Map();
    this.glaze = null;
    this.timer = 0;
    this.run = 0;
    this.heard = new WeakSet();
    this.peek = new Map();
    this.states = new Map();
    this.press = (event) => this.pick(event);
    this.pointer = null;
    this.track = (event) => {
      const scale = this.scale();
      this.pointer = { x: event.clientX / scale, y: event.clientY / scale };
    };
    this.untrack = (event) => event.relatedTarget || (this.pointer = null);
  }

  async load(hotel) {
    const run = ++this.run;
    clearInterval(this.timer);
    this.glaze = null;
    this.built = [];
    this.windows.clear();
    this.skins.clear();
    this.hidden = false;
    this.onStatus("Starting");
    const base = (await exists("client/launcher.js")) ? "client/" : (await exists("../openclient/launcher.js")) ? "../openclient/" : null;
    if (run !== this.run) return;
    if (!base) return this.onStatus("No client: node build.mjs", true);
    fonts(base);
    try {
      delete this.frame.contentWindow?.oc;
    } catch {}
    this.frame.hidden = false;
    this.frame.src = `${base}index.html?embed&hotel=${encodeURIComponent(hotel)}`;
    const started = Date.now();
    const timer = setInterval(() => this.poll(run, timer, started), POLL);
    this.timer = timer;
  }

  fail(timer, text, error) {
    clearInterval(timer);
    this.onStatus(text, true);
    if (error) this.onError(error);
  }

  poll(run, timer, started) {
    if (run !== this.run) return clearInterval(timer);
    const win = this.frame.contentWindow;
    let oc;
    try {
      oc = win?.oc;
    } catch {}
    const late = Date.now() - started > DEADLINE;
    if (!oc) return late && this.fail(timer, "Client failed");
    if (typeof oc.extension != "function" || win.document.querySelector(".oc-start")) {
      this.frame.hidden = true;
      return this.fail(timer, "Client too old");
    }
    let glaze;
    try {
      glaze = helper(win);
      if (!glaze.ready) return late && this.fail(timer, "Client failed");
    } catch (error) {
      return late && this.fail(timer, "Client failed", error);
    }
    clearInterval(timer);
    this.glaze = glaze;
    win.addEventListener("pointerdown", this.press, true);
    win.addEventListener("pointermove", this.track, true);
    win.addEventListener("pointerout", this.untrack, true);
    this.listen(win);
    this.onStatus("Ready");
    if (this.layout) this.render(this.layout);
    Promise.resolve().then(() => this.onReady?.()).catch((error) => this.onError(error));
  }

  listen(win) {
    if (!this.onConsole || this.heard.has(win.console)) return;
    this.heard.add(win.console);
    for (const level of ["log", "info", "warn", "error", "debug"]) {
      const original = win.console[level];
      win.console[level] = (...args) => {
        original.apply(win.console, args);
        this.onConsole(level, args);
      };
    }
    win.addEventListener("error", (event) => this.onConsole("error", [event.error ?? event.message], event));
    win.addEventListener("unhandledrejection", (event) => this.onConsole("error", [event.reason], event));
  }

  get client() {
    return this.glaze ? this.frame.contentWindow : null;
  }

  setHidden(on) {
    this.hidden = on;
    for (const { win } of this.built) if (!win.disposed) win.visible = !on;
    this.preview();
  }

  setLocalised(on) {
    this.localised = on;
    if (this.layout) this.render(this.layout);
  }

  get ready() {
    return Boolean(this.glaze);
  }

  render(layout) {
    this.layout = layout;
    if (!this.glaze) return false;
    const made = [];
    const fresh = [];
    try {
      for (const root of layout.kids ?? []) {
        const source = serialize(layout, { mark: true, only: root });
        const xml = this.localised ? source : source.replace(RAW, "$2");
        const same = this.built.find((old) => old.id === root.id && old.xml === xml && !old.win.disposed);
        if (same) {
          made.push(same);
          continue;
        }
        const win = this.glaze.build(xml);
        if (!win) continue;
        const item = { id: root.id, win, xml, x: root.attrs.x, y: root.attrs.y };
        made.push(item);
        fresh.push(item);
      }
    } catch (error) {
      for (const item of fresh) item.win.dispose?.();
      this.onError(error);
      return false;
    }
    const desktop = this.glaze.desktop();
    for (const item of fresh) {
      const before = this.built.find((old) => old.id === item.id);
      const keep = before && before.x === item.x && before.y === item.y && !before.win.disposed;
      desktop.addChild(item.win);
      if (this.hidden) item.win.visible = false;
      if (keep) {
        item.win.x = before.win.x;
        item.win.y = before.win.y;
      }
    }
    for (const old of this.built) if (!made.includes(old)) old.win.dispose?.();
    this.built = made;
    this.index();
    if (fresh.length) this.preview();
    this.onError(null);
    return fresh.length > 0;
  }

  live(id) {
    const win = this.glaze ? this.element(id) : null;
    return win && !win.disposed ? win : null;
  }

  show(id) {
    const win = this.live(id);
    if (!win) return;
    const root = this.built.some((item) => item.win === win);
    win.visible = !(root && this.hidden) && (this.peek.get(id) ?? visibleOf(find(this.layout, id)?.node));
  }

  preview() {
    for (const id of this.peek.keys()) this.show(id);
    for (const [id, mask] of this.states) for (const [, bit] of STATES) if (mask & bit) this.live(id)?.setStateFlag(bit, true);
  }

  setPeek(id, visible) {
    if (visible == null) this.peek.delete(id);
    else this.peek.set(id, visible);
    this.show(id);
  }

  setState(id, bit, on) {
    const mask = ((this.states.get(id) ?? 0) & ~bit) | (on ? bit : 0);
    if (mask) this.states.set(id, mask);
    else this.states.delete(id);
    this.live(id)?.setStateFlag(bit, on);
  }

  clearPreview() {
    this.peek.clear();
    this.states.clear();
  }

  async shot(id) {
    const target = this.glaze && !this.hidden ? this.element(id) : null;
    const root = target && this.built.find((item) => item.win === target || item.win.findChildByTag(`${MARK}${id}`))?.win;
    if (!root) return null;
    const outer = this.glaze.rectangle(root);
    const inner = this.glaze.rectangle(target);
    const BitmapData = this.frame.contentWindow.oc.class("BitmapData");
    const bitmap = new BitmapData(Math.max(1, Math.ceil(outer.width)), Math.max(1, Math.ceil(outer.height)), true, 0);
    try {
      bitmap.draw(root.getGraphicContext(true));
      const out = h("canvas", { width: Math.max(1, Math.round(inner.width)), height: Math.max(1, Math.round(inner.height)) });
      out.getContext("2d").drawImage(bitmap.getSyncedSurfaceCanvas(), Math.round(outer.x - inner.x), Math.round(outer.y - inner.y));
      return await new Promise((done) => out.toBlob(done, "image/png"));
    } finally {
      bitmap.dispose();
    }
  }

  index() {
    this.windows.clear();
    const visit = (win) => {
      for (const tag of win.tags ?? []) if (tag.startsWith(MARK)) this.windows.set(tag.slice(MARK.length), win);
      for (let at = 0; at < win.numChildren; at++) visit(win.getChildAt(at));
    };
    for (const { win } of this.built) if (!win.disposed) visit(win);
  }

  element(id) {
    const win = this.windows.get(id);
    return win && !win.disposed ? win : null;
  }

  rect(id) {
    const target = this.glaze && !this.hidden ? this.element(id) : null;
    return target && !target.disposed ? this.glaze.rectangle(target) : null;
  }

  shown(id) {
    for (let win = this.element(id); win && !win.disposed; win = win.parent) {
      if (!win.visible) return false;
      if (win === this.glaze?.desktop()) break;
    }
    return true;
  }

  origin(id) {
    const target = this.glaze && !this.hidden ? this.element(id) : null;
    if (!target) return null;
    const holder = target.content ?? target;
    return this.glaze.rectangle(holder);
  }

  skin(id, tag) {
    if (!this.glaze) return null;
    if (!this.skins.has(tag)) {
      const found = this.glaze.ext.ui.styles?.(tag);
      if (!found) return null;
      this.skins.set(tag, found);
    }
    const { list: styles, themeOf, convert } = this.skins.get(tag);
    const win = this.element(id);
    const live = win ? { style: win.style, color: win.color, blend: win.blend, background: win.background, clipping: win.clipping, treshold: win.mouseThreshold, limits: win.limits } : null;
    let props = null;
    try {
      if (live) props = win.properties.map((prop) => ({ key: prop.key, type: prop.type, value: propText(prop), range: Array.isArray(prop.range) ? prop.range.map(String) : null }));
    } catch {}
    return { styles, live, props, themeOf, convert };
  }

  root(id) {
    return this.built.find((item) => item.id === id)?.win ?? null;
  }

  scale() {
    const desktop = this.glaze?.desktop();
    return desktop?.width ? this.frame.clientWidth / desktop.width : 1;
  }

  hits(x, y) {
    const found = [];
    if (!this.glaze) return found;
    const visit = (win) => {
      if (!win.visible) return;
      const rect = this.glaze.rectangle(win);
      if (x < rect.x || y < rect.y || x >= rect.x + rect.width || y >= rect.y + rect.height) return;
      const mark = (win.tags ?? []).find((tag) => tag.startsWith(MARK));
      if (mark) found.push(mark.slice(MARK.length));
      for (let at = 0; at < win.numChildren; at++) visit(win.getChildAt(at));
    };
    const roots = new Set(this.built.map((item) => item.win));
    const desktop = this.glaze.desktop();
    for (let at = desktop.numChildren - 1; at >= 0 && !found.length; at--) {
      const win = desktop.getChildAt(at);
      if (roots.has(win) && !win.disposed) visit(win);
    }
    return found;
  }

  pick(event) {
    if (event.button !== 0) return;
    const scale = this.scale();
    const hit = this.hits(event.clientX / scale, event.clientY / scale).at(-1);
    if (hit) this.onSelect(hit);
  }
}
