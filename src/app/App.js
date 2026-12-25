import * as THREE from "three";
import gsap from "gsap";
import {
  DEFAULT_NAME,
  normalizeName,
  readRequestedName,
  wishFor,
} from "../content.js";
import { clamp, formatNumber, mulberry32, prefersReducedMotion, TAU } from "../core/utils.js";
import { QUALITY, QualityPolicy, effectiveDpr, pickStartingTier } from "../core/quality.js";
import { createSurfaceTextures, makeGlowTexture } from "../render/textures.js";
import { RenderPipeline } from "../render/RenderPipeline.js";
import { World, TREE_BASE, snowHeight } from "../world/World.js";
import { Tree } from "../tree/Tree.js";
import { Gifts } from "../gifts/Gifts.js";
import { Snowfall, Stardust } from "../fx/Atmosphere.js";
import { StarWish } from "../fx/StarWish.js";
import { Fireworks } from "../fx/Fireworks.js";
import { GiftDust } from "../fx/GiftDust.js";
import { StarWishDirector } from "../sequence/StarWishDirector.js";
import { OrbitCamera } from "../interaction/OrbitCamera.js";
import { MusicBox } from "../audio/MusicBox.js";
import { FallbackSnow } from "../fallback/FallbackSnow.js";

const INTRO_DURATION = 4400;
const BASE_EXPOSURE = 1.12;
const QUALITY_KEY = "starlit.quality.v2";
const MOTION_KEY = "starlit.motion.v2";

function probeWebGL2() {
  try {
    const test = document.createElement("canvas");
    const gl = test.getContext("webgl2", { failIfMajorPerformanceCaveat: false });
    if (!gl) return { ok: false, reason: "WebGL 2 unavailable" };
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: error?.message || "WebGL 2 unavailable" };
  }
}

function storageGet(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* private mode / file:// can deny storage; settings still apply for this session */
  }
}

export class App {
  constructor() {
    // GSAP's auto-sleep can park its ticker between separate shows; a tiny
    // permanent listener keeps the master clock awake for replay and interrupts.
    // The tick itself is shared with GSAP's own timeline loop and costs nothing.
    gsap.ticker.add(() => {});
    gsap.ticker.wake();
    const $ = (id) => document.getElementById(id);
    this.dom = {
      app: $("app"),
      stage: $("stage"),
      canvas: $("scene"),
      fallbackSnow: $("fallbackSnow"),
      greetingLayer: $("greetingLayer"),
      greetingCard: $("greetingCard"),
      enterBtn: $("enterBtn"),
      outsideHint: $("outsideHint"),
      cardBtn: $("cardBtn"),
      musicBtn: $("musicBtn"),
      fireworkBtn: $("fireworkBtn"),
      wishBtn: $("wishBtn"),
      settingsBtn: $("settingsBtn"),
      settingsPanel: $("settingsPanel"),
      settingsClose: $("settingsClose"),
      qualityBadge: $("qualityBadge"),
      motionBadge: $("motionBadge"),
      giftNote: $("giftNote"),
      giftNoteText: $("giftNoteText"),
      giftNoteClose: $("giftNoteClose"),
      fireworkWish: $("fireworkWish"),
      introSkip: $("introSkip"),
      liveRegion: $("liveRegion"),
      webglFallback: $("webglFallback"),
      cardName: $("cardName"),
      brand: document.querySelector(".site-header .brand"),
      header: document.querySelector(".site-header"),
      sceneGreeting: document.querySelector(".scene-greeting"),
      sceneFootnote: document.querySelector(".scene-footnote"),
      sideNote: document.querySelector(".side-note"),
    };
    this.sceneUiElements = [this.dom.header, this.dom.sceneGreeting, this.dom.sceneFootnote, this.dom.sideNote];
    this.qualityButtons = Array.from(document.querySelectorAll("[data-quality]"));
    this.motionButtons = Array.from(document.querySelectorAll("[data-motion]"));

    const params = new URLSearchParams(window.location.search);
    this.urlParams = params;
    this.forceFallback = params.get("fallback") === "1";
    this.forceReduced = params.get("motion") === "reduce";
    this.prefQuality = ["auto", "high", "medium", "low"].includes(params.get("quality"))
      ? params.get("quality")
      : ["auto", "high", "medium", "low"].includes(storageGet(QUALITY_KEY))
        ? storageGet(QUALITY_KEY)
        : "auto";
    this.prefMotion = ["system", "reduce"].includes(params.get("motion"))
      ? params.get("motion")
      : ["system", "reduce"].includes(storageGet(MOTION_KEY))
        ? storageGet(MOTION_KEY)
        : "system";
    this.media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    this.systemReduced = !!this.media?.matches;
    this.reduced = this.prefMotion === "reduce" || (this.prefMotion === "system" && this.systemReduced);
    this._urlOverrides = params.has("quality") || params.has("motion");

    this.state = {
      ready: false,
      cardOpen: true,
      closing: false,
      cardHidden: false,
      sceneReady: false,
      name: DEFAULT_NAME,
      musicOn: true,
      tier: "high",
      qualityMode: this.prefQuality,
      motionMode: this.prefMotion,
      reducedMotion: this.reduced,
      isFallback: false,
      webgl: { ok: false, reason: "not initialized" },
      introActive: false,
      introPlayed: false,
      introSkipped: false,
      introStartedAt: 0,
      introDuration: INTRO_DURATION,
      magicActive: false,
      wishPhase: -1,
      giftIndex: -1,
      giftOpen: false,
      giftOpening: false,
      fireworkWishVisible: false,
      settingsOpen: false,
      lastInteraction: performance.now(),
      autoRotating: false,
      directionIndex: 0,
      direction: "正面",
      directionEnglish: "FRONT VIEW",
      fps: 60,
      totalFrames: 0,
      dpr: 1,
      viewport: { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio || 1 },
      hardware: null,
      lastTierChange: null,
    };
    this.introState = { dim: 0, reveal: 1.25, snow: 0.74, dust: 1, starScale: 2.7 };
    this.introTimeline = null;
    this.cardHideTimer = 0;
    this.introSnapTimer = 0;
    this.wishTimer = 0;
    this.wishHideTimer = 0;
    this.giftTimer = 0;
    this._giftToken = 0;
    this._giftHideBeforeMagic = false;
    this._clickShieldUntil = 0;
    this._drag = null;
    this._musicUnlocked = false;
    this._musicUnlockEvents = ["pointerdown", "keydown", "touchstart"];
    this._lastFrame = performance.now();
    this._fpsWindowStart = this._lastFrame;
    this._fpsFrames = 0;
    this._fpsWindowMs = 2000;
    this._simTime = 0;
    this._fallbackSnow = null;
    this._lastFallbackFrame = 0;
    this._qualityWarmupUntil = 0;
    this._qualityPolicy = null;
    this._lastDirection = -1;
    this._shadowSignature = "";
    this._dragMoved = false;
    this._raycaster = new THREE.Raycaster();
    this._raycaster.params.Line.threshold = 0.1;
    this._tmpVec = new THREE.Vector3();
    this._loopBound = this._loop.bind(this);
    this._listeners = [];
    this.pipeline = null;
    this.scene = null;
    this.camera = null;
    this.rig = null;
    this.world = null;
    this.tree = null;
    this.gifts = null;
    this.snowfall = null;
    this.stardust = null;
    this.starWish = null;
    this.fireworks = null;
    this.giftDust = null;
    this.director = null;
    this.music = new MusicBox();
    this.isMobile = false;
    this.raf = 0;
  }

  init() {
    this._bindUi();
    this._setName(readRequestedName());
    this._syncMusicButton();
    this._syncSettingsUi();
    this._setSceneUiInert(true);
    this.dom.fireworkWish.setAttribute("aria-hidden", "true");
    this.dom.introSkip.hidden = true;

    let probe = this.forceFallback ? { ok: false, reason: "forced fallback for verification" } : probeWebGL2();
    if (probe.ok) {
      try {
        this._init3D();
      } catch (error) {
        console.error("[starlit] 3D initialization failed:", error);
        probe = { ok: false, reason: error?.message || "3D initialization failed" };
        this._disable3D();
      }
    }
    if (!probe.ok) this._activateFallback(probe.reason || "WebGL 2 unavailable");
    else this.state.webgl = { ok: true, reason: "", renderer: this.gpuInfo?.renderer || "unknown", backend: "three" };

    this._setName(this.state.name);
    this.state.ready = true;
    this._syncUi();
    this._exposeDebug();
    this._lastFrame = performance.now();
    this._fpsWindowStart = this._lastFrame;
    this._fpsFrames = 0;
    this.state.lastInteraction = performance.now();
    this.raf = window.requestAnimationFrame(this._loopBound);
    if (!this.state.isFallback) {
      window.setTimeout(() => this._prewarmShaders(), 700);
    }

    const onVisibility = () => {
      this._lastFrame = performance.now();
      this._fpsWindowStart = this._lastFrame;
      this._fpsFrames = 0;
    };
    document.addEventListener("visibilitychange", onVisibility);
    this._listeners.push(["visibilitychange", document, onVisibility]);

    if (this.media) {
      const onChange = () => {
        this.systemReduced = !!this.media.matches;
        if (this.prefMotion === "system") this._applyReducedState(this.systemReduced);
      };
      if (this.media.addEventListener) this.media.addEventListener("change", onChange);
      else this.media.addListener?.(onChange);
      this._listeners.push(["media-change", this.media, onChange]);
    }
  }

  // ---------------------------------------------------------------------------
  // Scene construction
  // ---------------------------------------------------------------------------

  _init3D() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const scaleDpr = window.devicePixelRatio || 1;
    this.isMobile = this._computeIsMobile();
    this.camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 260);
    this.scene = new THREE.Scene();
    this.rig = new OrbitCamera(this.camera);
    this.rig.setViewport(width, height, this.isMobile);
    this.initialManualTier = ["high", "medium", "low"].includes(this.prefQuality) ? this.prefQuality : "high";
    const initialDpr = effectiveDpr(this.initialManualTier, scaleDpr, width, height, this.isMobile);
    this.pipeline = new RenderPipeline({
      canvas: this.dom.canvas,
      scene: this.scene,
      camera: this.camera,
      tier: this.initialManualTier,
      width,
      height,
      pixelRatio: initialDpr,
      onContextLost: () => this._handleContextLost(),
    });
    this.gpuInfo = this._readGpuInfo();
    const startTier = this.prefQuality === "auto"
      ? pickStartingTier({ isMobile: this.isMobile, hardware: this.gpuInfo })
      : this.prefQuality;
    this.state.hardware = this.gpuInfo;
    this.state.tier = startTier;
    this.state.dpr = initialDpr;

    const textures = createSurfaceTextures(this.pipeline.maxAnisotropy);
    this.textures = textures;
    const glowTexture = makeGlowTexture(128);
    this.glowTexture = glowTexture;
    this.world = new World({ scene: this.scene, renderer: this.pipeline.renderer, tier: startTier, textures });
    this.tree = new Tree({ scene: this.scene, textures, tier: startTier, glowTexture });
    this.gifts = new Gifts({ scene: this.scene, textures, glowTexture, tier: startTier });
    this.snowfall = new Snowfall({ scene: this.scene, tier: startTier });
    this.stardust = new Stardust({ scene: this.scene, tier: startTier });
    this.starWish = new StarWish({ scene: this.scene, tree: this.tree, tier: startTier });
    this.fireworks = new Fireworks({ scene: this.scene, tier: startTier });
    this.giftDust = new GiftDust({ scene: this.scene, tier: startTier });
    this.scene.updateMatrixWorld(true);
    this.director = new StarWishDirector({
      camera: this.camera,
      rig: this.rig,
      tree: this.tree,
      starWish: this.starWish,
      world: this.world,
      pipeline: this.pipeline,
      fireworks: this.fireworks,
      callbacks: {
        onStart: ({ reduced }) => this._onMagicStart(reduced),
        onPhase: (index) => {
          this.state.wishPhase = index;
        },
        onFinish: (info) => this._onMagicFinish(info),
      },
    });
    this._qualityPolicy = new QualityPolicy(startTier, {
      auto: this.prefQuality === "auto",
      onTier: (tier, info) => this._onAutoTier(tier, info),
    });
    this.stageElsReady = true;
    this._applyTier(startTier, { reason: "startup", silent: true });
    this._setName(this.state.name);
    this.rig.apply();
    this.world.update(0, 0, this.camera, this.state.dpr);
    this.pipeline.renderer.shadowMap.needsUpdate = true;
    this.pipeline.setFocus(this.rig.target);
    if (this.prefQuality === "auto" && startTier !== this.initialManualTier) this.pipeline.setTier(startTier);
    this.fireworks.setView(this.camera);
    // The card hides the scene, but a small opening welcome keeps it alive behind the paper.
    if (!this.reduced) this.fireworks.finale(this.camera, { delay: 1.35, compact: this.rig.portrait });
  }

  _readGpuInfo() {
    try {
      const gl = this.pipeline.renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      const renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      const vendor = ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR);
      return {
        renderer: String(renderer || "unknown"),
        vendor: String(vendor || "unknown"),
        deviceMemory: navigator.deviceMemory || null,
        maxTextureSize: this.pipeline.renderer.capabilities.maxTextureSize,
        webglVersion: gl.getParameter(gl.VERSION),
      };
    } catch {
      return { renderer: "unknown", vendor: "unknown", deviceMemory: null };
    }
  }

  _computeIsMobile() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const coarse = window.matchMedia?.("(pointer: coarse)").matches;
    // A touchscreen laptop with a fine pointer is still a desktop composition.
    // Touch-only phones/tablets report a coarse primary pointer.
    return w < 700 || (!!coarse && Math.min(w, h) < 1080);
  }

  /**
   * Compile the show-only shaders while the card still covers the stage.
   * The wish cloud and its typography are hidden until the first star click;
   * compiling them at that moment would stall the opening beat of the magic.
   */
  _prewarmShaders() {
    if (!this.pipeline || !this.starWish || this.state.isFallback) return;
    const sw = this.starWish;
    sw.points.visible = true;
    sw.fallPoints.visible = true;
    sw.textMesh.visible = true;
    const finish = () => {
      if (!this.director?.active) {
        sw.setTime(0);
        sw.setTextOpacity(0);
      }
    };
    try {
      const job = this.pipeline.renderer.compileAsync(this.scene, this.camera);
      if (job && typeof job.then === "function") job.then(finish, finish);
      else finish();
    } catch {
      finish();
    }
  }

  _disable3D() {
    try {
      this.pipeline?.dispose();
    } catch {
      /* context may already be gone */
    }
    this.pipeline = null;
    this.tree = null;
    this.world = null;
    this.gifts = null;
    this.starWish = null;
    this.director = null;
  }

  _activateFallback(reason) {
    this.state.isFallback = true;
    this.state.webgl = { ok: false, reason, backend: "fallback" };
    this.state.reducedMotion = this.reduced;
    this.dom.app.classList.add("is-fallback");
    this.dom.fallbackSnow.hidden = false;
    this.dom.webglFallback.hidden = false;
    this.dom.webglFallback.textContent =
      "当前浏览器没有开启 3D 绘图，圣诞树与烟花暂时无法显示。基础飘雪、贺卡和八音盒仍可正常使用；换用新版 Edge、Chrome 或 Safari 打开即可看到完整的圣诞夜。";
    this.dom.wishBtn.disabled = true;
    this.dom.fireworkBtn.disabled = true;
    this.dom.wishBtn.setAttribute("aria-disabled", "true");
    this.dom.fireworkBtn.setAttribute("aria-disabled", "true");
    if (!this._fallbackSnow) this._fallbackSnow = new FallbackSnow(this.dom.fallbackSnow);
    this._fallbackSnow.resize();
    this.state.tier = "low";
    this._syncSettingsUi();
  }

  _handleContextLost() {
    if (this.state.isFallback) return;
    try {
      if (this.director?.active) this.director.abort();
    } catch {
      /* ignore */
    }
    this._killIntro();
    this._hideSkip();
    this._hideFireworkWish();
    this._hideGiftNoteDom();
    this.state.magicActive = false;
    this.state.introActive = false;
    this.dom.app.classList.remove("intro-active");
    this._setHeaderInert(false);
    this._setSceneUiInert(false);
    this.state.giftIndex = -1;
    this.state.giftOpen = false;
    this.state.giftOpening = false;
    this._giftToken++;
    this._activateFallback("WebGL context lost");
    this.state.sceneReady = true;
    this.dom.app.classList.add("scene-ready");
    this.rig && (this.rig.locked = false);
    this._syncUi();
    this.dom.liveRegion.textContent = "3D 场景已暂停，基础飘雪、贺卡与音乐仍可使用。刷新页面可以重新点亮圣诞树。";
  }

  _visibleQualityDpr() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    return effectiveDpr(this.state.tier, window.devicePixelRatio || 1, w, h, this.isMobile);
  }

  _resize() {
    if (this.state.isFallback) {
      this._fallbackSnow?.resize();
      this.state.viewport = { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio || 1 };
      return;
    }
    if (!this.pipeline) return;
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.isMobile = this._computeIsMobile();
    const dpr = effectiveDpr(this.state.tier, window.devicePixelRatio || 1, w, h, this.isMobile);
    this.state.dpr = dpr;
    this.state.viewport = { width: w, height: h, dpr: window.devicePixelRatio || 1 };
    this.rig.setViewport(w, h, this.isMobile);
    this.pipeline.resize(w, h, dpr);
    this.tree.setPixelRatio(dpr);
    this.snowfall.setPixelRatio(dpr);
    this.stardust.setPixelRatio(dpr);
    this.starWish.setPixelRatio(dpr);
    this.fireworks.setPixelRatio(dpr);
    this.giftDust.setPixelRatio(dpr);
  }

  _applyTier(tier, { reason = "manual", fps = 0, silent = false } = {}) {
    if (!QUALITY[tier]) return;
    this.state.tier = tier;
    this.state.lastTierChange = { tier, reason, fps, at: performance.now() };
    if (!this.pipeline) {
      this._syncSettingsUi();
      return;
    }
    if (this.pipeline.tier !== tier) this.pipeline.setTier(tier);
    this.pipeline.setCinematic(!!this.director?.active);
    this.world.setTier(tier);
    this.tree.setTier(tier);
    this.gifts.setTier(tier);
    this.snowfall.setTier(tier);
    this.stardust.setTier(tier);
    this.starWish.setTier(tier);
    this.fireworks.setTier(tier);
    this.giftDust.setTier(tier);
    this._resize();
    this.world.update(0, this._simTime, this.camera, this.state.dpr);
    this.pipeline.renderer.shadowMap.needsUpdate = true;
    this._qualityWarmupUntil = performance.now() + 2400;
    this._fpsWindowStart = performance.now();
    this._fpsFrames = 0;
    if (!silent && (reason === "slow" || reason === "fast")) {
      this.dom.liveRegion.textContent = reason === "slow"
        ? "已自动降低一些粒子与画面精度，让旋转更流畅。"
        : "环境流畅，已自动提升画面品质。";
    }
    this._syncSettingsUi();
    this.dom.app.dataset.tier = tier;
  }

  _onAutoTier(tier, info) {
    this._applyTier(tier, { reason: info.reason || "auto", fps: info.fps || 0 });
  }

  // ---------------------------------------------------------------------------
  // State helpers, card and intro
  // ---------------------------------------------------------------------------

  _setSceneUiInert(inert) {
    this.dom.stage.inert = !!inert;
    for (const el of this.sceneUiElements) if (el) el.inert = !!inert;
  }

  _setHeaderInert(inert) {
    if (this.dom.header) this.dom.header.inert = !!inert;
  }

  _setName(raw) {
    const next = normalizeName(raw) || DEFAULT_NAME;
    this.state.name = next;
    this.dom.cardName.textContent = next;
    this.dom.cardName.title = next;
    const lengthClass = Array.from(next).length <= 4 ? "name-len-s" : Array.from(next).length <= 8 ? "name-len-m" : "name-len-l";
    this.dom.cardName.className = `card-name ${lengthClass}`;
    document.querySelectorAll("[data-name]").forEach((el) => {
      el.textContent = next;
    });
    document.title = `${next}，圣诞快乐 · 星愿之夜`;
    if (this.starWish) {
      this.starWish.setName(next, this.rig?.portrait || Array.from(next).length > 7);
    }
  }

  _syncUi() {
    this.dom.app.classList.toggle("card-open", this.state.cardOpen);
    this.dom.app.classList.toggle("scene-ready", this.state.sceneReady);
    this.dom.app.classList.toggle("intro-active", this.state.introActive);
    document.body.classList.toggle("card-open", this.state.cardOpen);
    this.dom.app.classList.toggle("is-fallback", this.state.isFallback);
    this._syncMusicButton();
    this._syncSettingsUi();
    const state = this.state;
    if (!state.isFallback) {
      this.dom.wishBtn.disabled = false;
      this.dom.fireworkBtn.disabled = false;
      this.dom.wishBtn.removeAttribute("aria-disabled");
      this.dom.fireworkBtn.removeAttribute("aria-disabled");
    }
    this.dom.stage.tabIndex = state.cardOpen || state.introActive ? -1 : 0;
  }

  _syncMusicButton() {
    const on = !!this.state.musicOn;
    const btn = this.dom.musicBtn;
    btn.classList.toggle("is-on", on);
    btn.classList.toggle("is-playing", on && !!this.music.enabled);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.setAttribute("aria-label", on ? "关闭八音盒音乐" : "开启八音盒音乐");
    btn.title = on ? "关闭八音盒音乐" : "开启八音盒音乐";
  }

  _syncSettingsUi() {
    const mode = this.prefQuality;
    this.qualityButtons.forEach((b) => b.classList.toggle("is-active", b.dataset.quality === mode));
    this.motionButtons.forEach((b) => b.classList.toggle("is-active", b.dataset.motion === this.prefMotion));
    const tier = QUALITY[this.state.tier];
    this.dom.qualityBadge.textContent = this.state.isFallback
      ? "3D 不可用"
      : mode === "auto"
        ? `自动 · ${tier?.label || ""}`
        : `手动 · ${tier?.label || ""}`;
    this.dom.motionBadge.textContent = this.reduced
      ? this.prefMotion === "system" ? "系统 · 减少" : "减少动态"
      : this.prefMotion === "system" ? "跟随系统" : "正常动态";
    this.qualityButtons.forEach((b) => {
      b.disabled = this.state.isFallback;
      b.setAttribute("aria-pressed", b.dataset.quality === mode ? "true" : "false");
    });
    this.motionButtons.forEach((b) => b.setAttribute("aria-pressed", b.dataset.motion === this.prefMotion ? "true" : "false"));
    this.dom.settingsBtn.classList.toggle("is-open", this.state.settingsOpen);
    this.dom.settingsBtn.setAttribute("aria-expanded", this.state.settingsOpen ? "true" : "false");
    this.dom.settingsPanel.hidden = !this.state.settingsOpen;
  }

  _showSkip(label) {
    this.dom.introSkip.textContent = label;
    this.dom.introSkip.hidden = false;
  }

  _hideSkip() {
    this.dom.introSkip.hidden = true;
  }

  _markInteraction() {
    this.state.lastInteraction = performance.now();
    if (this.rig) this.rig.autoRotate = false;
  }

  _setIntroInert(isIntro) {
    this._setHeaderInert(isIntro || this.state.cardOpen);
    if (isIntro) {
      this._setSceneUiInert(false);
      this._setHeaderInert(true);
    }
  }

  _startIntro() {
    if (this.state.introPlayed || this.reduced || this.state.isFallback || !this.tree) return false;
    this.state.introActive = true;
    this.state.introPlayed = true;
    this.state.introSkipped = false;
    this.state.introStartedAt = performance.now();
    this.dom.app.classList.add("intro-active");
    this._hideFireworkWish();
    this._hideGiftNoteDom();
    this._showSkip("轻触跳过开场");
    this._setHeaderInert(true);
    this.introState = { dim: 0.95, reveal: -0.06, snow: 0, dust: 0.2, starScale: 0.25 };
    this._qualityWarmupUntil = performance.now() + 4200;
    this.pipeline.setCinematic(false);
    this.fireworks.clear();
    this._applyIntro();

    const tl = gsap.timeline({
      onComplete: () => {
        if (this.introTimeline === tl) this.introTimeline = null;
        this._finishIntro(false);
      },
    });
    this.introTimeline = tl;
    tl.to(this.introState, { dim: 0, duration: 2.65, ease: "sine.inOut" }, 0.25);
    tl.to(this.introState, { reveal: 1.25, duration: 2.35, ease: "power2.inOut" }, 0.8);
    tl.to(this.introState, { dust: 1, duration: 1.5, ease: "sine.inOut" }, 0.35);
    tl.to(this.introState, { snow: 0.74, duration: 1.25, ease: "sine.inOut" }, 2.8);
    tl.to(this.introState, { starScale: 2.7, duration: 1.15, ease: "back.out(1.8)" }, 2.55);
    this._markInteraction();
    this.dom.liveRegion.textContent = "圣诞夜正在亮起。轻触任意处可以跳过开场。";
    return true;
  }

  _applyIntro() {
    if (!this.tree) return;
    const s = this.introState;
    this.world.setDim(s.dim);
    this.tree.setReveal(s.reveal);
    this.tree.starHalo.scale.set(s.starScale, s.starScale, 1);
    this.snowfall.uniforms.uOpacity.value = s.snow;
    this.stardust.setPower(s.dust);
    this.pipeline.setExposure(BASE_EXPOSURE - s.dim * 0.17);
  }

  _killIntro() {
    if (this.introTimeline) {
      this.introTimeline.kill();
      this.introTimeline = null;
    }
  }

  _finishIntro(skipped) {
    if (!this.state.introActive) return false;
    this._killIntro();
    this.state.introActive = false;
    this.state.introSkipped = !!skipped;
    this.dom.app.classList.remove("intro-active");
    this._hideSkip();
    this._setHeaderInert(false);
    this._setSceneUiInert(false);
    if (skipped) this._clickShieldUntil = performance.now() + 340;
    this.introState = { dim: 0, reveal: 1.25, snow: 0.74, dust: 1, starScale: 2.7 };
    this.world?.setDim(0);
    this.tree?.setReveal(1.25);
    this.tree?.starHalo.scale.set(2.7, 2.7, 1);
    if (this.snowfall) this.snowfall.uniforms.uOpacity.value = 0.74;
    this.stardust?.setPower(1);
    this.pipeline?.setExposure(BASE_EXPOSURE);
    this._markInteraction();
    this.dom.liveRegion.textContent = skipped
      ? "已来到圣诞树前。拖动、滚动或左右滑动，可以环顾四周；轻点星星或礼物试试看。"
      : "圣诞夜已亮起。拖动、滚动或左右滑动，可以环顾圣诞树；轻点星星或礼物试试看。";
    if (!this.state.isFallback && !this.reduced) {
      this.fireworks?.finale(this.camera, { delay: 0.2, compact: this.rig?.portrait });
    }
    return true;
  }

  _enterExplore() {
    this.dom.app.classList.add("scene-ready");
    this.dom.app.classList.remove("intro-active");
    this.state.sceneReady = true;
    this._setHeaderInert(false);
    this._setSceneUiInert(false);
    this._hideSkip();
    if (this.rig) {
      this.rig.locked = false;
      this.rig.autoRotate = false;
    }
    this._markInteraction();
    this.dom.liveRegion.textContent = this.state.isFallback
      ? "当前以基础雪景模式打开。轻点卡片以外任意处开始，音乐和祝福仍在。"
      : "贺卡已收起。拖动、滚动或左右滑动，可以环顾圣诞树；轻点星星或礼物试试看。";
  }

  _closeCard(source = "button") {
    if (!this.state.cardOpen || this.state.closing) return;
    if (this.cardHideTimer) {
      window.clearTimeout(this.cardHideTimer);
      this.cardHideTimer = 0;
    }
    this._hideGiftNoteDom();
    this._setSettings(false);
    this.state.cardOpen = false;
    this.state.closing = true;
    this.state.sceneReady = true;
    this.dom.app.classList.remove("card-open");
    this.dom.app.classList.add("scene-ready");
    document.body.classList.remove("card-open");
    this.dom.greetingLayer.classList.add("is-closing");
    this.dom.greetingLayer.inert = true;
    this._setSceneUiInert(false);
    this._setHeaderInert(false);
    this.dom.stage.tabIndex = 0;
    this._markInteraction();
    this.rig && (this.rig.autoRotate = false);

    const shouldIntro = !this.state.isFallback && !this.state.introPlayed && !this.reduced && !!this.tree;
    if (shouldIntro) this._startIntro();
    else {
      this._setHeaderInert(false);
      this.dom.liveRegion.textContent = this.state.isFallback
        ? "已打开基础雪景。贺卡、音乐与祝福仍可使用。"
        : this.reduced
          ? "已是减少动态效果模式。拖动或滑动可以环顾圣诞树。"
          : "已来到圣诞树前。拖动、滚动或左右滑动可以环顾四周。";
      this._markInteraction();
    }
    this.cardHideTimer = window.setTimeout(() => {
      this.cardHideTimer = 0;
      if (!this.state.cardOpen) {
        this.dom.greetingLayer.hidden = true;
        this.dom.greetingLayer.classList.remove("is-closing");
        this.state.closing = false;
        this.state.cardHidden = true;
      }
    }, 820);
    window.requestAnimationFrame(() => {
      if (!this.state.cardOpen) this.dom.stage.focus({ preventScroll: true });
    });
  }

  _openCard() {
    if (this.state.cardOpen && !this.state.closing) return;
    if (this.cardHideTimer) {
      window.clearTimeout(this.cardHideTimer);
      this.cardHideTimer = 0;
    }
    if (this.director?.active) this.director.abort();
    this._setSettings(false);
    if (this.state.introActive) this._finishIntro(true);
    this._closeGift({ immediate: true, silent: true });
    this._hideFireworkWish();
    this._hideSkip();
    this._setSettings(false);
    this.rig && (this.rig.locked = false);
    this.rig && (this.rig.autoRotate = false);
    this.dom.greetingLayer.hidden = false;
    this.dom.greetingLayer.inert = false;
    this.dom.greetingLayer.classList.remove("is-closing");
    this.state.cardOpen = true;
    this.state.closing = false;
    this.state.cardHidden = false;
    this.state.sceneReady = false;
    this.dom.app.classList.add("card-open");
    this.dom.app.classList.remove("scene-ready", "intro-active");
    document.body.classList.add("card-open");
    this._setSceneUiInert(true);
    this._setHeaderInert(true);
    this.dom.stage.tabIndex = -1;
    this._hideSkip();
    this.dom.liveRegion.textContent = "贺卡已重新打开。";
    this._markInteraction();
    if (!this.state.isFallback && !this.reduced) {
      this.fireworks?.finale(this.camera, { delay: 0.55, compact: this.rig?.portrait });
    }
    window.requestAnimationFrame(() => {
      if (this.state.cardOpen) this.dom.enterBtn.focus({ preventScroll: true });
    });
  }

  // ---------------------------------------------------------------------------
  // Magic star wish
  // ---------------------------------------------------------------------------

  _onMagicStart(reduced) {
    this.state.magicActive = true;
    this.state.wishPhase = reduced ? 2 : 0;
    this._showSkip("跳过星愿");
    this.dom.liveRegion.textContent = reduced
      ? "星愿以简洁静态画面呈现。轻触可收起。"
      : "星愿魔法开始。轻触任意处或跳过按钮，可以提前结束。";
  }

  _onMagicFinish(info) {
    this.state.magicActive = false;
    this.state.wishPhase = -1;
    this._hideSkip();
    this._markInteraction();
    this.stardust?.setPower(1);
    if (this.rig) {
      this.rig.autoRotate = false;
    }
    this.dom.liveRegion.textContent = info?.skipped
      ? "已回到圣诞树前。轻点树顶星星，可以再看一次星愿。"
      : "星愿已完成。轻点树顶星星，可以再看一次。";
  }

  _startStarWish() {
    if (
      this.state.isFallback || !this.director || this.state.introActive || this.state.cardOpen ||
      this.state.closing || !this.state.sceneReady || this.director.active
    ) return false;
    if (performance.now() < this._clickShieldUntil) return false;
    this._closeGift({ immediate: true, silent: true });
    this._hideFireworkWish();
    this._markInteraction();
    const compact = !!this.rig?.portrait || Array.from(this.state.name).length > 7;
    const started = this.reduced
      ? this.director.startReduced({ compact })
      : this.director.start({ compact });
    if (!started) {
      this.state.magicActive = false;
      this._hideSkip();
      return false;
    }
    return true;
  }

  _skipCurrent() {
    if (this.state.introActive) {
      this._finishIntro(true);
      return true;
    }
    if (this.director?.active) {
      this.director.skip();
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------------------
  // Gifts and fireworks
  // ---------------------------------------------------------------------------

  _triggerGiftDust(index) {
    if (!this.gifts || !this.giftDust) return;
    this.scene.updateMatrixWorld(true);
    const pos = this.gifts.getGiftWorld(index);
    this.giftDust.burst(pos, 66);
  }

  _openGift(index) {
    if (!this.gifts || this.state.introActive || this.state.magicActive || this.state.cardOpen || this.state.closing) return;
    if (performance.now() < this._clickShieldUntil) return;
    if (this.state.giftIndex === index && (this.state.giftOpen || this.state.giftOpening)) {
      this._closeGift();
      return;
    }
    this._clearGiftTimer();
    this._hideFireworkWish();
    this._markInteraction();
    this.dom.giftNote.classList.remove("is-visible");
    this.dom.giftNote.setAttribute("aria-hidden", "true");
    this.state.giftIndex = index;
    this.state.giftOpen = false;
    this.state.giftOpening = true;
    this._giftToken++;
    const token = this._giftToken;
    this._triggerGiftDust(index);
    const opened = this.gifts.open(index);
    opened.then(() => {
      if (token !== this._giftToken || !this.state.giftOpening) return;
      if (this.state.magicActive || this.state.cardOpen || this.state.introActive) return;
      this.state.giftOpening = false;
      this.state.giftOpen = true;
      this._showGiftNote(index);
    });
  }

  _showGiftNote(index) {
    this.dom.giftNoteText.textContent = wishFor(index, this.state.name);
    this.dom.giftNote.classList.add("is-visible");
    this.dom.giftNote.setAttribute("aria-hidden", "false");
    this._clearGiftTimer();
    this.giftTimer = window.setTimeout(() => {
      this.giftTimer = 0;
      this._closeGift();
    }, 9000);
    this.dom.liveRegion.textContent = "礼物盒打开了：" + this.dom.giftNoteText.textContent;
  }

  _clearGiftTimer() {
    if (this.giftTimer) {
      window.clearTimeout(this.giftTimer);
      this.giftTimer = 0;
    }
  }

  _hideGiftNoteDom() {
    this.dom.giftNote.classList.remove("is-visible");
    this.dom.giftNote.setAttribute("aria-hidden", "true");
  }

  _closeGift({ immediate = false, silent = false } = {}) {
    const hadGift = this.state.giftIndex >= 0;
    this._giftToken++;
    this._clearGiftTimer();
    this._hideGiftNoteDom();
    this.state.giftIndex = -1;
    this.state.giftOpen = false;
    this.state.giftOpening = false;
    if (this.gifts) this.gifts.closeCurrent({ immediate });
    if (hadGift && !silent) {
      this._markInteraction();
      this.dom.liveRegion.textContent = "礼物已收起。";
    }
  }

  _showFireworkWish(delay = 3400) {
    this._hideFireworkWish();
    this.wishTimer = window.setTimeout(() => {
      this.wishTimer = 0;
      if (this.state.cardOpen || this.state.introActive || this.state.magicActive) return;
      this.dom.fireworkWish.setAttribute("aria-hidden", "false");
      this.dom.fireworkWish.classList.add("is-visible");
      this.state.fireworkWishVisible = true;
      this.wishHideTimer = window.setTimeout(() => this._hideFireworkWish(), 3600);
    }, delay);
  }

  _hideFireworkWish() {
    if (this.wishTimer) {
      window.clearTimeout(this.wishTimer);
      this.wishTimer = 0;
    }
    if (this.wishHideTimer) {
      window.clearTimeout(this.wishHideTimer);
      this.wishHideTimer = 0;
    }
    this.dom.fireworkWish.classList.remove("is-visible");
    this.dom.fireworkWish.setAttribute("aria-hidden", "true");
    this.state.fireworkWishVisible = false;
  }

  _fireworkButton() {
    if (this.state.isFallback || !this.fireworks || this.state.cardOpen || this.state.introActive || this.state.magicActive || this.state.closing) return;
    this._closeGift({ silent: true });
    this._markInteraction();
    this.fireworks.finale(this.camera, { compact: this.rig?.portrait });
    this._showFireworkWish(3400);
    this.dom.liveRegion.textContent = "夜空中绽放了一组金色与粉色烟花。";
  }

  // ---------------------------------------------------------------------------
  // Pointer, raycasting and keyboard
  // ---------------------------------------------------------------------------

  _canExploreNow() {
    return (
      this.state.sceneReady && !this.state.cardOpen && !this.state.closing &&
      !this.state.introActive && !this.state.magicActive && !this.state.isFallback &&
      !this.director?.active
    );
  }

  _pointerToNdc(x, y) {
    const rect = this.dom.canvas.getBoundingClientRect();
    return {
      x: ((x - rect.left) / Math.max(1, rect.width)) * 2 - 1,
      y: -((y - rect.top) / Math.max(1, rect.height)) * 2 + 1,
    };
  }

  _pickAtScreen(x, y) {
    if (this.state.isFallback || !this.tree) return { type: "none" };
    const ndc = this._pointerToNdc(x, y);
    this._raycaster.setFromCamera(ndc, this.camera);
    this.scene.updateMatrixWorld(true);
    const ray = this._raycaster.ray;
    const interactive = this._raycaster.intersectObjects([this.tree.hitArea, ...this.gifts.pickProxies], false);
    const occ = this._raycaster.intersectObject(this.tree.occluder, false)[0];
    interactive.sort((a, b) => a.distance - b.distance);
    const first = interactive[0];
    if (first && occ && occ.distance < first.distance - 0.08) {
      return { type: "blocked", occluder: true, hit: first.object.userData.pick || null };
    }
    if (first) {
      if (first.object === this.tree.hitArea) {
        return { type: "star", distance: first.distance, point: first.point.toArray() };
      }
      if (first.object.userData.pick === "gift") {
        return {
          type: "gift",
          index: first.object.userData.giftIndex,
          distance: first.distance,
          point: first.point.toArray(),
        };
      }
    }
    if (occ) return { type: "tree", distance: occ.distance };
    if (ray.direction.y <= -0.018) return { type: "ground" };
    return { type: "sky", direction: ray.direction.toArray(), origin: ray.origin.toArray() };
  }

  _handleSceneTap(x, y) {
    if (!this._canExploreNow()) return;
    if (performance.now() < this._clickShieldUntil) return;
    const pick = this._pickAtScreen(x, y);
    if (pick.type === "star") {
      this._startStarWish();
    } else if (pick.type === "gift") {
      this._openGift(pick.index);
    } else if (pick.type === "sky") {
      this._hideFireworkWish();
      this._markInteraction();
      this.fireworks?.launchClick(this._raycaster.ray.origin.clone(), this._raycaster.ray.direction.clone());
      this.dom.liveRegion.textContent = "夜空里绽开了一朵烟花。";
    }
  }

  _onPointerDown(event) {
    if (!this._canExploreNow()) return;
    if (event.target !== this.dom.stage && event.target !== this.dom.canvas) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (this._drag) return;
    if (this.state.introActive) return;
    if (event.cancelable) event.preventDefault();
    this._drag = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      lastAt: performance.now(),
      startAt: performance.now(),
      moved: false,
      velocity: 0,
    };
    this.dom.stage.classList.add("is-dragging");
    try {
      this.dom.stage.setPointerCapture(event.pointerId);
    } catch {
      /* synthetic pointer events may not support capture */
    }
    this.rig.yawVelocity = 0;
    this._markInteraction();
  }

  _onPointerMove(event) {
    if (!this._drag || event.pointerId !== this._drag.id) return;
    const now = performance.now();
    const dx = event.clientX - this._drag.lastX;
    const dy = event.clientY - this._drag.lastY;
    const dt = Math.max(8, Math.min(140, now - this._drag.lastAt));
    this._drag.lastX = event.clientX;
    this._drag.lastY = event.clientY;
    this._drag.lastAt = now;
    if (Math.hypot(event.clientX - this._drag.startX, event.clientY - this._drag.startY) > 5) this._drag.moved = true;
    if (this._drag.moved) {
      const yawStep = -dx * 0.0062;
      this.rig.orbitBy(yawStep, dy * 0.0027);
      const instant = yawStep / (dt / 1000);
      this._drag.velocity = this._drag.velocity * 0.55 + instant * 0.45;
      this._markInteraction();
    }
  }

  _finishPointer(event) {
    if (!this._drag || event.pointerId !== this._drag.id) return;
    const drag = this._drag;
    this._drag = null;
    this.dom.stage.classList.remove("is-dragging");
    try {
      this.dom.stage.releasePointerCapture(event.pointerId);
    } catch {
      /* nothing to release */
    }
    const elapsed = performance.now() - drag.startAt;
    if (!drag.moved && elapsed < 750 && event.type === "pointerup") {
      this._handleSceneTap(event.clientX, event.clientY);
    } else if (drag.moved && event.type === "pointerup") {
      if (performance.now() - drag.lastAt < 150) this.rig.yawVelocity = clamp(drag.velocity, -1.15, 1.15);
    }
  }

  _onWheel(event) {
    if (!this._canExploreNow()) return;
    if (event.ctrlKey) return;
    if (event.target.closest?.(".settings-panel, .gift-note, button, input, textarea")) return;
    if (event.cancelable) event.preventDefault();
    let dx = event.deltaX || 0;
    let dy = event.deltaY || 0;
    if (event.deltaMode === 1) { dx *= 16; dy *= 16; }
    else if (event.deltaMode === 2) { dx *= window.innerWidth; dy *= window.innerHeight; }
    let primary = Math.abs(dx) > Math.abs(dy) ? dx : dy;
    primary = clamp(primary, -420, 420);
    this.rig.yawVelocity = 0;
    this.rig.orbitBy(primary * 0.0025, event.shiftKey ? primary * 0.0008 : 0);
    this._markInteraction();
  }

  _onKeyDown(event) {
    if (event.defaultPrevented) return;
    if (event.key === "Escape" && this.state.settingsOpen) {
      event.preventDefault();
      this._setSettings(false);
      this.dom.settingsBtn.focus({ preventScroll: true });
      return;
    }
    if (this.state.cardOpen) {
      if (event.key === "Escape") {
        event.preventDefault();
        this._closeCard("escape");
      }
      return;
    }
    if (this.state.introActive) {
      if (event.key === "Escape" || event.key === " " || event.key === "Enter") {
        event.preventDefault();
        this._finishIntro(true);
      }
      return;
    }
    if (this.director?.active) {
      if (event.key === "Escape" || event.key === " " || event.key === "Enter") {
        event.preventDefault();
        this.director.skip();
      }
      return;
    }
    if (this.state.closing) return;
    const target = event.target;
    const typing = target?.closest?.("input, textarea, [contenteditable='true']");
    if (typing) return;
    if (event.key === "Escape") {
      if (this.state.giftIndex >= 0) {
        event.preventDefault();
        this._closeGift();
      }
      return;
    }
    if (this.state.isFallback) {
      if (event.key === "m" || event.key === "M") this._toggleMusic();
      return;
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      this.rig.nudgeYaw(-1);
      this._markInteraction();
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      this.rig.nudgeYaw(1);
      this._markInteraction();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      this.rig.nudgeElevation(0.075);
      this._markInteraction();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      this.rig.nudgeElevation(-0.075);
      this._markInteraction();
    } else if (event.key === " " || event.code === "Space") {
      const onButton = target?.closest?.("button, a");
      if (!onButton) {
        event.preventDefault();
        this._fireworkButton();
      }
    } else if (event.key === "m" || event.key === "M") {
      this._toggleMusic();
    } else if (event.key === "w" || event.key === "W") {
      event.preventDefault();
      this._startStarWish();
    }
  }

  // ---------------------------------------------------------------------------
  // Music, settings and preferences
  // ---------------------------------------------------------------------------

  _toggleMusic() {
    if (this.state.musicOn) {
      this.state.musicOn = false;
      this.music.stop();
      this.dom.liveRegion.textContent = "八音盒音乐已关闭。";
      this._syncMusicButton();
      return;
    }
    this.state.musicOn = true;
    const started = this.music.start();
    if (!started) {
      this.state.musicOn = false;
      this.dom.liveRegion.textContent = "当前浏览器不支持八音盒音乐。";
    } else {
      this.dom.liveRegion.textContent = "八音盒音乐已开启。";
    }
    this._syncMusicButton();
  }

  _unlockDefaultMusic() {
    if (this._musicUnlocked) return;
    this._musicUnlocked = true;
    this._removeMusicUnlockListeners();
    if (!this.state.musicOn || this.music.enabled) return;
    if (this.music.start()) {
      this._syncMusicButton();
    } else {
      this.state.musicOn = false;
      this._syncMusicButton();
    }
  }

  _installMusicUnlockListeners() {
    this._musicUnlockHandlers = this._musicUnlockEvents.map((type) => {
      const handler = () => this._unlockDefaultMusic();
      window.addEventListener(type, handler, true);
      return { type, handler };
    });
  }

  _removeMusicUnlockListeners() {
    if (!this._musicUnlockHandlers) return;
    for (const { type, handler } of this._musicUnlockHandlers) window.removeEventListener(type, handler, true);
    this._musicUnlockHandlers = [];
  }

  _setQualityMode(mode, { persist = true } = {}) {
    if (!["auto", "high", "medium", "low"].includes(mode)) return;
    this.prefQuality = mode;
    this.state.qualityMode = mode;
    if (persist && !this._urlOverrides) storageSet(QUALITY_KEY, mode);
    if (!this.state.isFallback && this._qualityPolicy) {
      if (mode === "auto") {
        this._qualityPolicy.setAuto(true);
      } else {
        this._qualityPolicy.setAuto(false);
        if (this._qualityPolicy.tier !== mode) this._qualityPolicy.setManual(mode);
        else this._applyTier(mode, { reason: "manual" });
      }
    }
    this._syncSettingsUi();
  }

  _applyReducedState(nextReduced) {
    this.reduced = !!nextReduced;
    this.state.reducedMotion = this.reduced;
    if (this.reduced) {
      this.fireworks?.clear();
      if (this.state.introActive) this._finishIntro(true);
      if (this.director?.active) {
        this.director.skip();
        this.dom.liveRegion.textContent = "已切换到减少动态效果，星愿已收起。";
      }
      if (this.rig) this.rig.autoRotate = false;
    }
    this._syncSettingsUi();
  }

  _setMotionMode(mode, { persist = true } = {}) {
    if (!["system", "reduce"].includes(mode)) return;
    this.prefMotion = mode;
    this.state.motionMode = mode;
    if (persist && !this._urlOverrides) storageSet(MOTION_KEY, mode);
    this._applyReducedState(mode === "reduce" || (mode === "system" && this.systemReduced));
    if (!this.reduced) this.dom.liveRegion.textContent = "已恢复完整动态效果。";
    else if (!this.director?.active) this.dom.liveRegion.textContent = "已开启减少动态效果。";
  }

  _setSettings(open) {
    this.state.settingsOpen = !!open;
    this._syncSettingsUi();
    if (open) {
      this._markInteraction();
      const active = this.dom.settingsPanel.querySelector(".option-btn.is-active:not(:disabled)");
      active?.focus({ preventScroll: true });
    }
  }

  _bindUi() {
    const on = (target, type, handler, options) => {
      target.addEventListener(type, handler, options);
      this._listeners.push([type, target, handler, options]);
    };
    on(this.dom.enterBtn, "click", () => this._closeCard("button"));
    on(this.dom.outsideHint, "click", () => this._closeCard("outside"));
    on(this.dom.greetingLayer, "click", (event) => {
      if (!this.state.cardOpen || this.state.closing) return;
      if (event.target.closest?.("#greetingCard")) return;
      this._closeCard("outside");
    });
    on(this.dom.greetingCard, "click", (event) => event.stopPropagation());
    on(this.dom.cardBtn, "click", () => this._openCard());
    on(this.dom.musicBtn, "click", () => this._toggleMusic());
    on(this.dom.fireworkBtn, "click", () => this._fireworkButton());
    on(this.dom.wishBtn, "click", () => this._startStarWish());
    on(this.dom.settingsBtn, "click", (event) => {
      event.stopPropagation();
      this._setSettings(!this.state.settingsOpen);
    });
    on(this.dom.settingsClose, "click", () => this._setSettings(false));
    on(this.dom.introSkip, "click", (event) => {
      event.stopPropagation();
      this._skipCurrent();
    });
    on(this.dom.giftNoteClose, "click", () => this._closeGift());
    for (const btn of this.qualityButtons) on(btn, "click", () => this._setQualityMode(btn.dataset.quality));
    for (const btn of this.motionButtons) on(btn, "click", () => this._setMotionMode(btn.dataset.motion));

    on(window, "pointerdown", (event) => {
      if (this.state.settingsOpen) {
        if (!event.target.closest?.("#settingsPanel, #settingsBtn")) this._setSettings(false);
        return;
      }
      if (this.state.introActive) {
        if (event.target.closest?.("#introSkip")) return;
        this._finishIntro(true);
      }
    }, true);
    on(window, "pointerdown", (event) => {
      if (this.state.settingsOpen && !event.target.closest?.("#settingsPanel, #settingsBtn")) this._setSettings(false);
    }, true);

    const stageDown = (e) => this._onPointerDown(e);
    on(this.dom.stage, "pointerdown", stageDown);
    on(window, "pointermove", (e) => this._onPointerMove(e));
    on(window, "pointerup", (e) => this._finishPointer(e));
    on(window, "pointercancel", (e) => this._finishPointer(e));
    on(window, "wheel", (e) => this._onWheel(e), { passive: false });
    on(window, "keydown", (e) => this._onKeyDown(e));
    on(this.dom.stage, "contextmenu", (e) => e.preventDefault());

    this._installMusicUnlockListeners();
    this._rotateTimeout = 0;
    on(window, "resize", () => {
      if (this._resizeQueued) return;
      this._resizeQueued = true;
      requestAnimationFrame(() => {
        this._resizeQueued = false;
        this._resize();
      });
    });
    on(window, "orientationchange", () => {
      window.setTimeout(() => this._resize(), 120);
    });
    on(window, "blur", () => {
      if (this._drag) {
        this._drag = null;
        this.dom.stage.classList.remove("is-dragging");
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Frame loop, FPS and adaptive quality
  // ---------------------------------------------------------------------------

  _updateDirection() {
    if (!this.rig) return;
    const dir = this.rig.getDirectionState();
    if (dir.index !== this._lastDirection) {
      this._lastDirection = dir.index;
      this.state.directionIndex = dir.index;
      this.state.direction = dir.zh;
      this.state.directionEnglish = dir.en;
      if (this._canExploreNow() && !this.rig.autoRotate) {
        this.dom.liveRegion.textContent = "现在看到的是圣诞树的" + dir.zh + "。";
      }
    }
  }

  _loop(now) {
    this.raf = window.requestAnimationFrame(this._loopBound);
    if (document.hidden) return;
    const rawDt = (now - this._lastFrame) / 1000;
    this._lastFrame = now;
    const dt = Number.isFinite(rawDt) && rawDt > 0 ? Math.min(rawDt, 0.05) : 1 / 60;
    if (!Number.isFinite(rawDt) || rawDt > 0.5) {
      this._fpsWindowStart = now;
      this._fpsFrames = 0;
    }
    this.state.totalFrames++;
    this._trackFps(now);

    if (this.state.isFallback) {
      if (now - this._lastFallbackFrame > 30) {
        this._lastFallbackFrame = now;
        this._fallbackSnow?.update(now, this.reduced);
      }
      return;
    }
    if (!this.pipeline) return;

    this._simTime += dt * (this.reduced ? 0.34 : 1);
    const explore = this._canExploreNow() && !this.state.giftOpening;
    if (this.rig) {
      const idle = now - this.state.lastInteraction;
      this.rig.autoRotate = !!(explore && !this.state.giftOpen && !this.state.giftOpening && !this.reduced && idle > 5000 && !this._drag);
      const dir = this.rig.getDirectionState();
      if (dir.index !== this._lastDirection) {
        this._lastDirection = dir.index;
        this.state.directionIndex = dir.index;
        this.state.direction = dir.zh;
        this.state.directionEnglish = dir.en;
      }
      this.rig.step(dt);
      this.state.autoRotating = this.rig.autoRotate;
    }
    this.pipeline.setFocus(this.rig.target);
    this.world.update(dt, this._simTime, this.camera, this.state.dpr);
    this.tree.update(this._simTime);
    this.snowfall.update(this._simTime);
    this.stardust.update(this._simTime);
    this.starWish.update(this._simTime);
    this.giftDust.update(dt);
    this.fireworks.update(dt, this._simTime);
    this.gifts.update(this._simTime, dt);
    if (this.gifts.lidDirty) this.pipeline.renderer.shadowMap.needsUpdate = true;
    const shadowSignature = `${this.tree.solidRoot.visible ? 1 : 0}|${this.tree.needleShadow.visible ? 1 : 0}`;
    if (shadowSignature !== this._shadowSignature) {
      this._shadowSignature = shadowSignature;
      this.pipeline.renderer.shadowMap.needsUpdate = true;
    }
    if (this.state.introActive) this._applyIntro();
    if (this.director?.active) {
      this.director.apply();
      // Ambient spiral dust would read as stray arcs over the heart; let the
      // hero particle cloud and the phase-four fall carry that moment alone.
      this.stardust.setPower(0.07);
    }
    this.world.update(dt, this._simTime, this.camera, this.state.dpr);
    this.pipeline.render(dt);
  }

  _trackFps(now) {
    this._fpsFrames++;
    const elapsed = now - this._fpsWindowStart;
    if (elapsed >= this._fpsWindowMs) {
      const fps = (this._fpsFrames * 1000) / Math.max(1, elapsed);
      this.state.fps = fps;
      this._fpsFrames = 0;
      this._fpsWindowStart = now;
      if (
        this._qualityPolicy && this.prefQuality === "auto" && now > this._qualityWarmupUntil &&
        this._canExploreNow() && !this.state.giftOpen && !this.state.giftOpening &&
        !this.state.settingsOpen && !this.state.introActive && !this.state.magicActive
      ) {
        this._qualityPolicy.pushWindow(fps, now, { playing: false });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Debug / QA surface
  // ---------------------------------------------------------------------------

  _exposeDebug() {
    window.__christmas = {
      getState: () => this.getState(),
      skipIntro: () => this._finishIntro(true),
      skipWish: () => (this.director?.active ? this.director.skip() : false),
      setQualityMode: (mode) => this._setQualityMode(mode),
      setMotionMode: (mode) => this._setMotionMode(mode),
      getGiftTargets: () => this.getGiftTargets(),
      getStarScreen: () => this.getStarScreen(),
      getPickAt: (x, y) => this._pickAtScreen(x, y),
      gsapDebug: () => ({
        tickerTime: gsap.ticker.time,
        tickerFrame: gsap.ticker.frame,
        globalPaused: gsap.globalTimeline.paused(),
        globalTimeScale: gsap.globalTimeline.timeScale(),
        globalTime: gsap.globalTimeline.time(),
        nowSeconds: performance.now() / 1000,
      }),
      simulateContextLoss: () => {
        if (this.pipeline && !this.state.isFallback) {
          this._handleContextLost();
          return true;
        }
        return false;
      },
    };
  }

  getStarScreen() {
    if (!this.tree || !this.camera) return { x: 0, y: 0, visible: false };
    const world = this.tree.getStarWorld(new THREE.Vector3());
    const screen = world.clone().project(this.camera);
    return {
      x: (screen.x * 0.5 + 0.5) * window.innerWidth,
      y: (-screen.y * 0.5 + 0.5) * window.innerHeight,
      z: screen.z,
      visible: screen.z > -1 && screen.z < 1,
      world: world.toArray(),
    };
  }

  getGiftTargets() {
    if (!this.gifts || !this.rig) return [];
    this.scene.updateMatrixWorld(true);
    const out = [];
    for (const g of this.gifts.gifts) {
      const world = new THREE.Vector3(0, g.height * 0.52, g.depth * 0.6);
      g.group.localToWorld(world);
      const projected = world.clone().project(this.camera);
      const x = (projected.x * 0.5 + 0.5) * window.innerWidth;
      const y = (-projected.y * 0.5 + 0.5) * window.innerHeight;
      const pick = this._pickAtScreen(x, y);
      out.push({
        index: g.index,
        x,
        y,
        frontFacing: pick.type === "gift" && pick.index === g.index,
        open: this.state.giftIndex === g.index && (this.state.giftOpen || this.state.giftOpening),
        selected: this.state.giftIndex === g.index,
        pickType: pick.type,
      });
    }
    return out;
  }

  getState() {
    const s = this.state;
    const rig = this.rig?.getDebugInfo();
    const dir = this.rig?.getDirectionState();
    const introProgress = s.introActive
      ? clamp((performance.now() - s.introStartedAt) / s.introDuration, 0, 1)
      : s.introPlayed ? 1 : 0;
    return {
      ready: s.ready,
      isFallback: s.isFallback,
      cardOpen: s.cardOpen,
      closing: s.closing,
      cardHidden: s.cardHidden,
      sceneReady: s.sceneReady,
      name: s.name,
      angle: rig?.yaw ?? 0,
      targetAngle: rig?.targetYaw ?? 0,
      tilt: rig?.elevation ?? 0,
      targetTilt: rig?.targetElevation ?? 0,
      direction: dir?.zh ?? s.direction,
      directionEnglish: dir?.en ?? s.directionEnglish,
      directionIndex: dir?.index ?? s.directionIndex,
      autoRotating: s.autoRotating,
      spinVelocity: this.rig?.yawVelocity ?? 0,
      lowQuality: s.tier === "low",
      tier: s.tier,
      qualityMode: this.prefQuality,
      quality: {
        tier: s.tier,
        mode: this.prefQuality,
        auto: this.prefQuality === "auto",
        dpr: s.dpr,
        lastChange: s.lastTierChange,
        warmupUntil: this._qualityWarmupUntil,
      },
      motionMode: this.prefMotion,
      reducedMotion: this.reduced,
      introActive: s.introActive,
      magicActive: s.magicActive,
      musicOn: !!s.musicOn,
      music: this.music.getDebugInfo(),
      webgl: {
        ...s.webgl,
        ok: !s.isFallback && !!this.pipeline,
        backend: s.isFallback ? "fallback-canvas2d" : "three-webgl2",
        renderer: this.gpuInfo?.renderer || s.webgl.renderer || "none",
        vendor: this.gpuInfo?.vendor || null,
        layerMode: "single-webgl-scene",
        canvas: { width: this.pipeline?.renderer.domElement.width || 0, height: this.pipeline?.renderer.domElement.height || 0 },
        dpr: s.dpr,
        hardware: this.gpuInfo,
      },
      renderer: this.pipeline?.getDebugInfo() || { tier: s.tier, passes: {}, hdr: false, drawCalls: 0, triangles: 0, points: 0 },
      camera: rig || null,
      world: this.world?.getDebugInfo() || null,
      tree: this.tree?.getDebugInfo() || null,
      gifts: this.gifts?.getDebugInfo() || null,
      starWish: this.starWish?.getDebugInfo() || null,
      fireworks: this.fireworks?.getDebugInfo() || null,
      giftDust: this.giftDust?.getDebugInfo() || null,
      magic: this.director?.getDebugInfo() || { active: false, phase: -1, phaseKey: "idle", time: 0, progress: 0 },
      intro: {
        active: s.introActive,
        played: s.introPlayed,
        skipped: s.introSkipped,
        durationMs: s.introDuration,
        progress: introProgress,
      },
      giftNoteOpen: s.giftOpen,
      giftOpening: s.giftOpening,
      giftIndexOpen: s.giftIndex,
      fireworkWishVisible: s.fireworkWishVisible,
      settingsOpen: s.settingsOpen,
      starScreen: this.getStarScreen(),
      snowCount: this.snowfall ? QUALITY[s.tier].particles.snow : this._fallbackSnow ? this._fallbackSnow.flakes.length : 0,
      fps: s.fps,
      totalFrames: s.totalFrames,
      viewport: { ...s.viewport },
      isMobile: this.isMobile,
      fallbackSnow: s.isFallback,
      webglFallbackVisible: !this.dom.webglFallback.hidden,
      qualityWarmup: this._qualityWarmupUntil,
    };
  }

  dispose() {
    window.cancelAnimationFrame(this.raf);
    this._killIntro();
    this.introTimeline = null;
    this.director?.abort?.();
    for (const [type, target, handler, options] of this._listeners) {
      if (type === "media-change") {
        if (target.removeEventListener) target.removeEventListener("change", handler);
        else target.removeListener?.(handler);
      } else target.removeEventListener(type, handler, options);
    }
    this._removeMusicUnlockListeners();
    this.music.dispose();
    this._fallbackSnow?.dispose();
    this.pipeline?.dispose();
    this.scene?.clear();
  }
}
