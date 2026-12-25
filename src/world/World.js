import * as THREE from "three";
import { clamp, fbm2, hash2, lerp, mulberry32, smoothstep, TAU } from "../core/utils.js";
import { makeGlowTexture } from "../render/textures.js";

export const SNOW_LIMIT = 78;

/**
 * Soft, non-periodic snow height field. The gentle central pillow hides the
 * tree root; further dunes are built from domain-warped fbm, never a wave.
 */
export function snowHeight(x, z) {
  const r = Math.hypot(x, z);
  const wx = x + (fbm2(x * 0.11 + 5.2, z * 0.11 - 2.4, 2, 19) - 0.5) * 5.5;
  const wz = z + (fbm2(x * 0.11 - 7.8, z * 0.11 + 4.1, 2, 27) - 0.5) * 5.5;
  let h = 0.04 + 0.13 * (fbm2(wx * 0.2, wz * 0.2, 3, 5) - 0.5) * 2;
  h += 0.07 * (fbm2(x * 0.62 + 4.0, z * 0.62 - 9.0, 2, 8) - 0.5) * 2;
  h += 0.26 * Math.exp(-(r * r) / 3.4);
  h += 0.09 * Math.exp(-((r - 4.7) ** 2) / 4.2) * (0.5 + 0.5 * Math.sin(Math.atan2(z, x) * 3 + 0.7));
  h += smoothstep(12, 66, r) * (1.3 + 3.6 * fbm2(x * 0.045 + 9.1, z * 0.045 - 3.3, 3, 17));
  return h;
}

export const TREE_BASE = snowHeight(0, 0);

function makeMountainRing({ radius, width, minH, maxH, seed, rows = 9, segments = 144 }) {
  const positions = [];
  const colors = [];
  const indices = [];
  const profile = [0.08, 0.33, 0.66, 0.93, 1.0, 0.82, 0.56, 0.29, 0.05];
  const low = new THREE.Color(0x123249);
  const high = new THREE.Color(0x94adc3);
  const blue = new THREE.Color(0x3b5d79);
  for (let i = 0; i <= segments; i++) {
    const theta = (i / segments) * TAU;
    const cx = Math.cos(theta);
    const sz = Math.sin(theta);
    const ridge = fbm2(cx * 2.2 + seed * 0.23 + 20, sz * 2.2 - seed * 0.17, 4, seed);
    const peak = lerp(minH, maxH, smoothstep(0.2, 0.82, ridge) * 0.82 + 0.18 * hash2(i, 7, seed));
    for (let j = 0; j < rows; j++) {
      const t = j / (rows - 1);
      const rr = radius + (t - 0.5) * width + (hash2(i, j, seed + 91) - 0.5) * width * 0.07;
      const ridgeNoise = (hash2(i, j, seed + 23) - 0.5) * maxH * 0.12;
      const y = -5.5 + peak * profile[j] + ridgeNoise * profile[j];
      positions.push(cx * rr, y, sz * rr);
      const snow = smoothstep(0.38, 0.8, profile[j] + (hash2(i, j, seed + 51) - 0.5) * 0.18);
      const c = low.clone().lerp(blue, smoothstep(0.05, 0.5, profile[j])).lerp(high, snow * 0.92).multiplyScalar(0.95);
      colors.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < rows - 1; j++) {
      const a = i * rows + j;
      const b = (i + 1) * rows + j;
      const c = a + 1;
      const d = b + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 0,
    side: THREE.DoubleSide,
    flatShading: false,
    envMapIntensity: 0.25,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "mountain-ring";
  mesh.frustumCulled = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = -2;
  return mesh;
}

function pineGeometry(seed, detailed = false) {
  const rng = mulberry32(seed);
  const positions = [];
  const colors = [];
  const dark = new THREE.Color(0x1a463c);
  const mid = new THREE.Color(0x2e644f);
  const snow = new THREE.Color(0xe1edf1);
  const push = (x, y, z, c) => {
    positions.push(x, y, z);
    colors.push(c.r, c.g, c.b);
  };
  // Slender trunk.
  const trunkSeg = detailed ? 10 : 7;
  for (let s = 0; s < trunkSeg; s++) {
    const y0 = (s / trunkSeg) * 0.64;
    const y1 = ((s + 1) / trunkSeg) * 0.64;
    const r0 = 0.036 * (1 - s / trunkSeg * 0.7);
    const r1 = 0.036 * (1 - (s + 1) / trunkSeg * 0.7);
    for (let side = 0; side < 3; side++) {
      const a = (side / 3) * TAU;
      const b = ((side + 1) / 3) * TAU;
      push(Math.cos(a) * r0, y0, Math.sin(a) * r0, new THREE.Color(0x231b16));
      push(Math.cos(a) * r1, y1, Math.sin(a) * r1, new THREE.Color(0x382a1e));
      push(Math.cos(b) * r0, y0, Math.sin(b) * r0, new THREE.Color(0x231b16));
      push(Math.cos(a) * r1, y1, Math.sin(a) * r1, new THREE.Color(0x382a1e));
      push(Math.cos(b) * r1, y1, Math.sin(b) * r1, new THREE.Color(0x382a1e));
      push(Math.cos(b) * r0, y0, Math.sin(b) * r0, new THREE.Color(0x231b16));
    }
  }
  // Branch whorls: real drooping blades around each tier, not a single cone.
  const tiers = detailed ? 10 : 8;
  for (let k = 0; k < tiers; k++) {
    const t = k / (tiers - 1);
    const centerY = 0.11 + t * 0.76;
    const outer = (0.285 - t * 0.225) * (0.86 + rng() * 0.22);
    const count = detailed ? 12 : 9;
    const offset = rng() * TAU;
    const droop = 0.06 + (1 - t) * 0.07;
    for (let b = 0; b < count; b++) {
      const a = offset + (b / count) * TAU + (rng() - 0.5) * 0.32;
      const len = outer * (0.82 + rng() * 0.28);
      const spread = 0.06 + (1 - t) * 0.026;
      const tipY = centerY - droop * (0.7 + rng() * 0.5);
      const dx = Math.cos(a), dz = Math.sin(a);
      const sx = -dz, sz = dx;
      const tipX = dx * len, tipZ = dz * len;
      const leftBase = [dx * 0.015 + sx * spread, centerY + 0.025, dz * 0.015 + sz * spread];
      const rightBase = [dx * 0.015 - sx * spread, centerY + 0.025, dz * 0.015 - sz * spread];
      const leftMid = [dx * len * 0.52 + sx * spread * 0.76, centerY - droop * 0.15 + 0.012, dz * len * 0.52 + sz * spread * 0.76];
      const rightMid = [dx * len * 0.52 - sx * spread * 0.76, centerY - droop * 0.15 + 0.012, dz * len * 0.52 - sz * spread * 0.76];
      const tip = [tipX, tipY, tipZ];
      const cA = mid.clone().lerp(dark, rng() * 0.45);
      const cB = cA.clone().lerp(snow, 0.68 + rng() * 0.24);
      // Under side (dark), upper side (lighter/powdered).
      const tri = (p, q, r, col) => {
        push(p[0], p[1], p[2], col);
        push(q[0], q[1], q[2], col);
        push(r[0], r[1], r[2], col);
      };
      tri(leftBase, leftMid, rightBase, cA);
      tri(rightBase, leftMid, rightMid, cA);
      tri(leftMid, tip, rightMid, cA.clone().lerp(dark, 0.2));
      const powder = snow.clone().lerp(new THREE.Color(0xf4fafb), rng() * 0.4).multiplyScalar(1.0);
      tri(leftBase, rightBase, leftMid, cB);
      tri(rightBase, rightMid, leftMid, cB);
      tri(leftMid, rightMid, tip, powder);
    }
  }
  // Pointed snow-dusted crown.
  push(0, 1.0, 0, new THREE.Color(0xecf5f6));
  for (let s = 0; s < 5; s++) {
    const a = (s / 5) * TAU;
    const b = ((s + 1) / 5) * TAU;
    push(0, 0.78, 0, mid);
    push(Math.cos(a) * 0.04, 0.77, Math.sin(a) * 0.04, snow);
    push(Math.cos(b) * 0.04, 0.77, Math.sin(b) * 0.04, snow);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

function makeSnowGlints(count) {
  const rng = mulberry32(0x51f07a);
  const pos = [];
  const seeds = [];
  for (let i = 0; i < count; i++) {
    const a = rng() * TAU;
    const r = 2.4 + Math.pow(rng(), 0.72) * 25;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    pos.push(x, snowHeight(x, z) + 0.025, z);
    seeds.push(rng());
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("aSeed", new THREE.Float32BufferAttribute(seeds, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uDpr: { value: 1 }, uOpacity: { value: 0.28 } },
    vertexShader: [
      "uniform float uTime; uniform float uDpr; attribute float aSeed; varying float vGlint;",
      "void main(){",
      " vec4 mv = modelViewMatrix * vec4(position, 1.0);",
      " gl_Position = projectionMatrix * mv;",
      " float s = pow(max(0.0, sin(uTime * (0.55 + aSeed * 1.4) + aSeed * 38.0)), 14.0);",
      " vGlint = 0.16 + s;",
      " gl_PointSize = clamp((0.012 + aSeed * 0.012) * uDpr * 580.0 / max(1.0, -mv.z), 1.0, 5.0);",
      "}",
    ].join("\n"),
    fragmentShader: [
      "varying float vGlint; uniform float uOpacity;",
      "void main(){",
      " vec2 p = gl_PointCoord - 0.5; float d = length(p);",
      " float a = smoothstep(0.5, 0.0, d); a *= a;",
      " float cross = max(0.0, 1.0 - abs(p.x) * 17.0) * max(0.0, 1.0 - abs(p.y) * 2.4) + max(0.0, 1.0 - abs(p.y) * 17.0) * max(0.0, 1.0 - abs(p.x) * 2.4);",
      " gl_FragColor = vec4(vec3(0.95, 0.85, 0.68) * (0.8 + cross), a * vGlint * uOpacity);",
      "}",
    ].join("\n"),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const points = new THREE.Points(geo, mat);
  points.name = "snow-glints";
  points.frustumCulled = false;
  return points;
}

function buildProceduralEnvironment(renderer) {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x040913);
  const items = [];
  const panel = (w, h, pos, rot, hex, gain) => {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(gain), side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(...pos);
    mesh.lookAt(0, 4, 0);
    envScene.add(mesh);
    items.push({ geo: mesh.geometry, mat });
  };
  // Cool night sky and snow bounce, with two warm practical pools.
  panel(24, 16, [0, 18, 2], null, 0x3d6597, 2.2);
  panel(5, 12, [-12, 5, 5], null, 0x5d87b8, 3.0);
  panel(4, 9, [13, 5, 3], null, 0x33547a, 1.8);
  panel(3, 4, [7, 5, 8], null, 0xffbb64, 6.2);
  panel(2, 3, [-6, 3, 7], null, 0xffd79a, 3.2);
  panel(22, 18, [0, -8, 0], null, 0x3c4e63, 1.1);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(envScene, 0.06, 0.1, 80);
  for (const item of items) {
    item.geo.dispose();
    item.mat.dispose();
  }
  pmrem.dispose();
  return rt;
}

function makeSkyLanternTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d");
  const glow = x.createRadialGradient(32, 34, 2, 32, 34, 31);
  glow.addColorStop(0, "rgba(255,211,120,0.55)");
  glow.addColorStop(0.55, "rgba(255,180,80,0.18)");
  glow.addColorStop(1, "rgba(255,160,60,0)");
  x.fillStyle = glow;
  x.fillRect(0, 0, 64, 64);
  x.beginPath();
  x.moveTo(32, 10);
  x.bezierCurveTo(48, 10, 53, 27, 51, 40);
  x.bezierCurveTo(50, 49, 43, 53, 32, 54);
  x.bezierCurveTo(21, 53, 14, 49, 13, 40);
  x.bezierCurveTo(11, 27, 16, 10, 32, 10);
  x.closePath();
  const body = x.createLinearGradient(0, 10, 0, 54);
  body.addColorStop(0, "#fff7ce");
  body.addColorStop(0.35, "#ffd477");
  body.addColorStop(0.8, "#f4aa4d");
  body.addColorStop(1, "#d98b32");
  x.fillStyle = body;
  x.fill();
  x.save();
  x.globalAlpha = 0.32;
  x.strokeStyle = "#9a5a20";
  x.lineWidth = 0.9;
  for (let i = -1; i <= 1; i++) {
    x.beginPath();
    x.moveTo(32, 12);
    x.bezierCurveTo(32 + i * 15, 22, 32 + i * 18, 43, 32, 54);
    x.stroke();
  }
  x.beginPath();
  x.moveTo(15, 30);
  x.quadraticCurveTo(32, 35, 49, 30);
  x.stroke();
  x.restore();
  x.fillStyle = "#922B40";
  x.fillRect(25, 10, 14, 4);
  x.fillRect(25, 52, 14, 4);
  x.strokeStyle = "#922B40";
  x.lineWidth = 1.4;
  x.beginPath();
  x.moveTo(32, 56);
  x.lineTo(32, 60);
  x.stroke();
  x.fillStyle = "#FFD477";
  x.beginPath();
  x.arc(32, 60.5, 1.5, 0, TAU);
  x.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class World {
  constructor({ scene, renderer, tier, textures }) {
    this.scene = scene;
    this.renderer = renderer;
    this.tier = tier;
    this.textures = textures;
    this.root = new THREE.Group();
    this.root.name = "winter-world";
    scene.add(this.root);
    this._time = 0;
    this.dim = 0;
    this.tempDisposables = [];

    this.scene.fog = new THREE.FogExp2(0x17364a, 0.0105);
    this.scene.background = new THREE.Color(0x071c30);

    this._buildEnvironment();
    this._buildSky();
    this._buildMountains();
    this._buildSnowfield();
    this._buildForest();
    this._buildSkyLanterns();
    this._buildMoonbeam();
    this._buildLights();
    this.setTier(tier);
  }

  _buildEnvironment() {
    this.envRT = buildProceduralEnvironment(this.renderer);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.56;
    this.envBase = 0.56;
  }

  _buildSky() {
    this.skyRoot = new THREE.Group();
    this.skyRoot.name = "sky-follow";
    this.root.add(this.skyRoot);
    const skyGeo = new THREE.SphereGeometry(145, 64, 36);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uDim: { value: 1 },
        uTop: { value: new THREE.Color(0x071c30) },
        uHorizon: { value: new THREE.Color(0x123047) },
      },
      vertexShader: [
        "varying vec3 vDir;",
        "void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      ].join("\n"),
      fragmentShader: `
        uniform float uTime; uniform float uDim; uniform vec3 uTop; uniform vec3 uHorizon;
        varying vec3 vDir;
        float hash21(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
        float vnoise(vec2 p){
          vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(hash21(i),hash21(i+vec2(1.,0.)),f.x),mix(hash21(i+vec2(0.,1.)),hash21(i+vec2(1.,1.)),f.x),f.y);
        }
        float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<4;i++){ v+=a*vnoise(p); p=p*1.9+vec2(8.7,3.1); a*=.5;} return v; }
        void main(){
          vec3 d = normalize(vDir);
          float elev = d.y;
          float az = atan(d.x, -d.z);
          vec3 col = mix(uHorizon, uTop, smoothstep(-0.08, 0.78, elev));
          // Soft blue-green light at the horizon, always kept below the tree's luminance.
          col += vec3(0.038, 0.084, 0.13) * exp(-abs(elev) * 15.0);
          col += vec3(0.028, 0.055, 0.085) * exp(-abs(elev + 0.02) * 38.0) * (0.6 + 0.4 * sin(az * 2.0 + 0.8));
          // Faint two-lobed aurora curtain.
          float center = 0.16 + 0.035 * sin(az * 2.1 + uTime * 0.018) + 0.02 * sin(az * 5.0 - uTime * 0.027);
          float band = exp(-pow((elev - center) / 0.062, 2.0));
          float rays = 0.42 + 0.58 * (0.5 + 0.5 * sin(az * 23.0 + sin(az * 4.0 + uTime * 0.06) * 3.0));
          float fine = 0.55 + 0.45 * sin(az * 51.0 + sin(az * 8.0 + uTime * 0.04) * 2.0);
          float lobes = 0.35 + 0.65 * smoothstep(-0.2, 0.65, cos(az * 1.5 - 0.35));
          float aurora = band * rays * mix(0.45, 1.0, fine) * lobes * (0.45 + 0.55 * fbm(vec2(az * 4.0, elev * 18.0 + uTime * 0.025)));
          vec3 auroraCol = mix(vec3(0.05, 0.37, 0.45), vec3(0.16, 0.32, 0.58), smoothstep(0.09, 0.3, elev));
          col += auroraCol * aurora * 0.5;
          float center2 = 0.295 + 0.05 * sin(az * 1.7 - uTime * 0.016 + 1.2);
          float band2 = exp(-pow((elev - center2) / 0.078, 2.0));
          float aurora2 = band2 * (0.35 + 0.65 * (0.5 + 0.5 * sin(az * 13.0 + sin(az * 3.0 + uTime * 0.045) * 2.4))) * mix(0.5, 1.0, fine) * lobes * (0.4 + 0.6 * fbm(vec2(az * 3.2 + 5.0, elev * 16.0 - uTime * 0.02)));
          col += mix(vec3(0.03, 0.33, 0.48), vec3(0.12, 0.26, 0.62), smoothstep(0.12, 0.38, elev)) * aurora2 * 0.25;
          // A barely-there galaxy band and dust.
          float bandDir = exp(-pow((d.y * 0.78 + d.x * 0.28 - 0.16) / 0.16, 2.0));
          float dust = fbm(d.xz * 8.0 + d.y * 5.0 + 20.0);
          float dust2 = fbm(d.xz * 26.0 - d.y * 12.0 + 40.0);
          col += vec3(0.055, 0.085, 0.135) * bandDir * (0.25 + dust * 0.5) * (0.55 + dust2 * 0.65) * 0.3;
          // Darker zenith and a little lift next to the horizon; no flat gradient.
          col *= 0.86 + 0.14 * smoothstep(-0.1, 0.5, elev);
          gl_FragColor = vec4(col * uDim, 1.0);
        }
      `,
    });
    this.skyMat = skyMat;
    const skyMesh = new THREE.Mesh(skyGeo, skyMat);
    skyMesh.name = "night-sky-dome";
    skyMesh.renderOrder = -10;
    skyMesh.frustumCulled = false;
    this.skyRoot.add(skyMesh);

    // Stars on a camera-following sphere. The fixed orientation gives real 360° parallax-free sky.
    const rng = mulberry32(0x57a125);
    const count = 1750;
    const pos = [];
    const sizes = [];
    const phases = [];
    const tints = [];
    for (let i = 0; i < count; i++) {
      const y = rng() * 1.45 - 0.18;
      const phi = rng() * TAU;
      const rr = Math.sqrt(Math.max(0, 1 - Math.min(1, y * y)));
      pos.push(Math.cos(phi) * rr * 140, y * 140, Math.sin(phi) * rr * 140);
      const big = Math.pow(rng(), 5.5);
      sizes.push(0.75 + big * 4.0);
      phases.push(rng());
      const warm = rng() < 0.25;
      const bright = 0.55 + big * 0.45 + rng() * 0.2;
      tints.push(warm ? 0.95 * bright : 0.72 * bright, warm ? 0.83 * bright : 0.84 * bright, warm ? 0.63 * bright : 1.0 * bright);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    starGeo.setAttribute("aSize", new THREE.Float32BufferAttribute(sizes, 1));
    starGeo.setAttribute("aPhase", new THREE.Float32BufferAttribute(phases, 1));
    starGeo.setAttribute("aTint", new THREE.Float32BufferAttribute(tints, 3));
    this.starMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uDpr: { value: 1 }, uOpacity: { value: 0.9 } },
      vertexShader: `
        attribute float aSize; attribute float aPhase; attribute vec3 aTint;
        uniform float uTime; uniform float uDpr; uniform float uOpacity;
        varying vec3 vTint; varying float vAlpha;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float tw = 0.68 + 0.32 * sin(uTime * (0.35 + aPhase * 0.55) + aPhase * 48.0);
          vAlpha = tw * uOpacity;
          vTint = aTint;
          gl_PointSize = aSize * uDpr * (0.82 + tw * 0.25);
        }
      `,
      fragmentShader: `
        varying vec3 vTint; varying float vAlpha;
        void main(){
          vec2 p = gl_PointCoord - 0.5;
          float d = length(p);
          float core = smoothstep(0.26, 0.02, d);
          float ray = max(0.0, 1.0 - abs(p.x) * 20.0) * smoothstep(0.5, 0.02, abs(p.y)) + max(0.0, 1.0 - abs(p.y) * 20.0) * smoothstep(0.5, 0.02, abs(p.x));
          float a = clamp(core + ray * 0.16, 0.0, 1.0);
          gl_FragColor = vec4(vTint * (0.8 + ray * 0.6), a * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      toneMapped: false,
    });
    const stars = new THREE.Points(starGeo, this.starMat);
    stars.name = "star-field";
    stars.frustumCulled = false;
    stars.renderOrder = -9;
    this.skyRoot.add(stars);

    // Moon disc and halo. Positioned in the default front view's upper-right sky,
    // it stays in the same world direction as the camera orbits.
    this.moonGroup = new THREE.Group();
    this.moonDirection = new THREE.Vector3(-0.25, 0.155, -0.955).normalize();
    const moonDir = this.moonDirection.clone().multiplyScalar(132);
    this.moonGroup.position.copy(moonDir);
    this.skyRoot.add(this.moonGroup);
    const moonCanvas = document.createElement("canvas");
    moonCanvas.width = moonCanvas.height = 128;
    const mctx = moonCanvas.getContext("2d");
    const grad = mctx.createRadialGradient(48, 42, 3, 64, 64, 63);
    grad.addColorStop(0, "rgba(255,247,230,1)");
    grad.addColorStop(0.55, "rgba(225,229,228,0.95)");
    grad.addColorStop(0.82, "rgba(177,193,208,0.66)");
    grad.addColorStop(0.94, "rgba(157,175,197,0.22)");
    grad.addColorStop(1, "rgba(157,175,197,0)");
    mctx.fillStyle = grad;
    mctx.beginPath();
    mctx.arc(64, 64, 63, 0, TAU);
    mctx.fill();
    mctx.save();
    mctx.globalAlpha = 0.13;
    mctx.fillStyle = "#b8c2c8";
    for (const [cx, cy, rr] of [[46, 45, 8], [82, 48, 5], [72, 84, 11], [46, 81, 5], [92, 76, 4], [58, 62, 3]]) {
      mctx.beginPath();
      mctx.ellipse(cx, cy, rr, rr * 0.78, 0.3, 0, TAU);
      mctx.fill();
    }
    mctx.restore();
    const moonTex = new THREE.CanvasTexture(moonCanvas);
    moonTex.colorSpace = THREE.SRGBColorSpace;
    this.tempDisposables.push(moonTex);
    const moon = new THREE.Mesh(
      new THREE.CircleGeometry(4.5, 48),
      new THREE.MeshBasicMaterial({ map: moonTex, fog: false, transparent: true, opacity: 0.82, depthWrite: false, toneMapped: false }),
    );
    moon.lookAt(0, 0, 0);
    moon.renderOrder = -8;
    this.moonGroup.add(moon);
    const haloMat = new THREE.SpriteMaterial({
      map: makeGlowTexture(128),
      color: 0xa7c2e7,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
    this.moonHalo = new THREE.Sprite(haloMat);
    this.moonHalo.scale.set(42, 42, 1);
    this.moonGroup.add(this.moonHalo);
    const veilTex = makeGlowTexture(128);
    this.tempDisposables.push(veilTex);
    for (const [x, y, sx, sy, op] of [[2.2, -1.7, 23, 7.5, 0.26], [-3.4, 2.0, 17, 6, 0.18]]) {
      const veil = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: veilTex,
          color: 0xa9bfd2,
          transparent: true,
          opacity: op,
          blending: THREE.NormalBlending,
          depthWrite: false,
          fog: false,
          toneMapped: false,
        }),
      );
      veil.position.set(x, y, 0.15);
      veil.scale.set(sx, sy, 1);
      this.moonGroup.add(veil);
    }
    this.moonGroup.lookAt(0, 0, 0);
    this.moonGroup.children[0].lookAt(0, 0, 0);
  }

  _buildSkyLanterns() {
    const count = 84;
    const rng = mulberry32(7718);
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = -30 + rng() * 38;
      positions[i * 3 + 1] = 10.5;
      positions[i * 3 + 2] = -42 - rng() * 40;
      seeds[i * 4] = rng();
      seeds[i * 4 + 1] = rng();
      seeds[i * 4 + 2] = rng();
      seeds[i * 4 + 3] = rng();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
    const tex = makeSkyLanternTexture();
    this.tempDisposables.push(tex);
    this.skyLanternMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      // These are distant lights; mountains and trees must not hide the
      // whole flight and make the sky look empty.
      depthTest: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uTime: { value: 0 },
        uDpr: { value: 1 },
        uOpacity: { value: 0.94 },
        uMap: { value: tex },
      },
      vertexShader: [
        "uniform float uTime; uniform float uDpr; uniform float uOpacity;",
        "attribute vec4 aSeed; varying float vFade;",
        "void main() {",
        "  vec3 p = position;",
        "  float flight = fract(aSeed.y + uTime * (0.12 + aSeed.x * 0.05));",
        "  p.x += flight * 22.0;",
        "  p.y = 11.5 + flight * 12.5;",
        "  float fade = smoothstep(0.0, 0.12, flight) * (1.0 - smoothstep(0.84, 1.0, flight));",
        "  vFade = fade * uOpacity * (0.82 + 0.18 * sin(uTime * (0.55 + aSeed.w * 0.4) + aSeed.x * 30.0));",
        "  vec4 mv = modelViewMatrix * vec4(p, 1.0);",
        "  gl_Position = projectionMatrix * mv;",
        "  gl_PointSize = clamp((0.55 + aSeed.w * 0.45) * uDpr * 2000.0 / max(4.0, -mv.z), 8.0, 70.0);",
        "}",
      ].join("\n"),
      fragmentShader: [
        "uniform sampler2D uMap; varying float vFade;",
        "void main() {",
        "  vec4 texel = texture2D(uMap, vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y));",
        "  if (texel.a < 0.015 || vFade < 0.01) discard;",
        "  gl_FragColor = vec4(texel.rgb, texel.a * vFade);",
        "}",
      ].join("\n"),
    });
    this.skyLanterns = new THREE.Points(geo, this.skyLanternMat);
    this.skyLanterns.name = "floating-sky-lanterns";
    this.skyLanterns.frustumCulled = false;
    this.skyLanterns.renderOrder = 1;
    this.skyLanternTotal = count;
    this.root.add(this.skyLanterns);
  }

  _buildMoonbeam() {
    this.moonbeamMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 1 } },
      vertexShader: [
        "varying vec2 vUv;",
        "void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      ].join("\n"),
      fragmentShader: [
        "uniform float uTime; uniform float uOpacity; varying vec2 vUv;",
        "void main() {",
        "  float across = smoothstep(0.0, 0.26, vUv.x) * smoothstep(1.0, 0.74, vUv.x);",
        "  float along = smoothstep(0.0, 0.075, vUv.y) * (1.0 - smoothstep(0.80, 1.0, vUv.y));",
        "  float streaks = (0.5 + 0.5 * sin(vUv.x * 17.0 + vUv.y * 8.0 + uTime * 0.12)) * (0.6 + 0.4 * sin(vUv.x * 7.0 - vUv.y * 22.0 - uTime * 0.08));",
        "  float alpha = across * along * (0.55 + 0.45 * streaks) * (0.24 - 0.1 * vUv.y) * uOpacity;",
        "  gl_FragColor = vec4(0.5, 0.7, 1.0, alpha);",
        "}",
      ].join("\n"),
    });
    this.moonbeamRoot = new THREE.Group();
    this.moonbeamRoot.name = "cool-moonbeam";
    const plane = new THREE.PlaneGeometry(1, 1, 1, 1);
    for (let i = 0; i < 2; i++) {
      const sheet = new THREE.Mesh(plane, this.moonbeamMat);
      sheet.rotation.y = i * Math.PI * 0.5;
      sheet.frustumCulled = false;
      sheet.renderOrder = 1;
      this.moonbeamRoot.add(sheet);
    }
    this.root.add(this.moonbeamRoot);
    this._moonPoolPos = new THREE.Vector3(-5.8, snowHeight(-5.8, 2.8) + 0.15, 2.8);
    const moonPoolTex = makeGlowTexture(128);
    this.tempDisposables.push(moonPoolTex);
    this.moonPoolMat = new THREE.MeshBasicMaterial({
      map: moonPoolTex,
      color: 0xb8d4ff,
      transparent: true,
      opacity: 0.3,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    });
    this.moonPool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.moonPoolMat);
    this.moonPool.rotation.x = -Math.PI / 2;
    this.moonPool.position.copy(this._moonPoolPos);
    this.moonPool.scale.set(14, 9.5, 1);
    this.moonPool.renderOrder = 2;
    this.root.add(this.moonPool);
    this._beamUp = new THREE.Vector3(0, 1, 0);
    this._beamStart = new THREE.Vector3();
    this._beamEnd = new THREE.Vector3();
    this._beamDir = new THREE.Vector3();
    this._beamMid = new THREE.Vector3();
  }

  _updateMoonbeam(camera) {
    this._beamStart.copy(camera.position).addScaledVector(this.moonDirection, 126);
    this._beamEnd.copy(this._moonPoolPos);
    this._beamDir.subVectors(this._beamEnd, this._beamStart);
    const length = this._beamDir.length();
    this._beamMid.addVectors(this._beamStart, this._beamEnd).multiplyScalar(0.5);
    this.moonbeamRoot.position.copy(this._beamMid);
    this.moonbeamRoot.quaternion.setFromUnitVectors(this._beamUp, this._beamDir.normalize());
    this.moonbeamRoot.scale.set(6.4, length, 6.4);
  }

  _buildMountains() {
    this.mountains = new THREE.Group();
    this.mountains.name = "hazy-mountains";
    this.mountains.add(
      makeMountainRing({ radius: 142, width: 44, minH: 18, maxH: 30, seed: 11, segments: 150 }),
      makeMountainRing({ radius: 112, width: 30, minH: 10, maxH: 17, seed: 29, segments: 140 }),
      makeMountainRing({ radius: 86, width: 20, minH: 5, maxH: 10, seed: 47, segments: 130 }),
    );
    this.root.add(this.mountains);
  }

  _buildSnowfield() {
    const size = 172;
    const seg = 188;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = snowHeight(x, z);
      pos.setY(i, y);
      const r = Math.hypot(x, z);
      const n = fbm2(x * 0.55 + 2.0, z * 0.55 - 5.0, 3, 41);
      const hollow = smoothstep(0.8, 4.6, r) * 0.1;
      const shade = Math.max(0.4, 0.7 + 0.3 * n - hollow + 0.04 * Math.sin(x * 0.33 + z * 0.21));
      colors[i * 3] = shade * 0.92;
      colors[i * 3 + 1] = shade * 0.955;
      colors[i * 3 + 2] = shade * 1.0;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const t = this.textures.snow;
    for (const [tex, repeat] of [[t.map, 32], [t.normalMap, 38], [t.roughnessMap, 24]]) {
      tex.repeat.set(repeat, repeat);
    }
    const mat = new THREE.MeshStandardMaterial({
      map: t.map,
      normalMap: t.normalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughnessMap: t.roughnessMap,
      roughness: 0.9,
      metalness: 0,
      vertexColors: true,
      color: 0xc5d0da,
      envMapIntensity: 0.2,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = "snow-field";
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    this.root.add(mesh);
    this.snowMesh = mesh;
    this.snowMat = mat;

    const glow = makeGlowTexture(128);
    this.tempDisposables.push(glow);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: glow,
      color: 0x01070c,
      transparent: true,
      opacity: 0.67,
      depthWrite: false,
      blending: THREE.NormalBlending,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      toneMapped: false,
      fog: false,
    });
    const contact = new THREE.Mesh(new THREE.PlaneGeometry(10.5, 8.6), shadowMat);
    contact.rotation.x = -Math.PI / 2;
    contact.position.set(0, snowHeight(0, 0) + 0.035, 0);
    contact.renderOrder = 1;
    this.root.add(contact);
    this.contactShadow = contact;
    this.contactMat = shadowMat;

    // Emissive materials cannot light their neighbours. A soft additive decal
    // gives the snow this warm practical pool without adding another hard light.
    this.warmPool = new THREE.Mesh(
      new THREE.PlaneGeometry(38, 34),
      new THREE.MeshBasicMaterial({
        map: glow,
        color: 0xffb25f,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
        blending: THREE.NormalBlending,
        toneMapped: false,
        fog: false,
      }),
    );
    this.warmPool.rotation.x = -Math.PI / 2;
    this.warmPool.position.set(0, snowHeight(0, 0) + 0.05, 0.2);
    this.warmPool.renderOrder = 2;
    this.root.add(this.warmPool);

    // Low ground mist: a few large, almost-invisible bands at the forest's
    // feet give the middle distance an airy separation from the clear snow.
    this.mistSprites = [];
    for (let i = 0; i < 18; i++) {
      const angle = (i / 18) * TAU + 0.24;
      const radius = 40 + (i % 4) * 9 + Math.sin(i * 3.7) * 4;
      const mist = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glow,
          color: 0xcadfea,
          transparent: true,
          opacity: 0.085 + (i % 3) * 0.022,
          blending: THREE.NormalBlending,
          depthWrite: false,
          depthTest: true,
          fog: false,
          toneMapped: false,
        }),
      );
      mist.position.set(Math.cos(angle) * radius, 3.0 + ((i * 53) % 17) * 0.06, Math.sin(angle) * radius);
      mist.scale.set(40 + (i % 4) * 8, 10 + (i % 3) * 2.5, 1);
      mist.renderOrder = 0;
      this.mistSprites.push(mist);
      this.root.add(mist);
    }

    this.snowGlints = makeSnowGlints(900);
    this.root.add(this.snowGlints);
  }

  _buildForest() {
    this.forest = new THREE.Group();
    this.forest.name = "snowy-pine-forest";
    const rng = mulberry32(0x4f0e57);
    const specs = [
      { seed: 11, detailed: false },
      { seed: 26, detailed: false },
      { seed: 44, detailed: true },
    ];
    const geos = specs.map((s) => pineGeometry(s.seed, s.detailed));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, flatShading: true, envMapIntensity: 0.3 });
    const buckets = [[], [], []];
    const count = 128;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + (rng() - 0.5) * 0.3;
      const r = 48 + Math.pow(rng(), 0.78) * 62;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const scale = (0.64 + rng() * 0.4) * (1 + r / 320);
      const height = 4.4 + rng() * 3.4 + r * 0.012;
      const holder = new THREE.Object3D();
      holder.position.set(x, snowHeight(x, z) - 0.06, z);
      holder.rotation.y = rng() * TAU;
      holder.scale.set(scale * height, height, scale * height);
      holder.updateMatrix();
      const bucket = rng() < 0.26 ? 2 : Math.floor(rng() * 2);
      // Aerial perspective: farther pines fade toward the moonlit haze colour.
      const haze = smoothstep(46, 110, r);
      const tint = new THREE.Color(0xffffff).lerp(new THREE.Color(0xaec8da), 0.1 + haze * 0.85);
      buckets[bucket].push({ matrix: holder.matrix.clone(), color: tint });
    }
    this.forestMeshes = [];
    for (let b = 0; b < 3; b++) {
      const mesh = new THREE.InstancedMesh(geos[b], mat, buckets[b].length);
      mesh.name = `forest-${b}`;
      buckets[b].forEach((item, i) => {
        mesh.setMatrixAt(i, item.matrix);
        mesh.setColorAt(i, item.color);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.receiveShadow = false;
      mesh.castShadow = false;
      mesh.frustumCulled = false;
      this.forest.add(mesh);
      this.forestMeshes.push(mesh);
    }
    this.forestMaterial = mat;
    this.root.add(this.forest);
  }

  _buildLights() {
    const L = (this.lights = {});
    L.hemi = new THREE.HemisphereLight(0xb3d0f4, 0x303d45, 0.56);
    this.scene.add(L.hemi);
    L.moon = new THREE.DirectionalLight(0xaec9ff, 2.35);
    L.moon.position.set(-7.5, 15, 8.5);
    L.moon.target.position.set(0, 3.5, 0);
    L.moon.castShadow = true;
    L.moon.shadow.mapSize.set(2048, 2048);
    L.moon.shadow.camera.near = 1;
    L.moon.shadow.camera.far = 42;
    L.moon.shadow.camera.left = -8.5;
    L.moon.shadow.camera.right = 8.5;
    L.moon.shadow.camera.top = 10;
    L.moon.shadow.camera.bottom = -6;
    L.moon.shadow.bias = -0.0004;
    L.moon.shadow.normalBias = 0.05;
    this.scene.add(L.moon, L.moon.target);

    L.warm = new THREE.DirectionalLight(0xffca8c, 1.0);
    L.warm.position.set(9, 7, 10);
    L.warm.target.position.set(0, 4, 0);
    this.scene.add(L.warm, L.warm.target);
    L.rim = new THREE.DirectionalLight(0x93b6f5, 0.42);
    L.rim.position.set(-5, 8, -10);
    L.rim.target.position.set(0, 5, 0);
    this.scene.add(L.rim, L.rim.target);

    L.pointLights = [];
    const warmSpots = [
      [1.45, 2.3, 1.2],
      [-1.3, 4.1, 0.3],
      [0.4, 5.8, -1.2],
      [-0.5, 2.9, -1.5],
    ];
    for (const p of warmSpots) {
      const light = new THREE.PointLight(0xffb66a, 7.2, 6.4, 2);
      light.position.set(p[0], p[1], p[2]);
      light.castShadow = false;
      this.scene.add(light);
      L.pointLights.push(light);
    }
    // A soft practical at the foot of the tree makes the snow feel warmed from
    // within the branches, the way a real tree with warm bulbs would feel.
    L.hearth = new THREE.PointLight(0xffb363, 22, 15, 2);
    L.hearth.position.set(0.15, 2.05, 0.45);
    L.hearth.castShadow = false;
    this.scene.add(L.hearth);
    this.base = {
      hemi: L.hemi.intensity,
      moon: L.moon.intensity,
      warm: L.warm.intensity,
      rim: L.rim.intensity,
      points: L.pointLights.map((l) => l.intensity),
      hearth: L.hearth.intensity,
      env: this.envBase,
    };
  }

  setTier(tier) {
    this.tier = tier;
    const shadow = tier === "high" ? 2048 : tier === "medium" ? 1024 : 512;
    if (this.lights.moon.shadow.mapSize.x !== shadow) {
      this.lights.moon.shadow.mapSize.set(shadow, shadow);
      this.lights.moon.shadow.map?.dispose();
      this.lights.moon.shadow.map = null;
    }
    this.lights.moon.castShadow = tier !== "low";
    const pointCount = tier === "high" ? 4 : tier === "medium" ? 2 : 1;
    this.lights.pointLights.forEach((l, i) => (l.visible = i < pointCount));
    this.lights.hearth.intensity = this.base.hearth * (tier === "high" ? 1 : tier === "medium" ? 0.62 : 0.28);
    this.lights.pointLights.forEach((l, i) => (l.intensity = (this.base?.points?.[i] ?? 7.2) * this.currentDimFactor(i)));
    const forestFactor = tier === "high" ? 1 : tier === "medium" ? 0.73 : 0.47;
    this.forestMeshes.forEach((mesh) => {
      mesh.userData.fullCount ??= mesh.count;
      mesh.count = Math.max(1, Math.round(mesh.userData.fullCount * forestFactor));
    });
    const glints = tier === "high" ? 900 : tier === "medium" ? 460 : 200;
    this.snowGlints.geometry.setDrawRange(0, glints);
    this.skyLanterns.geometry.setDrawRange(0, tier === "high" ? 84 : tier === "medium" ? 48 : 24);
    this.contactShadow.material.opacity = tier === "low" ? 0.5 : tier === "medium" ? 0.52 : 0.55;
  }

  setDim(value) {
    this.dim = clamp(value, 0, 1);
    const f = 1 - this.dim * 0.58;
    this.lights.hemi.intensity = this.base.hemi * (1 - this.dim * 0.4);
    this.lights.moon.intensity = this.base.moon * f;
    this.lights.warm.intensity = this.base.warm * f;
    this.lights.rim.intensity = this.base.rim * f;
    this.lights.pointLights.forEach((l, i) => (l.intensity = this.base.points[i] * (1 - this.dim * 0.48) * this.currentDimFactor(i)));
    this.lights.hearth.intensity = this.base.hearth * (this.tier === "high" ? 1 : this.tier === "medium" ? 0.62 : 0.28) * (1 - this.dim * 0.55);
    this.scene.environmentIntensity = this.base.env * (1 - this.dim * 0.55);
    this.skyMat.uniforms.uDim.value = 1 - this.dim * 0.42;
    this.starMat.uniforms.uOpacity.value = 0.9 * (1 - this.dim * 0.25);
    this.snowMat.envMapIntensity = 0.2 * (1 - this.dim * 0.55);
    this.snowGlints.material.uniforms.uOpacity.value = 0.28 * (1 - this.dim * 0.5);
    this.skyLanternMat.uniforms.uOpacity.value = 0.94 * (1 - this.dim * 0.55);
    this.moonbeamMat.uniforms.uOpacity.value = 1 - this.dim * 0.45;
    this.moonPoolMat.opacity = 0.3 * (1 - this.dim * 0.25);
    this.warmPool.material.opacity = 0.34 * (1 - this.dim * 0.85);
  }

  currentDimFactor(i) {
    return this.lights.pointLights[i]?.visible ? 1 : 0;
  }

  update(dt, time, camera, pixelRatio) {
    this._time = time;
    this.skyRoot.position.copy(camera.position);
    this.skyMat.uniforms.uTime.value = time;
    this.starMat.uniforms.uTime.value = time;
    this.starMat.uniforms.uDpr.value = pixelRatio;
    this.snowGlints.material.uniforms.uTime.value = time;
    this.snowGlints.material.uniforms.uDpr.value = pixelRatio;
    this.skyLanternMat.uniforms.uTime.value = time;
    this.skyLanternMat.uniforms.uDpr.value = pixelRatio;
    this.moonbeamMat.uniforms.uTime.value = time;
    this._updateMoonbeam(camera);
    this.moonHalo.material.opacity = 0.24 + Math.sin(time * 0.25) * 0.025;
  }

  getDebugInfo() {
    return {
      name: "procedural winter world",
      terrainVertices: this.snowMesh.geometry.attributes.position.count,
      terrainTriangles: this.snowMesh.geometry.index.count / 3,
      terrainSize: 172,
      snowMesh: true,
      snowTextures: ["map", "normalMap", "roughnessMap"],
      mountains: this.mountains.children.length,
      forestInstances: this.forestMeshes.reduce((sum, mesh) => sum + mesh.count, 0),
      forest: true,
      stars: 1500,
      aurora: true,
      skyLanterns: this.skyLanterns.geometry.drawRange.count,
      skyLanternTotal: this.skyLanternTotal,
      moonbeam: true,
      moonPool: true,
      environment: "procedural PMREM",
      fog: "FogExp2",
      lights: {
        moonDirectional: 1,
        warmDirectional: 1,
        coolRim: 1,
        hemisphere: 1,
        pointLights: this.lights.pointLights.filter((l) => l.visible).length,
      },
      shadowSize: this.lights.moon.shadow.mapSize.x,
      shadowCasters: this.lights.moon.castShadow,
    };
  }

  dispose() {
    this.root.traverse((o) => {
      o.geometry?.dispose();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) m.dispose?.();
    });
    this.envRT?.dispose();
    for (const d of this.tempDisposables) d.dispose?.();
    for (const l of Object.values(this.lights)) if (l?.isLight) l.dispose?.();
    this.scene.remove(this.root);
  }
}
