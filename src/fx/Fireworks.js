import * as THREE from "three";
import { QUALITY } from "../core/quality.js";
import { clamp, mulberry32, randomUnitVector, TAU } from "../core/utils.js";

const TYPES = ["peony", "chrysanthemum", "ring", "willow", "strobe", "heart"];
const PALETTES = {
  gold: { main: [1.0, 0.64, 0.26], alt: [1.0, 0.88, 0.58], hdr: 2.2 },
  champagne: { main: [1.0, 0.79, 0.5], alt: [1.0, 0.93, 0.8], hdr: 2.0 },
  pink: { main: [1.0, 0.37, 0.5], alt: [1.0, 0.74, 0.82], hdr: 2.15 },
  roseGold: { main: [1.0, 0.53, 0.42], alt: [1.0, 0.84, 0.62], hdr: 2.05 },
  white: { main: [0.86, 0.92, 1.0], alt: [1.0, 0.95, 0.8], hdr: 1.9 },
};

function heartVelocity(t, speed, out) {
  const x = (16 * Math.pow(Math.sin(t), 3)) / 16;
  const y = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16 + 0.375;
  out.set(x * speed, y * speed, 0);
  return out;
}

/**
 * Pooled 3D fireworks. Particles live in world space and are rendered as depth
 * tested Points, so a burst that passes behind the fir is genuinely occluded
 * by its geometry while a foreground burst still lands over the snow.
 */
export class Fireworks {
  constructor({ scene, tier = "high" }) {
    this.scene = scene;
    this.max = QUALITY.high.particles.fireworks;
    this.limit = QUALITY[tier].particles.fireworks;
    this.tier = tier;
    this.clock = 0;
    this.cursor = 0;
    this.pending = [];
    this.alive = 0;
    this.rng = mulberry32(0x1f19e5);
    this.basisRight = new THREE.Vector3(1, 0, 0);
    this.basisUp = new THREE.Vector3(0, 1, 0);
    this.basisToward = new THREE.Vector3(0, 0, 1);
    this.parts = Array.from({ length: this.max }, () => ({
      active: false,
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
      age: 0, life: 1, size: 0.05, gravity: 1.5, drag: 0.3,
      r: 1, g: 1, b: 1, twinkle: 0, phase: 0, alpha: 1, dragMul: 1,
    }));
    this.pos = new Float32Array(this.max * 3);
    this.colors = new Float32Array(this.max * 3);
    this.sizes = new Float32Array(this.max);
    this.alphas = new Float32Array(this.max);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    this.geometry.setAttribute("aColor", new THREE.BufferAttribute(this.colors, 3));
    this.geometry.setAttribute("aSize", new THREE.BufferAttribute(this.sizes, 1));
    this.geometry.setAttribute("aAlpha", new THREE.BufferAttribute(this.alphas, 1));
    this.geometry.setDrawRange(0, this.limit);
    this.uniforms = { uDpr: { value: 1 } };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `
        attribute vec3 aColor; attribute float aSize; attribute float aAlpha;
        uniform float uDpr;
        varying vec3 vColor; varying float vAlpha;
        void main(){
          if (aAlpha <= 0.001) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vAlpha = 0.0; vColor = vec3(0.0); return; }
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSize * uDpr * 1040.0 / max(1.0, -mv.z), 1.4, 38.0);
          vColor = aColor; vAlpha = aAlpha;
        }
      `,
      fragmentShader: `
        varying vec3 vColor; varying float vAlpha;
        void main(){
          vec2 p = gl_PointCoord - 0.5; float d = length(p) * 2.0;
          if (d > 1.0) discard;
          float core = smoothstep(0.36, 0.0, d);
          float halo = smoothstep(1.0, 0.14, d); halo *= halo;
          float cross = max(0.0, 1.0 - abs(p.x) * 12.0) * smoothstep(0.5, 0.02, abs(p.y)) + max(0.0, 1.0 - abs(p.y) * 12.0) * smoothstep(0.5, 0.02, abs(p.x));
          float a = (core * 0.62 + halo * 0.26 + cross * 0.11) * vAlpha;
          gl_FragColor = vec4(vColor * (0.82 + core * 0.62), a);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      fog: false,
    });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.name = "fireworks-world-depth";
    this.points.frustumCulled = false;
    this.points.renderOrder = 7;
    scene.add(this.points);
    this.types = TYPES;
    this.palettes = PALETTES;
  }

  setTier(tier) {
    this.tier = tier;
    this.limit = QUALITY[tier].particles.fireworks;
    this.geometry.setDrawRange(0, this.limit);
    for (let i = 0; i < this.max; i++) {
      if (i >= this.limit) this.alphas[i] = 0;
    }
  }

  setPixelRatio(dpr) {
    this.uniforms.uDpr.value = dpr;
  }

  setView(camera) {
    camera.getWorldDirection(this.basisToward);
    this.basisToward.multiplyScalar(-1).normalize();
    this.basisRight.crossVectors(this.basisToward, camera.up).normalize();
    this.basisUp.crossVectors(this.basisRight, this.basisToward).normalize();
  }

  _take() {
    const span = this.max;
    for (let n = 0; n < span; n++) {
      const i = (this.cursor + n) % span;
      if (!this.parts[i].active) {
        this.cursor = (i + 1) % span;
        return this.parts[i];
      }
    }
    const p = this.parts[this.cursor];
    this.cursor = (this.cursor + 1) % span;
    return p;
  }

  _emit(target, vx, vy, vz, color, { life = 2.2, size = 0.055, gravity = 1.3, drag = 0.36, twinkle = 0 } = {}) {
    const p = this._take();
    p.active = true;
    p.x = target.x; p.y = target.y; p.z = target.z;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.age = 0; p.life = life; p.size = size; p.gravity = gravity; p.drag = drag;
    p.r = color[0]; p.g = color[1]; p.b = color[2];
    p.twinkle = twinkle; p.phase = this.rng() * TAU; p.alpha = 1;
  }

  _burst(center, type, palette, scale = 1) {
    const cfg = PALETTES[palette] || PALETTES.gold;
    const budget = clamp(this.limit / this.max, 0.28, 1) * scale;
    const rng = this.rng;
    const v = new THREE.Vector3();
    const main = cfg.main.map((c) => c * cfg.hdr);
    const alt = cfg.alt.map((c) => c * cfg.hdr);
    const life = type === "willow" ? 3.9 : type === "heart" ? 2.8 : 2.35;
    const gravity = type === "willow" ? 2.55 : type === "heart" ? 1.15 : 1.42;
    const drag = type === "willow" ? 0.22 : 0.37;

    if (type === "heart") {
      const outer = Math.max(34, Math.round(118 * budget));
      for (let i = 0; i < outer; i++) {
        const t = (i / outer) * TAU + (rng() - 0.5) * 0.018;
        heartVelocity(t, 1.52 + rng() * 0.05, v);
        const localX = v.x, localY = v.y;
        const vx = this.basisRight.x * localX + this.basisUp.x * localY;
        const vy = this.basisRight.y * localX + this.basisUp.y * localY + 0.05;
        const vz = this.basisRight.z * localX + this.basisUp.z * localY + (rng() - 0.5) * 0.08;
        const col = i % 5 === 0 ? alt : main;
        this._emit(center, vx, vy, vz, col, { life: life + rng() * 0.35, size: 0.075 + rng() * 0.035, gravity, drag, twinkle: 0.25 });
      }
      const inner = Math.max(14, Math.round(36 * budget));
      for (let i = 0; i < inner; i++) {
        const t = (i / inner) * TAU;
        heartVelocity(t, 0.9 + rng() * 0.1, v);
        const localX = v.x, localY = v.y + 0.05;
        this._emit(
          center,
          this.basisRight.x * localX + this.basisUp.x * localY,
          this.basisRight.y * localX + this.basisUp.y * localY + 0.04,
          this.basisRight.z * localX + this.basisUp.z * localY,
          alt,
          { life: life + 0.15, size: 0.06, gravity, drag: drag + 0.15, twinkle: 0.1 },
        );
      }
      return;
    }

    if (type === "ring") {
      const count = Math.max(56, Math.round(128 * budget));
      sortBasis: {
        randomUnitVector(rng, v);
      }
      const normal = v.clone();
      const tangent = new THREE.Vector3(1, 0, 0).cross(normal);
      if (tangent.lengthSq() < 0.01) tangent.set(0, 1, 0).cross(normal);
      tangent.normalize();
      const bitangent = new THREE.Vector3().crossVectors(normal, tangent).normalize();
      const speed = 3.3 + rng() * 0.4;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU;
        const r = 0.76 + rng() * 0.08;
        const vel = tangent.clone().multiplyScalar(Math.cos(a) * speed * r).addScaledVector(bitangent, Math.sin(a) * speed * r);
        this._emit(center, vel.x, vel.y, vel.z, i % 4 === 0 ? alt : main, { life: life * (0.9 + rng() * 0.2), size: 0.068 + rng() * 0.028, gravity, drag: 0.46, twinkle: 0.3 });
        if (i % 3 === 0) {
          const vx2 = vel.x * 0.48, vy2 = vel.y * 0.48, vz2 = vel.z * 0.48;
          this._emit(center, vx2, vy2, vz2, alt, { life: life * 0.8, size: 0.055, gravity, drag: 0.5, twinkle: 0.4 });
        }
      }
      return;
    }

    const count = Math.max(46, Math.round((type === "willow" ? 105 : type === "chrysanthemum" ? 168 : type === "strobe" ? 118 : 138) * budget));
    for (let i = 0; i < count; i++) {
      randomUnitVector(rng, v);
      const shell = Math.pow(rng(), 0.32);
      const speed = (type === "willow" ? 2.6 : type === "strobe" ? 3.6 : 3.2) + shell * (type === "willow" ? 1.15 : 1.8);
      const primary = i % 5 === 0 ? alt : main;
      const color = type === "strobe" ? (i % 2 === 0 ? PALETTES.white.main.map((c) => c * 2.1) : main) : primary;
      this._emit(center, v.x * speed, v.y * speed + (type === "willow" ? 0.25 : 0), v.z * speed, color, {
        life: (type === "willow" ? 2.8 : 1.7) + rng() * (type === "willow" ? 1.1 : 0.8),
        size: 0.048 + rng() * 0.045,
        gravity: type === "willow" ? 2.8 : gravity,
        drag: type === "willow" ? 0.2 : drag,
        twinkle: type === "strobe" ? 18 + rng() * 15 : type === "chrysanthemum" ? 0.55 : 0.14,
      });
    }
    if (type === "chrysanthemum") {
      const secondary = Math.max(20, Math.round(52 * budget));
      for (let i = 0; i < secondary; i++) {
        randomUnitVector(rng, v);
        const speed = 1.4 + rng() * 1.6;
        this._emit(center, v.x * speed, v.y * speed, v.z * speed, alt, { life: 2.2 + rng() * 0.9, size: 0.044, gravity: 1.1, drag: 0.5, twinkle: 0.6 });
      }
    }
  }

  scheduleBurst({ position, type = "peony", palette = "gold", scale = 1, delay = 0 }) {
    this.pending.push({ at: this.clock + Math.max(0, delay), position: position.clone(), type, palette, scale });
  }

  /** Six varied shells around the current view, including some behind the tree. */
  finale(camera, { delay = 0, compact = false } = {}) {
    if (camera) this.setView(camera);
    const f = this.basisToward.clone().multiplyScalar(-1); // toward camera
    const horizontal = new THREE.Vector3(f.x, 0, f.z);
    if (horizontal.lengthSq() < 0.001) horizontal.set(0, 0, 1);
    horizontal.normalize();
    const right = new THREE.Vector3().crossVectors(horizontal, new THREE.Vector3(0, 1, 0)).normalize();
    // basisToward points camera -> tree, so horizontal points toward the tree.
    const center = new THREE.Vector3(0, 0, 0);
    const shots = [
      { lateral: -6.6, depth: -1.4, y: 8.7, type: "peony", palette: "gold", scale: 0.95, d: 0.0 },
      { lateral: 6.4, depth: -0.6, y: 9.1, type: "champagne", palette: "pink", scale: 0.92, d: 0.35 },
      { lateral: 3.7, depth: 3.2, y: 7.2, type: "ring", palette: "roseGold", scale: 0.9, d: 0.72 },
      { lateral: -4.6, depth: 2.6, y: 8.05, type: "chrysanthemum", palette: "gold", scale: 1.0, d: 1.08 },
      { lateral: 0.4, depth: 4.8, y: 7.55, type: "heart", palette: "pink", scale: 0.98, d: 1.48 },
      { lateral: -7.6, depth: 1.4, y: 8.0, type: "willow", palette: "gold", scale: 0.95, d: 1.8 },
      { lateral: 7.6, depth: 0.2, y: 8.9, type: "strobe", palette: "white", scale: 0.85, d: 2.12 },
      { lateral: 2.6, depth: -1.2, y: 9.3, type: "peony", palette: "gold", scale: 0.8, d: 2.35 },
    ];
    for (const s of shots) {
      const p = center.clone().addScaledVector(horizontal, -s.depth).addScaledVector(right, s.lateral + 1.1);
      p.y = s.y;
      this.scheduleBurst({ position: p, type: s.type, palette: s.palette, scale: s.scale * (compact ? 0.86 : 1), delay: delay + s.d });
    }
  }

  launchClick(origin, direction) {
    const target = origin.clone().addScaledVector(direction, 25);
    target.y = clamp(target.y, 6.2, 17.5);
    const palettes = ["gold", "pink", "roseGold", "champagne"];
    const types = ["peony", "chrysanthemum", "ring", "willow", "heart", "strobe"];
    this.scheduleBurst({
      position: target,
      type: types[Math.floor(this.rng() * types.length)],
      palette: palettes[Math.floor(this.rng() * palettes.length)],
      scale: 0.95,
      delay: 0,
    });
  }

  clear() {
    this.pending.length = 0;
    for (let i = 0; i < this.max; i++) {
      this.parts[i].active = false;
      this.alphas[i] = 0;
    }
    this.alive = 0;
    this.geometry.attributes.aAlpha.needsUpdate = true;
  }

  update(dt, time) {
    this.clock += dt;
    // Fire scheduled shells when their turn comes.
    if (this.pending.length) {
      const due = [];
      this.pending = this.pending.filter((item) => {
        if (item.at <= this.clock) {
          due.push(item);
          return false;
        }
        return true;
      });
      for (const item of due) this._burst(item.position, item.type, item.palette, item.scale);
    }
    let alive = 0;
    for (let i = 0; i < this.max; i++) {
      const p = this.parts[i];
      if (!p.active) {
        this.alphas[i] = 0;
        continue;
      }
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.alphas[i] = 0;
        continue;
      }
      alive++;
      p.vy -= p.gravity * dt;
      const damping = Math.exp(-p.drag * dt);
      p.vx *= damping; p.vy *= damping; p.vz *= damping;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < -0.2) {
        p.active = false;
        this.alphas[i] = 0;
        continue;
      }
      const k = p.age / p.life;
      let fade = Math.pow(1 - k, 1.35);
      let tw = 1;
      if (p.twinkle > 8) tw = 0.28 + 0.72 * Math.pow(0.5 + 0.5 * Math.sin(p.age * p.twinkle + p.phase), 2);
      else if (p.twinkle > 0) tw = 1 - p.twinkle * 0.45 * Math.pow(0.5 + 0.5 * Math.sin(p.age * 21 + p.phase), 3);
      const intensity = 1 + 0.25 * (1 - k);
      this.pos[i * 3] = p.x;
      this.pos[i * 3 + 1] = p.y;
      this.pos[i * 3 + 2] = p.z;
      this.colors[i * 3] = p.r * intensity;
      this.colors[i * 3 + 1] = p.g * intensity;
      this.colors[i * 3 + 2] = p.b * intensity;
      this.sizes[i] = p.size * (0.72 + (1 - k) * 0.38);
      this.alphas[i] = fade * tw;
    }
    this.alive = alive;
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.aColor.needsUpdate = true;
    this.geometry.attributes.aSize.needsUpdate = true;
    this.geometry.attributes.aAlpha.needsUpdate = true;
    this.geometry.setDrawRange(0, this.limit);
  }

  getDebugInfo() {
    return {
      particleBudget: this.limit,
      alive: this.alive,
      scheduled: this.pending.length,
      types: TYPES,
      depthTested: true,
      palettes: Object.keys(PALETTES),
      worldSpace: true,
      heartShape: true,
      pointCloud: this.max,
    };
  }

  dispose() {
    this.points.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
