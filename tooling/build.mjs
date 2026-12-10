import { cp, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { readWorkspace } from "../app/desk/workspace.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const destination = join(root, "dist");

async function entries(parent) {
  const paths = [];
  for (const entry of await readdir(join(root, parent), { withFileTypes: true })) {
    const path = parent + "/" + entry.name;
    if (entry.isDirectory()) paths.push(...await entries(path));
    else paths.push(path);
  }
  return paths.sort();
}

const fixture = JSON.parse(await readFile(join(root, "fixtures/workspace.json"), "utf8"));
readWorkspace(fixture);
const paths = [
  "index.html",
  ...await entries("app"),
  ...await entries("styles"),
  "fixtures/workspace.json",
];
const files = {};
for (const path of paths) {
  const source = join(root, path);
  if (path.endsWith(".js")) {
    const check = spawnSync(process.execPath, ["--check", source], { stdio: "inherit" });
    if (check.status !== 0) throw new Error("Syntax check failed: " + path);
  }
  const contents = await readFile(source);
  files[path] = createHash("sha256").update(contents).digest("hex");
}
await mkdir(destination, { recursive: true });
for (const path of paths) {
  const target = join(destination, path);
  await cp(join(root, path), target);
}
await writeFile(join(destination, "build-index.json"), JSON.stringify({ files }, null, 2) + "\n");
console.log("Built " + paths.length + " local assets into dist.");
