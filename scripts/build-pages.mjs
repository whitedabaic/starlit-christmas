import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");

if (path.dirname(dist) !== root || path.basename(dist) !== "dist") {
  throw new Error("Refusing to clear an unexpected output path.");
}
await fs.rm(dist, { recursive: true, force: true });
await fs.mkdir(path.join(dist, "js"), { recursive: true });

const rootFiles = [
  "index.html",
  "styles.css",
  "favicon.svg",
  "616fdeb49ca839d69a13c75aad879793.txt",
];
const scriptFiles = ["utils.js", "backdrop.js", "tree.js", "effects.js", "music.js", "main.js"];

for (const name of rootFiles) {
  await fs.copyFile(path.join(root, name), path.join(dist, name));
}
for (const name of scriptFiles) {
  await fs.copyFile(path.join(root, "js", name), path.join(dist, "js", name));
}

console.log(`Cloudflare Pages publish folder ready: ${dist}`);
console.log([...rootFiles, ...scriptFiles.map((name) => `js/${name}`)].join("\n"));
