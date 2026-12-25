import fs from "node:fs/promises";
import path from "node:path";
import {
  ROOT,
  build,
  launchContext,
  newDiagnosticPage,
  openApp,
  state,
  domClick,
  pressKey,
  tap,
  enterScene,
  waitDirection,
  waitReady,
} from "./browser.mjs";

const previewDir = path.join(ROOT, "preview");
await fs.mkdir(previewDir, { recursive: true });
const seedArg = process.argv.find((a) => a.startsWith("--seed="));
const seed = seedArg ? Number(seedArg.split("=")[1]) : 20261225;
const query = `seed=${seed}`;

build();

async function snap(page, name) {
  const file = path.join(previewDir, name);
  await page.screenshot({ path: file, type: "jpeg", quality: 91 });
  console.log("saved", path.relative(ROOT, file));
}

async function starShot(page, name, timeout = 16000) {
  const s = await state(page);
  const star = s.starScreen;
  if (!star.visible) throw new Error("Star is off-screen before wish capture");
  await tap(page, star.x, star.y);
  await page.waitForFunction(() => window.__christmas.getState().magic.active, null, { timeout: 15000 });
  await page.waitForFunction(
    () => {
      const x = window.__christmas.getState();
      return x.magic.active && x.magic.time > 7.75 && x.starWish.textOpacity > 0.9;
    },
    null,
    { timeout },
  );
  await page.waitForTimeout(160);
  await snap(page, name);
  await page.evaluate(() => window.__christmas.skipWish());
  await page.waitForFunction(() => !window.__christmas.getState().magic.active, null, { timeout: 5000 });
  await page.waitForTimeout(550);
}

async function captureDesktop() {
  const harness = await launchContext({ width: 1440, height: 900 });
  try {
    const diagnostic = await newDiagnosticPage(harness);
    const { page, errors, pageErrors } = diagnostic;
    await openApp(page, query);
    await page.waitForTimeout(850);
    await snap(page, "greeting-desktop.jpg");

    await domClick(page, "#enterBtn");
    await page.waitForFunction(() => {
      const x = window.__christmas.getState();
      return !x.cardOpen && x.cardHidden;
    }, null, { timeout: 15000 });
    await page.waitForTimeout(1350);
    await snap(page, "intro-desktop.jpg");
    await page.evaluate(() => window.__christmas.skipIntro());
    await page.waitForFunction(() => !window.__christmas.getState().intro.active, null, { timeout: 5000 });
    // Let the opening settle before the calm poster frame.
    await page.waitForTimeout(4300);
    await snap(page, "tree-desktop.jpg");

    await page.evaluate(() => window.__christmas.fireBackground());
    await page.waitForTimeout(1350);
    await snap(page, "fireworks-desktop.jpg");
    await page.waitForTimeout(2400);

    const targets = await page.evaluate(() => window.__christmas.getGiftTargets());
    const gift = targets.find((t) => t.frontFacing) || targets.find((t) => t.pickType === "gift");
    if (gift) {
      await tap(page, gift.x, gift.y);
      await page.waitForFunction(() => window.__christmas.getState().giftNoteOpen, null, { timeout: 7000 });
      await page.waitForTimeout(180);
      await snap(page, "gift-open-desktop.jpg");
      await domClick(page, "#giftNoteClose");
      await page.waitForFunction(() => {
        const x = window.__christmas.getState();
        return !x.giftNoteOpen && x.giftIndexOpen < 0 && x.gifts.lidOpen < 0.2;
      }, null, { timeout: 4000 });
    }

    await pressKey(page, "ArrowRight");
    await waitDirection(page, "右侧");
    await page.waitForTimeout(900);
    await snap(page, "tree-side-desktop.jpg");

    for (let i = 0; i < 5; i++) await pressKey(page, "ArrowUp");
    await page.waitForTimeout(1300);
    await snap(page, "tree-top-desktop.jpg");

    await pressKey(page, "ArrowLeft");
    for (let i = 0; i < 5; i++) await pressKey(page, "ArrowDown");
    await page.waitForTimeout(1500);
    await starShot(page, "wish-heart-desktop.jpg");

    await page.evaluate(() => window.__christmas.setQualityMode("low"));
    await page.waitForFunction(() => window.__christmas.getState().renderer.tier === "low", null, { timeout: 30000 });
    await page.waitForTimeout(1200);
    await snap(page, "low-tier-desktop.jpg");

    console.log("desktop errors", pageErrors, errors);
  } finally {
    await harness.cleanup();
  }
}

async function captureMobilePortrait() {
  const harness = await launchContext({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  try {
    const diagnostic = await newDiagnosticPage(harness);
    const { page, errors, pageErrors } = diagnostic;
    await openApp(page, query);
    await page.waitForTimeout(850);
    await snap(page, "greeting-mobile.jpg");
    await enterScene(page, { skipIntro: true });
    await page.waitForTimeout(650);
    await snap(page, "tree-mobile.jpg");
    await starShot(page, "wish-heart-mobile.jpg");
    console.log("mobile errors", pageErrors, errors);
  } finally {
    await harness.cleanup();
  }
}

async function captureMobileLandscape() {
  const harness = await launchContext({ width: 844, height: 390, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  try {
    const diagnostic = await newDiagnosticPage(harness);
    const { page, errors, pageErrors } = diagnostic;
    await openApp(page, query);
    await page.waitForTimeout(700);
    await enterScene(page, { skipIntro: true });
    await page.waitForTimeout(750);
    await snap(page, "tree-landscape-mobile.jpg");
    console.log("landscape errors", pageErrors, errors);
  } finally {
    await harness.cleanup();
  }
}

async function captureReduced() {
  const harness = await launchContext({ width: 1440, height: 900, reducedMotion: "reduce" });
  try {
    const diagnostic = await newDiagnosticPage(harness);
    const { page, errors, pageErrors } = diagnostic;
    await openApp(page, query);
    await page.waitForTimeout(500);
    await enterScene(page, { skipIntro: true });
    await page.waitForTimeout(500);
    const star = (await state(page)).starScreen;
    await tap(page, star.x, star.y);
    await page.waitForFunction(() => {
      const x = window.__christmas.getState();
      return x.magic.active && x.magic.textOpacity > 0.85;
    }, null, { timeout: 15000 });
    await page.waitForTimeout(220);
    await snap(page, "wish-heart-reduced.jpg");
    await page.evaluate(() => window.__christmas.skipWish());
    console.log("reduced errors", pageErrors, errors);
  } finally {
    await harness.cleanup();
  }
}

await captureDesktop();
await captureMobilePortrait();
await captureMobileLandscape();
await captureReduced();
console.log("Preview capture complete.");
