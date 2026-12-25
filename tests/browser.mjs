import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright-core";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DIST = path.join(ROOT, "dist");
export const OFFLINE = path.join(ROOT, "offline");
export const EDGE =
  process.env.EDGE_PATH || "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
export const ORIGIN = "http://christmas.test";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".txt": "text/plain; charset=utf-8",
};

/** Builds the current sources so a test can never pass against stale output. */
export function build({ offline = false } = {}) {
  const vite = path.join(ROOT, "node_modules", "vite", "bin", "vite.js");
  const args = [vite, "build"];
  if (offline) args.push("--config", "vite.offline.config.js");
  execFileSync(process.execPath, args, { cwd: ROOT, stdio: "inherit" });
}

export async function launchContext(options = {}) {
  const width = options.width || 1440;
  const height = options.height || 900;
  const profileDir = path.join(
    ROOT,
    ".cache",
    `profile-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`,
  );
  await fs.mkdir(profileDir, { recursive: true });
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
  const external = [];
  await context.route("**/*", async (route) => {
    const raw = route.request().url();
    if (!raw.startsWith(ORIGIN + "/")) {
      external.push(raw);
      await route.fulfill({ status: 403, contentType: "text/plain", body: "external requests are blocked in tests" });
      return;
    }
    const url = new URL(raw);
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === "/") pathname = "/index.html";
    served.push(pathname);
    const filePath = path.resolve(DIST, "." + pathname);
    if (!filePath.startsWith(DIST + path.sep)) {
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
  let cleaned = false;
  return {
    context,
    profileDir,
    served,
    external,
    async cleanup() {
      if (cleaned) return;
      cleaned = true;
      try {
        await context.close();
      } finally {
        await fs.rm(profileDir, { recursive: true, force: true });
      }
    },
  };
}

export async function newDiagnosticPage(harness, options = {}) {
  const page = await harness.context.newPage();
  const errors = [];
  const warnings = [];
  const pageErrors = [];
  const requests = [];
  if (options.init) await page.addInitScript(options.init);
  page.on("pageerror", (error) => {
    pageErrors.push(error.stack || error.message);
    errors.push(`pageerror: ${error.stack || error.message}`);
  });
  page.on("console", (message) => {
    const text = message.text();
    if (message.type() === "error") errors.push(`console.error: ${text}`);
    else if (message.type() === "warning") warnings.push(text);
  });
  page.on("request", (request) => requests.push(request.url()));
  return { page, errors, warnings, pageErrors, requests };
}

export async function openApp(page, query = "") {
  await page.goto(`${ORIGIN}/${query ? "?" + query : ""}`, { waitUntil: "load", timeout: 60000 });
  await waitReady(page);
}

export async function waitReady(page, timeout = 30000) {
  await page.waitForFunction(() => window.__christmas?.getState().ready, null, { timeout });
}

export async function state(page) {
  return page.evaluate(() => window.__christmas.getState());
}

export async function waitState(page, predicate, arg = null, timeout = 10000) {
  await page.waitForFunction(predicate, arg, { timeout });
  return state(page);
}

/** A DOM-level click that still emits the pointerdown a real click would. */
export async function domClick(page, selector) {
  await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) throw new Error(`Missing element: ${sel}`);
    el.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        cancelable: true,
        pointerId: 67,
        pointerType: "mouse",
        isPrimary: true,
        button: 0,
        buttons: 1,
      }),
    );
    el.click();
  }, selector);
}

export async function pressKey(page, key, options = {}) {
  await page.evaluate(
    ({ key, code, shiftKey }) => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          key,
          code: code || key,
          bubbles: true,
          cancelable: true,
          shiftKey: !!shiftKey,
        }),
      );
    },
    { key, ...options },
  );
}

export async function tap(page, x, y, options = {}) {
  await page.evaluate(
    ({ x, y, pointerType }) => {
      const stage = document.getElementById("stage");
      const base = {
        bubbles: true,
        cancelable: true,
        pointerId: 31,
        pointerType,
        isPrimary: true,
        button: 0,
      };
      stage.dispatchEvent(new PointerEvent("pointerdown", { ...base, buttons: 1, clientX: x, clientY: y }));
      window.dispatchEvent(new PointerEvent("pointerup", { ...base, buttons: 0, clientX: x, clientY: y }));
    },
    { x, y, pointerType: options.pointerType || "mouse" },
  );
}

export async function drag(page, x0, y0, x1, y1, options = {}) {
  const pointerType = options.pointerType || "mouse";
  const steps = options.steps || 5;
  await page.evaluate(
    ({ x0, y0, pointerType }) => {
      const stage = document.getElementById("stage");
      stage.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          cancelable: true,
          pointerId: 41,
          pointerType,
          isPrimary: true,
          button: 0,
          buttons: 1,
          clientX: x0,
          clientY: y0,
        }),
      );
    },
    { x0, y0, pointerType },
  );
  for (let i = 1; i <= steps; i++) {
    const x = x0 + ((x1 - x0) * i) / steps;
    const y = y0 + ((y1 - y0) * i) / steps;
    await page.waitForTimeout(options.stepMs || 18);
    await page.evaluate(
      ({ x, y, pointerType }) => {
        window.dispatchEvent(
          new PointerEvent("pointermove", {
            bubbles: true,
            cancelable: true,
            pointerId: 41,
            pointerType,
            isPrimary: true,
            button: 0,
            buttons: 1,
            clientX: x,
            clientY: y,
          }),
        );
      },
      { x, y, pointerType },
    );
  }
  await page.evaluate(
    ({ x1, y1, pointerType }) => {
      window.dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          cancelable: true,
          pointerId: 41,
          pointerType,
          isPrimary: true,
          button: 0,
          buttons: 0,
          clientX: x1,
          clientY: y1,
        }),
      );
    },
    { x1, y1, pointerType },
  );
}

export async function wheel(page, deltaY, options = {}) {
  await page.evaluate(
    ({ deltaY, deltaX, shiftKey }) => {
      window.dispatchEvent(
        new WheelEvent("wheel", {
          bubbles: true,
          cancelable: true,
          deltaY,
          deltaX: deltaX || 0,
          shiftKey: !!shiftKey,
        }),
      );
    },
    { deltaY, ...options },
  );
}

export async function waitIntroOrScene(page) {
  await page.waitForFunction(
    () => {
      const s = window.__christmas.getState();
      return s.cardHidden && !s.intro.active;
    },
    null,
    { timeout: 9000 },
  );
}

/** Closes the greeting card and skips the opening so a test starts in explore mode. */
export async function enterScene(page, { skipIntro = true } = {}) {
  await domClick(page, "#enterBtn");
  await page.waitForFunction(
    () => {
      const s = window.__christmas.getState();
      return !s.cardOpen && s.cardHidden;
    },
    null,
    { timeout: 5000 },
  );
  if (skipIntro) {
    const skipped = await page.evaluate(() => {
      const s = window.__christmas.getState();
      if (!s.intro.active) return false;
      window.__christmas.skipIntro();
      return true;
    });
    if (skipped) await page.waitForFunction(() => !window.__christmas.getState().intro.active, null, { timeout: 4000 });
  }
  await page.waitForFunction(() => window.__christmas.getState().sceneReady, null, { timeout: 5000 });
  await page.waitForTimeout(380);
}

export async function waitDirection(page, zh, timeout = 6000) {
  await page.waitForFunction((dir) => window.__christmas.getState().direction === dir, zh, { timeout });
}

export async function sampleFps(page, durationMs = 3000) {
  return page.evaluate(
    (duration) =>
      new Promise((resolve) => {
        const frames = [];
        let last = performance.now();
        const start = last;
        function tick(now) {
          frames.push(now - last);
          last = now;
          if (now - start < duration) requestAnimationFrame(tick);
          else {
            const sorted = frames.slice(1).sort((a, b) => a - b);
            const avg = sorted.reduce((a, b) => a + b, 0) / Math.max(1, sorted.length);
            resolve({
              frames: frames.length,
              fps: (frames.length * 1000) / (now - start),
              avgFrameMs: avg,
              p95FrameMs: sorted[Math.floor(sorted.length * 0.95)] || 0,
              maxFrameMs: sorted[sorted.length - 1] || 0,
            });
          }
        }
        requestAnimationFrame(tick);
      }),
    durationMs,
  );
}

export function isHardwareRenderer(renderer) {
  return !!renderer && !/swiftshader|llvmpipe|software|basic render/i.test(renderer);
}
