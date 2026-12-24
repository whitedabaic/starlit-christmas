import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  ROOT,
  ORIGIN,
  launchContext,
  newDiagnosticPage,
  waitForChristmas,
  debugState,
} from "./browser.mjs";

const results = [];
const metrics = {};

async function step(name, fn) {
  const started = Date.now();
  try {
    const value = await fn();
    results.push({ name, ok: true, ms: Date.now() - started });
    console.log(`PASS  ${name}`);
    return value;
  } catch (error) {
    results.push({ name, ok: false, ms: Date.now() - started, error: error.message });
    console.log(`FAIL  ${name}\n      ${error.message}`);
    throw error;
  }
}

async function state(page) {
  return debugState(page);
}

async function clickElement(page, selector) {
  await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) throw new Error(`Missing element: ${sel}`);
    el.click();
  }, selector);
}

async function waitForCardHidden(page, options = {}) {
  await page.waitForFunction(() => {
    const s = window.__christmas.getState();
    return !s.cardOpen && !s.closing && s.cardHidden;
  }, null, { timeout: 4000 });
  if (!options.keepIntro) {
    const skipped = await page.evaluate(() => {
      const s = window.__christmas.getState();
      if (!s.intro.active) return false;
      window.__christmas.skipIntro();
      return true;
    });
    if (skipped) {
      await page.waitForFunction(() => !window.__christmas.getState().intro.active, null, { timeout: 2000 });
    }
  }
}

async function waitForDirection(page, expected) {
  await page.waitForFunction((dir) => window.__christmas.getState().direction === dir, expected, {
    timeout: 2500,
  });
}

async function sampleFps(page, durationMs) {
  return page.evaluate(
    (duration) =>
      new Promise((resolve) => {
        let frames = 0;
        let slow = 0;
        let maxFrame = 0;
        const start = performance.now();
        let prev = start;
        function tick(now) {
          frames++;
          const delta = now - prev;
          prev = now;
          if (delta > maxFrame) maxFrame = delta;
          if (delta > 28) slow++;
          if (now - start < duration) requestAnimationFrame(tick);
          else resolve({ fps: (frames * 1000) / (now - start), slowFrames: slow, maxFrameMs: maxFrame });
        }
        requestAnimationFrame(tick);
      }),
    durationMs
  );
}

async function pointer(page, type, x, y, extra = {}) {
  return page.evaluate(
    ({ eventType, x, y, extra }) => {
      const world = document.querySelector("#world");
      let target = world;
      if (eventType === "pointermove" || eventType === "pointerup" || eventType === "pointercancel") target = window;
      target.dispatchEvent(
        new PointerEvent(eventType, {
          bubbles: true,
          cancelable: true,
          pointerId: 31,
          pointerType: "mouse",
          isPrimary: true,
          button: 0,
          buttons: eventType === "pointerup" ? 0 : 1,
          clientX: x,
          clientY: y,
          ...extra,
        })
      );
    },
    { eventType: type, x, y, extra }
  );
}

async function runDesktop() {
  const browser = await launchContext({ width: 1440, height: 900 });
  try {
    const { page, errors, warnings, requests } = await newDiagnosticPage(browser.context);
    await page.goto(`${ORIGIN}/`, { waitUntil: "load" });
    await waitForChristmas(page, 16);

    await step("desktop: WebGL2 使用硬件 GPU，灯珠均匀分布并放大，积雪是枝叶上的实体雪帽", async () => {
      const s = await state(page);
      assert.equal(s.webgl.ok, true, s.webgl.reason);
      assert.equal(s.webgl.layerMode, "ground");
      assert.equal(s.webglLayers.canopy, "canopy");
      assert.equal(s.webgl.counts.needles, 0);
      assert.equal(s.webgl.needlePointCount, 0);
      assert.equal(s.webgl.counts.trunk, 130);
      assert.equal(s.webgl.pointCount < 1500, true, `points=${s.webgl.pointCount}`);
      assert.equal(s.webgl.counts.ornaments, 60);
      assert.equal(s.webgl.counts.lights, 438);
      assert.equal(s.webgl.counts.bells, 10);
      assert.equal(s.webgl.counts.snowflakes, 16);
      assert.equal(s.webgl.counts.bows, 11);
      assert.ok(s.webgl.foliage.needleBlades > 400, `needle blades=${s.webgl.foliage.needleBlades}`);
      assert.equal(s.webgl.lightStats.helixCount, 378);
      assert.equal(s.webgl.lightStats.minSize >= 0.24, true, `smallest light=${s.webgl.lightStats.minSize}`);
      assert.equal(s.webgl.lightStats.maxSize <= 0.37, true, `largest light=${s.webgl.lightStats.maxSize}`);
      assert.equal(s.webgl.lightStats.spacingMin > 0.26, true, `closest lights=${s.webgl.lightStats.spacingMin}`);
      assert.equal(s.webgl.lightStats.spacingMax / s.webgl.lightStats.spacingMin < 1.22, true, JSON.stringify(s.webgl.lightStats));
      assert.equal(s.webgl.lightStats.zonesLowToHigh[0] > s.webgl.lightStats.zonesLowToHigh[5] * 2, true, JSON.stringify(s.webgl.lightStats));
      assert.equal(s.webgl.counts.snowcaps, 0);
      assert.equal(s.webgl.snowPointCount, 0);
      assert.equal(s.webgl.foliage.tiers, 30);
      assert.equal(s.webgl.foliage.vertices > 5800, true, `foliage vertices=${s.webgl.foliage.vertices}`);
      assert.equal(s.webgl.foliage.triangles >= 1900, true, `foliage triangles=${s.webgl.foliage.triangles}`);
      assert.equal(s.webgl.foliage.bottomLobes >= 26, true, `bottom lobes=${s.webgl.foliage.bottomLobes}`);
      assert.equal(s.webgl.foliage.bottomScale > 1.04, true, `bottom scale=${s.webgl.foliage.bottomScale}`);
      assert.equal(s.webgl.foliage.topScale > 1.25, true, `top scale=${s.webgl.foliage.topScale}`);
      assert.equal(s.webgl.foliage.maxRadius > 3.4, true, `foliage radius=${s.webgl.foliage.maxRadius}`);
      assert.equal(s.webgl.foliage.snowCaps.vertices >= 1200, true, `snow cap vertices=${s.webgl.foliage.snowCaps.vertices}`);
      assert.equal(s.webgl.foliage.snowCaps.triangles >= 400, true, `snow cap triangles=${s.webgl.foliage.snowCaps.triangles}`);
      assert.equal(s.webgl.foliage.snowCaps.clusters >= 60, true, `snow clusters=${s.webgl.foliage.snowCaps.clusters}`);
      assert.equal(s.webgl.terrain.triangles >= 13000, true, `triangles=${s.webgl.terrain.triangles}`);
      assert.equal(s.webgl.terrain.maxRadius, 470);
      assert.equal(/swiftshader|llvmpipe|software/i.test(s.webgl.renderer), false, s.webgl.renderer);
      assert.equal(s.webgl.dpr, 1);
      metrics.desktop = {
        renderer: s.webgl.renderer,
        points: s.webgl.pointCount,
        counts: s.webgl.counts,
        foliage: s.webgl.foliage,
        terrain: s.webgl.terrain,
      };
    });

    await step("desktop: 四角礼盒堆形状各异，有 90° 翻倒的大盒，数量多且高度不到树一半", async () => {
      const s = await state(page);
      const gifts = s.webgl.gifts;
      assert.equal(gifts.boxes, 41);
      assert.equal(gifts.clusters, 4);
      assert.equal(gifts.stacks, 18);
      assert.equal(gifts.maxStackDepth, 4);
      assert.equal(gifts.bows, 18);
      assert.equal(gifts.tiltedBoxes, 8);
      assert.ok(Math.abs(gifts.maxTilt - Math.PI / 2) < 1e-6, JSON.stringify(gifts));
      assert.ok(gifts.vertices > 9000 && gifts.triangles > 3000, JSON.stringify(gifts));
      assert.ok(gifts.maxWidth > gifts.minWidth * 2, JSON.stringify(gifts));
      assert.ok(gifts.maxHeight > gifts.minHeight * 2, JSON.stringify(gifts));
      assert.ok(gifts.maxStackHeight > gifts.maxHeight * 1.5, JSON.stringify(gifts));
      assert.ok(gifts.maxExtent > 4.8 && gifts.maxExtent < 5.05, JSON.stringify(gifts));
      assert.ok(gifts.maxStackHeight <= gifts.heightLimit, JSON.stringify(gifts));
      assert.ok(gifts.maxTopY <= gifts.topLimitY, JSON.stringify(gifts));
      metrics.desktop.gifts = gifts;
    });

    await step("desktop: 初始弹出贺卡、默认祝福对象为高咏琪、音乐默认开启、其余场景不可聚焦", async () => {
      const s = await state(page);
      assert.equal(s.cardOpen, true);
      assert.equal(s.name, "高咏琪");
      assert.equal(s.musicOn, true);
      assert.equal(s.music.enabled, false);
      assert.equal(s.music.contextState, "uninitialized");
      assert.equal(s.sceneReady, false);
      assert.equal(s.cardHidden, false);
      assert.equal(s.snowCount >= 150, true, `snow=${s.snowCount}`);
      const ui = await page.evaluate(() => {
        const card = document.querySelector("#greetingCard");
        const rect = card.getBoundingClientRect();
        const paper = document.querySelector(".card-paper");
        const title = document.querySelector("#greetingTitle");
        const heading = [title.getAttribute("aria-label"), title.innerText, title.textContent].filter(Boolean).join(" ");
        return {
          visible: getComputedStyle(card).visibility === "visible" && getComputedStyle(card).opacity !== "0",
          insideViewport:
            rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight,
          paperBackground: getComputedStyle(paper).backgroundImage,
          paperOverflow: paper.scrollHeight - paper.clientHeight,
          titleText: document.querySelector("#cardName").textContent,
          titleHasWish: heading.includes("高咏琪") && heading.includes("圣诞快乐"),
          titleContained: title.scrollWidth <= title.clientWidth + 1,
          pageTitle: document.title,
          heading: heading.slice(0, 100),
          sceneInert: [...document.querySelectorAll(".scene-ui")].every((el) => el.inert),
          worldInert: document.querySelector("#world").inert,
          worldLabel: document.querySelector("#tree").getAttribute("aria-label"),
          dialogRole: document.querySelector("#greetingLayer").getAttribute("role"),
          musicPressed: document.querySelector("#musicBtn").getAttribute("aria-pressed"),
          musicLabel: document.querySelector("#musicBtn").getAttribute("aria-label"),
          musicClass: document.querySelector("#musicBtn").className,
        };
      });
      assert.equal(ui.visible, true);
      assert.equal(ui.insideViewport, true);
      assert.equal(ui.paperBackground.includes("gradient"), true);
      assert.equal(Math.abs(ui.paperOverflow) <= 1, true, `paper overflow=${ui.paperOverflow}`);
      assert.equal(ui.titleText, "高咏琪");
      assert.equal(ui.titleHasWish, true, ui.heading);
      assert.equal(ui.pageTitle, "高咏琪，圣诞快乐 · 星愿之夜");
      assert.equal(ui.titleContained, true);
      assert.equal(ui.sceneInert, true);
      assert.equal(ui.worldInert, true);
      assert.equal(ui.dialogRole, "dialog");
      assert.ok(ui.worldLabel.length > 0);
      assert.equal(ui.musicPressed, "true");
      assert.equal(ui.musicLabel, "关闭八音盒音乐");
      assert.ok(ui.musicClass.includes("is-on"));
    });

    await step("desktop: 开场烟花持续在天空中升起并绽放", async () => {
      await page.waitForFunction(() => window.__christmas.getState().fireworks.autoLaunches >= 3, null, {
        timeout: 5000,
      });
      const s = await state(page);
      assert.equal(s.fireworks.mode, "card");
      assert.equal(s.fireworks.autoLaunches >= 3, true);
      metrics.desktop.autoLaunchesBeforeClose = s.fireworks.autoLaunches;
    });

    await step("desktop: 点击贺卡内部不会关闭，高咏琪三字完整显示且换名字已移除", async () => {
      await page.evaluate(() => {
        document.querySelector(".card-wish").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      });
      assert.equal((await state(page)).cardOpen, true);
      await page.waitForTimeout(120);
      let musicAfterGesture = await state(page);
      assert.equal(musicAfterGesture.musicOn, true);
      assert.equal(musicAfterGesture.music.enabled, true);
      assert.ok(musicAfterGesture.music.scheduledNotes > 0);
      assert.equal(musicAfterGesture.music.tempoBpm, 132);
      assert.ok(musicAfterGesture.music.beatSec < 0.5);
      let musicUi = await page.evaluate(() => {
        const button = document.querySelector("#musicBtn");
        return {
          pressed: button.getAttribute("aria-pressed"),
          label: button.getAttribute("aria-label"),
          cls: button.className,
        };
      });
      assert.equal(musicUi.pressed, "true");
      assert.equal(musicUi.label, "关闭八音盒音乐");
      assert.ok(musicUi.cls.includes("is-on") && musicUi.cls.includes("is-playing"));
      metrics.desktop.music = {
        contextState: musicAfterGesture.music.contextState,
        scheduledNotes: musicAfterGesture.music.scheduledNotes,
        tempoBpm: musicAfterGesture.music.tempoBpm,
      };

      const info = await page.evaluate(() => {
        const name = document.querySelector("#cardName");
        const line = document.querySelector(".name-line");
        const area = document.querySelector(".card-name-area");
        const paper = document.querySelector(".card-paper");
        const range = document.createRange();
        range.selectNodeContents(name);
        const glyph = range.getBoundingClientRect();
        const nameRect = name.getBoundingClientRect();
        const areaRect = area.getBoundingClientRect();
        const paperRect = paper.getBoundingClientRect();
        return {
          text: name.textContent,
          sceneText: document.querySelector(".scene-kicker [data-name]").textContent,
          heading: document.querySelector("#greetingTitle").textContent,
          title: document.title,
          nameClass: name.className,
          editArtifacts: document.querySelectorAll(
            "#nameEditBtn, .name-edit, #nameForm, .name-form, #nameInput, #nameCancel"
          ).length,
          visibleTextHasEdit: document.body.innerText.includes("换名字"),
          overflow: getComputedStyle(name).overflow,
          lineOverflow: line.scrollWidth - line.clientWidth,
          glyph: { left: glyph.left, right: glyph.right, top: glyph.top, bottom: glyph.bottom, width: glyph.width },
          nameRect: { left: nameRect.left, right: nameRect.right, top: nameRect.top, bottom: nameRect.bottom },
          areaRect: { left: areaRect.left, right: areaRect.right, top: areaRect.top, bottom: areaRect.bottom },
          paperRect: { left: paperRect.left, right: paperRect.right, top: paperRect.top, bottom: paperRect.bottom },
        };
      });
      assert.equal(info.text, "高咏琪");
      assert.equal(info.sceneText, "高咏琪");
      assert.ok(info.heading.includes("高咏琪") && info.heading.includes("圣诞快乐"));
      assert.equal(info.title, "高咏琪，圣诞快乐 · 星愿之夜");
      assert.equal(info.nameClass, "card-name name-len-s");
      assert.equal(info.editArtifacts, 0);
      assert.equal(info.visibleTextHasEdit, false);
      assert.equal(info.overflow, "visible");
      assert.ok(info.lineOverflow <= 1, `line overflow=${info.lineOverflow}`);
      assert.ok(info.glyph.left >= info.areaRect.left + 4, JSON.stringify(info.glyph));
      assert.ok(info.glyph.right <= info.areaRect.right - 4, JSON.stringify(info.glyph));
      assert.ok(info.glyph.left >= info.paperRect.left && info.glyph.right <= info.paperRect.right, JSON.stringify(info.glyph));
      assert.ok(info.glyph.top >= info.paperRect.top && info.glyph.bottom <= info.paperRect.bottom, JSON.stringify(info.glyph));
      assert.ok(info.glyph.width > 90, `three-char name glyph width=${info.glyph.width}`);
      assert.ok(info.nameRect.left >= info.areaRect.left && info.nameRect.right <= info.areaRect.right);

      // A previously saved old name must no longer override the new fixed recipient.
      await page.evaluate(() => localStorage.setItem("starlit-christmas.name", "旧名字"));
      await page.reload({ waitUntil: "load" });
      await waitForChristmas(page, 10);
      const s = await state(page);
      assert.equal(s.cardOpen, true);
      assert.equal(s.name, "高咏琪");
      assert.equal(s.musicOn, true);
      assert.equal(s.music.enabled, false);
      assert.equal(s.music.contextState, "uninitialized");
      const restored = await page.evaluate(() => document.querySelector("#cardName").textContent);
      assert.equal(restored, "高咏琪");
      await page.evaluate(() => localStorage.removeItem("starlit-christmas.name"));
    });

    await step("desktop: 点击卡片以外关闭贺卡并进入 4.4 秒开场，轻触可跳过且不会重播", async () => {
      const target = await page.evaluate(() => {
        const el = document.elementFromPoint(26, 26);
        const name = el ? `${el.tagName}#${el.id}.${el.className}` : "none";
        if (el) el.click();
        return name;
      });
      assert.ok(target.includes("greetingLayer"), target);
      let s = await state(page);
      assert.equal(s.cardOpen, false);
      await waitForCardHidden(page, { keepIntro: true });
      s = await state(page);
      assert.equal(s.intro.active, true, JSON.stringify(s.intro));
      assert.equal(s.intro.played, true, JSON.stringify(s.intro));
      assert.ok(s.intro.durationMs >= 3000 && s.intro.durationMs <= 5000, JSON.stringify(s.intro));
      assert.ok(s.intro.progress > 0 && s.intro.progress < 1, JSON.stringify(s.intro));
      assert.ok(s.webgl.reveal < 1, `lights should still be waking up: ${s.webgl.reveal}`);
      const opening = await page.evaluate(() => ({
        worldOpacity: parseFloat(getComputedStyle(document.querySelector("#world")).opacity),
        snowOpacity: parseFloat(getComputedStyle(document.querySelector("#snow")).opacity),
        skipHidden: document.querySelector("#introSkip").hidden,
      }));
      assert.ok(opening.worldOpacity < 0.95, JSON.stringify(opening));
      assert.ok(opening.snowOpacity < 0.5, JSON.stringify(opening));
      assert.equal(opening.skipHidden, false);
      await page.evaluate(() => {
        window.dispatchEvent(
          new PointerEvent("pointerdown", {
            bubbles: true,
            cancelable: true,
            pointerId: 91,
            pointerType: "touch",
            clientX: 720,
            clientY: 460,
          })
        );
      });
      await page.waitForFunction(() => !window.__christmas.getState().intro.active, null, { timeout: 2000 });
      s = await state(page);
      assert.equal(s.intro.skipped, true);
      assert.equal(s.webgl.reveal, 1.1);
      assert.equal(s.fireworks.manualLaunches >= 1, true);
      await page.waitForTimeout(750);
      await page.waitForFunction(
        () => parseFloat(getComputedStyle(document.querySelector("#world")).opacity) > 0.999,
        null,
        { timeout: 2000 }
      );
      s = await state(page);
      assert.equal(s.sceneReady, true);
      assert.equal(s.fireworks.mode, "scene");
      const visibility = await page.evaluate(() => {
        const world = document.querySelector("#world");
        const header = document.querySelector(".site-header");
        const layer = document.querySelector("#greetingLayer");
        return {
          layerHidden: layer.hidden,
          worldOpacity: parseFloat(getComputedStyle(world).opacity),
          worldInert: world.inert,
          headerInert: header.inert,
          headerVisible: getComputedStyle(header).visibility,
          headerOpacity: parseFloat(getComputedStyle(header).opacity),
          hasHud: !!document.querySelector(".orbit-hud, .compass, .hud-hint, #directionLabel, #orbitLeft, #orbitRight"),
          hasOldPrompt: document.body.innerText.includes("拖动 / 滚轮环顾") || document.body.innerText.includes("左右滑动看树"),
          focusedId: document.activeElement && document.activeElement.id,
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth,
        };
      });
      assert.equal(visibility.layerHidden, true);
      assert.equal(visibility.worldOpacity, 1);
      assert.equal(visibility.worldInert, false);
      assert.equal(visibility.headerInert, false);
      assert.equal(visibility.headerVisible, "visible");
      assert.equal(visibility.headerOpacity, 1);
      assert.equal(visibility.hasHud, false);
      assert.equal(visibility.hasOldPrompt, false);
      assert.equal(visibility.focusedId, "world");
      assert.equal(visibility.scrollWidth <= visibility.innerWidth, true);
    });

    await step("desktop: 分层树冠挡住烟花，烟花仍显示在雪地前", async () => {
      const layers = await page.evaluate(() => {
        const z = (selector) => Number(getComputedStyle(document.querySelector(selector)).zIndex);
        return {
          ground: z("#world"),
          fireworks: z("#fireworks"),
          canopy: z("#treeFront"),
          overlay: z("#overlay"),
          snow: z("#snow"),
          canopyOpacity: Number(getComputedStyle(document.querySelector("#treeFront")).opacity),
          canopyVisible: !document.querySelector("#treeFront").hidden,
        };
      });
      assert.equal(layers.canopyVisible, true);
      assert.ok(layers.canopyOpacity > 0.99, JSON.stringify(layers));
      assert.ok(layers.ground < layers.fireworks && layers.fireworks < layers.canopy, JSON.stringify(layers));
      assert.ok(layers.fireworks < layers.overlay && layers.fireworks < layers.snow, JSON.stringify(layers));

      // Paint a saturated horizontal stripe on the real firework canvas while
      // pausing its fade. The stripe must cross the open snowfield left and
      // right of the tree, yet be cut cleanly by the opaque canopy silhouette.
      // The layer checks above also keep the star and falling snow in front.
      await page.evaluate(() => {
        window.__savedFireworksUpdate = window.Christmas.Fireworks.prototype.update;
        window.Christmas.Fireworks.prototype.update = function () {};
        const canvas = document.querySelector("#fireworks");
        const ctx = canvas.getContext("2d");
        const dpr = window.devicePixelRatio || 1;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
        ctx.fillStyle = "#ff00ff";
        ctx.fillRect(0, 440 * dpr, canvas.width, 20 * dpr);
      });
      let samples;
      try {
        await page.waitForTimeout(80);
        const png = await page.screenshot({ type: "png" });
        samples = await page.evaluate(async (b64) => {
          const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
          const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
          const c = document.createElement("canvas");
          c.width = bitmap.width;
          c.height = bitmap.height;
          const ctx = c.getContext("2d", { willReadFrequently: true });
          ctx.drawImage(bitmap, 0, 0);
          const avg = (x, y) => {
            const d = ctx.getImageData(x - 3, y - 3, 7, 7).data;
            let r = 0;
            let g = 0;
            let b = 0;
            for (let i = 0; i < d.length; i += 4) {
              r += d[i];
              g += d[i + 1];
              b += d[i + 2];
            }
            const n = d.length / 4;
            return [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
          };
          return {
            inside: avg(720, 448),
            outsideLeft: avg(180, 448),
            outsideRight: avg(1260, 448),
          };
        }, png.toString("base64"));
      } finally {
        await page.evaluate(() => {
          window.Christmas.Fireworks.prototype.update = window.__savedFireworksUpdate;
          delete window.__savedFireworksUpdate;
          const canvas = document.querySelector("#fireworks");
          const ctx = canvas.getContext("2d");
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.globalCompositeOperation = "source-over";
          ctx.globalAlpha = 1;
          ctx.clearRect(0, 0, canvas.width, canvas.height);
        });
      }
      for (const side of [samples.outsideLeft, samples.outsideRight]) {
        assert.ok(side[0] > 120 && side[2] > 120 && side[1] < 60, `fireworks should show over open snow: ${JSON.stringify(side)}`);
      }
      assert.ok(samples.inside[1] > samples.inside[0] && samples.inside[1] > samples.inside[2], `tree should cover the stripe: ${JSON.stringify(samples.inside)}`);
      metrics.desktop.fireworkOcclusion = samples;
    });

    await step("desktop: 方向键每次切换 90°，转一圈回到正面", async () => {
      const before = await state(page);
      for (const expected of ["右侧", "背面", "左侧", "正面"]) {
        await page.evaluate(() => {
          window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
        });
        await waitForDirection(page, expected);
      }
      const after = await state(page);
      assert.ok(Math.abs(after.targetAngle - before.targetAngle - Math.PI * 2) < 0.06);
      assert.equal(after.direction, "正面");
      metrics.desktop.angleAfterFourSteps = Number(after.angle.toFixed(3));
    });

    await step("desktop: 滚轮滑动可以环顾至右侧", async () => {
      const before = await state(page);
      const prevented = await page.evaluate(() => {
        const world = document.querySelector("#world");
        const event = new WheelEvent("wheel", { deltaY: 360, bubbles: true, cancelable: true });
        world.dispatchEvent(event);
        return event.defaultPrevented;
      });
      assert.equal(prevented, true);
      await waitForDirection(page, "右侧");
      const after = await state(page);
      assert.ok(Math.abs(after.targetAngle - before.targetAngle - 0.9) < 0.02);
      metrics.desktop.wheelDelta = Number((after.targetAngle - before.targetAngle).toFixed(3));
    });

    await step("desktop: 鼠标拖动可旋转，不触发烟花；上下拖动可改变高度", async () => {
      const before = await state(page);
      await pointer(page, "pointerdown", 620, 410, { pointerId: 31 });
      await pointer(page, "pointermove", 800, 410, { pointerId: 31 });
      await page.waitForTimeout(180);
      await pointer(page, "pointerup", 800, 410, { pointerId: 31, buttons: 0 });
      await waitForDirection(page, "正面");
      let after = await state(page);
      assert.ok(Math.abs(after.targetAngle - (before.targetAngle - 180 * 0.0062)) < 0.03);
      assert.equal(after.fireworks.manualLaunches, before.fireworks.manualLaunches);

      const tiltBefore = after.targetTilt;
      await pointer(page, "pointerdown", 600, 360, { pointerId: 32 });
      await pointer(page, "pointermove", 600, 470, { pointerId: 32 });
      await pointer(page, "pointerup", 600, 470, { pointerId: 32, buttons: 0 });
      await page.waitForTimeout(450);
      after = await state(page);
      assert.ok(Math.abs(after.targetTilt - (tiltBefore + 110 * 0.0027)) < 0.02);
      assert.ok(after.tilt > tiltBefore + 0.2);
      assert.ok(after.tilt <= 0.56 + 1e-6);
      metrics.desktop.tiltAfterDrag = Number(after.tilt.toFixed(3));

      // A quick flick keeps a little angular momentum that decays smoothly.
      await pointer(page, "pointerdown", 600, 430, { pointerId: 33 });
      await pointer(page, "pointermove", 750, 430, { pointerId: 33 });
      await pointer(page, "pointerup", 750, 430, { pointerId: 33, buttons: 0 });
      const spinStart = await state(page);
      assert.ok(Math.abs(spinStart.spinVelocity) > 0.05, `spinVelocity=${spinStart.spinVelocity}`);
      await page.waitForTimeout(260);
      const spinLater = await state(page);
      assert.ok(spinLater.targetAngle < spinStart.targetAngle - 0.02, `${spinStart.targetAngle} -> ${spinLater.targetAngle}`);
      assert.ok(Math.abs(spinLater.spinVelocity) < Math.abs(spinStart.spinVelocity), `${spinStart.spinVelocity} -> ${spinLater.spinVelocity}`);
    });

    await step("desktop: 轻点夜空和烟花按钮都会发射新烟花", async () => {
      let before = await state(page);
      await pointer(page, "pointerdown", 350, 230, { pointerId: 41 });
      await pointer(page, "pointerup", 350, 230, { pointerId: 41, buttons: 0 });
      let after = await state(page);
      assert.equal(after.fireworks.manualLaunches, before.fireworks.manualLaunches + 1);
      await page.waitForTimeout(600);
      after = await state(page);
      assert.ok(after.fireworks.rockets + after.fireworks.particles > 0);

      before = after;
      const heartBaseline = after.fireworks.heartBursts;
      await clickElement(page, "#fireworkBtn");
      after = await state(page);
      assert.equal(after.fireworks.manualLaunches, before.fireworks.manualLaunches + 1);
      await page.waitForFunction(
        (baseline) => window.__christmas.getState().fireworks.heartBursts > baseline,
        heartBaseline,
        { timeout: 5000 }
      );

      // Freeze new automatic launches, let every existing trail finish, then
      // check the real canvas alpha. A sticky 1/255 destination-out residue
      // previously left dark firework ghosts behind once the sky was empty.
      await page.evaluate(() => {
        window.Christmas.Fireworks.prototype._autoLaunch = function () {
          this.autoTimer = 120;
        };
      });
      await page.waitForFunction(
        () => {
          const f = window.__christmas.getState().fireworks;
          return f.particles === 0 && f.rockets === 0 && f.flashes === 0;
        },
        null,
        { timeout: 15000 }
      );
      await page.waitForTimeout(120);
      const residual = await page.evaluate(() => {
        const canvas = document.querySelector("#fireworks");
        const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
        let nonZero = 0;
        let maxAlpha = 0;
        for (let i = 3; i < data.length; i += 4) {
          if (data[i] !== 0) {
            nonZero++;
            if (data[i] > maxAlpha) maxAlpha = data[i];
          }
        }
        return { nonZero, maxAlpha, width: canvas.width, height: canvas.height };
      });
      assert.equal(residual.nonZero, 0, JSON.stringify(residual));
      assert.equal(residual.maxAlpha, 0);
      metrics.desktop.fireworksResidual = residual;

      await page.waitForFunction(() => window.__christmas.getState().fireworkWishVisible, null, { timeout: 5500 });
      const wishText = await page.evaluate(() =>
        document.querySelector("#fireworkWish").textContent.replace(/\s+/g, "")
      );
      assert.equal(wishText, "高咏琪，圣诞快乐");
    });

    await step("desktop: 点星星落下星尘与爱心，点礼物打开礼盒并显示一句专属祝福", async () => {
      let before = await state(page);
      const star = before.starScreen;
      await pointer(page, "pointerdown", star.x, star.y, { pointerId: 45 });
      await pointer(page, "pointerup", star.x, star.y, { pointerId: 45, buttons: 0 });
      let after = await state(page);
      assert.equal(after.magic.starWishes, before.magic.starWishes + 1);
      assert.equal(after.fireworks.manualLaunches, before.fireworks.manualLaunches);
      assert.ok(after.magic.particles > 20, JSON.stringify(after.magic));

      const gifts = await page.evaluate(() => window.__christmas.getGiftTargets());
      assert.ok(gifts.length >= 18, `gift targets=${gifts.length}`);
      const visible = gifts.filter((gift) => gift.frontFacing && gift.x > 400 && gift.x < 1080);
      assert.ok(visible.length > 0, "there should be a front-facing gift to tap");
      const target = visible.reduce((best, gift) => (gift.y > best.y ? gift : best), visible[0]);
      before = await state(page);
      await pointer(page, "pointerdown", target.x, target.y, { pointerId: 46 });
      await pointer(page, "pointerup", target.x, target.y, { pointerId: 46, buttons: 0 });
      after = await state(page);
      assert.equal(after.magic.giftSparkles, before.magic.giftSparkles + 1);
      assert.equal(after.giftNoteOpen, true);
      assert.equal(after.fireworks.manualLaunches, before.fireworks.manualLaunches);
      const note = await page.evaluate(() => {
        const el = document.querySelector("#giftNote");
        return {
          visible: el.classList.contains("is-visible"),
          hidden: el.getAttribute("aria-hidden"),
          text: document.querySelector("#giftNoteText").textContent,
        };
      });
      assert.equal(note.visible, true);
      assert.equal(note.hidden, "false");
      assert.ok(note.text.length >= 12, note.text);
      await clickElement(page, "#giftNoteClose");
      assert.equal((await state(page)).giftNoteOpen, false);
    });

    await step("desktop: 方向键、空格和 M 键键盘操作可用", async () => {
      let before = await state(page);
      const left = await page.evaluate(() => {
        const event = new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true });
        window.dispatchEvent(event);
        return { prevented: event.defaultPrevented };
      });
      assert.equal(left.prevented, true);
      await waitForDirection(page, ["正面", "右侧", "背面", "左侧"][(before.directionIndex + 3) % 4]);
      let after = await state(page);
      assert.ok(Math.abs(after.targetAngle - (before.targetAngle - Math.PI / 2)) < 0.02);

      before = after;
      const space = await page.evaluate(() => {
        const event = new KeyboardEvent("keydown", { key: " ", code: "Space", bubbles: true, cancelable: true });
        window.dispatchEvent(event);
        return { prevented: event.defaultPrevented };
      });
      assert.equal(space.prevented, true);
      after = await state(page);
      assert.equal(after.fireworks.manualLaunches, before.fireworks.manualLaunches + 1);

      before = after;
      assert.equal(after.musicOn, true);
      assert.equal(after.music.enabled, true);
      const notesBeforeToggle = after.music.scheduledNotes;
      await page.evaluate(() => {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "m", bubbles: true, cancelable: true }));
      });
      await page.waitForTimeout(150);
      after = await state(page);
      assert.equal(after.musicOn, false);
      assert.equal(after.music.enabled, false);
      assert.equal(await page.evaluate(() => document.querySelector("#musicBtn").getAttribute("aria-pressed")), "false");
      assert.equal(await page.evaluate(() => document.querySelector("#musicBtn").getAttribute("aria-label")), "开启八音盒音乐");

      await page.evaluate(() => {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "m", bubbles: true, cancelable: true }));
      });
      await page.waitForTimeout(250);
      after = await state(page);
      assert.equal(after.musicOn, true);
      assert.equal(after.music.enabled, true);
      assert.ok(after.music.scheduledNotes > notesBeforeToggle);
      assert.equal(await page.evaluate(() => document.querySelector("#musicBtn").getAttribute("aria-pressed")), "true");
      assert.equal(await page.evaluate(() => document.querySelector("#musicBtn").getAttribute("aria-label")), "关闭八音盒音乐");
    });

    await step("desktop: 可重看贺卡，Esc 与贺卡内按钮都能关闭", async () => {
      await clickElement(page, "#cardBtn");
      await page.waitForTimeout(120);
      let s = await state(page);
      assert.equal(s.cardOpen, true);
      let dom = await page.evaluate(() => ({
        hidden: document.querySelector("#greetingLayer").hidden,
        sceneInert: [...document.querySelectorAll(".scene-ui")].every((el) => el.inert),
        worldInert: document.querySelector("#world").inert,
      }));
      assert.equal(dom.hidden, false);
      assert.equal(dom.sceneInert, true);
      assert.equal(dom.worldInert, true);

      await page.keyboard.press("Escape");
      await waitForCardHidden(page, { keepIntro: true });
      let reclosed = await state(page);
      assert.equal(reclosed.cardOpen, false);
      assert.equal(reclosed.intro.active, false, "the opening must not replay on every reopen");

      await clickElement(page, "#cardBtn");
      await page.waitForTimeout(120);
      await clickElement(page, "#enterBtn");
      await waitForCardHidden(page);
      s = await state(page);
      assert.equal(s.cardOpen, false);
      assert.equal(s.sceneReady, true);
    });

    await step("desktop: 自动环顾、帧率与资源请求正常，控制台无错误", async () => {
      const before = await state(page);
      await page.waitForFunction(() => window.__christmas.getState().autoRotating, null, { timeout: 7000 });
      await page.waitForTimeout(900);
      const later = await state(page);
      assert.equal(later.autoRotating, true);
      assert.ok(later.targetAngle > before.targetAngle + 0.02, `${before.targetAngle} -> ${later.targetAngle}`);
      const perf = await sampleFps(page, 800);
      metrics.desktop.fps = Number(perf.fps.toFixed(1));
      metrics.desktop.slowFrames = perf.slowFrames;
      assert.ok(perf.fps > 30, `fps=${perf.fps}`);
      assert.equal(errors.length, 0, errors.join("\n"));
      const external = requests.filter((url) => !url.startsWith(ORIGIN) && !url.startsWith("data:"));
      assert.deepEqual(external, []);
      metrics.desktop.warnings = warnings;
      metrics.desktop.requests = [...new Set(requests)].map((url) => url.replace(ORIGIN, ""));
    });

    await step("file:// 双击可离线运行，且不发起任何网络请求", async () => {
      const { page: filePage, errors: fileErrors, requests: fileRequests } = await newDiagnosticPage(browser.context);
      const fileUrl = pathToFileURL(path.join(ROOT, "index.html")).href + "?name=" + encodeURIComponent("小明");
      await filePage.goto(fileUrl, { waitUntil: "load" });
      await waitForChristmas(filePage, 12);
      const fs = await state(filePage);
      assert.equal(fs.cardOpen, true);
      assert.equal(fs.webgl.ok, true);
      assert.equal(fs.name, "小明");
      assert.ok(fs.snowCount > 0);
      const nonFile = fileRequests.filter((url) => !url.startsWith("file:") && !url.startsWith("data:"));
      assert.deepEqual(nonFile, []);
      assert.equal(fileErrors.length, 0, fileErrors.join("\n"));
      await filePage.close();
    });
  } finally {
    await browser.cleanup();
  }
}

async function runMobile() {
  const browser = await launchContext({
    width: 390,
    height: 844,
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  try {
    const { page, errors, warnings, requests } = await newDiagnosticPage(browser.context);
    await page.goto(`${ORIGIN}/`, { waitUntil: "load" });
    await waitForChristmas(page, 16);
    await page.waitForTimeout(550);

    await step("mobile: 贺卡和提示完整落在 390×844 视口内，文字不溢出", async () => {
      const info = await page.evaluate(() => {
        const rect = (sel) => {
          const r = document.querySelector(sel).getBoundingClientRect();
          return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
        };
        const paper = document.querySelector(".card-paper");
        return {
          card: rect("#greetingCard"),
          hint: rect("#outsideHint"),
          paperOverflowX: paper.scrollWidth - paper.clientWidth,
          paperOverflowY: paper.scrollHeight - paper.clientHeight,
          pageOverflowX: document.documentElement.scrollWidth - innerWidth,
          titleWidth: document.querySelector(".card-title").scrollWidth - document.querySelector(".card-title").clientWidth,
          heading: document.querySelector("#greetingTitle").textContent,
        };
      });
      assert.ok(info.card.left >= 12 && info.card.right <= 390 - 12);
      assert.ok(info.card.top >= 0 && info.card.bottom < 844);
      assert.ok(info.hint.left >= 0 && info.hint.right <= 390);
      assert.ok(info.hint.bottom <= 844);
      assert.ok(Math.abs(info.paperOverflowX) <= 1 && Math.abs(info.paperOverflowY) <= 1);
      assert.ok(info.pageOverflowX <= 1);
      assert.ok(info.titleWidth <= 1);
      assert.ok(info.heading.includes("高咏琪") && info.heading.includes("圣诞快乐"));
      let s = await state(page);
      assert.equal(s.webgl.ok, true);
      assert.equal(s.musicOn, true);
      assert.equal(await page.evaluate(() => document.querySelector("#musicBtn").getAttribute("aria-pressed")), "true");
      assert.equal(/swiftshader|llvmpipe|software/i.test(s.webgl.renderer), false);
      metrics.mobile = { viewport: s.viewport, renderer: s.webgl.renderer, points: s.webgl.pointCount };
    });

    await step("mobile: 关闭贺卡后底部不再有提示框，顶部控件与树景正常显示", async () => {
      await clickElement(page, "#enterBtn");
      await waitForCardHidden(page);
      await page.waitForTimeout(600);
      const layout = await page.evaluate(() => {
        const rect = (sel) => {
          const r = document.querySelector(sel).getBoundingClientRect();
          return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
        };
        return {
          controls: rect(".controls"),
          brand: rect(".brand"),
          worldOpacity: parseFloat(getComputedStyle(document.querySelector("#world")).opacity),
          canopyOpacity: parseFloat(getComputedStyle(document.querySelector("#treeFront")).opacity),
          pageOverflowX: document.documentElement.scrollWidth - innerWidth,
          hasHud: !!document.querySelector(".orbit-hud, .compass, .hud-hint, #directionLabel, #orbitLeft, #orbitRight"),
          hasOldPrompt: document.body.innerText.includes("拖动 / 滚轮环顾") || document.body.innerText.includes("左右滑动看树"),
          greetingDisplay: getComputedStyle(document.querySelector(".scene-greeting")).display,
        };
      });
      assert.ok(layout.controls.right <= 390);
      assert.ok(layout.brand.right <= layout.controls.left);
      assert.equal(layout.worldOpacity, 1);
      assert.equal(layout.canopyOpacity, 1);
      assert.ok(layout.pageOverflowX <= 1);
      assert.equal(layout.hasHud, false);
      assert.equal(layout.hasOldPrompt, false);
      assert.equal(layout.greetingDisplay, "none");
      const s = await state(page);
      assert.equal(s.sceneReady, true);
      assert.equal(s.webgl.layerMode, "ground");
      assert.equal(s.webglLayers.canopy, "canopy");
      assert.ok(s.snowCount >= 70);
    });

    await step("mobile: 触摸横向滑动可环顾，且不会误触烟花", async () => {
      const before = await state(page);
      await page.evaluate(() => {
        const world = document.querySelector("#world");
        world.dispatchEvent(
          new PointerEvent("pointerdown", {
            bubbles: true,
            cancelable: true,
            pointerId: 71,
            pointerType: "touch",
            isPrimary: true,
            button: 0,
            buttons: 1,
            clientX: 305,
            clientY: 430,
          })
        );
      });
      await page.evaluate(() => {
        window.dispatchEvent(
          new PointerEvent("pointermove", {
            bubbles: true,
            pointerId: 71,
            pointerType: "touch",
            isPrimary: true,
            buttons: 1,
            clientX: 120,
            clientY: 435,
          })
        );
      });
      await page.waitForTimeout(180);
      await page.evaluate(() => {
        window.dispatchEvent(
          new PointerEvent("pointerup", {
            bubbles: true,
            pointerId: 71,
            pointerType: "touch",
            isPrimary: true,
            button: 0,
            buttons: 0,
            clientX: 120,
            clientY: 435,
          })
        );
      });
      await waitForDirection(page, "右侧");
      const after = await state(page);
      assert.ok(Math.abs(after.targetAngle - (before.targetAngle + 185 * 0.0062)) < 0.04);
      assert.equal(after.fireworks.manualLaunches, before.fireworks.manualLaunches);
      metrics.mobile.swipeAngle = Number((after.targetAngle - before.targetAngle).toFixed(3));
    });

    await step("mobile: 轻点夜空可放烟花，音乐按钮可开可关", async () => {
      const before = await state(page);
      await page.evaluate(() => {
        const world = document.querySelector("#world");
        const init = {
          bubbles: true,
          cancelable: true,
          pointerId: 72,
          pointerType: "touch",
          isPrimary: true,
          button: 0,
          clientX: 36,
          clientY: 270,
        };
        world.dispatchEvent(new PointerEvent("pointerdown", { ...init, buttons: 1 }));
        window.dispatchEvent(new PointerEvent("pointerup", { ...init, buttons: 0 }));
      });
      let after = await state(page);
      assert.equal(after.fireworks.manualLaunches, before.fireworks.manualLaunches + 1);

      await clickElement(page, "#musicBtn");
      await page.waitForTimeout(150);
      after = await state(page);
      assert.equal(after.musicOn, false);
      assert.equal(after.music.enabled, false);
      assert.equal(await page.evaluate(() => document.querySelector("#musicBtn").getAttribute("aria-pressed")), "false");
      await clickElement(page, "#musicBtn");
      await page.waitForTimeout(260);
      after = await state(page);
      assert.equal(after.musicOn, true);
      assert.equal(after.music.enabled, true);
      assert.ok(after.music.scheduledNotes > 0);
      assert.equal(await page.evaluate(() => document.querySelector("#musicBtn").getAttribute("aria-pressed")), "true");
    });

    await step("mobile: 高分屏下稳定渲染，无控制台错误或外链请求", async () => {
      const before = await state(page);
      const perf = await sampleFps(page, 1000);
      metrics.mobile.fps = Number(perf.fps.toFixed(1));
      metrics.mobile.slowFrames = perf.slowFrames;
      assert.ok(perf.fps > 30, `fps=${perf.fps}`);
      assert.equal(errors.length, 0, errors.join("\n"));
      const external = requests.filter((url) => !url.startsWith(ORIGIN) && !url.startsWith("data:"));
      assert.deepEqual(external, []);
      metrics.mobile.warnings = warnings;
      metrics.mobile.after = {
        direction: before.direction,
        snowCount: before.snowCount,
        fireworks: before.fireworks,
        webgl: before.webgl,
      };
    });
  } finally {
    await browser.cleanup();
  }
}

async function main() {
  await runDesktop();
  await runMobile();
  console.log("\nSUMMARY");
  console.log(`${results.filter((r) => r.ok).length}/${results.length} checks passed`);
  console.log(JSON.stringify(metrics, null, 2));
}

main().catch((error) => {
  console.error("\nSmoke test aborted:", error && error.stack ? error.stack : error);
  console.error(`${results.filter((r) => r.ok).length}/${results.length} checks passed before abort`);
  process.exitCode = 1;
});
