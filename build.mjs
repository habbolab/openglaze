#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const USAGE = `usage: node build.mjs [--from <openclient folder>] [--download]
  --from <folder>   build ./client from an openclient source checkout (default ../openclient)
  --download        put the latest openclient release into ./client instead`;
const RELEASE = "https://github.com/habbolab/openclient/releases/latest/download/openclient.zip";

const root = fileURLToPath(new URL(".", import.meta.url));
const out = join(root, "client");
const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const fail = (message) => {
  console.error(message);
  process.exit(1);
};
const run = (command, list, options = {}) => {
  const result = spawnSync(command, list, { stdio: "inherit", ...options });
  if (result.status !== 0) fail(`${command} ${list.join(" ")} failed`);
};

if (args.includes("--help") || args.includes("-h")) {
  console.log(USAGE);
  process.exit(0);
}

const fromSource = (folder) => {
  if (!existsSync(join(folder, "openclient.mjs"))) fail(`${folder} is not an openclient checkout; pass --from <folder> or --download`);
  rmSync(out, { recursive: true, force: true });
  run(process.execPath, [join(folder, "openclient.mjs"), "build", "--out", out], { cwd: folder });
};

const download = async () => {
  const response = await fetch(RELEASE);
  if (!response.ok) fail(`${RELEASE}: HTTP ${response.status}`);
  const work = mkdtempSync(join(tmpdir(), "openglaze-"));
  try {
    const zip = join(work, "openclient.zip");
    writeFileSync(zip, Buffer.from(await response.arrayBuffer()));
    const unpacked = join(work, "unpacked");
    run("unzip", ["-q", zip, "-d", unpacked]);
    const find = (folder) => (existsSync(join(folder, "launcher.js")) ? folder : readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => find(join(folder, entry.name))).find(Boolean));
    const found = find(unpacked);
    if (!found) fail("the release has no launcher.js");
    rmSync(out, { recursive: true, force: true });
    cpSync(found, out, { recursive: true });
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
};

if (args.includes("--download")) await download();
else fromSource(resolve(option("--from") ?? join(root, "..", "openclient")));
console.log(`client ready: ${out}`);
