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

async function waitForCardHidden(page) {
  await page.waitForFunction(() => {
    const s = window.__christmas.getState();
    return !s.cardOpen && !s.closing && s.cardHidden;
  }, null, { timeout: 4000 });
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

    await step("desktop: WebGL2 使用硬件 GPU，树体、积雪与立体雪地数据完整", async () => {
      const s = await state(page);
      assert.equal(s.webgl.ok, true, s.webgl.reason);
      assert.equal(s.webgl.pointCount > 14000, true, `points=${s.webgl.pointCount}`);
      assert.equal(s.webgl.counts.ornaments, 60);
      assert.equal(s.webgl.counts.lights > 400, true);
      assert.equal(s.webgl.counts.snowcaps >= 500, true, `snowcaps=${s.webgl.counts.snowcaps}`);
      assert.equal(
        s.webgl.counts.snowcaps < s.webgl.counts.needles * 0.1,
        true,
        `snow=${s.webgl.counts.snowcaps}, needles=${s.webgl.counts.needles}`
      );
      assert.equal(s.webgl.terrain.triangles >= 10000, true, `triangles=${s.webgl.terrain.triangles}`);
      assert.equal(s.webgl.terrain.maxRadius, 120);
      assert.equal(/swiftshader|llvmpipe|software/i.test(s.webgl.renderer), false, s.webgl.renderer);
      assert.equal(s.webgl.dpr, 1);
      metrics.desktop = {
        renderer: s.webgl.renderer,
        points: s.webgl.pointCount,
        counts: s.webgl.counts,
        terrain: s.webgl.terrain,
      };
    });

    await step("desktop: 初始弹出贺卡、默认祝福对象为 xxx、其余场景不可聚焦", async () => {
      const s = await state(page);
      assert.equal(s.cardOpen, true);
      assert.equal(s.name, "xxx");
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
          titleHasWish: heading.includes("xxx") && heading.includes("圣诞快乐"),
          titleContained: title.scrollWidth <= title.clientWidth + 1,
          heading: heading.slice(0, 100),
          sceneInert: [...document.querySelectorAll(".scene-ui")].every((el) => el.inert),
          worldInert: document.querySelector("#world").inert,
          worldLabel: document.querySelector("#tree").getAttribute("aria-label"),
          dialogRole: document.querySelector("#greetingLayer").getAttribute("role"),
        };
      });
      assert.equal(ui.visible, true);
      assert.equal(ui.insideViewport, true);
      assert.equal(ui.paperBackground.includes("gradient"), true);
      assert.equal(Math.abs(ui.paperOverflow) <= 1, true, `paper overflow=${ui.paperOverflow}`);
      assert.equal(ui.titleText, "xxx");
      assert.equal(ui.titleHasWish, true, ui.heading);
      assert.equal(ui.titleContained, true);
      assert.equal(ui.sceneInert, true);
      assert.equal(ui.worldInert, true);
      assert.equal(ui.dialogRole, "dialog");
      assert.ok(ui.worldLabel.length > 0);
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

    await step("desktop: 点击贺卡内部不会关闭，点击换名字可修改并持久化", async () => {
      await page.evaluate(() => {
        document.querySelector(".card-wish").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      });
      assert.equal((await state(page)).cardOpen, true);

      await clickElement(page, "#nameEditBtn");
      let edit = await page.evaluate(() => ({
        formHidden: document.querySelector("#nameForm").hidden,
        displayHidden: document.querySelector("#nameDisplay").hidden,
        focused: document.activeElement && document.activeElement.id,
      }));
      assert.deepEqual(edit, { formHidden: false, displayHidden: true, focused: "nameInput" });

      await page.evaluate(() => {
        const input = document.querySelector("#nameInput");
        input.value = "一二三四五六七八九十冬安";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        document.querySelector("#nameForm").requestSubmit();
      });
      let s = await state(page);
      assert.equal(s.name, "一二三四五六七八九十冬安");
      const longCheck = await page.evaluate(() => {
        const el = document.querySelector("#cardName");
        return {
          text: el.textContent,
          cls: el.className,
          lineWidth: document.querySelector(".name-line").scrollWidth,
          paperWidth: document.querySelector(".card-paper").clientWidth,
          title: document.title,
        };
      });
      assert.equal(longCheck.text, "一二三四五六七八九十冬安");
      assert.equal(longCheck.cls.includes("name-len-l"), true);
      assert.equal(longCheck.lineWidth <= longCheck.paperWidth, true, JSON.stringify(longCheck));
      assert.equal(longCheck.title.includes("一二三四五六七八九十冬安"), true);

      await clickElement(page, "#nameEditBtn");
      await page.evaluate(() => {
        document.querySelector("#nameInput").value = "小明";
        document.querySelector("#nameForm").requestSubmit();
      });
      s = await state(page);
      assert.equal(s.name, "小明");
      const names = await page.evaluate(() => ({
        stored: localStorage.getItem("starlit-christmas.name"),
        card: document.querySelector("#cardName").textContent,
        scene: document.querySelector(".scene-kicker [data-name]").textContent,
        heading: document.querySelector("#greetingTitle").textContent,
        title: document.title,
      }));
      assert.equal(names.stored, "小明");
      assert.equal(names.card, "小明");
      assert.equal(names.scene, "小明");
      assert.ok(names.heading.includes("小明") && names.heading.includes("圣诞快乐"));
      assert.equal(names.title, "小明，圣诞快乐 · 星愿之夜");

      await page.reload({ waitUntil: "load" });
      await waitForChristmas(page, 10);
      s = await state(page);
      assert.equal(s.cardOpen, true);
      assert.equal(s.name, "小明");
      const restored = await page.evaluate(() => document.querySelector("#cardName").textContent);
      assert.equal(restored, "小明");
    });

    await step("desktop: 点击卡片以外区域关闭贺卡，圣诞树与新雪景出现，旧底部提示已移除", async () => {
      const target = await page.evaluate(() => {
        const el = document.elementFromPoint(26, 26);
        const name = el ? `${el.tagName}#${el.id}.${el.className}` : "none";
        if (el) el.click();
        return name;
      });
      assert.ok(target.includes("greetingLayer"), target);
      let s = await state(page);
      assert.equal(s.cardOpen, false);
      await waitForCardHidden(page);
      await page.waitForTimeout(750);
      s = await state(page);
      assert.equal(s.sceneReady, true);
      assert.equal(s.fireworks.mode, "scene");
      assert.equal(s.fireworks.manualLaunches >= 1, true);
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
      await clickElement(page, "#fireworkBtn");
      after = await state(page);
      assert.equal(after.fireworks.manualLaunches, before.fireworks.manualLaunches + 1);
    });

    await step("desktop: 方向键、空格和 M 键键盘操作可用", async () => {
      let before = await state(page);
      const left = await page.evaluate(() => {
        const event = new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true });
        window.dispatchEvent(event);
        return { prevented: event.defaultPrevented };
      });
      assert.equal(left.prevented, true);
      await waitForDirection(page, "左侧");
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
      await page.evaluate(() => {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "m", bubbles: true, cancelable: true }));
      });
      await page.waitForTimeout(250);
      after = await state(page);
      assert.equal(after.musicOn, true);
      assert.equal(after.music.scheduledNotes > 0, true);
      const pressed = await page.evaluate(() => document.querySelector("#musicBtn").getAttribute("aria-pressed"));
      assert.equal(pressed, "true");
      metrics.desktop.music = { contextState: after.music.contextState, scheduledNotes: after.music.scheduledNotes };

      await page.evaluate(() => {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "m", bubbles: true, cancelable: true }));
      });
      await page.waitForTimeout(120);
      after = await state(page);
      assert.equal(after.musicOn, false);
      assert.equal(await page.evaluate(() => document.querySelector("#musicBtn").getAttribute("aria-pressed")), "false");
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
      await waitForCardHidden(page);
      assert.equal((await state(page)).cardOpen, false);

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
      await filePage.goto(pathToFileURL(path.join(ROOT, "index.html")).href, { waitUntil: "load" });
      await waitForChristmas(filePage, 12);
      const fs = await state(filePage);
      assert.equal(fs.cardOpen, true);
      assert.equal(fs.webgl.ok, true);
      assert.equal(fs.name, "xxx");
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
      assert.ok(info.heading.includes("xxx") && info.heading.includes("圣诞快乐"));
      let s = await state(page);
      assert.equal(s.webgl.ok, true);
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
          pageOverflowX: document.documentElement.scrollWidth - innerWidth,
          hasHud: !!document.querySelector(".orbit-hud, .compass, .hud-hint, #directionLabel, #orbitLeft, #orbitRight"),
          hasOldPrompt: document.body.innerText.includes("拖动 / 滚轮环顾") || document.body.innerText.includes("左右滑动看树"),
          greetingDisplay: getComputedStyle(document.querySelector(".scene-greeting")).display,
        };
      });
      assert.ok(layout.controls.right <= 390);
      assert.ok(layout.brand.right <= layout.controls.left);
      assert.equal(layout.worldOpacity, 1);
      assert.ok(layout.pageOverflowX <= 1);
      assert.equal(layout.hasHud, false);
      assert.equal(layout.hasOldPrompt, false);
      assert.equal(layout.greetingDisplay, "none");
      const s = await state(page);
      assert.equal(s.sceneReady, true);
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
          clientX: 190,
          clientY: 230,
        };
        world.dispatchEvent(new PointerEvent("pointerdown", { ...init, buttons: 1 }));
        window.dispatchEvent(new PointerEvent("pointerup", { ...init, buttons: 0 }));
      });
      let after = await state(page);
      assert.equal(after.fireworks.manualLaunches, before.fireworks.manualLaunches + 1);

      await clickElement(page, "#musicBtn");
      await page.waitForTimeout(260);
      after = await state(page);
      assert.equal(after.musicOn, true);
      assert.ok(after.music.scheduledNotes > 0);
      assert.equal(await page.evaluate(() => document.querySelector("#musicBtn").getAttribute("aria-pressed")), "true");
      await clickElement(page, "#musicBtn");
      await page.waitForTimeout(120);
      after = await state(page);
      assert.equal(after.musicOn, false);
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
