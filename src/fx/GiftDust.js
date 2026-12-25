import * as THREE from "three";
import { QUALITY } from "../core/quality.js";
import { mulberry32, TAU } from "../core/utils.js";

/** Small pooled warm sparkle fountain for gift boxes. */
export class GiftDust {
  constructor({ scene, tier = "high" }) {
    this.max = QUALITY.high.particles.dust * 2;
    this.limit = QUALITY[tier].particles.dust * 2;
    this.rng = mulberry32(0xd05761f7);
    this.cursor = 0;
    this.alive = 0;
    this.parts = Array.from({ length: this.max }, () => ({ active: false, age: 0, life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0.04, phase: 0, r: 1, g: 0.7, b: 0.3 }));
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
        uniform float uDpr; varying vec3 vColor; varying float vAlpha;
        void main(){
          if (aAlpha <= 0.001) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vAlpha = 0.0; vColor = vec3(0.0); return; }
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aSize * uDpr * 1900.0 / max(1.0, -mv.z), 2.0, 38.0);
          vColor = aColor; vAlpha = aAlpha;
        }
      `,
      fragmentShader: `
        varying vec3 vColor; varying float vAlpha;
        void main(){
          vec2 p = gl_PointCoord - 0.5; float d = length(p) * 2.0;
          if (d > 1.0) discard;
          float core = smoothstep(0.34, 0.0, d);
          float halo = smoothstep(1.0, 0.12, d); halo *= halo;
          float cross = max(0.0, 1.0 - abs(p.x) * 15.0) * smoothstep(0.5, 0.02, abs(p.y)) + max(0.0, 1.0 - abs(p.y) * 15.0) * smoothstep(0.5, 0.02, abs(p.x));
          gl_FragColor = vec4(vColor * (0.85 + core * 0.7), (core * 0.55 + halo * 0.24 + cross * 0.08) * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      fog: false,
    });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.name = "gift-sparkle-pool";
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    scene.add(this.points);
  }

  setTier(tier) {
    this.limit = QUALITY[tier].particles.dust * 2;
    this.geometry.setDrawRange(0, this.limit);
  }

  setPixelRatio(dpr) {
    this.uniforms.uDpr.value = dpr;
  }

  burst(position, count = 46) {
    const rng = this.rng;
    const amount = Math.max(12, Math.round(count * (this.limit / this.max)));
    for (let n = 0; n < amount; n++) {
      const p = this.parts[this.cursor];
      this.cursor = (this.cursor + 1) % this.max;
      p.active = true;
      p.age = 0;
      p.life = 2.6 + rng() * 2.4;
      p.x = position.x + (rng() - 0.5) * 0.44;
      p.y = position.y + (rng() - 0.5) * 0.1;
      p.z = position.z + (rng() - 0.5) * 0.4;
      const a = rng() * TAU;
      const r = 0.05 + rng() * 0.28;
      p.vx = Math.cos(a) * r;
      p.vy = 0.55 + rng() * 0.6;
      p.vz = Math.sin(a) * r * 0.7 + 0.06;
      p.size = 0.055 + rng() * 0.075;
      p.phase = rng() * TAU;
      const kind = rng();
      p.r = 1.0;
      p.g = kind < 0.3 ? 0.62 : 0.78;
      p.b = kind < 0.3 ? 0.32 : 0.48;
    }
  }

  update(dt) {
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
      p.vy += (0.095 - 0.02 * p.age) * dt;
      const damping = Math.exp(-1.1 * dt);
      p.vx *= damping;
      p.vz *= damping;
      p.vy *= Math.exp(-0.35 * dt);
      p.x += p.vx * dt + Math.sin(p.age * 1.8 + p.phase) * dt * 0.04;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const k = p.age / p.life;
      const fade = Math.sin(Math.min(1, k * 1.05) * Math.PI) * (1 - k * 0.35);
      this.pos[i * 3] = p.x;
      this.pos[i * 3 + 1] = p.y;
      this.pos[i * 3 + 2] = p.z;
      this.colors[i * 3] = p.r * 1.35;
      this.colors[i * 3 + 1] = p.g * 1.35;
      this.colors[i * 3 + 2] = p.b * 1.35;
      this.sizes[i] = p.size;
      this.alphas[i] = fade * (0.82 + 0.18 * Math.sin(p.age * 5.5 + p.phase));
    }
    this.alive = alive;
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.aColor.needsUpdate = true;
    this.geometry.attributes.aSize.needsUpdate = true;
    this.geometry.attributes.aAlpha.needsUpdate = true;
  }

  getDebugInfo() {
    return { alive: this.alive, pool: this.max, limit: this.limit };
  }

  dispose() {
    this.points.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
