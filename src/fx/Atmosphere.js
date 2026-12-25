import * as THREE from "three";
import { QUALITY } from "../core/quality.js";
import { mulberry32, TAU } from "../core/utils.js";
import { TREE_BASE } from "../world/World.js";

/** GPU snowfall: every flake is a world-space point, never a 2D screen loop. */
export class Snowfall {
  constructor({ scene, tier = "high" }) {
    const count = QUALITY.high.particles.snow;
    this.count = count;
    const rng = mulberry32(0x5a0f1a4e);
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < count * 4; i++) seeds[i] = rng();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    this.uniforms = {
      uTime: { value: 0 },
      uDpr: { value: 1 },
      uWind: { value: 1 },
      uOpacity: { value: 0.74 },
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `
        attribute vec4 aSeed;
        uniform float uTime; uniform float uDpr; uniform float uWind; uniform float uOpacity;
        varying float vAlpha;
        void main(){
          float speed = 0.36 + aSeed.w * 0.56;
          float y = mod(aSeed.z * 15.5 - uTime * speed, 15.5) + 0.05;
          float radius = mix(2.0, 20.0, pow(aSeed.x, 0.72));
          float angle = aSeed.y * 6.2831853 + sin(uTime * 0.07 + aSeed.w * 21.0) * 0.16 + uTime * 0.018 * uWind;
          float drift = sin(uTime * (0.35 + aSeed.w * 0.4) + aSeed.x * 20.0) * 0.44;
          vec3 p = vec3(cos(angle) * radius + drift, y, sin(angle) * radius + cos(uTime * 0.27 + aSeed.y * 18.0) * 0.32);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float depth = max(0.5, -mv.z);
          vAlpha = smoothstep(0.45, 1.7, depth) * (1.0 - smoothstep(26.0, 43.0, depth));
          float baseSize = mix(0.018, 0.075, pow(aSeed.w, 2.3));
          gl_PointSize = clamp(baseSize * uDpr * 620.0 / depth, 1.0, 18.0);
        }
      `,
      fragmentShader: `
        uniform float uOpacity; varying float vAlpha;
        void main(){
          vec2 p = gl_PointCoord - 0.5; float d = length(p) * 2.0;
          if (d > 1.0) discard;
          float core = smoothstep(1.0, 0.24, d);
          float a = core * (0.58 + 0.42 * smoothstep(0.82, 0.0, d)) * vAlpha * uOpacity;
          gl_FragColor = vec4(vec3(0.82, 0.89, 1.0), a);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
      fog: false,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.name = "gpu-snowfall";
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    scene.add(this.points);
    this.setTier(tier);
  }

  setTier(tier) {
    this.points.geometry.setDrawRange(0, QUALITY[tier].particles.snow);
  }

  setPixelRatio(dpr) {
    this.uniforms.uDpr.value = dpr;
  }

  update(time) {
    this.uniforms.uTime.value = time;
  }

  dispose() {
    this.points.removeFromParent();
    this.points.geometry.dispose();
    this.material.dispose();
  }
}

/** Slow golden motes orbiting and rising around the tree. */
export class Stardust {
  constructor({ scene, tier = "high" }) {
    const count = QUALITY.high.particles.dust;
    this.count = count;
    const rng = mulberry32(0x57a2d057);
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < count * 4; i++) seeds[i] = rng();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    this.uniforms = {
      uTime: { value: 0 },
      uDpr: { value: 1 },
      uPower: { value: 1 },
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `
        attribute vec4 aSeed;
        uniform float uTime; uniform float uDpr; uniform float uPower;
        varying float vAlpha; varying vec3 vTint;
        void main(){
          float y = fract(aSeed.z + uTime * (0.014 + 0.022 * aSeed.w));
          float h = ${TREE_BASE.toFixed(3)} + 0.8 + y * 9.4;
          float radial = (2.3 + aSeed.x * 2.7) * mix(0.64, 1.18, y) + sin(uTime * 0.26 + aSeed.y * 18.0) * 0.28;
          float theta = aSeed.y * 6.2831853 + uTime * (0.09 + aSeed.w * 0.12) + y * 4.2;
          vec3 p = vec3(cos(theta) * radial, h, sin(theta) * radial);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float depth = max(0.5, -mv.z);
          float twinkle = 0.55 + 0.45 * sin(uTime * (0.8 + aSeed.w * 1.7) + aSeed.x * 40.0);
          vAlpha = sin(y * 3.14159265) * (0.32 + 0.3 * twinkle) * uPower * (1.0 - smoothstep(28.0, 42.0, depth));
          vTint = mix(vec3(1.0, 0.58, 0.23), vec3(1.0, 0.83, 0.55), aSeed.x);
          gl_PointSize = clamp((0.05 + 0.055 * twinkle) * uDpr * 560.0 / depth, 1.0, 14.0);
        }
      `,
      fragmentShader: `
        varying float vAlpha; varying vec3 vTint;
        void main(){
          vec2 p = gl_PointCoord - 0.5; float d = length(p) * 2.0;
          if (d > 1.0) discard;
          float core = smoothstep(0.34, 0.0, d);
          float halo = smoothstep(1.0, 0.15, d); halo *= halo;
          float cross = max(0.0, 1.0 - abs(p.x) * 14.0) * smoothstep(0.5, 0.02, abs(p.y)) + max(0.0, 1.0 - abs(p.y) * 14.0) * smoothstep(0.5, 0.02, abs(p.x));
          gl_FragColor = vec4(vTint * (0.72 + core * 0.7), (core * 0.38 + halo * 0.22 + cross * 0.08) * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      fog: false,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.name = "gpu-spiral-stardust";
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    scene.add(this.points);
    this.setTier(tier);
  }

  setTier(tier) {
    this.points.geometry.setDrawRange(0, QUALITY[tier].particles.dust);
  }

  setPixelRatio(dpr) {
    this.uniforms.uDpr.value = dpr;
  }

  setPower(value) {
    this.uniforms.uPower.value = value;
  }

  update(time) {
    this.uniforms.uTime.value = time;
  }

  dispose() {
    this.points.removeFromParent();
    this.points.geometry.dispose();
    this.material.dispose();
  }
}
