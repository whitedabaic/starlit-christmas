import * as THREE from "three";
import { clamp, damp, mod, TAU } from "../core/utils.js";

/**
 * A deliberately small orbit rig rather than OrbitControls: it must also be
 * the cinematic camera, frame a poster composition per aspect ratio, preserve
 * the user's view across a star-wish sequence, and expose deterministic state.
 */
export class OrbitCamera {
  constructor(camera) {
    this.camera = camera;
    this.width = 1440;
    this.height = 900;
    this.isMobile = false;
    this.portrait = false;
    this.baseYaw = 0;
    this.yaw = 0;
    this.targetYaw = 0;
    this.baseElevation = 0.06;
    this.elevation = 0.06;
    this.targetElevation = 0.06;
    this.baseDistance = 20;
    this.distance = 20;
    this.target = new THREE.Vector3(0, 4.45, 0);
    this.viewShift = { x: 0, y: 0 };
    this.yawVelocity = 0;
    this.pushTarget = 1;
    this.push = 1;
    // Leave room below the near-level starting angle so ArrowDown / a
    // downward drag also produces a visible tilt instead of stopping after 2°.
    this.minElevation = -0.16;
    this.maxElevation = 1.08;
    this.autoRotate = false;
    this.autoSpeed = 0.035;
    this.locked = false;
    camera.near = 0.1;
    camera.far = 260;
    camera.fov = 34;
    camera.updateProjectionMatrix();
  }

  setViewport(width, height, isMobile = false) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.isMobile = isMobile || width < 640;
    const aspect = width / height;
    this.portrait = aspect < 0.82;
    this.fov = this.portrait ? 42 : this.isMobile ? 38 : 34;
    if (!this.viewportReady) {
      this.baseElevation = this.portrait ? 0.075 : 0.06;
      this.elevation = this.targetElevation = this.baseElevation;
      this.viewportReady = true;
    }
    // Width targets include the near gift clusters on spacious screens. The
    // portrait view only tries to keep the tree whole; the field of view leaves
    // room for foreground snow and the edge-anchored controls.
    const widthNeed = this.portrait ? 8.4 : this.isMobile ? 11.8 : 12.4;
    const heightNeed = this.portrait ? 12.8 : this.isMobile ? 13.2 : 13.0;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(this.fov) / 2);
    const byHeight = heightNeed / (2 * tanHalf);
    const byWidth = widthNeed / (2 * tanHalf * aspect);
    this.baseDistance = Math.max(byHeight, byWidth) * 1.025;
    // A poster wants air on the copy side on desktop; phone composition is
    // centered and slightly raised to leave the bottom for notes and controls.
    this.viewShift.x = this.portrait ? 0 : -Math.round(width * 0.04);
    this.viewShift.y = this.portrait ? Math.round(height * 0.018) : 0;
    this.camera.fov = this.fov;
    this.camera.aspect = aspect;
    this.camera.setViewOffset(width, height, this.viewShift.x, this.viewShift.y, width, height);
    this.camera.updateProjectionMatrix();
    this.distance = this.baseDistance * this.push;
  }

  /** Clamp wheel/drag targets and set the smoothed orbit. */
  orbitBy(yawDelta, elevationDelta = 0, { immediate = false } = {}) {
    if (this.locked) return;
    this.targetYaw += yawDelta;
    this.targetElevation = clamp(this.targetElevation + elevationDelta, this.minElevation, this.maxElevation);
    if (immediate) {
      this.yaw = this.targetYaw;
      this.elevation = this.targetElevation;
    }
  }

  nudgeYaw(direction) {
    this.yawVelocity = 0;
    this.orbitBy(direction * (Math.PI / 2));
  }

  nudgeElevation(delta) {
    this.orbitBy(0, delta);
  }

  setSpinVelocity(value) {
    this.yawVelocity = clamp(value, -1.15, 1.15);
  }

  step(dt) {
    if (!this.locked && Math.abs(this.yawVelocity) > 0.003) {
      this.targetYaw += this.yawVelocity * dt;
      this.yawVelocity *= Math.exp(-dt * 4.1);
    } else if (Math.abs(this.yawVelocity) <= 0.003) {
      this.yawVelocity = 0;
    }
    if (!this.locked && this.autoRotate) this.targetYaw += this.autoSpeed * dt;
    this.yaw = damp(this.yaw, this.targetYaw, 7.5, dt);
    this.elevation = damp(this.elevation, this.targetElevation, 7.5, dt);
    this.push = damp(this.push, this.pushTarget, 2.4, dt);
    if (Math.abs(this.targetYaw - this.yaw) < 0.00002) this.yaw = this.targetYaw;
    if (Math.abs(this.targetElevation - this.elevation) < 0.00002) this.elevation = this.targetElevation;
    if (Math.abs(this.pushTarget - this.push) < 0.00002) this.push = this.pushTarget;
    this.apply();
  }

  apply() {
    const r = this.baseDistance * this.push;
    this.distance = r;
    const cosE = Math.cos(this.elevation);
    this.camera.position.set(
      this.target.x + Math.sin(this.yaw) * cosE * r,
      this.target.y + Math.sin(this.elevation) * r,
      this.target.z + Math.cos(this.yaw) * cosE * r,
    );
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld();
  }

  getDirectionState() {
    const degrees = mod((this.yaw * 180) / Math.PI, 360);
    const names = [
      ["正面", "FRONT VIEW"],
      ["右侧", "RIGHT SIDE"],
      ["背面", "BACK VIEW"],
      ["左侧", "LEFT SIDE"],
    ];
    const index = Math.floor(mod(degrees + 45, 360) / 90) % 4;
    return { index, zh: names[index][0], en: names[index][1], yawDegrees: degrees };
  }

  /** Camera-facing basis for the wish heart. */
  getBillboardBasis() {
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward); // camera looks down -Z
    const towardCamera = forward.clone().multiplyScalar(-1);
    const right = new THREE.Vector3().crossVectors(towardCamera, this.camera.up).normalize();
    const up = new THREE.Vector3().crossVectors(right, towardCamera).normalize();
    return { right, up, towardCamera };
  }

  get rayOrigin() {
    return this.camera.position;
  }

  /** State snapshot usable by tests and read-only inspection. */
  getDebugInfo() {
    return {
      yaw: this.yaw,
      targetYaw: this.targetYaw,
      elevation: this.elevation,
      targetElevation: this.targetElevation,
      distance: this.distance,
      baseDistance: this.baseDistance,
      fov: this.fov,
      push: this.push,
      locked: this.locked,
      autoRotate: this.autoRotate,
      ...this.getDirectionState(),
      cameraPosition: this.camera.position.toArray(),
      target: this.target.toArray(),
      viewShift: { ...this.viewShift },
    };
  }

  dispose() {
    this.camera.clearViewOffset();
  }
}
