import { h } from "./dom.js";
import { layoutPath, manifest, snippet, titleOf } from "./export.js";
import { Workbench } from "./extension.js";
import { KEYS } from "./store.js";

export const SCRIPT_DELAY = 300;
const DEFAULT_VERSION = "1.0.0";

export const createPublish = (ctx, { name, version, exportPanel, files, js, scriptPanel, code, log, state, tryToggle }) => {
  const { app, store } = ctx;
  const meta = { name: "", version: "", ...store.get(KEYS.extension, {}) };
  name.value = meta.name;
  version.value = meta.version;
  const jsSnippet = () => snippet(app.layout, app.name);
  let workbench;
  const pack = (xml = ctx.xml()) => ({
    name: meta.name || titleOf(app.layout),
    version: meta.version || DEFAULT_VERSION,
    script: workbench.script.trim() ? workbench.script : jsSnippet(),
    path: layoutPath(app.layout, app.name),
    xml,
  });

  let scripted = "";
  const refreshScript = (xml = ctx.xml()) => {
    if (scriptPanel.hidden) return;
    const inputs = `${app.name}\n${xml}`;
    if (inputs === scripted) return;
    scripted = inputs;
    workbench.editor.placeholder = jsSnippet();
  };
  const refreshExport = (xml = ctx.xml()) => {
    if (exportPanel.hidden) return;
    const parts = pack(xml);
    const listed = manifest(parts);
    name.placeholder = titleOf(app.layout);
    files.replaceChildren(...["extension.json", listed.files[0], parts.path].map((file) => h("li", {}, h("code", { text: file }))));
    files.children[1].append(h("span", { class: "export-from", text: workbench.script.trim() ? "Extension" : "JS" }));
    js.value = jsSnippet();
  };
  for (const input of [name, version])
    input.addEventListener("input", () => {
      meta.name = name.value.trim();
      meta.version = version.value.trim();
      store.set(KEYS.extension, meta);
      refreshExport();
    });

  let scriptTimer = 0;
  let tryBefore = null;
  workbench = new Workbench({
    code,
    log,
    state,
    stage: ctx.stage,
    pack: () => pack(),
    onScript: (text) => {
      clearTimeout(scriptTimer);
      scriptTimer = setTimeout(() => store.set(KEYS.script, text), SCRIPT_DELAY);
    },
    onRunning: (id) => {
      store.set(KEYS.installed, id);
      if (id) {
        tryBefore ??= tryToggle.checked;
        tryToggle.checked = true;
      } else if (tryBefore != null) {
        tryToggle.checked = tryBefore;
        tryBefore = null;
      }
      ctx.canvas.setInteractive(tryToggle.checked);
    },
  });
  workbench.script = store.get(KEYS.script, "");

  return {
    workbench,
    pack,
    jsSnippet,
    refreshExport,
    refreshScript,
    fromLayout() {
      const made = jsSnippet();
      if (workbench.script.trim() && workbench.script !== made && !confirm("Replace the script?")) return;
      workbench.script = made;
      store.set(KEYS.script, made);
    },
  };
};
