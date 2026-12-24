import fs from "node:fs/promises";
import path from "node:path";
import {
  ROOT,
  ORIGIN,
  launchContext,
  newDiagnosticPage,
  waitForChristmas,
  debugState,
} from "./browser.mjs";

const previewDir = path.join(ROOT, "preview");
await fs.mkdir(previewDir, { recursive: true });

const seedArg = process.argv.find((arg) => arg.startsWith("--seed="));
const baseSeed = seedArg ? Number(seedArg.split("=")[1]) : 20261225;

async function seedMathRandom(page, seed) {
  await page.addInitScript((initialSeed) => {
    let a = initialSeed >>> 0;
    Math.random = function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }, seed);
}

async function snap(page, name) {
  const file = path.join(previewDir, name);
  await page.screenshot({ path: file, type: "jpeg", quality: 90 });
  console.log("saved", path.relative(ROOT, file));
}

async function captureDesktop() {
  const browser = await launchContext({ width: 1440, height: 900 });
  try {
    const { page, errors } = await newDiagnosticPage(browser.context);
    await seedMathRandom(page, baseSeed);
    await page.goto(`${ORIGIN}/`, { waitUntil: "load" });
    await waitForChristmas(page, 16);
    await page.waitForTimeout(1550);
    await snap(page, "greeting-desktop.jpg");

    await page.evaluate(() => document.querySelector("#enterBtn").click());
    await page.waitForFunction(() => window.__christmas.getState().cardHidden, null, { timeout: 4000 });
    await page.evaluate(() => window.__christmas.skipIntro());
    await page.waitForTimeout(1300);
    await snap(page, "tree-desktop.jpg");

    await page.evaluate(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
    });
    await page.waitForFunction(() => window.__christmas.getState().direction === "右侧", null, { timeout: 2500 });
    await page.waitForTimeout(700);
    await snap(page, "tree-side-desktop.jpg");

    await page.evaluate(async () => {
      const world = document.querySelector("#world");
      world.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          cancelable: true,
          pointerId: 5,
          pointerType: "mouse",
          button: 0,
          buttons: 1,
          clientX: 620,
          clientY: 370,
        })
      );
      window.dispatchEvent(
        new PointerEvent("pointermove", {
          bubbles: true,
          pointerId: 5,
          pointerType: "mouse",
          buttons: 1,
          clientX: 500,
          clientY: 492,
        })
      );
      await new Promise((resolve) => setTimeout(resolve, 180));
      window.dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          pointerId: 5,
          pointerType: "mouse",
          button: 0,
          buttons: 0,
          clientX: 500,
          clientY: 492,
        })
      );
    });
    await page.waitForTimeout(900);
    await snap(page, "tree-high-desktop.jpg");
    console.log("desktop errors", errors);
    const s = await debugState(page);
    console.log(
      "desktop state",
      JSON.stringify({
        angle: Number(s.angle.toFixed(3)),
        tilt: Number(s.tilt.toFixed(3)),
        direction: s.direction,
        fps: Number(s.fps.toFixed(1)),
        points: s.webgl.pointCount,
      })
    );
  } finally {
    await browser.cleanup();
  }
}

async function captureMobile() {
  const browser = await launchContext({
    width: 390,
    height: 844,
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  try {
    const { page, errors } = await newDiagnosticPage(browser.context);
    await seedMathRandom(page, baseSeed + 101);
    await page.goto(`${ORIGIN}/`, { waitUntil: "load" });
    await waitForChristmas(page, 16);
    await page.waitForTimeout(1550);
    await snap(page, "greeting-mobile.jpg");

    await page.evaluate(() => document.querySelector("#enterBtn").click());
    await page.waitForFunction(() => window.__christmas.getState().cardHidden, null, { timeout: 4000 });
    await page.evaluate(() => window.__christmas.skipIntro());
    await page.waitForTimeout(1300);
    await snap(page, "tree-mobile.jpg");

    await page.evaluate(async () => {
      const world = document.querySelector("#world");
      world.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          cancelable: true,
          pointerId: 9,
          pointerType: "touch",
          isPrimary: true,
          button: 0,
          buttons: 1,
          clientX: 330,
          clientY: 520,
        })
      );
      window.dispatchEvent(
        new PointerEvent("pointermove", {
          bubbles: true,
          pointerId: 9,
          pointerType: "touch",
          isPrimary: true,
          buttons: 1,
          clientX: 110,
          clientY: 520,
        })
      );
      await new Promise((resolve) => setTimeout(resolve, 180));
      window.dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          pointerId: 9,
          pointerType: "touch",
          isPrimary: true,
          button: 0,
          buttons: 0,
          clientX: 110,
          clientY: 520,
        })
      );
    });
    await page.waitForFunction(() => window.__christmas.getState().direction === "右侧", null, { timeout: 2500 });
    await page.waitForTimeout(650);
    await snap(page, "tree-side-mobile.jpg");
    console.log("mobile errors", errors);
  } finally {
    await browser.cleanup();
  }
}

await captureDesktop();
await captureMobile();
console.log("Preview capture complete.");
