import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const EDGE =
  process.env.EDGE_PATH || "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
export const ORIGIN = "http://christmas.test";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".json": "application/json; charset=utf-8",
};

export async function launchContext(options = {}) {
  const width = options.width || 1440;
  const height = options.height || 900;
  const cacheDir = path.join(ROOT, ".cache");
  await fs.mkdir(cacheDir, { recursive: true });
  const profileDir = path.join(cacheDir, `profile-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  await fs.mkdir(profileDir, { recursive: false });

  const args = [
    "--enable-gpu",
    "--use-angle=d3d11",
    "--ignore-gpu-blocklist",
    "--enable-webgl",
    "--disable-software-rasterizer",
    "--disable-features=Translate,MediaRouter",
    "--no-first-run",
    "--no-default-browser-check",
  ];

  let context;
  try {
    context = await chromium.launchPersistentContext(profileDir, {
      executablePath: EDGE,
      headless: true,
      args,
      viewport: { width, height },
      screen: { width, height },
      deviceScaleFactor: options.deviceScaleFactor || 1,
      hasTouch: !!options.hasTouch,
      isMobile: !!options.isMobile,
      locale: "zh-CN",
      timezoneId: "Asia/Shanghai",
      colorScheme: "dark",
      reducedMotion: options.reducedMotion || "no-preference",
    });
  } catch (error) {
    await fs.rm(profileDir, { recursive: true, force: true });
    throw error;
  }

  const served = [];
  await context.route(`${ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === "/") pathname = "/index.html";
    served.push(pathname);
    if (pathname === "/favicon.ico") {
      await route.fulfill({ status: 200, contentType: "image/svg+xml", body: "<svg xmlns='http://www.w3.org/2000/svg'/>" });
      return;
    }
    const filePath = path.resolve(ROOT, "." + pathname);
    if (!filePath.startsWith(ROOT + path.sep)) {
      await route.fulfill({ status: 403, body: "forbidden" });
      return;
    }
    try {
      const body = await fs.readFile(filePath);
      await route.fulfill({
        status: 200,
        contentType: MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream",
        body,
      });
    } catch {
      await route.fulfill({ status: 404, contentType: "text/plain", body: "not found" });
    }
  });

  return {
    context,
    profileDir,
    served,
    async cleanup() {
      try {
        await context.close();
      } finally {
        await fs.rm(profileDir, { recursive: true, force: true });
      }
    },
  };
}

export async function newDiagnosticPage(context) {
  const page = await context.newPage();
  const errors = [];
  const warnings = [];
  const requests = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.stack || error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console.error: ${message.text()}`);
    if (message.type() === "warning") warnings.push(`console.warn: ${message.text()}`);
  });
  page.on("request", (request) => requests.push(request.url()));
  return { page, errors, warnings, requests };
}

export async function waitForChristmas(page, minFrames = 8, timeout = 15000) {
  await page.waitForFunction(
    (frames) => {
      const api = window.__christmas;
      return !!(api && api.getState().totalFrames >= frames);
    },
    minFrames,
    { timeout }
  );
}

export async function debugState(page) {
  return page.evaluate(() => window.__christmas.getState());
}
