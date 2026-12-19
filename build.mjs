#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const USAGE = `usage: node build.mjs [--from <openclient folder>] [--download]
  --from <folder>   build ./client from an openclient source checkout (default ../openclient)
  --download        put the latest openclient release into ./client instead`;
const RELEASE = "https://github.com/habbolab/openclient/releases/latest/download/openclient.zip";

const root = fileURLToPath(new URL(".", import.meta.url));
const out = join(root, "client");
const run = (command, list, options = {}) => {
  const result = spawnSync(command, list, { stdio: "inherit", ...options });
  if (result.status !== 0) throw new Error(`${command} ${list.join(" ")} failed`);
};

const fromSource = (folder) => {
  if (!existsSync(join(folder, "openclient.mjs"))) throw new Error(`${folder} is not an openclient checkout; pass --from <folder> or --download`);
  rmSync(out, { recursive: true, force: true });
  run(process.execPath, [join(folder, "openclient.mjs"), "build", "--out", out], { cwd: folder });
};

const download = async () => {
  const response = await fetch(RELEASE);
  if (!response.ok) throw new Error(`${RELEASE}: HTTP ${response.status}`);
  const work = mkdtempSync(join(tmpdir(), "openglaze-"));
  try {
    const zip = join(work, "openclient.zip");
    writeFileSync(zip, Buffer.from(await response.arrayBuffer()));
    const unpacked = join(work, "unpacked");
    run("unzip", ["-q", zip, "-d", unpacked]);
    const find = (folder) => (existsSync(join(folder, "launcher.js")) ? folder : readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => find(join(folder, entry.name))).find(Boolean));
    const found = find(unpacked);
    if (!found) throw new Error("the release has no launcher.js");
    rmSync(out, { recursive: true, force: true });
    cpSync(found, out, { recursive: true });
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
};

try {
  const { values } = parseArgs({ strict: true, options: { from: { type: "string" }, download: { type: "boolean" }, help: { type: "boolean", short: "h" } } });
  if (values.help) {
    console.log(USAGE);
  } else {
    if (values.from != null && values.download) throw new Error("--from and --download cannot be used together");
    if (values.from === "") throw new Error("--from needs a folder");
    if (values.download) await download();
    else fromSource(resolve(values.from ?? join(root, "..", "openclient")));
    console.log(`client ready: ${out}`);
  }
} catch (error) {
  console.error(error.message);
  if (error.code?.startsWith("ERR_PARSE_ARGS")) console.error(USAGE);
  process.exitCode = 1;
}
