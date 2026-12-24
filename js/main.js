(function () {
  "use strict";

  var C = window.Christmas;
  var clamp = C.clamp;
  var TAU = C.TAU;

  var app = document.getElementById("app");
  var world = document.getElementById("world");
  var backdrop = new C.Backdrop(document.getElementById("backdrop"));
  var tree = new C.TreeRenderer(document.getElementById("tree"), document.getElementById("overlay"));
  var snow = new C.Snowfall(document.getElementById("snow"));
  var fireworks = new C.Fireworks(document.getElementById("fireworks"));
  var music = new C.MusicBox();

  var greetingLayer = document.getElementById("greetingLayer");
  var greetingCard = document.getElementById("greetingCard");
  var enterBtn = document.getElementById("enterBtn");
  var outsideHint = document.getElementById("outsideHint");
  var cardBtn = document.getElementById("cardBtn");
  var musicBtn = document.getElementById("musicBtn");
  var fireworkBtn = document.getElementById("fireworkBtn");
  var orbitLeft = document.getElementById("orbitLeft");
  var orbitRight = document.getElementById("orbitRight");
  var nameDisplay = document.getElementById("nameDisplay");
  var nameForm = document.getElementById("nameForm");
  var nameInput = document.getElementById("nameInput");
  var nameEditBtn = document.getElementById("nameEditBtn");
  var nameCancel = document.getElementById("nameCancel");
  var cardName = document.getElementById("cardName");
  var directionLabel = document.getElementById("directionLabel");
  var directionEnglish = document.getElementById("directionEnglish");
  var compassNeedle = document.getElementById("compassNeedle");
  var liveRegion = document.getElementById("liveRegion");
  var webglFallback = document.getElementById("webglFallback");
  var sceneUiEls = Array.prototype.slice.call(document.querySelectorAll(".scene-ui"));
  var compassLabels = Array.prototype.slice.call(document.querySelectorAll(".compass-label"));

  var DIRECTIONS = [
    { zh: "正面", en: "FRONT VIEW" },
    { zh: "右侧", en: "RIGHT SIDE" },
    { zh: "背面", en: "BACK VIEW" },
    { zh: "左侧", en: "LEFT SIDE" },
  ];

  var state = {
    cardOpen: true,
    closing: false,
    name: "xxx",
    angle: 0,
    targetAngle: 0,
    tilt: 0.11,
    targetTilt: 0.11,
    directionIndex: 0,
    fps: 60,
    autoRotating: false,
    editingName: false,
  };

  var reducedMotion = C.prefersReducedMotion();
  var cardHideTimer = 0;
  var lastInteraction = performance.now();
  var drag = null;
  var simTime = 0;
  var lastFrame = performance.now();
  var fpsWindowStart = lastFrame;
  var fpsFrames = 0;
  var totalFrames = 0;
  var resizeQueued = false;

  var NAME_STORAGE_KEY = "starlit-christmas.name";

  // ---------------------------------------------------------------------------
  // Name, title, persistence
  // ---------------------------------------------------------------------------

  function normalizeName(raw) {
    var clean = String(raw == null ? "" : raw)
      .replace(/[\u0000-\u001f\u007f]/g, "")
      .trim();
    var chars = Array.from(clean);
    return chars.slice(0, 12).join("");
  }

  function readStoredName() {
    try {
      var query = new URLSearchParams(window.location.search).get("name");
      if (query && normalizeName(query)) return normalizeName(query);
      var saved = window.localStorage.getItem(NAME_STORAGE_KEY);
      if (saved && normalizeName(saved)) return normalizeName(saved);
    } catch (error) {
      // file:// or privacy modes may decline storage; the default still works.
    }
    return "xxx";
  }

  function saveName(name) {
    try {
      window.localStorage.setItem(NAME_STORAGE_KEY, name);
    } catch (error) {
      /* The greeting still works without persistence. */
    }
  }

  function setName(name) {
    var next = normalizeName(name);
    if (!next) return false;
    state.name = next;
    cardName.textContent = next;
    cardName.title = state.name;
    var classSize = Array.from(next).length <= 4 ? "s" : Array.from(next).length <= 8 ? "m" : "l";
    cardName.className = "card-name name-len-" + classSize;
    var nodes = document.querySelectorAll("[data-name]");
    for (var i = 0; i < nodes.length; i++) nodes[i].textContent = next;
    document.title = next === "xxx" ? "星愿之夜 · 圣诞快乐" : next + "，圣诞快乐 · 星愿之夜";
    return true;
  }

  function beginNameEdit() {
    if (!state.cardOpen || state.closing) return;
    state.editingName = true;
    nameDisplay.hidden = true;
    nameForm.hidden = false;
    nameInput.value = state.name === "xxx" ? "" : state.name;
    nameInput.focus({ preventScroll: true });
    nameInput.select();
  }

  function endNameEdit(shouldSave) {
    if (!state.editingName) return;
    var next = normalizeName(nameInput.value);
    if (shouldSave && next) {
      setName(next);
      saveName(next);
      liveRegion.textContent = "贺卡上的名字已改成 " + next + "。";
    }
    state.editingName = false;
    nameForm.hidden = true;
    nameDisplay.hidden = false;
    if (!state.closing && state.cardOpen) nameEditBtn.focus({ preventScroll: true });
  }

  function resetNameEditor() {
    state.editingName = false;
    nameForm.hidden = true;
    nameDisplay.hidden = false;
    nameInput.value = "";
  }

  // ---------------------------------------------------------------------------
  // Accessibility + modal/card state
  // ---------------------------------------------------------------------------

  function setSceneInert(inert) {
    for (var i = 0; i < sceneUiEls.length; i++) {
      sceneUiEls[i].inert = inert;
      if (inert) sceneUiEls[i].setAttribute("aria-hidden", "true");
      else sceneUiEls[i].removeAttribute("aria-hidden");
    }
    world.inert = inert;
    if (inert) world.setAttribute("aria-hidden", "true");
    else world.removeAttribute("aria-hidden");
  }

  function clearPendingHide() {
    if (cardHideTimer) {
      window.clearTimeout(cardHideTimer);
      cardHideTimer = 0;
    }
  }

  function closeCard(source) {
    if (!state.cardOpen || state.closing) return;
    clearPendingHide();
    resetNameEditor();
    state.cardOpen = false;
    state.closing = true;
    greetingLayer.classList.add("is-closing");
    app.classList.remove("card-open");
    app.classList.add("scene-ready");
    document.body.classList.remove("card-open");
    document.body.classList.add("scene-ready");
    setSceneInert(false);
    fireworks.setMode("scene");
    fireworks.finale();
    lastInteraction = performance.now();

    liveRegion.textContent = "贺卡已收起。拖动、滚动或左右滑动，可以环顾圣诞树；轻点夜空可以放烟花。";
    world.focus({ preventScroll: true });
    greetingLayer.inert = true;

    cardHideTimer = window.setTimeout(function () {
      cardHideTimer = 0;
      if (state.cardOpen) return;
      greetingLayer.hidden = true;
      greetingLayer.classList.remove("is-closing");
      greetingLayer.inert = true;
      state.closing = false;
    }, 840);
  }

  function openCard() {
    if (state.cardOpen && !state.closing) return;
    clearPendingHide();
    resetNameEditor();
    state.cardOpen = true;
    state.closing = false;
    greetingLayer.hidden = false;
    greetingLayer.inert = false;
    greetingLayer.classList.remove("is-closing");
    app.classList.remove("scene-ready");
    app.classList.add("card-open");
    document.body.classList.remove("scene-ready");
    document.body.classList.add("card-open");
    setSceneInert(true);
    fireworks.setMode("card");
    fireworks.welcome();
    drag = null;
    world.classList.remove("is-dragging");
    liveRegion.textContent = "贺卡已重新打开。";
    window.requestAnimationFrame(function () {
      if (state.cardOpen) enterBtn.focus({ preventScroll: true });
    });
  }

  greetingLayer.addEventListener("click", function (event) {
    if (!state.cardOpen || state.closing) return;
    if (event.target.closest("#greetingCard")) return;
    closeCard("outside");
  });

  enterBtn.addEventListener("click", function () {
    closeCard("button");
  });

  // ---------------------------------------------------------------------------
  // Name editor events
  // ---------------------------------------------------------------------------

  nameEditBtn.addEventListener("click", beginNameEdit);

  nameForm.addEventListener("submit", function (event) {
    event.preventDefault();
    endNameEdit(true);
  });

  nameCancel.addEventListener("click", function () {
    endNameEdit(false);
  });

  nameInput.addEventListener("keydown", function (event) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      endNameEdit(false);
    }
  });

  // ---------------------------------------------------------------------------
  // Scene controls
  // ---------------------------------------------------------------------------

  function syncMusicButton() {
    var on = !!music.enabled;
    musicBtn.classList.toggle("is-on", on);
    musicBtn.classList.toggle("is-playing", on);
    musicBtn.setAttribute("aria-pressed", on ? "true" : "false");
    musicBtn.setAttribute("aria-label", on ? "关闭八音盒音乐" : "开启八音盒音乐");
    musicBtn.title = on ? "关闭八音盒音乐" : "开启八音盒音乐";
  }

  function toggleMusic() {
    if (music.enabled) {
      music.stop();
    } else {
      var started = music.start();
      if (!started) {
        liveRegion.textContent = "当前浏览器不支持八音盒音乐。";
        return;
      }
      liveRegion.textContent = "八音盒音乐已开启。";
    }
    syncMusicButton();
  }

  musicBtn.addEventListener("click", toggleMusic);

  fireworkBtn.addEventListener("click", function () {
    fireworks.finale();
    liveRegion.textContent = "夜空中绽放了一组烟花。";
  });

  function rotateBy(direction) {
    if (state.cardOpen || state.closing) return;
    state.targetAngle += direction * (Math.PI / 2);
    lastInteraction = performance.now();
  }

  orbitLeft.addEventListener("click", function () {
    rotateBy(-1);
  });

  orbitRight.addEventListener("click", function () {
    rotateBy(1);
  });

  cardBtn.addEventListener("click", openCard);

  // ---------------------------------------------------------------------------
  // Pointer + wheel orbit
  // ---------------------------------------------------------------------------

  world.addEventListener("pointerdown", function (event) {
    if (state.cardOpen || state.closing) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (drag) return;
    drag = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      startTime: performance.now(),
      moved: false,
      pointerType: event.pointerType || "mouse",
    };
    world.classList.add("is-dragging");
    try {
      world.setPointerCapture(event.pointerId);
    } catch (error) {
      /* Synthetic pointer events and older engines may not support capture. */
    }
    if (event.cancelable) event.preventDefault();
    lastInteraction = performance.now();
  });

  window.addEventListener("pointermove", function (event) {
    if (!drag || event.pointerId !== drag.id) return;
    var dx = event.clientX - drag.lastX;
    var dy = event.clientY - drag.lastY;
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    var total = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
    if (total > 5) drag.moved = true;
    if (drag.moved) {
      state.targetAngle -= dx * 0.0062;
      state.targetTilt = clamp(state.targetTilt + dy * 0.0027, -0.02, 0.56);
      lastInteraction = performance.now();
    }
  });

  function finishPointer(event) {
    if (!drag || event.pointerId !== drag.id) return;
    var ended = drag;
    drag = null;
    world.classList.remove("is-dragging");
    try {
      world.releasePointerCapture(event.pointerId);
    } catch (error) {
      /* Nothing to release. */
    }
    var elapsed = performance.now() - ended.startTime;
    if (!ended.moved && elapsed < 700 && event.type === "pointerup") {
      fireworks.launchClick(event.clientX, event.clientY);
      lastInteraction = performance.now();
    }
  }

  window.addEventListener("pointerup", finishPointer);
  window.addEventListener("pointercancel", finishPointer);

  window.addEventListener(
    "wheel",
    function (event) {
      if (state.cardOpen || state.closing) return;
      if (event.ctrlKey) return; // Leave pinch zoom to the browser.
      if (event.target && event.target.closest && event.target.closest("input, textarea")) return;
      if (event.cancelable) event.preventDefault();
      var dx = event.deltaX || 0;
      var dy = event.deltaY || 0;
      if (event.deltaMode === 1) {
        dx *= 16;
        dy *= 16;
      } else if (event.deltaMode === 2) {
        dx *= window.innerWidth;
        dy *= window.innerHeight;
      }
      var primary = Math.abs(dx) > Math.abs(dy) ? dx : dy;
      primary = clamp(primary, -420, 420);
      state.targetAngle += primary * 0.0025;
      if (event.shiftKey) {
        state.targetTilt = clamp(state.targetTilt + primary * 0.0008, -0.02, 0.56);
      }
      lastInteraction = performance.now();
    },
    { passive: false }
  );

  // ---------------------------------------------------------------------------
  // Keyboard convenience
  // ---------------------------------------------------------------------------

  window.addEventListener("keydown", function (event) {
    if (event.defaultPrevented) return;

    if (state.cardOpen) {
      if (event.key === "Escape" && !state.editingName) {
        event.preventDefault();
        closeCard("escape");
      }
      return;
    }
    if (state.closing) return;

    var target = event.target;
    var typing = target && target.closest && target.closest("input, textarea, [contenteditable='true']");
    if (typing) return;

    if (event.key === "ArrowLeft") {
      event.preventDefault();
      rotateBy(-1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      rotateBy(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      state.targetTilt = clamp(state.targetTilt + 0.075, -0.02, 0.56);
      lastInteraction = performance.now();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      state.targetTilt = clamp(state.targetTilt - 0.075, -0.02, 0.56);
      lastInteraction = performance.now();
    } else if (event.key === " " || event.code === "Space") {
      var onButton = target && target.closest && target.closest("button, a");
      if (!onButton) {
        event.preventDefault();
        fireworks.launchClick(
          window.innerWidth * (0.24 + Math.random() * 0.52),
          window.innerHeight * (0.14 + Math.random() * 0.2)
        );
        lastInteraction = performance.now();
      }
    } else if (event.key === "m" || event.key === "M") {
      toggleMusic();
    }
  });

  // ---------------------------------------------------------------------------
  // Layout + render loop
  // ---------------------------------------------------------------------------

  function applyResize() {
    var w = Math.max(1, window.innerWidth);
    var h = Math.max(1, window.innerHeight);
    var dpr = window.devicePixelRatio || 1;
    backdrop.resize(w, h, dpr);
    tree.resize(w, h, dpr);
    snow.resize(w, h, dpr);
    snow.reduced = reducedMotion;
    fireworks.resize(w, h, dpr);
    if (!tree.ok) {
      webglFallback.hidden = false;
    } else {
      webglFallback.hidden = true;
    }
  }

  function queueResize() {
    if (resizeQueued) return;
    resizeQueued = true;
    window.requestAnimationFrame(function () {
      resizeQueued = false;
      applyResize();
    });
  }

  function updateDirection(angle) {
    var degrees = C.mod((angle * 180) / Math.PI, 360);
    var index = Math.floor(C.mod(degrees + 45, 360) / 90) % 4;
    if (index !== state.directionIndex) {
      state.directionIndex = index;
      directionLabel.textContent = DIRECTIONS[index].zh;
      directionEnglish.textContent = DIRECTIONS[index].en;
      for (var i = 0; i < compassLabels.length; i++) {
        compassLabels[i].classList.toggle("is-active", i === index);
      }
      liveRegion.textContent = "现在看到的是圣诞树的" + DIRECTIONS[index].zh + "。";
    }
    compassNeedle.setAttribute("transform", "rotate(" + degrees.toFixed(2) + " 40 40)");
  }

  function updateFps(now) {
    fpsFrames++;
    if (now - fpsWindowStart >= 1000) {
      state.fps = (fpsFrames * 1000) / (now - fpsWindowStart);
      fpsFrames = 0;
      fpsWindowStart = now;
    }
  }

  function frame(now) {
    window.requestAnimationFrame(frame);
    var rawDt = (now - lastFrame) / 1000;
    lastFrame = now;
    if (!Number.isFinite(rawDt) || rawDt <= 0) rawDt = 1 / 60;
    var dt = Math.min(rawDt, 0.05);
    simTime += dt;
    totalFrames++;
    updateFps(now);

    var idle = now - lastInteraction;
    state.autoRotating = !state.cardOpen && !drag && !reducedMotion && idle > 5000;
    if (state.autoRotating) {
      state.targetAngle += 0.035 * dt;
    }

    var prevAngle = state.angle;
    var follow = drag ? 13 : 7;
    state.angle += (state.targetAngle - state.angle) * (1 - Math.exp(-dt * follow));
    state.tilt += (state.targetTilt - state.tilt) * (1 - Math.exp(-dt * 7.5));
    if (Math.abs(state.targetAngle - state.angle) < 0.00001) state.angle = state.targetAngle;
    if (Math.abs(state.targetTilt - state.tilt) < 0.00001) state.tilt = state.targetTilt;
    var angleDelta = state.angle - prevAngle;
    snow.shiftHorizontal(angleDelta);

    tree.setView(state.angle, state.tilt);
    backdrop.draw(simTime);
    tree.render(simTime);
    fireworks.update(dt, simTime);
    snow.draw(dt, simTime);
    updateDirection(state.angle);
  }

  // ---------------------------------------------------------------------------
  // Reduced-motion listener + first paint/state
  // ---------------------------------------------------------------------------

  if (window.matchMedia) {
    var media = window.matchMedia("(prefers-reduced-motion: reduce)");
    var onReducedChange = function (event) {
      reducedMotion = event.matches;
      snow.reduced = reducedMotion;
    };
    if (media.addEventListener) media.addEventListener("change", onReducedChange);
    else if (media.addListener) media.addListener(onReducedChange);
  }

  window.addEventListener("resize", queueResize, { passive: true });
  window.addEventListener("orientationchange", queueResize, { passive: true });
  window.addEventListener("blur", function () {
    if (drag) {
      drag = null;
      world.classList.remove("is-dragging");
    }
  });

  setName(readStoredName());
  setSceneInert(true);
  fireworks.setMode("card");
  greetingLayer.inert = false;
  syncMusicButton();
  applyResize();
  fireworks.welcome();

  if (!tree.ok) {
    webglFallback.hidden = false;
  }

  // Expose a small, read-only inspection surface for QA and curious visitors.
  window.__christmas = {
    getState: function () {
      return {
        ready: true,
        cardOpen: state.cardOpen,
        closing: state.closing,
        cardHidden: greetingLayer.hidden,
        sceneReady: app.classList.contains("scene-ready"),
        name: state.name,
        editingName: state.editingName,
        angle: state.angle,
        targetAngle: state.targetAngle,
        tilt: state.tilt,
        targetTilt: state.targetTilt,
        direction: DIRECTIONS[state.directionIndex].zh,
        directionEnglish: DIRECTIONS[state.directionIndex].en,
        directionIndex: state.directionIndex,
        autoRotating: state.autoRotating,
        musicOn: !!music.enabled,
        music: music.getDebugInfo(),
        webgl: tree.getDebugInfo(),
        fireworks: fireworks.getDebugInfo(),
        snowCount: snow.flakes.length,
        fps: state.fps,
        totalFrames: totalFrames,
        reducedMotion: reducedMotion,
        viewport: {
          width: window.innerWidth,
          height: window.innerHeight,
          dpr: window.devicePixelRatio || 1,
        },
      };
    },
  };

  lastInteraction = performance.now();
  lastFrame = performance.now();
  fpsWindowStart = lastFrame;
  window.requestAnimationFrame(frame);
})();
