import { h } from "./dom.js";
import { MARK, serialize } from "./model.js";

const POLL = 250;
const ID = "openglaze";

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
    this.frame = h("iframe", { class: "stage-frame", title: "Client", tabindex: "-1" });
    this.el = h("div", { class: "stage" }, this.frame);
    el.append(this.el);
    this.layout = null;
    this.built = [];
    this.glaze = null;
    this.timer = 0;
    this.press = (event) => this.pick(event);
  }

  async load(hotel) {
    clearInterval(this.timer);
    this.glaze = null;
    this.built = [];
    this.hidden = false;
    this.onStatus("Starting");
    const base = (await exists("client/launcher.js")) ? "client/" : (await exists("../openclient/launcher.js")) ? "../openclient/" : null;
    if (!base) return this.onStatus("No client: node build.mjs", true);
    fonts(base);
    try {
      delete this.frame.contentWindow?.oc;
    } catch {}
    this.frame.hidden = false;
    this.frame.src = `${base}index.html?embed&hotel=${encodeURIComponent(hotel)}`;
    this.timer = setInterval(() => this.poll(), POLL);
  }

  poll() {
    const win = this.frame.contentWindow;
    let glaze;
    try {
      if (!win?.oc) return;
      if (typeof win.oc.extension != "function" || win.document.querySelector(".oc-start")) {
        clearInterval(this.timer);
        this.frame.hidden = true;
        return this.onStatus("Client too old", true);
      }
      glaze = helper(win);
      if (!glaze.ready) return;
    } catch {
      return;
    }
    clearInterval(this.timer);
    this.glaze = glaze;
    win.addEventListener("pointerdown", this.press, true);
    this.listen(win);
    this.onStatus("Ready");
    if (this.layout) this.render(this.layout);
    this.onReady?.();
  }

  listen(win) {
    if (!this.onConsole) return;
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
  }

  get ready() {
    return Boolean(this.glaze);
  }

  render(layout) {
    this.layout = layout;
    if (!this.glaze) return;
    const made = [];
    const fresh = [];
    try {
      for (const root of layout.kids ?? []) {
        const xml = serialize(layout, { mark: true, only: root });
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
      return;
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
    this.onError(null);
  }

  element(id) {
    for (const { win } of this.built) {
      if (win.disposed) continue;
      if ((win.tags ?? []).includes(`${MARK}${id}`)) return win;
      const found = win.findChildByTag(`${MARK}${id}`);
      if (found) return found;
    }
    return null;
  }

  rect(id) {
    const target = this.glaze && !this.hidden ? this.element(id) : null;
    return target && !target.disposed ? this.glaze.rectangle(target) : null;
  }

  origin(id) {
    const target = this.glaze && !this.hidden ? this.element(id) : null;
    if (!target) return null;
    const holder = target.content ?? target;
    return this.glaze.rectangle(holder);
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
    for (const { win } of [...this.built].reverse()) {
      if (win.disposed) continue;
      visit(win);
      if (found.length) break;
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
