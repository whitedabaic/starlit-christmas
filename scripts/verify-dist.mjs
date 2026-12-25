import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const html = await fs.readFile(path.join(dist, "index.html"), "utf8");
assert(html.includes("assets/"), "dist/index.html is not a Vite build");
assert(!/https?:\/\//i.test(html), "index.html contains a remote URL");
assert(!/js\/(tree|main|effects|backdrop)\.js/.test(html), "legacy scripts must not be shipped");
assert(!/https?:\/\//i.test(await fs.readFile(path.join(dist, "_headers"), "utf8")), "headers file contains a remote URL");

const headers = await fs.readFile(path.join(dist, "_headers"), "utf8");
assert(headers.includes("Content-Security-Policy"), "_headers is missing a CSP");
assert(headers.includes("immutable"), "_headers is missing asset caching");

const assets = await fs.readdir(path.join(dist, "assets"));
for (const name of assets) {
  assert(/\.(js|css|svg|woff2|png|jpg|webp)$/.test(name), `unexpected deployment asset: ${name}`);
  assert(!name.endsWith(".map"), `source map leaked into dist: ${name}`);
}
assert(assets.some((n) => n.endsWith(".js")), "missing JS bundle");
assert(assets.some((n) => n.endsWith(".css")), "missing CSS bundle");
assert(assets.some((n) => n.endsWith(".woff2")), "missing local font");
assert((await fs.stat(path.join(dist, "616fdeb49ca839d69a13c75aad879793.txt"))).isFile(), "site verification token missing");
assert((await fs.stat(path.join(dist, "favicon.svg"))).isFile(), "favicon missing");

for (const file of ["index.html", ...assets.map((a) => `assets/${a}`)]) {
  const body = await fs.readFile(path.join(dist, file));
  console.log(`${file.padEnd(56)} ${(body.length / 1024).toFixed(1).padStart(8)} KiB  ${(zlib.gzipSync(body).length / 1024).toFixed(1).padStart(7)} KiB gzip`);
}

await fs.access(path.join(root, "offline", "index.html")).then(
  () => console.log("offline/index.html present (single-file fallback build)"),
  () => console.log("offline/index.html not built in this run (optional for Pages upload)"),
);
console.log("dist verified: Cloudflare Pages can upload this folder as-is.");
