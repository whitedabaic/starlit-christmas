import gsap from "gsap";
import { clamp, smoothstep } from "../core/utils.js";

export const WISH_DURATION = 14.5;
const BASE_EXPOSURE = 1.02;

/**
 * Five-act star wish. One paused-free GSAP master timeline owns every clock in
 * the show; the particle cloud reads its time in the vertex shader. Skipping
 * seeks to the end through a short settle tween rather than cutting to a new
 * model, and every way out funnels through _finish().
 */
export class StarWishDirector {
  constructor({ camera, rig, tree, starWish, world, pipeline, fireworks, callbacks = {} }) {
    this.camera = camera;
    this.rig = rig;
    this.tree = tree;
    this.starWish = starWish;
    this.world = world;
    this.pipeline = pipeline;
    this.fireworks = fireworks;
    this.callbacks = callbacks;
    this.active = false;
    this.reduced = false;
    this.skipping = false;
    this.timeline = null;
    this.settleTween = null;
    this.saved = { pushTarget: 1 };
    this.compact = false;
    this.state = { time: 0, dim: 0, textOpacity: 0, opacity: 1 };
    this.finished = 0;
    this.lastSkipped = false;
    this.visitedPhases = new Set();
    this._lastPhaseTime = 0;
  }

  _phaseForTime(t) {
    if (t < 2.4) return { index: 0, key: "awaken", label: "灯亮" };
    if (t < 5.2) return { index: 1, key: "dissolve", label: "化星" };
    if (t < 8.45) return { index: 2, key: "heart", label: "心愿" };
    if (t < 11.2) return { index: 3, key: "bloom", label: "焰火" };
    return { index: 4, key: "return", label: "归来" };
  }

  _notePhaseRange(from, to) {
    const a = Math.min(from, to);
    const b = Math.max(from, to);
    const probes = [a, Math.max(a, 2.4), Math.max(a, 5.2), Math.max(a, 8.45), Math.max(a, 11.2), b];
    for (const p of probes) {
      if (p >= 0 && p <= WISH_DURATION) this.visitedPhases.add(this._phaseForTime(p).index);
    }
  }

  _apply() {
    const s = this.state;
    this._notePhaseRange(this._lastPhaseTime, s.time);
    this._lastPhaseTime = s.time;
    this.tree.setMagicTime(s.time);
    this.starWish.setTime(s.time);
    this.starWish.setTextOpacity(s.textOpacity);
    this.starWish.setOpacity(s.opacity);
    this.world.setDim(s.dim * 0.85);
    this.pipeline.setExposure(BASE_EXPOSURE - s.dim * 0.16);
    this.pipeline.setCinematic(true);
  }

  /** Public apply hook for the single render loop (GSAP also calls the same). */
  apply() {
    if (!this.active) return;
    if (this.reduced) this._applyReduced();
    else this._apply();
  }

  /** Immediate, cleanup-first exit for opening a card or losing the WebGL context. */
  abort() {
    if (!this.active) return false;
    return this._finish({ skipped: true });
  }

  start({ compact = false } = {}) {
    if (this.active) return false;
    this._kill();
    this.active = true;
    this.reduced = false;
    this.skipping = false;
    this.compact = !!compact;
    this.visitedPhases.clear();
    this._lastPhaseTime = 0;
    this.saved.pushTarget = this.rig.pushTarget;
    this.saved.push = this.rig.push;
    this.rig.targetYaw = this.rig.yaw;
    this.rig.targetElevation = this.rig.elevation;
    this.rig.locked = true;
    this.rig.autoRotate = false;
    this.rig.yawVelocity = 0;
    this.starWish.prepare(this.camera, compact || this.starWish.name.length > 7);
    this.starWish.setOpacity(1);
    this.starWish.setTextOpacity(0);
    this.starWish.setTime(0);
    this.fireworks.clear();
    Object.assign(this.state, { time: 0, dim: 0, textOpacity: 0, opacity: 1 });
    this.pipeline.setCinematic(true);
    this._apply();

    const tl = gsap.timeline({
      onUpdate: () => this._apply(),
      onComplete: () => {
        // Never kill a timeline from inside its own completion callback; let
        // GSAP retire it naturally and only clear our reference.
        if (this.timeline === tl) this.timeline = null;
        this._finish({ skipped: false });
      },
    });
    this.timeline = tl;
    tl.to(this.state, { time: WISH_DURATION, duration: WISH_DURATION, ease: "none" }, 0);
    tl.to(this.state, { dim: 1, duration: 1.8, ease: "sine.inOut" }, 0.15);
    tl.to(this.state, { dim: 0, duration: 2.9, ease: "sine.inOut" }, 11.6);
    tl.to(this.state, { textOpacity: 1, duration: 1.0, ease: "power2.out" }, 6.55);
    tl.to(this.state, { textOpacity: 0, duration: 0.55, ease: "power2.in" }, 11.05);
    tl.to(this.rig, { pushTarget: this.saved.pushTarget * 0.86, duration: 2.9, ease: "sine.inOut" }, 0.05);
    tl.to(this.rig, { pushTarget: this.saved.pushTarget, duration: 3.0, ease: "sine.inOut" }, 11.35);
    tl.call(
      () => {
        this.fireworks.finale(this.camera, { delay: 0.12, compact: this.compact });
      },
      null,
      8.55,
    );
    tl.call(() => this.callbacks.onPhase?.(3), null, 8.45);
    tl.call(() => this.callbacks.onPhase?.(4), null, 11.2);
    this.callbacks.onPhase?.(0);
    this.callbacks.onStart?.({ reduced: false });
    return true;
  }

  /** Static-ish presentation for prefers-reduced-motion / manual reduce mode. */
  startReduced({ compact = false } = {}) {
    if (this.active) return false;
    this._kill();
    this.active = true;
    this.reduced = true;
    this.skipping = false;
    this.compact = !!compact;
    this.visitedPhases.clear();
    this._lastPhaseTime = 8.72;
    this.saved.pushTarget = this.rig.pushTarget;
    this.saved.push = this.rig.push;
    this.rig.targetYaw = this.rig.yaw;
    this.rig.targetElevation = this.rig.elevation;
    this.rig.locked = true;
    this.rig.autoRotate = false;
    this.rig.yawVelocity = 0;
    this.starWish.prepare(this.camera, compact || this.starWish.name.length > 7);
    this.starWish.setOpacity(0);
    this.starWish.setTextOpacity(0);
    this.tree.setMagicTime(8.72);
    this.starWish.setTime(8.72);
    this.pipeline.setCinematic(true);
    Object.assign(this.state, { time: 8.72, dim: 0.48, textOpacity: 0, opacity: 0 });
    this.fireworks.clear();
    this.world.setDim(0.48 * 0.85);
    this.pipeline.setExposure(BASE_EXPOSURE - 0.48 * 0.16);
    const tl = gsap.timeline({
      onUpdate: () => this._applyReduced(),
      onComplete: () => {
        if (this.timeline === tl) this.timeline = null;
        this._finish({ skipped: false, reduced: true });
      },
    });
    this.timeline = tl;
    tl.to(this.state, { opacity: 1, duration: 0.5, ease: "sine.out" }, 0.05);
    tl.to(this.state, { textOpacity: 1, duration: 0.55, ease: "sine.out" }, 0.18);
    tl.to(this.state, { textOpacity: 0, opacity: 0, duration: 0.55, ease: "sine.in" }, 4.45);
    this.callbacks.onPhase?.(2);
    this.callbacks.onStart?.({ reduced: true });
    return true;
  }

  _applyReduced() {
    const s = this.state;
    this.starWish.setOpacity(s.opacity);
    this.starWish.setTextOpacity(s.textOpacity);
    // Keep the heart and tree at their static story positions; only opacity changes.
    this.tree.setMagicTime(8.72);
    this.starWish.setTime(8.72);
    this.world.setDim(s.dim * 0.85);
    this.pipeline.setExposure(BASE_EXPOSURE - s.dim * 0.16);
    this.pipeline.setCinematic(true);
  }

  _kill() {
    if (this.timeline) {
      this.timeline.kill();
      this.timeline = null;
    }
    if (this.settleTween) {
      this.settleTween.kill();
      this.settleTween = null;
    }
  }

  skip() {
    if (!this.active || this.skipping) return false;
    this.skipping = true;
    this._kill();
    this.fireworks.clear();
    if (this.reduced) {
      this._finish({ skipped: true, reduced: true });
      return true;
    }
    this.starWish.setTextOpacity(0);
    this.timeline = null;
    const tl = gsap.timeline({
      onUpdate: () => this._apply(),
      onComplete: () => {
        if (this.settleTween === tl) this.settleTween = null;
        this._finish({ skipped: true });
      },
    });
    this.settleTween = tl;
    tl.to(this.state, { time: WISH_DURATION, dim: 0, textOpacity: 0, duration: 0.38, ease: "power2.in" }, 0);
    tl.to(this.rig, { pushTarget: this.saved.pushTarget, duration: 0.38, ease: "power2.in" }, 0);
    this.settleTween = tl;
    return true;
  }

  _finish({ skipped = false, reduced = false } = {}) {
    this._kill();
    const wasActive = this.active;
    this.active = false;
    this.reduced = false;
    this.skipping = false;
    this.lastSkipped = !!skipped;
    this.rig.locked = false;
    this.rig.pushTarget = this.saved.pushTarget ?? 1;
    this.rig.push = this.saved.push ?? 1;
    this.rig.yawVelocity = 0;
    this.rig.autoRotate = false;
    this.state.time = 0;
    this.state.dim = 0;
    this.state.textOpacity = 0;
    this.state.opacity = 0;
    if (!skipped) this._notePhaseRange(this._lastPhaseTime, WISH_DURATION);
    this.tree.setMagicTime(0);
    this.starWish.setTime(0);
    this.starWish.setTextOpacity(0);
    this.starWish.setOpacity(0);
    this.world.setDim(0);
    this.pipeline.setExposure(BASE_EXPOSURE);
    this.pipeline.setCinematic(false);
    this.fireworks.clear();
    if (wasActive) {
      this.finished++;
      this.callbacks.onFinish?.({ skipped, reduced });
    }
    return wasActive;
  }

  getPhase() {
    if (!this.active) return { index: -1, key: "idle", label: "静候星愿" };
    if (this.reduced) return { index: 2, key: "heart", label: "心愿" };
    return this._phaseForTime(this.state.time);
  }

  getDebugInfo() {
    const phase = this.getPhase();
    return {
      active: this.active,
      reduced: this.reduced,
      skipping: this.skipping,
      phase: phase.index,
      phaseKey: phase.key,
      phaseLabel: phase.label,
      time: this.state.time,
      duration: WISH_DURATION,
      progress: this.active ? clamp(this.state.time / WISH_DURATION, 0, 1) : 0,
      textOpacity: this.state.textOpacity,
      dim: this.state.dim,
      cameraPush: this.rig.pushTarget,
      savedCameraPush: this.saved.pushTarget,
      finished: this.finished,
      lastSkipped: this.lastSkipped,
      phasesVisited: Array.from(this.visitedPhases).sort((a, b) => a - b),
    };
  }
}
