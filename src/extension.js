import { CodeEditor } from "./editor.js";
import { h } from "./dom.js";
import { bundle, fileSlug, manifest } from "./export.js";

const LIMIT = 500;
const POLL = 700;
const STICK = 24;
const WRAPPER_LINES = 1;

// openclient runs the script inside a one-line function wrapper, so error lines are one past the file's.
const scriptLine = (line) => Math.max(1, (line ?? WRAPPER_LINES + 1) - WRAPPER_LINES);

const show = (value) => {
  if (typeof value == "string") return value;
  if (value instanceof Error || (value && typeof value.stack == "string" && typeof value.message == "string")) return value.stack.includes(value.message) ? value.stack : `${value.message}\n${value.stack}`;
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
};

export class Workbench {
  constructor({ code, log, state, stage, pack, onScript, onRunning }) {
    this.stage = stage;
    this.pack = pack;
    this.onRunning = onRunning;
    this.state = state;
    this.log = log;
    this.id = null;
    this.seen = new Set();
    this.timer = 0;
    this.busy = false;
    this.catching = null;
    this.editor = new CodeEditor(code, { label: "Extension", onChange: onScript, onRun: () => this.run() });
  }

  get script() {
    return this.editor.value;
  }

  set script(text) {
    this.editor.value = text;
  }

  write(level, text) {
    const near = this.log.scrollHeight - this.log.scrollTop - this.log.clientHeight < STICK;
    const time = new Date().toTimeString().slice(0, 8);
    this.log.append(h("div", { class: `log-row is-${level}` }, h("span", { class: "log-time", text: time }), h("span", { class: "log-text", text })));
    while (this.log.childElementCount > LIMIT) this.log.firstElementChild.remove();
    if (near) this.log.scrollTop = this.log.scrollHeight;
  }

  clear() {
    this.log.replaceChildren();
  }

  console(level, args, uncaught = null) {
    if (!this.id && !this.busy && !["warn", "error"].includes(level)) return;
    if (uncaught && this.catching?.(uncaught)) return;
    const text = args.map(show).join(" ");
    if (this.id && (text.startsWith(`[${this.id}] `) || text.startsWith(`oc: extension ${this.id} failed`))) return;
    this.write(level === "debug" ? "log" : level, text);
  }

  status(text) {
    this.state.textContent = text;
    this.state.classList.toggle("is-bad", text === "Failed");
  }

  async run() {
    if (this.busy) return;
    const client = this.stage.client;
    const oc = client?.oc;
    if (!oc) return this.write("error", "Client not ready");
    if (typeof oc.extensions?.install != "function") return this.write("error", "This client cannot install extensions");
    this.busy = true;
    try {
      const pack = this.pack();
      if (/\bext\.ui\.layout\b/.test(pack.script) && typeof this.stage.glaze.ext?.ui?.layout != "function") this.write("error", "ext.ui.layout is missing in this client build");
      await this.remove();
      const { name, bytes } = bundle({ ...pack, id: `openglaze-${fileSlug(pack.name)}` });
      const file = manifest(pack).files[0];
      const thrown = [];
      const mine = (event) => event.type === "error" && (!event.filename || event.filename.startsWith("blob:") || event.filename.endsWith(`/${file}`));
      const catcher = (event) => mine(event) && thrown.push(event);
      client.addEventListener("error", catcher);
      this.catching = mine;
      let saved;
      try {
        saved = await oc.extensions.install([new client.File([bytes], name, { type: "application/zip" })], { temporary: true });
      } finally {
        this.catching = null;
        client.removeEventListener("error", catcher);
      }
      this.id = saved.id;
      this.seen.clear();
      for (const event of thrown) this.write("error", `${event.error ? `${event.error.name}: ${event.error.message}` : event.message} (${file}:${scriptLine(event.lineno)})`);
      if (thrown.length || (await this.errors())) {
        await this.remove();
        this.write("info", `Failed ${saved.id} ${saved.version}`.trim());
        return this.reset("Failed");
      }
      this.write("info", `Running ${saved.id} ${saved.version}`.trim());
      this.stage.setHidden(true);
      this.onRunning?.(saved.id);
      this.status("Running");
      this.watch();
    } catch (error) {
      this.write("error", show(error?.message ?? error));
      await this.remove();
      this.reset();
    } finally {
      this.busy = false;
    }
  }

  async remove() {
    clearInterval(this.timer);
    const oc = this.stage.client?.oc;
    const id = this.id;
    this.id = null;
    if (id && oc) await oc.extensions.remove(id).catch(() => {});
    return id;
  }

  reset(state = "") {
    this.stage.setHidden(false);
    this.onRunning?.(null);
    this.status(state);
  }

  async stop() {
    const id = await this.remove();
    this.reset();
    if (id) this.write("info", `Stopped ${id}`);
  }

  async errors() {
    const oc = this.stage.client?.oc;
    if (!this.id || !oc) return;
    const item = (await oc.extensions.list()).find((entry) => entry.id === this.id);
    if (!item) return 0;
    for (const error of item.errors ?? []) {
      const key = `${error.time}|${error.what}|${error.message}`;
      if (this.seen.has(key)) continue;
      this.seen.add(key);
      this.write("error", `${error.what}: ${error.message}`);
    }
    return item.errors?.length ?? 0;
  }

  watch() {
    clearInterval(this.timer);
    let failed = false;
    const poll = () =>
      this.errors().then(() => (failed = false), (error) => {
        if (!failed) this.write("warn", `Cannot read errors: ${error?.message ?? error}`);
        failed = true;
      });
    poll();
    this.timer = setInterval(poll, POLL);
  }

  ready(stale) {
    clearInterval(this.timer);
    this.id = stale;
    this.reset();
    return this.remove();
  }
}
