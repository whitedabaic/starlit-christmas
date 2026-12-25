import * as THREE from "three";
import { QUALITY } from "../core/quality.js";
import { mulberry32, TAU } from "../core/utils.js";

const HEART_SCALE = 3.0;
const HEART_CENTER = new THREE.Vector3(0, 5.15, 0);

function heartPoints(count, rng) {
  // A filled 2D heart with soft 3D volume. Sampling once means replay is identical.
  const boundary = [];
  // Normalise the classic parametric heart by its real bounds. (The upper
  // lobes rise well above the cleft, so a naive offset clips them off.)
  const yMin = -17;
  const yMax = 11.923247165376026;
  const yMid = (yMin + yMax) / 2;
  const yHalf = (yMax - yMin) / 2;
  for (let i = 0; i < 240; i++) {
    const t = (i / 240) * TAU;
    const x = (16 * Math.pow(Math.sin(t), 3)) / 16;
    const rawY = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    const y = ((rawY - yMid) / yHalf) * 0.78;
    boundary.push([x, y]);
  }
  const inside = (x, y) => {
    let odd = false;
    for (let i = 0, j = boundary.length - 1; i < boundary.length; j = i++) {
      const [xi, yi] = boundary[i];
      const [xj, yj] = boundary[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi) odd = !odd;
    }
    return odd;
  };
  const out = new Float32Array(count * 3);
  let n = 0;
  let guard = 0;
  while (n < count && guard++ < count * 60) {
    const x = rng() * 2 - 1;
    const y = -0.8 + rng() * 1.6;
    if (!inside(x, y)) continue;
    // Thin the center so the name floats in a lit hollow rather than a scatter of dots.
    const core = (x * x) / 0.22 + ((y - 0.02) * (y - 0.02)) / 0.075;
    if (core < 1 && rng() < 0.72) continue;
    const edge = Math.max(0, 1 - x * x - (y * y) / 0.72);
    const thick = 0.25 * Math.pow(edge, 0.52) + 0.035;
    let z = (rng() * 2 - 1) * thick;
    if (rng() < 0.55) z = Math.sign(z || 1) * (0.35 + 0.65 * Math.abs(z) / thick) * thick;
    out[n * 3] = x;
    out[n * 3 + 1] = y;
    out[n * 3 + 2] = z;
    n++;
  }
  return out;
}

function drawWishTexture(canvas, name, compact) {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, w, h);
  const fontFamily = '"Noto Serif SC", "Songti SC", "STSong", serif';
  // Two centred lines read better at living-room distance than a tiny single line.
  const lines = [`${name}，`, "圣诞快乐"];
  let fontSize = compact ? 286 : 312;
  const maxWidth = w * 0.88;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  while (fontSize > 48) {
    ctx.font = `600 ${fontSize}px ${fontFamily}`;
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
    if (widest <= maxWidth) break;
    fontSize -= 4;
  }
  const lineH = fontSize * 1.1;
  const startY = h / 2 - ((lines.length - 1) * lineH) / 2 + fontSize * 0.02;
  for (let pass = 0; pass < 2; pass++) {
    lines.forEach((line, i) => {
      const y = startY + i * lineH;
      if (pass === 0) {
        ctx.shadowColor = "rgba(255, 162, 64, 0.72)";
        ctx.shadowBlur = 38;
        ctx.fillStyle = "rgba(255, 194, 108, 0.7)";
        ctx.fillText(line, w / 2, y);
      } else {
        ctx.shadowColor = "rgba(255, 181, 84, 0.8)";
        ctx.shadowBlur = 20;
        const grad = ctx.createLinearGradient(0, y - fontSize * 0.55, 0, y + fontSize * 0.55);
        grad.addColorStop(0, "#fff8e4");
        grad.addColorStop(0.48, "#ffe8b2");
        grad.addColorStop(1, "#e7b56e");
        ctx.fillStyle = grad;
        ctx.fillText(line, w / 2, y);
        ctx.shadowBlur = 0;
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = "rgba(255, 247, 222, 0.42)";
        ctx.strokeText(line, w / 2, y);
      }
    });
  }
}

function makeFallingDust(count, rng) {
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < count * 4; i++) seeds[i] = rng();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
  return geo;
}

/**
 * One particle population for the whole magic: each particle interpolates from
 * its real tree-home, to a live swirl, to a camera-facing 3D heart, and back.
 * The dense morph is evaluated in the vertex shader from a single time uniform.
 */
export class StarWish {
  constructor({ scene, tree, tier = "high" }) {
    this.scene = scene;
    this.tree = tree;
    this.tier = tier;
    this.maxCount = QUALITY.high.particles.magic;
    this.rng = mulberry32(0x57a12f10);
    const home = tree.sampleMagicOrigins(this.maxCount, this.rng);
    const heart = heartPoints(this.maxCount, this.rng);
    const seeds = new Float32Array(this.maxCount * 4);
    for (let i = 0; i < this.maxCount * 4; i++) seeds[i] = this.rng();
    this.homeArray = home;
    this.heartArray = heart;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(home, 3));
    geo.setAttribute("aHeart", new THREE.BufferAttribute(heart, 3));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 5, 0), 20);
    this.uniforms = {
      uTime: { value: 0 },
      uMagicTime: { value: 0 },
      uDpr: { value: 1 },
      uOpacity: { value: 0 },
      uHeartCenter: { value: HEART_CENTER.clone() },
      uHeartRight: { value: new THREE.Vector3(1, 0, 0) },
      uHeartUp: { value: new THREE.Vector3(0, 1, 0) },
      uHeartFwd: { value: new THREE.Vector3(0, 0, 1) },
      uHeartScale: { value: HEART_SCALE },
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `
        attribute vec3 aHeart;
        attribute vec4 aSeed;
        uniform float uTime; uniform float uMagicTime; uniform float uDpr; uniform float uOpacity;
        uniform vec3 uHeartCenter; uniform vec3 uHeartRight; uniform vec3 uHeartUp; uniform vec3 uHeartFwd; uniform float uHeartScale;
        varying vec3 vTint; varying float vAlpha; varying float vSeed;
        float ease(float x){ x = clamp(x, 0.0, 1.0); return x*x*(3.0-2.0*x); }
        vec3 swirlPosition(vec3 home, vec4 seed, float mt){
          float lift = max(0.0, mt - 2.35);
          float theta = atan(home.z, home.x) + lift * (0.38 + seed.x * 0.46) + seed.y * 2.2;
          float rr = mix(length(home.xz), 1.35 + seed.z * 2.65, 0.42) + 0.3 * sin(mt * 0.86 + seed.w * 18.0);
          float yy = home.y + lift * (0.24 + seed.w * 0.31) + sin(theta * 1.6 + seed.x * 9.0) * 0.2;
          return vec3(cos(theta) * rr, clamp(yy, 0.7, 10.6), sin(theta) * rr);
        }
        void main(){
          vec4 seed = aSeed;
          float mt = uMagicTime;
          vec3 home = position;
          vec3 swirl = swirlPosition(home, seed, mt);
          float wSwirl = ease(smoothstep(2.4, 5.35, mt));
          float wHeart = ease(smoothstep(5.0, 7.9, mt));
          float wReturn = ease(smoothstep(11.25, 14.2, mt));
          vec3 heartWorld = uHeartCenter + uHeartRight * (aHeart.x * uHeartScale) + uHeartUp * (aHeart.y * uHeartScale) + uHeartFwd * (aHeart.z * uHeartScale);
          vec3 p = mix(home, swirl, wSwirl);
          p = mix(p, heartWorld, wHeart);
          vec3 returnSwirl = swirlPosition(home, seed, 6.1 + (mt - 11.25) * 0.56);
          vec3 q = mix(heartWorld, home, wReturn) + (returnSwirl - home) * sin(3.14159265 * wReturn) * 0.88;
          p = mix(p, q, wReturn);
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float depth = max(0.5, -mv.z);
          float appear = smoothstep(2.4, 3.35, mt);
          float fadeOut = 1.0 - smoothstep(13.75, 14.35, mt);
          float heartHold = smoothstep(7.3, 8.5, mt) * (1.0 - smoothstep(11.0, 11.85, mt));
          float twinkle = 0.7 + 0.3 * sin(uTime * (1.4 + seed.w * 2.7) + seed.x * 34.0);
          vec3 goldLo = vec3(1.0, 0.53, 0.2);
          vec3 goldHi = vec3(1.0, 0.84, 0.56);
          vec3 rose = vec3(1.0, 0.38, 0.44);
          vec3 col = mix(goldLo, goldHi, smoothstep(0.12, 0.92, seed.y));
          col = mix(col, rose, smoothstep(0.68, 0.99, seed.z) * (0.28 + 0.3 * heartHold));
          float energy = 1.16 + seed.x * 0.32 + heartHold * 0.22;
          vTint = col * energy * (0.8 + 0.2 * twinkle);
          vAlpha = appear * fadeOut * (0.74 + 0.26 * seed.w) * uOpacity;
          vSeed = seed.x;
          float baseSize = mix(0.037, 0.072, seed.w);
          gl_PointSize = clamp(baseSize * uDpr * 610.0 / depth, 1.0, 12.0);
        }
      `,
      fragmentShader: `
        varying vec3 vTint; varying float vAlpha; varying float vSeed;
        void main(){
          vec2 p = gl_PointCoord - 0.5;
          float d = length(p) * 2.0;
          if (d > 1.0) discard;
          float core = smoothstep(0.32, 0.0, d);
          float halo = smoothstep(1.0, 0.12, d); halo *= halo;
          float cross = max(0.0, 1.0 - abs(p.x) * 16.0) * smoothstep(0.5, 0.02, abs(p.y)) + max(0.0, 1.0 - abs(p.y) * 16.0) * smoothstep(0.5, 0.02, abs(p.x));
          float alpha = (core * 0.58 + halo * 0.23 + cross * 0.08) * vAlpha;
          gl_FragColor = vec4(vTint * (0.8 + core * 0.65), alpha);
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
    this.points.name = "star-wish-morph-cloud";
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.points.visible = false;
    scene.add(this.points);

    // Sparse falling dust for phase four.
    this.fallMax = QUALITY.high.particles.fall;
    const fallGeo = makeFallingDust(this.fallMax, mulberry32(0xf411d057));
    this.fallUniforms = {
      uTime: { value: 0 },
      uMagicTime: { value: 0 },
      uDpr: { value: 1 },
      uOpacity: { value: 0 },
    };
    this.fallMaterial = new THREE.ShaderMaterial({
      uniforms: this.fallUniforms,
      vertexShader: `
        attribute vec4 aSeed; uniform float uTime; uniform float uMagicTime; uniform float uDpr; uniform float uOpacity;
        varying float vAlpha; varying vec3 vTint;
        void main(){
          float age = uMagicTime - 8.5;
          float fall = clamp(age, 0.0, 4.0);
          float theta = aSeed.x * 6.2831853;
          float rr = 0.2 + aSeed.y * 3.2 + fall * 0.06;
          vec3 p = vec3(cos(theta) * rr, 8.0 + aSeed.z * 0.8 - fall * (0.34 + aSeed.w * 0.26), sin(theta) * rr * 0.5);
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float fadeIn = smoothstep(8.5, 9.4, uMagicTime);
          float fadeOut = 1.0 - smoothstep(11.4, 12.15, uMagicTime);
          vAlpha = fadeIn * fadeOut * (0.36 + 0.4 * aSeed.y) * uOpacity;
          vTint = mix(vec3(1.0, 0.58, 0.25), vec3(1.0, 0.83, 0.55), aSeed.w);
          gl_PointSize = clamp((0.035 + 0.05 * aSeed.z) * uDpr * 640.0 / max(2.0, -mv.z), 1.0, 11.0);
        }
      `,
      fragmentShader: `
        varying float vAlpha; varying vec3 vTint;
        void main(){
          float d = length(gl_PointCoord - 0.5) * 2.0;
          if (d > 1.0) discard;
          float a = smoothstep(1.0, 0.15, d); a *= a;
          gl_FragColor = vec4(vTint * 1.4, a * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      fog: false,
    });
    this.fallPoints = new THREE.Points(fallGeo, this.fallMaterial);
    this.fallPoints.name = "star-wish-falling-dust";
    this.fallPoints.frustumCulled = false;
    this.fallPoints.renderOrder = 6;
    this.fallPoints.visible = false;
    scene.add(this.fallPoints);

    this.textCanvas = document.createElement("canvas");
    this.textCanvas.width = 2048;
    this.textCanvas.height = 768;
    this.textTex = new THREE.CanvasTexture(this.textCanvas);
    this.textTex.colorSpace = THREE.SRGBColorSpace;
    this.textTex.anisotropy = 4;
    this.textMat = new THREE.MeshBasicMaterial({
      map: this.textTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
      fog: false,
      side: THREE.DoubleSide,
    });
    this.textMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.textMat);
    this.textMesh.name = "wish-name-in-heart";
    this.textMesh.renderOrder = 10;
    this.textMesh.visible = false;
    scene.add(this.textMesh);
    this.name = "高咏琪";
    this.compact = false;
    this.textOpacity = 0;
    this.textSize = { w: 4.7, h: 1.4 };
    this.setName(this.name, false);
    this.setTier(tier);
    this.ready = document.fonts?.ready;
    if (this.ready) {
      this.ready.then(() => {
        if (this.name) this._redrawText();
      });
    }
  }

  setName(name, compact = false) {
    this.name = name;
    this.compact = compact;
    this._redrawText();
  }

  _redrawText() {
    drawWishTexture(this.textCanvas, this.name, this.compact);
    this.textTex.needsUpdate = true;
    const text = `${this.name}，圣诞快乐`;
    this.textMesh.scale.set(4.0, 1.5, 1);
    this.textMesh.userData.text = text;
  }

  prepare(camera, compact = false) {
    if (compact !== this.compact) this.setName(this.name, compact);
    const toward = new THREE.Vector3();
    camera.getWorldDirection(toward);
    toward.multiplyScalar(-1).normalize();
    const right = new THREE.Vector3().crossVectors(toward, camera.up).normalize();
    const up = new THREE.Vector3().crossVectors(right, toward).normalize();
    this.uniforms.uHeartCenter.value.copy(HEART_CENTER);
    this.uniforms.uHeartRight.value.copy(right);
    this.uniforms.uHeartUp.value.copy(up);
    this.uniforms.uHeartFwd.value.copy(toward);
    this.textMesh.position.copy(HEART_CENTER).addScaledVector(toward, 1.22);
    this.textMesh.quaternion.copy(camera.quaternion);
    this.textMesh.visible = true;
    this.setCameraBasis = { right, up, toward };
  }

  setTier(tier) {
    this.tier = tier;
    this.points.geometry.setDrawRange(0, QUALITY[tier].particles.magic);
    this.fallPoints.geometry.setDrawRange(0, QUALITY[tier].particles.fall);
    const count = QUALITY[tier].particles.magic;
    this.activeCount = count;
  }

  setPixelRatio(dpr) {
    this.uniforms.uDpr.value = dpr;
    this.fallUniforms.uDpr.value = dpr;
  }

  setTime(t) {
    this.uniforms.uMagicTime.value = t;
    this.fallUniforms.uMagicTime.value = t;
    const active = t > 0.001 && t < 14.45;
    this.points.visible = active;
    this.fallPoints.visible = active && t > 8.45 && t < 12.2;
  }

  setTextOpacity(value) {
    this.textOpacity = value;
    this.textMat.opacity = value;
    this.textMesh.visible = value > 0.002;
  }

  setOpacity(value) {
    this.uniforms.uOpacity.value = value;
    this.fallUniforms.uOpacity.value = value;
  }

  update(time) {
    this.uniforms.uTime.value = time;
    this.fallUniforms.uTime.value = time;
  }

  getDebugInfo() {
    return {
      particles: this.activeCount,
      maxParticles: this.maxCount,
      time: this.uniforms.uMagicTime.value,
      opacity: this.uniforms.uOpacity.value,
      heartTargets: this.heartArray.length,
      heartScale: HEART_SCALE,
      heartCenter: HEART_CENTER.toArray(),
      text: this.textMesh.userData.text || "",
      textVisible: this.textMesh.visible,
      textOpacity: this.textOpacity,
      name: this.name,
      compact: this.compact,
      fallingDust: QUALITY[this.tier].particles.fall,
      fallActive: this.fallPoints.visible,
    };
  }

  dispose() {
    this.points.removeFromParent();
    this.fallPoints.removeFromParent();
    this.textMesh.removeFromParent();
    this.points.geometry.dispose();
    this.fallPoints.geometry.dispose();
    this.material.dispose();
    this.fallMaterial.dispose();
    this.textMat.dispose();
    this.textTex.dispose();
    this.textMesh.geometry.dispose();
  }
}
