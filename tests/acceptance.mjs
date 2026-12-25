import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  ROOT,
  DIST,
  OFFLINE,
  build,
  launchContext,
  newDiagnosticPage,
  openApp,
  state,
  domClick,
  pressKey,
  tap,
  drag,
  wheel,
  enterScene,
  waitDirection,
  sampleFps,
  isHardwareRenderer,
} from "./browser.mjs";
import { GIFT_WISHES, wishFor } from "../src/content.js";
import { QUALITY, QualityPolicy, effectiveDpr, pickStartingTier } from "../src/core/quality.js";

const results = [];
const metrics = {};

async function step(name, fn) {
  const started = Date.now();
  try {
    const value = await fn();
    results.push({ name, ok: true, ms: Date.now() - started });
    console.log(`PASS  ${name}  (${Date.now() - started} ms)`);
    return value;
  } catch (error) {
    results.push({ name, ok: false, ms: Date.now() - started, error: error.message });
    console.log(`FAIL  ${name}\n      ${error.stack || error.message}`);
    throw error;
  }
}

function assertDom(condition, message) {
  assert.ok(condition, message);
}

function policyUnitTests() {
  assert.equal(pickStartingTier({ isMobile: false, hardware: { renderer: "NVIDIA RTX" } }), "high");
  assert.equal(pickStartingTier({ isMobile: true, hardware: { renderer: "Adreno" } }), "low");
  assert.equal(pickStartingTier({ isMobile: false, hardware: { renderer: "Google SwiftShader" } }), "low");
  const changes = [];
  const policy = new QualityPolicy("high", { auto: true, onTier: (tier, info) => changes.push([tier, info.reason]) });
  policy.pushWindow(24, 1000);
  assert.equal(policy.tier, "high", "one slow 2s window must not downgrade immediately");
  policy.pushWindow(25, 2000);
  assert.equal(policy.tier, "medium", "two slow windows downgrade one tier");
  for (let i = 0; i < 3; i++) policy.pushWindow(60, 3000 + i * 1000);
  assert.equal(policy.tier, "medium", "cooldown prevents an instant bounce");
  for (let i = 0; i < 5; i++) policy.pushWindow(60, 50000 + i * 2000);
  assert.equal(policy.tier, "medium", "upgrade needs six good windows");
  policy.pushWindow(60, 60000);
  assert.equal(policy.tier, "high", "long stable 60fps window upgrades");
  assert.ok(changes.some((c) => c[0] === "medium" && c[1] === "slow"));
  const phone = new QualityPolicy("low", { auto: true, allowUpgrade: false });
  for (let i = 0; i < 10; i++) phone.pushWindow(60, 10000 + i * 2000);
  assert.equal(phone.tier, "low", "phones stay on the smooth default instead of auto-upgrading back into lag");
  const manual = new QualityPolicy("high", { auto: true });
  manual.setAuto(false);
  manual.setManual("low");
  manual.pushWindow(60, 20000);
  assert.equal(manual.tier, "low", "manual tier is not changed by fps windows");
  assert.ok(effectiveDpr("high", 3, 390, 844, true) <= 1.5);
  assert.ok(effectiveDpr("high", 3, 3840, 2160, false) < 0.9, "pixel budget caps huge 4K DPR");
  assert.ok(effectiveDpr("medium", 3, 390, 844, true) <= 1.25);
  assert.ok(effectiveDpr("low", 3, 390, 844, true) <= 1);
}

async function checkDistArtifact() {
  const html = await fs.readFile(path.join(DIST, "index.html"), "utf8");
  assert.ok(html.includes("__vite") || html.includes("assets/"), "dist must be a Vite build");
  assert.ok(!/https?:\/\//i.test(html), "index.html must not contain remote URLs");
  assert.ok(!html.includes("js/tree.js"), "legacy scripts must not be part of the production page");
  assert.ok(!html.includes("js/main.js"), "legacy main script must not be part of production");
  const headers = await fs.readFile(path.join(DIST, "_headers"), "utf8");
  assert.ok(headers.includes("Content-Security-Policy") && headers.includes("immutable"));
  assert.ok((await fs.stat(path.join(DIST, "616fdeb49ca839d69a13c75aad879793.txt"))).isFile());
  const assets = await fs.readdir(path.join(DIST, "assets"));
  assert.ok(assets.some((n) => n.endsWith(".js")));
  assert.ok(assets.some((n) => n.endsWith(".css")));
  assert.ok(assets.some((n) => n.endsWith(".woff2")));
  assert.ok(!assets.some((n) => n.endsWith(".map")), "source maps should not ship in the Pages artifact");
}

async function desktopFlow() {
  const harness = await launchContext({ width: 1440, height: 900 });
  let diagnostic;
  try {
    diagnostic = await newDiagnosticPage(harness);
    const { page, errors, warnings, pageErrors, requests } = diagnostic;
    await openApp(page, "seed=20261225");
    await page.waitForTimeout(800);
    let s = await state(page);

    await step("desktop: Three.js 场景、程序化松枝和电影后处理", async () => {
      assert.equal(s.ready, true);
      assert.equal(s.fallbackSnow, false);
      assert.equal(s.webgl.ok, true, s.webgl.reason);
      assert.equal(s.webgl.backend, "three-webgl2");
      assert.ok(isHardwareRenderer(s.webgl.renderer), s.webgl.renderer);
      assert.equal(s.renderer.toneMapping, "ACESFilmic");
      assert.equal(s.renderer.outputColorSpace, "srgb");
      assert.equal(s.renderer.hdr, true);
      assert.equal(s.renderer.passes.ao, "medium");
      assert.equal(s.renderer.passes.bloom, "unreal");
      assert.equal(s.renderer.passes.dof, "off");
      assert.equal(s.tree.instancedNeedles, true);
      assert.equal(s.tree.needleGeometry, "3-sided-prism");
      assert.ok(s.tree.needles >= 100000, `high-tier needles=${s.tree.needles}`);
      assert.ok(s.tree.branches > 800, `branches=${s.tree.branches}`);
      assert.equal(s.tree.branchLevels, 4);
      assert.ok(s.tree.branchStemSegments > 0 && s.tree.branchStemSegments < 100, "only the trunk is exposed; branch stems are a hidden lattice");
      assert.equal(s.tree.snowOnNeedles, true);
      assert.equal(s.tree.snowGeometry, false);
      assert.equal(s.tree.ornaments, 60);
      assert.ok(s.tree.ornamentInstances >= 50);
      assert.equal(s.tree.crystals, 18);
      assert.equal(s.tree.bells, 28);
      assert.equal(s.tree.snowflakes, 30);
      assert.equal(s.tree.smallStars, 24);
      assert.equal(s.tree.bows, 12);
      assert.equal(s.tree.miniGifts, 16);
      assert.equal(s.tree.miniLanterns, 12);
      assert.equal(s.tree.ornamentTypes.length, 8);
      assert.equal(s.world.skyLanterns, 84);
      assert.equal(s.world.moonbeam, true);
      assert.equal(s.world.moonPool, true);
      assert.equal(s.tree.sway, true);
      const swayDelta = await page.evaluate(async () => {
        const t = window.__starlitApp.tree;
        const g = t.swayGroups.find((x) => x.mesh === t.bellMesh);
        const before = g.mesh.instanceMatrix.array[12];
        await new Promise((r) => setTimeout(r, 500));
        return Math.abs(g.mesh.instanceMatrix.array[12] - before);
      });
      assert.ok(swayDelta > 0.0002, `ornaments sway gently (delta=${swayDelta})`);
      assert.equal(s.tree.bulbs, 576);
      assert.equal(s.tree.garlandStrands, 4);
      assert.ok(s.tree.garlandMotes > 500, "gold motes follow every garland");
      assert.equal(s.tree.translucentFoliage, true);
      assert.equal(s.tree.dissolveShader, true);
      assert.equal(s.tree.star.faceted, true);
      assert.equal(s.tree.star.solid3d, true);
      assert.equal(s.tree.star.crossed3d, false);
      assert.equal(s.tree.star.topPointUp, true);
      assert.equal(s.tree.star.coil, false);
      assert.equal(s.tree.star.dust, 48);
      assert.equal(s.world.snowMesh, true);
      assert.ok(s.world.terrainTriangles > 30000);
      assert.ok(s.world.mountains >= 3);
      assert.ok(s.world.forestInstances > 60);
      assert.ok(s.world.lights.pointLights <= 4, "few real bulbs lights only");
      assert.equal(s.world.shadowSize, 2048);
      assert.equal(s.gifts.boxes, 16);
      assert.equal(s.gifts.layout, "ring");
      assert.equal(s.magic.duration, 14.5);
      metrics.desktop = {
        renderer: s.webgl.renderer,
        tier: s.tier,
        dpr: s.dpr,
        needles: s.tree.needles,
        branches: s.tree.branches,
        terrainTriangles: s.world.terrainTriangles,
        drawCalls: s.renderer.drawCalls,
        triangles: s.renderer.triangles,
      };
    });

    await step("desktop: 初始贺卡、收件人、音乐与不可聚焦场景", async () => {
      assert.equal(s.cardOpen, true);
      assert.equal(s.cardHidden, false);
      assert.equal(s.name, "高咏琪");
      assert.ok(await page.locator("#greetingLayer").isVisible());
      const text = await page.locator("#greetingLayer").innerText();
      assert.ok(text.includes("高咏琪") && text.includes("圣诞快乐"));
      assert.equal(await page.locator("#cardName").innerText(), "高咏琪");
      assert.equal(await page.locator("#nameInput").count(), 0);
      assert.equal(await page.locator("#nameDisplay input").count(), 0);
      assert.equal(s.musicOn, true);
      assert.equal(s.intro.played, false);
      assert.equal(await page.locator(".site-header").getAttribute("inert"), "");
      assert.equal(await page.locator("#cardBtn").isVisible(), false);
      assert.ok(await page.evaluate(() => document.querySelector("#greetingCard").getBoundingClientRect().height > 400));
      assert.equal(await page.evaluate(() => document.querySelectorAll("canvas").length), 2);
      assert.equal(await page.locator("#backdrop").count(), 0);
      assert.equal(await page.locator("#treeFront").count(), 0);
    });

    await step("desktop: 收下贺卡进入 4.4 秒开场并可跳过，音乐在首次手势后起播", async () => {
      await domClick(page, "#enterBtn");
      await page.waitForFunction(() => {
        const x = window.__christmas.getState();
        return !x.cardOpen && x.cardHidden;
      }, null, { timeout: 5000 });
      let now = await state(page);
      assert.equal(now.intro.active, true, "opening should be playing after the card hides");
      assert.equal(now.intro.played, true);
      assert.equal(now.intro.durationMs, 4400);
      assert.equal(await page.locator("#introSkip").isVisible(), true);
      await page.waitForTimeout(350);
      now = await state(page);
      assert.ok(now.intro.progress > 0 && now.intro.progress < 1);
      assert.equal(now.music.enabled, true, "first gesture should unlock the music box");
      await domClick(page, "#introSkip");
      await page.waitForFunction(() => !window.__christmas.getState().intro.active, null, { timeout: 4000 });
      now = await state(page);
      assert.equal(now.intro.active, false);
      assert.equal(now.intro.skipped, true);
      assert.equal(now.sceneReady, true);
      assert.equal(await page.locator("#introSkip").isVisible(), false);
      assert.equal(await page.locator(".site-header").getAttribute("inert"), null);
      assert.equal(await page.evaluate(() => document.getElementById("stage").tabIndex), 0);
    });

    await step("desktop: 八音盒按钮可用，M 键可开可关", async () => {
      assert.equal(await page.locator("#musicBtn").getAttribute("aria-pressed"), "true");
      await domClick(page, "#musicBtn");
      let now = await state(page);
      assert.equal(now.musicOn, false);
      assert.equal(now.music.enabled, false);
      assert.equal(await page.locator("#musicBtn").getAttribute("aria-pressed"), "false");
      await pressKey(page, "m");
      now = await state(page);
      assert.equal(now.musicOn, true);
      assert.equal(now.music.enabled, true);
      assert.equal(now.music.tempoBpm, 132);
    });

    await step("desktop: 方向键环顾 360°、上下键改变高度、拖动与滚轮可用且不误触发", async () => {
      await page.waitForTimeout(450);
      const start = await state(page);
      await pressKey(page, "ArrowRight");
      await waitDirection(page, "右侧");
      await page.waitForTimeout(700);
      let now = await state(page);
      assert.equal(now.directionEnglish, "RIGHT SIDE");
      assert.ok(Math.abs(now.angle - start.angle - Math.PI / 2) < 0.22, "right arrow rotates one quarter turn");
      await pressKey(page, "ArrowRight");
      await waitDirection(page, "背面");
      await pressKey(page, "ArrowRight");
      await waitDirection(page, "左侧");
      await pressKey(page, "ArrowRight");
      await waitDirection(page, "正面");
      await page.waitForTimeout(650);
      now = await state(page);
      assert.equal(now.directionEnglish, "FRONT VIEW");
      const wrapped = Math.atan2(Math.sin(now.angle - start.angle), Math.cos(now.angle - start.angle));
      assert.ok(Math.abs(wrapped) < 0.12, `full circle returns to the front; wrapped delta=${wrapped}`);
      const tiltBeforeDown = now.tilt;
      await pressKey(page, "ArrowDown");
      await page.waitForTimeout(350);
      now = await state(page);
      assert.ok(now.tilt < tiltBeforeDown - 0.03, "ArrowDown can lower the view below its default angle");
      await pressKey(page, "ArrowUp");
      await page.waitForTimeout(350);
      now = await state(page);
      const beforeTilt = now.tilt;
      await pressKey(page, "ArrowUp");
      await page.waitForTimeout(350);
      now = await state(page);
      assert.ok(now.tilt > beforeTilt + 0.02);
      await pressKey(page, "ArrowDown");
      await page.waitForTimeout(350);
      now = await state(page);
      const beforeDrag = now.angle;
      await drag(page, 820, 420, 690, 448);
      await page.waitForTimeout(550);
      now = await state(page);
      assert.ok(Math.abs(now.angle - beforeDrag) > 0.2, "horizontal drag orbits the camera");
      assert.equal(now.giftNoteOpen, false);
      const beforeWheel = now.angle;
      await wheel(page, 150);
      await page.waitForTimeout(350);
      now = await state(page);
      assert.ok(Math.abs(now.angle - beforeWheel) > 0.05, "wheel rotates the view");
      const beforeLift = now.tilt;
      await drag(page, 800, 440, 800, 480);
      await page.waitForTimeout(450);
      now = await state(page);
      assert.ok(now.tilt > beforeLift + 0.05, "dragging downward raises the camera, not only yaw");
      await page.waitForTimeout(300);
    });

    await step("desktop: 五秒无操作后自动环顾，交互后停止", async () => {
      await page.waitForFunction(() => window.__christmas.getState().autoRotating, null, { timeout: 7500 });
      const a = await state(page);
      assert.equal(a.autoRotating, true);
      await page.waitForTimeout(500);
      const b = await state(page);
      assert.ok(Math.abs(b.targetAngle - a.targetAngle) > 0.005, "idle orbit advances slowly");
      await pressKey(page, "ArrowLeft");
      await page.waitForTimeout(250);
      const c = await state(page);
      assert.equal(c.autoRotating, false, "a key press stops idle orbit");
      assert.equal(c.autoRotating, false);
      assert.ok(c.targetAngle !== b.targetAngle);
    });

    let wishStart = null;
    await step("desktop: 星愿五阶段连续时间线、爱心文字与镜头复位", async () => {
      // Return to a comfortable elevation before aiming at the star.
      for (let i = 0; i < 4; i++) await pressKey(page, "ArrowDown");
      await pressKey(page, "ArrowUp");
      await page.waitForTimeout(750);
      const before = await state(page);
      const star = before.starScreen;
      assert.equal(star.visible, true);
      await tap(page, star.x, star.y);
      await page.waitForFunction(() => window.__christmas.getState().magic.active, null, { timeout: 15000 });
      wishStart = await state(page);
      assert.equal(wishStart.magic.phase, 0);
      assert.ok(Math.abs(wishStart.magic.savedCameraPush - wishStart.camera.push) < 0.01, "the show saves the current camera push");
      const triggerYaw = wishStart.camera.yaw;
      const triggerElevation = wishStart.camera.elevation;
      await page.waitForFunction(() => window.__christmas.getState().magic.time > 1.1, null, { timeout: 6000 });
      let now = await state(page);
      assert.equal(now.magic.active, true);
      assert.ok(now.magic.time > 0 && now.magic.time < 14.5);
      assert.ok(now.camera.push < 0.995, "camera gently pushes in");
      assert.ok(now.tree.lightPower < 1, "lamps dim before the wave turns up");
      assert.ok(now.tree.star.emissive < now.tree.star.emissiveBase * 0.3, "the star waits dark while the bulbs dim");
      await page.waitForFunction(() => {
        const x = window.__christmas.getState();
        return x.magic.time > 3.4 && x.magic.time < 5.2;
      }, null, { timeout: 8000 });
      now = await state(page);
      const midDissolve = now.tree.dissolve;
      assert.ok(midDissolve > 0.02 && midDissolve < 0.99, `tree must dissolve continuously, got ${midDissolve}`);
      assert.ok(now.tree.star.emissive >= now.tree.star.emissiveBase * 0.95, "the star ignites after the light sweep finishes");
      assert.equal(now.magic.phase, 1);
      await page.waitForFunction(() => {
        const x = window.__christmas.getState();
        return x.magic.time > 7.0 && x.magic.time < 11.0 && x.starWish.textOpacity > 0.85;
      }, null, { timeout: 12000 });
      now = await state(page);
      assert.ok(now.magic.phase === 2 || now.magic.phase === 3, `heart phase was ${now.magic.phase}`);
      assert.ok(now.magic.textOpacity > 0.85, "wish message appears inside the heart");
      assert.equal(now.starWish.text, "高咏琪，圣诞快乐");
      assert.equal(now.starWish.heartTargets, 60000);
      assert.equal(now.starWish.particles, 20000);
      assert.equal(now.tree.solidVisible, false);
      assert.ok(now.tree.dissolve > 0.98);
      waitHeartSnapshot(now);
      await page.waitForFunction(() => {
        const x = window.__christmas.getState();
        return x.magic.time > 8.75 && x.magic.time < 10.6;
      }, null, { timeout: 6000 });
      now = await state(page);
      assert.ok(now.magic.phase >= 3, "phase four or its closing beat");
      await page.waitForFunction(() => !window.__christmas.getState().magic.active, null, { timeout: 12000 });
      await page.waitForTimeout(300);
      now = await state(page);
      assert.equal(now.magic.active, false);
      assert.equal(now.tree.solidVisible, true);
      assert.ok(now.tree.dissolve < 0.001, "the full tree is restored after the sequence");
      assert.ok(now.camera.push === 1, "camera push returns to the original place");
      assert.ok(Math.abs(now.camera.yaw - triggerYaw) < 0.002, "camera yaw is preserved across the show");
      assert.ok(Math.abs(now.camera.elevation - triggerElevation) < 0.002);
      assert.ok(now.magic.finished >= 1);
      assert.deepEqual(now.magic.phasesVisited, [0, 1, 2, 3, 4], "the full show traversed all five acts");
    });

    await step("desktop: 星愿可重播，也可在任意阶段安全跳过并回到树景", async () => {
      const before = await state(page);
      await tap(page, before.starScreen.x, before.starScreen.y);
      await page.waitForFunction(() => window.__christmas.getState().magic.active, null, { timeout: 15000 });
      await page.waitForFunction(() => window.__christmas.getState().magic.time > 0.4, null, { timeout: 4000 });
      await page.evaluate(() => window.__christmas.skipWish());
      await page.waitForFunction(() => !window.__christmas.getState().magic.active, null, { timeout: 12000 });
      await page.waitForTimeout(200);
      const after = await state(page);
      assert.ok(after.magic.finished >= 2, "the show finished a replay + skip cycle");
      assert.equal(after.magic.lastSkipped, true);
      assert.equal(after.tree.solidVisible, true);
      assert.ok(after.tree.dissolve < 0.001);
      assert.equal(after.camera.locked, false);
      assert.ok(after.camera.push === 1);
      assert.equal(after.starWish.textOpacity, 0);
      assert.ok(Math.abs(after.camera.yaw - before.camera.yaw) < 0.002);
      assert.equal(after.giftNoteOpen, false);
    });

    await step("desktop: Raycaster 礼盒检测、真实开盖、星尘与专属祝福", async () => {
      await page.waitForTimeout(300);
      const targets = await page.evaluate(() => window.__christmas.getGiftTargets());
      assert.equal(targets.length, 16);
      const gift = targets.find((t) => t.frontFacing) || targets.find((t) => t.pickType === "gift");
      assert.ok(gift, "at least one reachable gift");
      const blocked = targets.filter((t) => t.pickType !== "gift" || !t.frontFacing).length;
      assert.ok(blocked > 0, "Raycaster excludes targets hidden by the tree or other boxes");
      await tap(page, gift.x, gift.y);
      await page.waitForFunction(() => window.__christmas.getState().giftOpening || window.__christmas.getState().giftOpen, null, { timeout: 2000 });
      const early = await state(page);
      assert.equal(early.gifts.openIndex, gift.index);
      assert.ok(early.gifts.lidOpen < 1, "lid opens over time, not by swapping models");
      assert.equal(early.giftDust.alive, 0, "gold dust starts only after the lid animation finishes");
      assert.equal(early.giftNoteOpen, false, "the blessing is revealed after the lid begins to open");
      try {
        await page.waitForFunction(() => window.__christmas.getState().giftNoteOpen, null, { timeout: 7000 });
      } catch (error) {
        console.log("GIFT-NOTE-DEBUG", JSON.stringify(await page.evaluate(() => {
          const s = window.__christmas.getState();
          const app = window.__starlitApp;
          return {
            giftNoteOpen: s.giftNoteOpen, giftOpening: s.giftOpening, giftIndexOpen: s.giftIndexOpen,
            lid: s.gifts.lidOpen, glow: s.gifts.glow, token: app._giftToken, timeline: !!app.gifts.timeline,
            tlProgress: app.gifts.timeline?.progress?.(), tlDuration: app.gifts.timeline?.duration?.(),
            tlPaused: app.gifts.timeline?.paused?.(), magicActive: s.magicActive, introActive: s.introActive,
            magic: s.magic, state: { magicActive: app.state.magicActive, cardOpen: app.state.cardOpen, introActive: app.state.introActive },
            tier: s.tier, renderTier: s.renderer.tier, fps: s.fps, totalFrames: s.totalFrames, autoRotating: s.autoRotating,
            camera: { yaw: s.camera.yaw, elevation: s.camera.elevation, distance: s.camera.distance, push: s.camera.push },
            lastTierChange: s.quality.lastChange,
            gsap: window.__christmas.gsapDebug(),
          };
        })));
        throw error;
      }
      const now = await state(page);
      assert.equal(now.gifts.openIndex, gift.index);
      assert.ok(now.gifts.lidOpen > 0.97, "lid finishes open");
      assert.equal(now.giftNoteOpen, true);
      assert.equal(await page.locator("#giftNoteText").innerText(), wishFor(gift.index, "高咏琪"));
      const rect = await page.evaluate(() => {
        const r = document.getElementById("giftNote").getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, vw: innerWidth, vh: innerHeight };
      });
      assert.ok(rect.left >= 0 && rect.right <= rect.vw && rect.top >= 0 && rect.bottom <= rect.vh);
      assert.ok(rect.right < rect.vw * 0.4, "the blessing card stays in the edge rail instead of crossing the tree");
      assert.ok(now.giftDust.alive > 0, "warm sparkle dust pours from the open gift");
      await domClick(page, "#giftNoteClose");
      await page.waitForFunction(() => {
        const x = window.__christmas.getState();
        return !x.giftNoteOpen && x.gifts.lidOpen < 0.2 && x.giftIndexOpen < 0;
      }, null, { timeout: 4000 });
      assert.ok((await state(page)).gifts.lidOpen < 0.2);
    });

    await step("desktop: 背景烟花自动演出、无按钮、不遮挡树", async () => {
      assert.equal(await page.locator("#fireworkBtn").count(), 0);
      assert.equal(await page.locator("#fireworkWish").count(), 0);
      assert.equal(await page.evaluate(() => window.__christmas.fireBackground()), true);
      await page.waitForFunction(() => {
        const f = window.__christmas.getState().fireworks;
        return f && f.alive + f.scheduled > 0;
      }, null, { timeout: 2500 });
      const fw = (await state(page)).fireworks;
      assert.equal(fw.backgroundOnly, true);
      assert.ok(fw.backgroundBursts >= 2, "fireworks remain in the distant sky");
      assert.equal(fw.depthTested, true, "the tree can occlude fireworks from behind");
      assert.ok(fw.types.includes("heart"), "heart-shaped shells are part of the show");
    });

    await step("desktop: 设置面板手动切换高/中/低画质并保持交互状态，动态效果可手动减少", async () => {
      await domClick(page, "#settingsBtn");
      assert.equal((await state(page)).settingsOpen, true);
      assert.equal(await page.locator("#settingsPanel").isVisible(), true);
      await domClick(page, '[data-quality="low"]');
      await page.waitForFunction(() => window.__christmas.getState().renderer.tier === "low", null, { timeout: 30000 });
      let now = await state(page);
      assert.equal(now.tier, "low");
      assert.equal(now.qualityMode, "low");
      assert.equal(now.tree.needleGeometry, "simplified-2-sided");
      assert.equal(now.tree.needles, QUALITY.low.needles);
      assert.equal(now.renderer.passes.ao, "off");
      assert.equal(now.renderer.passes.dof, "off");
      assert.ok(now.quality.dpr <= 1.25);
      assert.equal(now.gifts.boxes, 16);
      const lowMemory = await page.evaluate(() => localStorage.getItem("starlit.quality.v2"));
      assert.equal(lowMemory, "low");
      await domClick(page, '[data-quality="high"]');
      await page.waitForFunction(() => window.__christmas.getState().renderer.tier === "high", null, { timeout: 30000 });
      now = await state(page);
      assert.equal(now.qualityMode, "high");
      assert.equal(now.tree.needles >= 100000, true);
      assert.equal(now.renderer.passes.ao, "medium");
      assert.equal(now.renderer.passes.dof, "off");
      await domClick(page, '[data-quality="auto"]');
      now = await state(page);
      assert.equal(now.quality.auto, true);
      // Feed the same policy the live loop uses, with two slow windows. This
      // exercises the real automatic-downgrade callback without depending on
      // the host GPU being slow at this exact moment.
      await page.evaluate(() => {
        const app = window.__starlitApp;
        const at = performance.now();
        app._qualityPolicy.pushWindow(24, at + 1000);
        app._qualityPolicy.pushWindow(24, at + 2000);
      });
      await page.waitForFunction(() => {
        const x = window.__christmas.getState();
        return x.renderer.tier === "medium" && x.qualityMode === "auto";
      }, null, { timeout: 30000 });
      now = await state(page);
      assert.equal(now.tier, "medium");
      assert.equal(now.quality.auto, true);
      assert.equal(now.tree.needles, 56000);
      await domClick(page, '[data-quality="high"]');
      await page.waitForFunction(() => window.__christmas.getState().renderer.tier === "high", null, { timeout: 30000 });
      await domClick(page, '[data-motion="reduce"]');
      now = await state(page);
      assert.equal(now.reducedMotion, true);
      assert.equal(now.motionMode, "reduce");
      await domClick(page, '[data-motion="system"]');
      assert.equal((await state(page)).reducedMotion, false);
      await domClick(page, "#settingsClose");
      assert.equal((await state(page)).settingsOpen, false);
      assert.equal(await page.locator("#settingsPanel").isVisible(), false);
    });

    await step("desktop: 再次打开贺卡不会重播开场，Esc 可关闭贺卡", async () => {
      await domClick(page, "#cardBtn");
      await page.waitForFunction(() => window.__christmas.getState().cardOpen, null, { timeout: 3000 });
      let now = await state(page);
      assert.equal(now.cardOpen, true);
      assert.equal(now.sceneReady, false);
      assert.equal(now.intro.active, false);
      assert.ok(await page.locator("#greetingLayer").isVisible());
      assert.equal(await page.locator(".site-header").getAttribute("inert"), "");
      await pressKey(page, "Escape");
      await page.waitForFunction(() => {
        const x = window.__christmas.getState();
        return !x.cardOpen && x.cardHidden && x.sceneReady;
      }, null, { timeout: 5000 });
      await page.waitForTimeout(250);
      now = await state(page);
      assert.equal(now.intro.active, false, "intro must not replay when the card is reopened");
      assert.equal(now.sceneReady, true);
    });

    await step("desktop: 场景与资源请求均来自本地构建，控制台无运行时错误", async () => {
      assert.deepEqual(pageErrors, []);
      assert.deepEqual(errors, []);
      assert.equal(harness.external.length, 0, `external requests: ${harness.external.join(", ")}`);
      for (const url of requests) assert.ok(url.startsWith("http://christmas.test/"), `unexpected request ${url}`);
      assert.ok(harness.served.some((p) => p.endsWith(".woff2")), "local fonts loaded");
      assert.ok(harness.served.some((p) => p.endsWith(".js")), "local JavaScript loaded");
      metrics.desktopWarnings = warnings.filter((w) => !/gradient instruction used in a loop/.test(w));
      assert.deepEqual(metrics.desktopWarnings, []);
    });

    metrics.desktopFps = await step("desktop: 高品质无头 GPU 性能采样", async () => {
      // Ensure a clean explore state in auto/high for a fair steady-state sample.
      if ((await state(page)).tier !== "high") await page.evaluate(() => window.__christmas.setQualityMode("high"));
      // Sample the steady scene, not an ambient fireworks volley: clear active
      // shells and restart the 7.5s cadence so burst particles cannot make
      // this benchmark timing-dependent.
      await page.evaluate(() => {
        window.__starlitApp.fireworks?.clear();
        window.__starlitApp._ambientFireworkTimer = 0;
      });
      await page.waitForTimeout(900);
      const perf = await sampleFps(page, 3200);
      metrics.desktopFps = perf;
      assert.ok(perf.fps >= 40, `desktop high target: measured ${perf.fps.toFixed(1)} fps`);
      return perf;
    });
  } finally {
    await harness.cleanup();
  }
}

// Snapshot hook filled at heart phase (kept outside the page so it is visible in metrics).
let heartSnapshot = null;
function waitHeartSnapshot(now) {
  heartSnapshot = {
    time: now.magic.time,
    textOpacity: now.magic.textOpacity,
    dissolve: now.tree.dissolve,
    particles: now.starWish.particles,
  };
}

async function mobileFlows() {
  const portrait = await launchContext({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  try {
    const diagnostic = await newDiagnosticPage(portrait);
    const { page, errors, pageErrors } = diagnostic;
    await openApp(page, "seed=20261225");
    await page.waitForTimeout(700);
    let s = await state(page);

    await step("mobile portrait: 自动低档、DPR 受限、初始贺卡不溢出", async () => {
      assert.equal(s.isMobile, true);
      assert.equal(s.tier, "low");
      assert.equal(s.qualityMode, "auto");
      assert.ok(s.quality.dpr <= 1, `mobile dpr cap=${s.quality.dpr}`);
      assert.equal(s.webgl.ok, true);
      assert.equal(s.tree.needles, 48000);
      assert.equal(s.renderer.passes.ao, "off");
      const dims = await page.evaluate(() => {
        const card = document.getElementById("greetingCard").getBoundingClientRect();
        return { w: innerWidth, h: innerHeight, card: { left: card.left, right: card.right, top: card.top, bottom: card.bottom }, scrollW: document.documentElement.scrollWidth };
      });
      assert.ok(dims.card.left >= 0 && dims.card.right <= dims.w && dims.card.top >= 0 && dims.card.bottom <= dims.h);
      assert.ok(dims.scrollW <= dims.w);
    });

    await step("mobile portrait: 触摸环顾、按钮与主体不溢出", async () => {
      await enterScene(page, { skipIntro: true });
      s = await state(page);
      const before = s.angle;
      await drag(page, 320, 560, 95, 560, { pointerType: "touch", steps: 5 });
      await page.waitForTimeout(500);
      s = await state(page);
      assert.ok(Math.abs(s.angle - before) > 0.25, "touch drag orbits");
      assert.equal(s.giftNoteOpen, false);
      const fit = await page.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll(".site-header .control-btn"));
        const rects = buttons.map((b) => b.getBoundingClientRect());
        return {
          vw: innerWidth, vh: innerHeight,
          minX: Math.min(...rects.map((r) => r.left)), maxX: Math.max(...rects.map((r) => r.right)),
          minY: Math.min(...rects.map((r) => r.top)), maxY: Math.max(...rects.map((r) => r.bottom)),
          widths: rects.map((r) => r.width),
          scrollW: document.documentElement.scrollWidth,
        };
      });
      assert.ok(fit.minX >= 0 && fit.maxX <= fit.vw && fit.minY >= 0 && fit.maxY <= fit.vh);
      assert.ok(Math.min(...fit.widths) >= 34);
      assert.ok(fit.scrollW <= fit.vw);
      assert.equal(await page.locator(".site-header").getAttribute("inert"), null);
      await page.waitForTimeout(450);
      const star = (await state(page)).starScreen;
      await tap(page, star.x, star.y, { pointerType: "touch" });
      await page.waitForFunction(() => window.__christmas.getState().magic.active, null, { timeout: 15000 });
      const magic = await state(page);
      assert.equal(magic.magic.reduced, false);
      assert.equal(magic.starWish.compact, true);
      await domClick(page, "#introSkip");
      await page.waitForFunction(() => !window.__christmas.getState().magic.active, null, { timeout: 15000 });
      await page.waitForTimeout(450);
    });

    await step("mobile portrait: 触摸拆礼物、祝福不遮住树身、画面无横向滚动", async () => {
      const targets = await page.evaluate(() => window.__christmas.getGiftTargets());
      const g = targets.find((t) => t.frontFacing && t.x > 12 && t.x < 378 && t.y > 100 && t.y < 820);
      assert.ok(g, "reachable mobile gift target");
      await tap(page, g.x, g.y, { pointerType: "touch" });
      await page.waitForFunction(() => window.__christmas.getState().giftNoteOpen, null, { timeout: 7000 });
      s = await state(page);
      assert.equal(s.gifts.openIndex, g.index);
      assert.equal(await page.locator("#giftNoteText").innerText(), wishFor(g.index, "高咏琪"));
      const rect = await page.evaluate(() => {
        const el = document.getElementById("giftNote");
        const r = el.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, vw: innerWidth, vh: innerHeight, scrollW: document.documentElement.scrollWidth };
      });
      assert.ok(rect.left >= 0 && rect.right <= rect.vw && rect.top >= 0 && rect.bottom <= rect.vh);
      assert.ok(rect.top > rect.vh * 0.62, "mobile blessing sits below the tree's visual body");
      assert.ok(rect.scrollW <= rect.vw);
      await domClick(page, "#giftNoteClose");
      await page.waitForFunction(() => {
        const x = window.__christmas.getState();
        return !x.giftNoteOpen && x.giftIndexOpen < 0 && x.gifts.lidOpen < 0.2;
      }, null, { timeout: 4000 });
    });

    metrics.mobile = await step("mobile portrait: 中档默认视口帧率达标，低档保持可玩", async () => {
      if ((await state(page)).tier !== "medium") await page.evaluate(() => window.__christmas.setQualityMode("medium"));
      await page.waitForTimeout(800);
      const perf = await sampleFps(page, 3000);
      assert.ok(perf.fps >= 30, `mobile medium target: ${perf.fps.toFixed(1)} fps`);
      await page.evaluate(() => window.__christmas.setQualityMode("low"));
      await page.waitForFunction(() => window.__christmas.getState().renderer.tier === "low", null, { timeout: 30000 });
      const low = await state(page);
      assert.equal(low.tree.needles, QUALITY.low.needles);
      assert.equal(low.renderer.passes.ao, "off");
      assert.equal(low.renderer.passes.dof, "off");
      assert.ok(low.quality.dpr <= 1);
      assert.equal(low.renderer.hdr, true);
      await page.waitForTimeout(500);
      const lowPerf = await sampleFps(page, 1500);
      assert.ok(lowPerf.fps >= 30, `mobile low target: ${lowPerf.fps.toFixed(1)} fps`);
      assert.deepEqual(pageErrors, []);
      assert.deepEqual(errors, []);
      return { medium: perf, low: lowPerf };
    });
  } finally {
    await portrait.cleanup();
  }

  const landscape = await launchContext({ width: 844, height: 390, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  try {
    const diagnostic = await newDiagnosticPage(landscape);
    const { page, errors, pageErrors } = diagnostic;
    await openApp(page, "seed=20261225");
    await page.waitForTimeout(500);
    await step("mobile landscape: 不溢出，树与控件可见，触摸环顾可用", async () => {
      const beforeCard = await state(page);
      assert.equal(beforeCard.isMobile, true);
      assert.ok(beforeCard.quality.dpr <= 1.25);
      await enterScene(page, { skipIntro: true });
      const fit = await page.evaluate(() => {
        const buttons = [...document.querySelectorAll(".site-header .control-btn")].map((b) => b.getBoundingClientRect());
        const card = document.getElementById("greetingCard");
        return {
          vw: innerWidth, vh: innerHeight,
          maxRight: Math.max(...buttons.map((r) => r.right)), minLeft: Math.min(...buttons.map((r) => r.left)),
          scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight,
          star: window.__christmas.getState().starScreen,
        };
      });
      assert.ok(fit.minLeft >= 0 && fit.maxRight <= fit.vw);
      assert.ok(fit.scrollW <= fit.vw && fit.scrollH <= fit.vh);
      assert.equal(fit.star.visible, true);
      assert.equal(fit.star.z > -1 && fit.star.z < 1, true);
      const before = (await state(page)).angle;
      await drag(page, 690, 220, 560, 220, { pointerType: "touch", steps: 4 });
      await page.waitForTimeout(400);
      assert.ok(Math.abs((await state(page)).angle - before) > 0.2);
      assert.deepEqual(pageErrors, []);
      assert.deepEqual(errors, []);
    });
  } finally {
    await landscape.cleanup();
  }
}

async function nameFlow() {
  const harness = await launchContext({ width: 1100, height: 760 });
  try {
    const diagnostic = await newDiagnosticPage(harness);
    const { page, errors, pageErrors } = diagnostic;
    const requested = "<b>小明</b>";
    await openApp(page, `name=${encodeURIComponent(requested)}&seed=20261225`);
    await page.waitForTimeout(500);
    await step("name: ?name= 指定收件人，按纯文本渲染，不改默认名字，祝福同步更新", async () => {
      let s = await state(page);
      assert.equal(s.name, requested);
      assert.equal(await page.locator("#cardName").innerText(), requested);
      assert.equal(await page.locator("#cardName b").count(), 0, "name must be text, never HTML");
      assert.equal(await page.locator(".card-title b").count(), 0, "injected markup must stay text");
      const lead = await page.evaluate(() => ({
        title: document.title,
        opening: document.querySelector("#greetingTitle").textContent,
        names: [...document.querySelectorAll("[data-name]")].map((n) => n.textContent),
      }));
      assert.ok(lead.title.startsWith(requested + "，圣诞快乐"));
      assert.ok(lead.opening.includes(requested));
      assert.ok(lead.names.length >= 3 && lead.names.every((n) => n === requested));
      await enterScene(page, { skipIntro: true });
      s = await state(page);
      assert.equal(s.starWish.name, requested);
      assert.equal(s.starWish.text, requested + "，圣诞快乐");
      const targets = await page.evaluate(() => window.__christmas.getGiftTargets());
      const gift = targets.find((t) => t.frontFacing) || targets.find((t) => t.pickType === "gift");
      assert.ok(gift);
      await tap(page, gift.x, gift.y);
      await page.waitForFunction(() => window.__christmas.getState().giftNoteOpen, null, { timeout: 6000 });
      assert.equal(await page.locator("#giftNoteText").innerText(), wishFor(gift.index, requested));
      await domClick(page, "#giftNoteClose");
      assert.deepEqual(pageErrors, []);
      assert.deepEqual(errors, []);
    });
    const second = await harness.context.newPage();
    await second.goto("http://christmas.test/?name=" + encodeURIComponent("一二三四五六七八九十十一十二十三") + "&seed=20261225", { waitUntil: "load" });
    await second.waitForFunction(() => window.__christmas?.getState().ready, null, { timeout: 30000 });
    await step("name: 超长名字截断为 12 个字符", async () => {
      const s = await state(second);
      assert.equal(Array.from(s.name).length, 12);
      assert.equal(s.name, "一二三四五六七八九十十一");
      await second.close();
    });
  } finally {
    await harness.cleanup();
  }
}

async function reducedFlow() {
  const harness = await launchContext({ width: 1440, height: 900, reducedMotion: "reduce" });
  try {
    const diagnostic = await newDiagnosticPage(harness);
    const { page, errors, pageErrors } = diagnostic;
    await openApp(page, "seed=20261225");
    await page.waitForTimeout(700);
    await step("reduced-motion: 不播开场，星愿用静态爱心与文字，无镜头飞行", async () => {
      let s = await state(page);
      assert.equal(s.reducedMotion, true);
      await domClick(page, "#enterBtn");
      await page.waitForFunction(() => {
        const x = window.__christmas.getState();
        return !x.cardOpen && x.cardHidden;
      }, null, { timeout: 5000 });
      await page.waitForTimeout(300);
      s = await state(page);
      assert.equal(s.intro.active, false, "reduced motion skips the cinematic opening");
      assert.equal(s.sceneReady, true);
      await page.waitForTimeout(400);
      const before = await state(page);
      await tap(page, before.starScreen.x, before.starScreen.y);
      await page.waitForFunction(() => window.__christmas.getState().magic.active, null, { timeout: 15000 });
      s = await state(page);
      assert.equal(s.magic.reduced, true);
      await page.waitForFunction(() => window.__christmas.getState().magic.textOpacity > 0.85, null, { timeout: 15000 });
      s = await state(page);
      assert.equal(s.magic.phase, 2);
      assert.equal(s.magic.reduced, true);
      assert.equal(s.starWish.text, "高咏琪，圣诞快乐");
      assert.equal(s.camera.push, 1);
      assert.ok(Math.abs(s.camera.yaw - before.camera.yaw) < 0.002);
      const a = s;
      await page.waitForTimeout(650);
      const b = await state(page);
      assert.ok(Math.abs(b.camera.yaw - a.camera.yaw) < 0.002);
      assert.ok(Math.abs(b.tree.dissolve - a.tree.dissolve) < 0.001, "heart phase is static in reduced motion");
      assert.ok(b.magic.active);
      await page.evaluate(() => window.__christmas.skipWish());
      await page.waitForFunction(() => !window.__christmas.getState().magic.active, null, { timeout: 3000 });
      s = await state(page);
      assert.equal(s.tree.solidVisible, true);
      assert.ok(s.tree.dissolve < 0.001);
      assert.equal(s.camera.push, 1);
      assert.ok(Math.abs(s.camera.yaw - before.camera.yaw) < 0.002);
      assert.deepEqual(pageErrors, []);
      assert.deepEqual(errors, []);
    });
  } finally {
    await harness.cleanup();
  }
}

async function fallbackAndLossFlow() {
  const fallback = await launchContext({ width: 1100, height: 760 });
  try {
    const diagnostic = await newDiagnosticPage(fallback);
    const { page, errors, pageErrors } = diagnostic;
    await openApp(page, "fallback=1&seed=20261225");
    await page.waitForTimeout(500);
    await step("fallback: 无 WebGL 时保留贺卡、音乐、基础飘雪与降级说明", async () => {
      let s = await state(page);
      assert.equal(s.isFallback, true);
      assert.equal(s.webgl.ok, false);
      assert.equal(s.webglFallbackVisible, true);
      assert.equal(await page.locator("#fallbackSnow").isVisible(), true);
      assert.equal(await page.locator("#scene").isVisible(), false);
      assert.equal(await page.locator("#webglFallback").isVisible(), true);
      assert.equal(await page.locator("#wishBtn").isDisabled(), true);
      assert.equal(await page.locator("#musicBtn").isDisabled(), false);
      await domClick(page, "#enterBtn");
      await page.waitForFunction(() => {
        const x = window.__christmas.getState();
        return !x.cardOpen && x.cardHidden;
      }, null, { timeout: 5000 });
      await page.waitForTimeout(250);
      s = await state(page);
      assert.equal(s.intro.active, false);
      assert.equal(s.sceneReady, true);
      assert.equal(s.music.enabled, true, "music still unlocks in fallback");
      await domClick(page, "#musicBtn");
      assert.equal((await state(page)).musicOn, false);
      await domClick(page, "#musicBtn");
      assert.equal((await state(page)).musicOn, true);
      assert.deepEqual(pageErrors, []);
      assert.deepEqual(errors, []);
    });
  } finally {
    await fallback.cleanup();
  }

  const normal = await launchContext({ width: 1100, height: 760 });
  try {
    const diagnostic = await newDiagnosticPage(normal);
    const { page, pageErrors } = diagnostic;
    await openApp(page, "seed=20261225");
    await page.waitForTimeout(500);
    await enterScene(page, { skipIntro: true });
    await step("webgl context loss: 主动停 3D 并降级到基础雪景，页面不崩溃", async () => {
      const lost = await page.evaluate(() => window.__christmas.simulateContextLoss());
      assert.equal(lost, true);
      await page.waitForFunction(() => window.__christmas.getState().isFallback, null, { timeout: 3000 });
      await page.waitForTimeout(300);
      const s = await state(page);
      assert.equal(s.isFallback, true);
      assert.equal(s.webglFallbackVisible, true);
      assert.equal(await page.locator("#fallbackSnow").isVisible(), true);
      assert.equal(await page.locator("#webglFallback").isVisible(), true);
      assert.deepEqual(pageErrors, []);
    });
  } finally {
    await normal.cleanup();
  }
}

async function offlineFlow() {
  const offlineHtml = path.join(OFFLINE, "index.html");
  const stat = await fs.stat(offlineHtml);
  assert.ok(stat.size > 1_000_000, "offline HTML should contain the inlined app");
  const html = await fs.readFile(offlineHtml, "utf8");
  assert.ok(!/<script[^>]+src=/i.test(html), "offline build must inline its module script");
  const harness = await launchContext({ width: 1024, height: 768 });
  try {
    // The HTTP route harness must not intercept file:// navigations. Playwright
    // still intercepts them by default, so remove the route for the offline case.
    await harness.context.unroute("**/*");
    const diagnostic = await newDiagnosticPage(harness);
    const { page, errors, pageErrors, requests } = diagnostic;
    await page.goto(pathToFileURL(offlineHtml).href + "?fallback=0&seed=20261225", { waitUntil: "load" });
    await page.waitForFunction(() => window.__christmas?.getState().ready, null, { timeout: 30000 });
    await step("offline: 单文件双击（file://）可用，不发任何网络请求", async () => {
      let s = await state(page);
      assert.equal(s.webgl.ok, true);
      assert.equal(s.fallbackSnow, false);
      await enterScene(page, { skipIntro: true });
      assert.equal((await state(page)).sceneReady, true);
      const network = requests.filter((u) => /^https?:/.test(u));
      assert.deepEqual(network, [], `offline file requested network: ${network.join(", ")}`);
      assert.deepEqual(pageErrors, []);
      assert.deepEqual(errors, []);
    });
  } finally {
    await harness.cleanup();
  }
}

async function main() {
  console.log("Building production and single-file offline artifacts…");
  build();
  build({ offline: true });
  await step("unit: 画质策略、像素预算与降档迟滞", async () => policyUnitTests());
  await step("artifact: Cloudflare Pages 构建产物与头部", async () => checkDistArtifact());
  await desktopFlow();
  await nameFlow();
  await mobileFlows();
  await reducedFlow();
  await fallbackAndLossFlow();
  await offlineFlow();
  const failed = results.filter((r) => !r.ok);
  console.log("\n----- summary -----");
  console.log(`${results.length - failed.length}/${results.length} checks passed`);
  console.log(JSON.stringify({ metrics, heartSnapshot }, null, 2));
  if (failed.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error("\nTest run stopped:", error.stack || error.message);
  process.exitCode = 1;
});
