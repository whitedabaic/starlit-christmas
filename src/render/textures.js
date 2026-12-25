import * as THREE from "three";
import { hash2, TAU } from "../core/utils.js";

function tileNoise(x, y, period, seed) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const w = (a) => ((a % period) + period) % period;
  const a = hash2(w(ix), w(iy), seed);
  const b = hash2(w(ix + 1), w(iy), seed);
  const c = hash2(w(ix), w(iy + 1), seed);
  const d = hash2(w(ix + 1), w(iy + 1), seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/** Seamless, non-repeating-within-a-tile fbm field in 0..1. */
function makeField(size, seed, { octaves = 4, stretchX = 1, stretchY = 1, lowFreq = 3 } = {}) {
  const field = new Float32Array(size * size);
  let amp = 0.55;
  let norm = 0;
  let periodX = lowFreq * stretchX;
  let periodY = lowFreq * stretchY;
  for (let o = 0; o < octaves; o++) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const n = tileNoise((x / size) * periodX, (y / size) * periodY, Math.max(2, Math.round(periodX)), seed + o * 101);
        field[y * size + x] += amp * n;
      }
    }
    norm += amp;
    amp *= 0.5;
    periodX *= 2;
    periodY *= 2;
  }
  for (let i = 0; i < field.length; i++) field[i] /= norm;
  return field;
}

function fieldToTexture(field, size, { color = false, low = 0.82, high = 1, anisotropy = 4, bevel = 1 } = {}) {
  const data = new Uint8Array(size * size * 4);
  let min = Infinity;
  let max = -Infinity;
  for (const v of field) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const span = max - min || 1;
  for (let i = 0; i < field.length; i++) {
    const n = (field[i] - min) / span;
    const value = Math.round(255 * (n * high + (1 - n) * low) * bevel);
    data[i * 4] = value;
    data[i * 4 + 1] = value;
    data[i * 4 + 2] = value;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  if (color) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function normalFromHeight(field, size, strength, anisotropy) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xl = field[y * size + ((x - 1 + size) % size)];
      const xr = field[y * size + ((x + 1) % size)];
      const yd = field[((y - 1 + size) % size) * size + x];
      const yu = field[((y + 1) % size) * size + x];
      let nx = (xl - xr) * strength;
      let ny = (yd - yu) * strength;
      let nz = 1;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv;
      ny *= inv;
      nz *= inv;
      const i = (y * size + x) * 4;
      data[i] = Math.round((nx * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function mapField(field, size, fn) {
  const out = new Float32Array(field.length);
  for (let i = 0; i < field.length; i++) out[i] = fn(field[i], i % size, Math.floor(i / size));
  return out;
}

/**
 * All surface maps are made locally from deterministic noise. Keeping this in
 * code avoids runtime downloads and keeps the art direction reproducible.
 */
export function createSurfaceTextures(anisotropy = 4) {
  const size = 256;
  const make = (seed, opts, mapOpts = {}) => {
    const height = makeField(size, seed, opts);
    return {
      height,
      map: fieldToTexture(mapField(height, size, (v) => v), size, { color: true, ...mapOpts }),
      normalMap: normalFromHeight(height, size, opts.normalStrength ?? 2.6, anisotropy),
      roughnessMap: fieldToTexture(mapField(height, size, (v) => v * 0.5 + 0.5), size, { low: 0.7, high: 1, anisotropy }),
    };
  };

  const snow = make(21, { octaves: 5, lowFreq: 6, normalStrength: 3.8 }, { low: 0.7, high: 1 });
  const bark = make(73, { octaves: 4, lowFreq: 3, stretchX: 3, stretchY: 1, normalStrength: 6.5 }, { low: 0.58, high: 1 });
  const paper = make(113, { octaves: 4, lowFreq: 8, normalStrength: 1.1 }, { low: 0.88, high: 1 });
  const satin = make(57, { octaves: 3, lowFreq: 11, normalStrength: 1.4 }, { low: 0.78, high: 1 });
  const gold = make(191, { octaves: 3, lowFreq: 7, normalStrength: 2.2 }, { low: 0.82, high: 1 });

  const sets = { snow, bark, paper, satin, gold };
  for (const [name, set] of Object.entries(sets)) {
    for (const key of ["map", "normalMap", "roughnessMap"]) {
      set[key].name = `${name}-${key}`;
    }
    // UserData is handy for debugging texture budget and disposal checks.
    set.name = name;
  }
  return sets;
}

/** A tiny soft glow used for gift light pools and halo sprites. */
export function makeGlowTexture(size = 128) {
  const data = new Uint8Array(size * size * 4);
  const c = (size - 1) / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - c, y - c) / c;
      const a = Math.pow(Math.max(0, 1 - d), 2.6);
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(a * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Soft round alpha for point sprites that want a slightly bloomed bokeh disc. */
export function makeDiscAlpha(size = 64) {
  const data = new Uint8Array(size * size);
  const c = (size - 1) / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - c, y - c) / c;
      let a = Math.pow(Math.max(0, 1 - d * d), 1.6);
      if (d > 0.93) a *= Math.max(0, 1 - (d - 0.93) / 0.07);
      data[y * size + x] = Math.round(a * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RedFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
