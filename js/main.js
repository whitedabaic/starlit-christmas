(function () {
  "use strict";

  var C = window.Christmas;
  var clamp = C.clamp;
  var TAU = C.TAU;

  var app = document.getElementById("app");
  var world = document.getElementById("world");
  var backdrop = new C.Backdrop(document.getElementById("backdrop"));
  var overlayCanvas = document.getElementById("overlay");
  var treeFrontCanvas = document.getElementById("treeFront");
  var tree = new C.TreeRenderer(document.getElementById("tree"), overlayCanvas, "ground");
  var canopy = new C.TreeRenderer(treeFrontCanvas, null, "canopy");
  var snowCanvas = document.getElementById("snow");
  var snow = new C.Snowfall(snowCanvas);
  var fireworks = new C.Fireworks(document.getElementById("fireworks"));
  var magic = new C.MagicLayer(document.getElementById("magic"));
  var music = new C.MusicBox();

  var greetingLayer = document.getElementById("greetingLayer");
  var greetingCard = document.getElementById("greetingCard");
  var enterBtn = document.getElementById("enterBtn");
  var outsideHint = document.getElementById("outsideHint");
  var cardBtn = document.getElementById("cardBtn");
  var musicBtn = document.getElementById("musicBtn");
  var fireworkBtn = document.getElementById("fireworkBtn");
  var introSkipBtn = document.getElementById("introSkip");
  var fireworkWish = document.getElementById("fireworkWish");
  var giftNote = document.getElementById("giftNote");
  var giftNoteText = document.getElementById("giftNoteText");
  var giftNoteClose = document.getElementById("giftNoteClose");
  var cardName = document.getElementById("cardName");
  var liveRegion = document.getElementById("liveRegion");
  var webglFallback = document.getElementById("webglFallback");
  var sceneUiEls = Array.prototype.slice.call(document.querySelectorAll(".scene-ui"));

  var DIRECTIONS = [
    { zh: "正面", en: "FRONT VIEW" },
    { zh: "右侧", en: "RIGHT SIDE" },
    { zh: "背面", en: "BACK VIEW" },
    { zh: "左侧", en: "LEFT SIDE" },
  ];

  var state = {
    cardOpen: true,
    closing: false,
    name: "高咏琪",
    musicOn: true,
    angle: 0,
    targetAngle: 0,
    tilt: 0.11,
    targetTilt: 0.11,
    directionIndex: 0,
    fps: 60,
    autoRotating: false,
    spinVelocity: 0,
    lowQuality: false,
    slowWindows: 0,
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
  var wishTimer = 0;
  var wishHideTimer = 0;
  var giftNoteTimer = 0;
  var currentGift = -1;
  var intro = { active: false, played: false, skipped: false, startedAt: 0, duration: 4400 };
  var INTRO_DURATION = 4400;
  var clickShieldUntil = 0;
  var introSnapTimer = 0;

  var DEFAULT_NAME = "高咏琪";
  var GIFT_WISHES = [
    "{name}，愿你今年的每一次期待，都有温柔的回音。",
    "愿冬夜有灯，身边有人，心里有光。",
    "愿你所念皆如愿，所行化坦途。",
    "愿平安喜乐，常伴你左右。",
    "愿日子清透，世事温柔，抬头总有星光。",
    "愿你不慌不忙，一程有一程的欢喜。",
    "愿所有奔忙都有归处，所有热爱都有回声。",
    "愿你在新的一年里，被偏爱，也自在。",
    "愿你眼里有光，心里有海，身边有爱你的人。",
    "愿小小的惊喜，常常落在你的日常里。",
    "愿这个冬天不太冷，想见的人都在身旁。",
    "愿每一片落雪，都替你捎去一个好消息。",
    "愿你的心愿像这棵树上的灯，一盏一盏亮起来。",
    "愿你往后的每一天，都有值得微笑的小事。",
    "愿好运像今晚的星光，悄悄地围着你转。",
    "愿新的一年，所求皆所愿，所遇皆良善。",
  ];

  // ---------------------------------------------------------------------------
  // Small transient notes: gift wishes and the after-fireworks blessing
  // ---------------------------------------------------------------------------

  function hideGiftNote() {
    if (giftNoteTimer) {
      window.clearTimeout(giftNoteTimer);
      giftNoteTimer = 0;
    }
    giftNote.classList.remove("is-visible");
    giftNote.setAttribute("aria-hidden", "true");
    currentGift = -1;
  }

  function showGiftNote(index) {
    currentGift = index;
    var template = GIFT_WISHES[Math.abs(index) % GIFT_WISHES.length];
    giftNoteText.textContent = template.replace("{name}", state.name);
    giftNote.classList.remove("is-visible");
    giftNote.setAttribute("aria-hidden", "false");
    // Restart the lid-lifting transition when another gift is tapped.
    // eslint-disable-next-line no-unused-expressions
    giftNote.offsetWidth;
    giftNote.classList.add("is-visible");
    if (giftNoteTimer) window.clearTimeout(giftNoteTimer);
    giftNoteTimer = window.setTimeout(hideGiftNote, 7600);
  }

  function hideFireworkWish() {
    if (wishTimer) {
      window.clearTimeout(wishTimer);
      wishTimer = 0;
    }
    if (wishHideTimer) {
      window.clearTimeout(wishHideTimer);
      wishHideTimer = 0;
    }
    fireworkWish.classList.remove("is-visible");
  }

  function showFireworkWish(delayMs) {
    hideFireworkWish();
    wishTimer = window.setTimeout(function () {
      wishTimer = 0;
      fireworkWish.classList.add("is-visible");
      wishHideTimer = window.setTimeout(function () {
        fireworkWish.classList.remove("is-visible");
        wishHideTimer = 0;
      }, 6200);
    }, delayMs === undefined ? 3400 : delayMs);
  }

  // ---------------------------------------------------------------------------
  // Recipient name: 高咏琪 by default, optionally overridden by ?name=
  // ---------------------------------------------------------------------------

  function normalizeName(raw) {
    var clean = String(raw == null ? "" : raw)
      .replace(/[\u0000-\u001f\u007f]/g, "")
      .trim();
    var chars = Array.from(clean);
    return chars.slice(0, 12).join("");
  }

  function readRequestedName() {
    try {
      var query = new URLSearchParams(window.location.search).get("name");
      if (query && normalizeName(query)) return normalizeName(query);
    } catch (error) {
      /* file:// and older engines may restrict URL parsing; keep the default. */
    }
    return DEFAULT_NAME;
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
    document.title = next + "，圣诞快乐 · 星愿之夜";
    return true;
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

  function introEase(t) {
    t = clamp(t, 0, 1);
    return t * t * (3 - 2 * t);
  }

  function startIntro() {
    if (intro.played || reducedMotion) return false;
    intro.active = true;
    intro.played = true;
    intro.skipped = false;
    intro.startedAt = performance.now();
    intro.duration = INTRO_DURATION;
    app.classList.add("intro-active");
    hideGiftNote();
    hideFireworkWish();
    fireworks.autoTimer = 99;
    fireworks.particles.length = 0;
    fireworks.rockets.length = 0;
    fireworks.flashes.length = 0;
    fireworks.clearCanvas();
    world.style.opacity = "0";
    treeFrontCanvas.style.opacity = "0";
    overlayCanvas.style.opacity = "0";
    snowCanvas.style.opacity = "0";
    tree.reveal = -0.12;
    canopy.reveal = -0.12;
    magic.ambient = 0;
    magic.particles.length = 0;
    magic.clearGather();
    var star = tree.getStarScreen();
    magic.beginGather(star.x, star.y, 1850);
    introSkipBtn.hidden = false;
    liveRegion.textContent = "圣诞夜正在亮起。轻触任意处可以跳过开场。";
    return true;
  }

  function finishIntro(skipped) {
    if (!intro.active) return false;
    intro.active = false;
    intro.skipped = !!skipped;
    if (skipped) clickShieldUntil = performance.now() + 350;
    app.classList.remove("intro-active");
    world.style.removeProperty("opacity");
    treeFrontCanvas.style.removeProperty("opacity");
    overlayCanvas.style.removeProperty("opacity");
    snowCanvas.style.removeProperty("opacity");
    if (skipped) {
      // Skipping should arrive at the finished scene at once rather than
      // spend another second fading from a half-lit intermediate frame.
      app.classList.add("intro-snapped");
      if (introSnapTimer) window.clearTimeout(introSnapTimer);
      introSnapTimer = window.setTimeout(function () {
        introSnapTimer = 0;
        app.classList.remove("intro-snapped");
      }, 380);
    }
    tree.reveal = 1.1;
    canopy.reveal = 1.1;
    magic.ambient = 1;
    magic.clearGather();
    state.spinVelocity = 0;
    introSkipBtn.hidden = true;
    lastInteraction = performance.now();
    fireworks.autoTimer = 0;
    fireworks.finale();
    liveRegion.textContent = "圣诞夜已亮起。拖动、滚动或左右滑动，可以环顾圣诞树；轻点星星或礼物试试看。";
    return true;
  }

  // One tap anywhere ends the opening (and is consumed by the intro rather
  // than starting an orbit drag). Music is still unlocked by the same gesture.
  window.addEventListener(
    "pointerdown",
    function (event) {
      if (!intro.active) return;
      event.preventDefault();
      event.stopPropagation();
      finishIntro(true);
    },
    true
  );
  window.addEventListener(
    "click",
    function (event) {
      if (performance.now() >= clickShieldUntil) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    true
  );
  introSkipBtn.addEventListener("click", function () {
    finishIntro(true);
  });
  giftNoteClose.addEventListener("click", hideGiftNote);

  function updateIntro(now) {
    if (!intro.active) return;
    var p = clamp((now - intro.startedAt) / intro.duration, 0, 1);
    var treeAlpha = introEase((p - 0.13) / 0.38);
    world.style.opacity = treeAlpha.toFixed(3);
    treeFrontCanvas.style.opacity = treeAlpha.toFixed(3);
    var lightProgress = clamp((p - 0.27) / 0.52, 0, 1);
    var reveal = -0.12 + lightProgress * 1.22;
    tree.reveal = reveal;
    canopy.reveal = reveal;
    overlayCanvas.style.opacity = introEase((p - 0.72) / 0.17).toFixed(3);
    snowCanvas.style.opacity = introEase((p - 0.78) / 0.22).toFixed(3);
    magic.ambient = introEase((p - 0.2) / 0.3);
    if (p >= 1) finishIntro(false);
  }

  function closeCard(source) {
    if (!state.cardOpen || state.closing) return;
    clearPendingHide();
    state.cardOpen = false;
    state.closing = true;
    greetingLayer.classList.add("is-closing");
    app.classList.remove("card-open");
    app.classList.add("scene-ready");
    document.body.classList.remove("card-open");
    document.body.classList.add("scene-ready");
    setSceneInert(false);
    fireworks.setMode("scene");
    if (!startIntro()) {
      magic.ambient = 1;
      fireworks.finale();
    }
    lastInteraction = performance.now();

    if (!intro.active) {
      liveRegion.textContent = "贺卡已收起。拖动、滚动或左右滑动，可以环顾圣诞树；轻点夜空可以放烟花。";
    }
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
    app.classList.remove("intro-snapped");
    if (introSnapTimer) {
      window.clearTimeout(introSnapTimer);
      introSnapTimer = 0;
    }
    if (intro.active) finishIntro(true);
    hideGiftNote();
    hideFireworkWish();
    clearPendingHide();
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
  // Scene controls
  // ---------------------------------------------------------------------------

  function syncMusicButton() {
    var on = !!state.musicOn;
    musicBtn.classList.toggle("is-on", on);
    musicBtn.classList.toggle("is-playing", on && !!music.enabled);
    musicBtn.setAttribute("aria-pressed", on ? "true" : "false");
    musicBtn.setAttribute("aria-label", on ? "关闭八音盒音乐" : "开启八音盒音乐");
    musicBtn.title = on ? "关闭八音盒音乐" : "开启八音盒音乐";
  }

  function toggleMusic() {
    if (state.musicOn) {
      state.musicOn = false;
      music.stop();
      liveRegion.textContent = "八音盒音乐已关闭。";
      syncMusicButton();
      return;
    }
    state.musicOn = true;
    var started = music.start();
    if (!started) {
      state.musicOn = false;
      liveRegion.textContent = "当前浏览器不支持八音盒音乐。";
      syncMusicButton();
      return;
    }
    liveRegion.textContent = "八音盒音乐已开启。";
    syncMusicButton();
  }

  musicBtn.addEventListener("click", toggleMusic);

  // Music is on by default. Browsers only allow audio to begin after the first
  // user gesture, so arm it now and start it on the first tap, click or key.
  var musicUnlockEvents = ["pointerdown", "keydown", "click", "touchstart"];
  var musicUnlocked = false;

  function removeMusicUnlockListeners() {
    for (var i = 0; i < musicUnlockEvents.length; i++) {
      window.removeEventListener(musicUnlockEvents[i], unlockDefaultMusic, true);
    }
  }

  function unlockDefaultMusic() {
    if (musicUnlocked) return;
    musicUnlocked = true;
    removeMusicUnlockListeners();
    if (!state.musicOn || music.enabled) return;
    if (music.start()) {
      syncMusicButton();
      liveRegion.textContent = "八音盒音乐已开启。";
    } else {
      state.musicOn = false;
      syncMusicButton();
      liveRegion.textContent = "当前浏览器不支持八音盒音乐。";
    }
  }

  function installMusicUnlockListeners() {
    for (var i = 0; i < musicUnlockEvents.length; i++) {
      window.addEventListener(musicUnlockEvents[i], unlockDefaultMusic, true);
    }
  }

  fireworkBtn.addEventListener("click", function () {
    fireworks.finale();
    showFireworkWish();
    liveRegion.textContent = "夜空中绽放了一组烟花。";
  });

  function rotateBy(direction) {
    if (state.cardOpen || state.closing || intro.active) return;
    state.spinVelocity = 0;
    state.targetAngle += direction * (Math.PI / 2);
    lastInteraction = performance.now();
  }

  cardBtn.addEventListener("click", openCard);

  // ---------------------------------------------------------------------------
  // Pointer + wheel orbit
  // ---------------------------------------------------------------------------

  world.addEventListener("pointerdown", function (event) {
    if (state.cardOpen || state.closing || intro.active) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (drag) return;
    state.spinVelocity = 0;
    drag = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      startTime: performance.now(),
      moved: false,
      pointerType: event.pointerType || "mouse",
      velocity: 0,
      lastMoveAt: performance.now(),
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
    var moveNow = performance.now();
    var moveDt = Math.max(8, Math.min(120, moveNow - drag.lastMoveAt));
    drag.lastMoveAt = moveNow;
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    var total = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
    if (total > 5) drag.moved = true;
    if (drag.moved) {
      var angleStep = -dx * 0.0062;
      state.targetAngle += angleStep;
      state.targetTilt = clamp(state.targetTilt + dy * 0.0027, -0.02, 0.56);
      var instantVelocity = angleStep / (moveDt / 1000);
      drag.velocity = drag.velocity * 0.58 + instantVelocity * 0.42;
      lastInteraction = performance.now();
    }
  });

  function handleSceneTap(px, py) {
    if (tree.hitStar(px, py)) {
      var star = tree.getStarScreen();
      magic.starWish(star.x, star.y);
      liveRegion.textContent = "星星落下了一场金色的星尘，还有几颗爱心。";
      return;
    }
    var giftIndex = tree.pickGift(px, py);
    if (giftIndex >= 0) {
      magic.giftSparkle(px, py);
      showGiftNote(giftIndex);
      liveRegion.textContent = "礼物盒打开了：" + giftNoteText.textContent;
      return;
    }
    fireworks.launchClick(px, py);
  }

  function finishPointer(event) {
    if (intro.active) return;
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
      handleSceneTap(event.clientX, event.clientY);
      lastInteraction = performance.now();
    } else if (ended.moved && event.type === "pointerup") {
      // Keep a gentle, decaying angular momentum after the finger lifts.
      if (performance.now() - ended.lastMoveAt < 140) {
        state.spinVelocity = clamp(ended.velocity, -1.25, 1.25);
      }
    }
  }

  window.addEventListener("pointerup", finishPointer);
  window.addEventListener("pointercancel", finishPointer);

  window.addEventListener(
    "wheel",
    function (event) {
      if (state.cardOpen || state.closing || intro.active) return;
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
      state.spinVelocity = 0;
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

    if (intro.active) {
      if (event.key === "Escape" || event.key === " " || event.key === "Enter") {
        event.preventDefault();
        finishIntro(true);
      }
      return;
    }

    if (state.cardOpen) {
      if (event.key === "Escape") {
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
    var renderDpr = Math.min(dpr, state.lowQuality ? 1.25 : 2);
    backdrop.resize(w, h, renderDpr);
    tree.resize(w, h, renderDpr);
    canopy.resize(w, h, renderDpr);
    snow.resize(w, h, renderDpr);
    snow.reduced = reducedMotion;
    magic.resize(w, h, renderDpr);
    magic.reduced = reducedMotion;
    fireworks.resize(w, h, renderDpr);
    var splitLayers = tree.ok && canopy.ok;
    if (tree.ok) tree.layerMode = splitLayers ? "ground" : "full";
    treeFrontCanvas.hidden = !splitLayers;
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
      liveRegion.textContent = "现在看到的是圣诞树的" + DIRECTIONS[index].zh + "。";
    }
  }

  function updateFps(now) {
    fpsFrames++;
    if (now - fpsWindowStart >= 1000) {
      state.fps = (fpsFrames * 1000) / (now - fpsWindowStart);
      fpsFrames = 0;
      fpsWindowStart = now;
      if (!state.cardOpen && !state.closing && !intro.active && !state.lowQuality) {
        if (state.fps < 38) {
          state.slowWindows++;
          if (state.slowWindows >= 2) {
            state.lowQuality = true;
            state.slowWindows = 0;
            snow.quality = 0.62;
            magic.setDustScale(0.62);
            fireworks.performance = 0.72;
            applyResize();
            liveRegion.textContent = "已自动降低一些粒子与画面精度，让旋转更流畅。";
          }
        } else {
          state.slowWindows = 0;
        }
      }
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

    if (intro.active) updateIntro(now);
    if (!drag && !intro.active && Math.abs(state.spinVelocity) > 0.004) {
      state.targetAngle += state.spinVelocity * dt;
      state.spinVelocity *= Math.exp(-dt * 4.0);
      lastInteraction = now;
    }
    if (Math.abs(state.spinVelocity) <= 0.004) state.spinVelocity = 0;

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
    canopy.setView(state.angle, state.tilt);
    backdrop.draw(simTime);
    tree.render(simTime);
    canopy.render(simTime);
    fireworks.update(dt, simTime);
    snow.draw(dt, simTime);
    magic.update(dt);
    magic.draw(simTime);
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
      magic.reduced = reducedMotion;
      if (reducedMotion && intro.active) finishIntro(true);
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

  setName(readRequestedName());
  setSceneInert(true);
  fireworks.setMode("card");
  greetingLayer.inert = false;
  syncMusicButton();
  installMusicUnlockListeners();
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
        angle: state.angle,
        targetAngle: state.targetAngle,
        tilt: state.tilt,
        targetTilt: state.targetTilt,
        direction: DIRECTIONS[state.directionIndex].zh,
        directionEnglish: DIRECTIONS[state.directionIndex].en,
        directionIndex: state.directionIndex,
        autoRotating: state.autoRotating,
        spinVelocity: state.spinVelocity,
        lowQuality: state.lowQuality,
        musicOn: !!state.musicOn,
        music: music.getDebugInfo(),
        webgl: tree.getDebugInfo(),
        webglLayers: {
          ground: tree.layerMode,
          canopy: canopy.ok ? canopy.layerMode : "unavailable",
        },
        fireworks: fireworks.getDebugInfo(),
        magic: magic.getDebugInfo(),
        intro: {
          active: intro.active,
          played: intro.played,
          skipped: intro.skipped,
          durationMs: intro.duration,
          progress: intro.active ? clamp((performance.now() - intro.startedAt) / intro.duration, 0, 1) : intro.played ? 1 : 0,
        },
        giftNoteOpen: currentGift >= 0,
        fireworkWishVisible: fireworkWish.classList.contains("is-visible"),
        starScreen: tree.getStarScreen(),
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
    skipIntro: function () {
      return finishIntro(true);
    },
    getGiftTargets: function () {
      return tree.gifts.targets.map(function (t, index) {
        var p = tree.project(t.x, (t.bottom + t.top) * 0.5, t.z);
        return {
          index: index,
          x: p.x,
          y: p.y,
          pixelsPerUnit: p.pixelsPerUnit,
          bottom: t.bottom,
          top: t.top,
          frontFacing: t.x * Math.sin(state.angle) + t.z * Math.cos(state.angle) > 0,
        };
      });
    },
  };

  lastInteraction = performance.now();
  lastFrame = performance.now();
  fpsWindowStart = lastFrame;
  window.requestAnimationFrame(frame);
})();
