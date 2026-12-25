import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { clamp, lerp, smoothstep, TAU, mulberry32 } from "../core/utils.js";
import { makeGlowTexture } from "../render/textures.js";
import { snowHeight, TREE_BASE } from "../world/World.js";

const FLOOR_Y = 0.85;
const TOP_Y = 8.16;
const STAR_Y = TOP_Y + 0.4;
const NEEDLE_CANDIDATES = 132000;
const TRUNK_TOP = TOP_Y + 0.32;
const UP = new THREE.Vector3(0, 1, 0);

/** Local cone radius of the crown. Used to attach ornaments and garlands to branches. */
export function crownRadius(y) {
  const t = clamp((y - 0.76) / (TOP_Y - 0.76), 0, 1);
  return 3.08 * Math.pow(1 - t, 0.88) + 0.13;
}

/**
 * A solid, jeweller-like five-point star. Two rows of real facets meet at a
 * raised centre and roll out to sharp tips; the back is a true mirror of the
 * front, so the silhouette stays elegant from every orbit angle. Material
 * group 0 is the warm enamel core and group 1 the champagne-gold arms.
 */
function makeFacetedStarGeometry({
  outer = 0.7,
  inner = 0.292,
  innerScale = 0.62,
  zCenter = 0.155,
  zInner = 0.075,
  zRim = 0.007,
} = {}) {
  const outline = [];
  for (let k = 0; k < 10; k++) {
    const a = Math.PI / 2 + (k / 10) * TAU;
    const r = k % 2 === 0 ? outer : inner;
    outline.push({
      ox: Math.cos(a) * r,
      oy: Math.sin(a) * r,
      ix: Math.cos(a) * r * innerScale,
      iy: Math.sin(a) * r * innerScale,
    });
  }
  const core = [];
  const metal = [];
  const tri = (arr, a, b, c) => arr.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  const cf = [0, 0, zCenter];
  const cb = [0, 0, -zCenter];
  for (let k = 0; k < 10; k++) {
    const a = outline[k];
    const b = outline[(k + 1) % 10];
    const inF0 = [a.ix, a.iy, zInner], inF1 = [b.ix, b.iy, zInner];
    const inB0 = [a.ix, a.iy, -zInner], inB1 = [b.ix, b.iy, -zInner];
    const outF0 = [a.ox, a.oy, zRim], outF1 = [b.ox, b.oy, zRim];
    const outB0 = [a.ox, a.oy, -zRim], outB1 = [b.ox, b.oy, -zRim];
    // Warm, raised core fan (front + reverse-wound back).
    tri(core, cf, inF0, inF1);
    tri(core, cb, inB1, inB0);
    // Broad champagne-gold arm facets.
    tri(metal, inF0, outF0, outF1);
    tri(metal, inF0, outF1, inF1);
    tri(metal, inB1, outB1, outB0);
    tri(metal, inB1, outB0, inB0);
    // Thin polished rim where the two sides meet.
    tri(metal, outF0, outB0, outB1);
    tri(metal, outF0, outB1, outF1);
  }
  const all = core.concat(metal);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(all, 3));
  geo.computeVertexNormals();
  geo.addGroup(0, core.length / 3, 0);
  geo.addGroup(core.length / 3, metal.length / 3, 1);
  geo.computeBoundingSphere();
  return geo;
}

function makeSnowflakeGeometry(outer = 0.2, inner = 0.072) {
  const s = new THREE.Shape();
  for (let i = 0; i < 12; i++) {
    const a = -Math.PI / 2 + (i / 12) * TAU;
    const r = i % 2 === 0 ? outer : inner;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.02,
    bevelEnabled: true,
    bevelSegments: 1,
    bevelSize: 0.004,
    bevelThickness: 0.004,
    steps: 1,
    curveSegments: 1,
  });
  geo.center();
  return geo;
}

function makeHangingStarGeometry(outer = 0.115, inner = 0.047) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i / 10) * TAU;
    const r = i % 2 === 0 ? outer : inner;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.025,
    bevelEnabled: true,
    bevelSegments: 1,
    bevelSize: 0.006,
    bevelThickness: 0.006,
    steps: 1,
    curveSegments: 1,
  });
  geo.center();
  return geo;
}

function makeMiniGiftGeometry() {
  const body = new RoundedBoxGeometry(0.105, 0.09, 0.105, 2, 0.012);
  const bandA = new THREE.BoxGeometry(0.022, 0.096, 0.112).toNonIndexed();
  const bandB = new THREE.BoxGeometry(0.112, 0.096, 0.022).toNonIndexed();
  return mergeGeometries([body, bandA, bandB], false);
}

function makeMiniBowGeometry() {
  const parts = [];
  const loop = () => {
    const g = new THREE.TorusGeometry(0.05, 0.027, 6, 10, Math.PI);
    g.rotateY(Math.PI / 2);
    return g;
  };
  const left = loop();
  left.translate(-0.052, 0.012, 0);
  left.rotateZ(0.22);
  const right = loop();
  right.translate(0.052, 0.012, 0);
  right.rotateZ(-0.22);
  const knot = new THREE.SphereGeometry(0.03, 7, 5);
  knot.scale(0.85, 0.72, 0.95);
  knot.translate(0, 0.014, 0);
  parts.push(left, right, knot);
  const merged = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  return merged;
}

function patchTreeMaterial(material, uniforms, key, { translucent = false, snow = false, instanceGlow = 0 } = {}) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDissolve = uniforms.uDissolve;
    if (snow) shader.uniforms.uTreeBase = uniforms.uTreeBase;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vTreeWorldPos;")
      .replace(
        "#include <begin_vertex>",
        [
          "#include <begin_vertex>",
          "#ifdef USE_INSTANCING",
          "  vTreeWorldPos = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;",
          "#else",
          "  vTreeWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;",
          "#endif",
        ].join("\n"),
      );
    if (snow) {
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nattribute float aSnowExposure; varying vec3 vTreeWorldNormal; varying float vTreeBranchUp; varying float vTreeSnowExposure;",
        )
        .replace(
          "#include <beginnormal_vertex>",
          [
            "#include <beginnormal_vertex>",
            "vTreeSnowExposure = aSnowExposure;",
            "#ifdef USE_INSTANCING",
            "  vTreeWorldNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);",
            "  vTreeBranchUp = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * vec3(0.0, 1.0, 0.0)).y;",
            "#else",
            "  vTreeWorldNormal = normalize(mat3(modelMatrix) * objectNormal);",
            "  vTreeBranchUp = 0.0;",
            "#endif",
          ].join("\n"),
        );
    }
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        [
          "#include <common>",
          "varying vec3 vTreeWorldPos;",
          "uniform float uDissolve;",
          "float treeDisHash(vec3 p){ return fract(sin(dot(floor(p), vec3(12.9898, 78.233, 37.719))) * 43758.5453); }",
        ].join("\n"),
      )
      .replace(
        "#include <clipping_planes_fragment>",
        [
          "#include <clipping_planes_fragment>",
          "{ float dNoise = treeDisHash(vTreeWorldPos * 10.0) * 0.62 + treeDisHash(vTreeWorldPos * 31.0 + 2.1) * 0.38;",
          "  if (dNoise < uDissolve) discard; }",
        ].join("\n"),
      );
    if (snow) {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          [
            "#include <common>",
            "varying vec3 vTreeWorldNormal; varying float vTreeBranchUp; varying float vTreeSnowExposure;",
            "uniform float uTreeBase;",
            "float treeSnowHash(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }",
            "float treeSnowNoise(vec3 p){",
            "  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);",
            "  float a = treeSnowHash(i), b = treeSnowHash(i + vec3(1,0,0)), c = treeSnowHash(i + vec3(0,1,0)), d = treeSnowHash(i + vec3(1,1,0));",
            "  float e = treeSnowHash(i + vec3(0,0,1)), g = treeSnowHash(i + vec3(1,0,1)), h = treeSnowHash(i + vec3(0,1,1)), k = treeSnowHash(i + vec3(1,1,1));",
            "  return mix(mix(mix(a,b,f.x), mix(c,d,f.x), f.y), mix(mix(e,g,f.x), mix(h,k,f.x), f.y), f.z);",
            "}",
            "float treeCrownSnowR(float yy){ float t = clamp((yy - 0.76) / (8.16 - 0.76), 0.0, 1.0); return 3.08 * pow(1.0 - t, 0.88) + 0.13; }",
            "float treeGarlandGlow(vec3 p){",
            "  float yy = p.y - uTreeBase; float t = clamp((yy - 0.96) / (8.16 - 1.12), 0.0, 1.0);",
            "  float rr = treeCrownSnowR(yy) * 0.97 + 0.15; float a = atan(p.x, p.z); float best = 20.0;",
            "  for (int i = 0; i < 4; i++) {",
            "    float ph = i == 0 ? 0.15 : i == 1 ? 2.3 : i == 2 ? 4.45 : 5.35;",
            "    float turns = i < 3 ? 2.35 : -2.2;",
            "    float d = abs(mod(a - (ph + t * turns * 6.2831853) + 3.14159265, 6.2831853) - 3.14159265);",
            "    best = min(best, d * rr);",
            "  }",
            "  return exp(-best * best / 0.055);",
            "}",
          ].join("\n"),
        )
        .replace(
          "#include <metalnessmap_fragment>",
          [
            "#include <metalnessmap_fragment>",
            "float treeHeight = clamp((vTreeWorldPos.y - uTreeBase - 0.76) / 7.4, 0.0, 1.0);",
            "vec3 treeWN = normalize(vTreeWorldNormal);",
            "float treeUp = smoothstep(-0.15, 0.8, treeWN.y) * 0.6 + smoothstep(-0.05, 0.7, vTreeBranchUp) * 0.4;",
            "float treeNoise = treeSnowNoise(vTreeWorldPos * 1.4 + vec3(3.7, 1.2, 5.1)) * 0.7 + treeSnowNoise(vTreeWorldPos * 3.3 - vec3(1.1, 2.4, 4.7)) * 0.3;",
            "float treeAmount = treeUp * 0.48 + vTreeSnowExposure * 0.24 + treeHeight * 0.06 + (treeNoise - 0.5) * 0.8 - 0.23;",
            "float treeSnowMask = smoothstep(0.34, 0.6, treeAmount);",
            "vec3 treeSnowColor = mix(vec3(0.6, 0.66, 0.66), vec3(0.88, 0.9, 0.86), smoothstep(0.35, 0.85, treeSnowMask));",
            "diffuseColor.rgb = mix(diffuseColor.rgb, treeSnowColor, treeSnowMask);",
            "roughnessFactor = mix(roughnessFactor, 0.97, treeSnowMask);",
            "metalnessFactor = mix(metalnessFactor, 0.0, treeSnowMask);",
            "float treeGlow = treeGarlandGlow(vTreeWorldPos);",
          ].join("\n"),
        )
        .replace(
          "#include <emissivemap_fragment>",
          [
            "#include <emissivemap_fragment>",
            "totalEmissiveRadiance += vec3(1.0, 0.68, 0.34) * (0.045 + treeHeight * 0.036 + treeGlow * 0.1 + treeSnowMask * 0.055);",
          ].join("\n"),
        );
    }
    if (translucent) {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <lights_fragment_end>",
        [
          "#include <lights_fragment_end>",
          "{ vec3 tv = normalize(cameraPosition - vTreeWorldPos);",
          "  vec3 tl = normalize(vec3(-0.43, 0.72, 0.54));",
      "  float trans = pow(clamp(dot(tv, tl), 0.0, 1.0), 1.9);",
      "  reflectedLight.directDiffuse += diffuseColor.rgb * vec3(0.16, 0.28, 0.14) * trans * 0.5; }",
        ].join("\n"),
      );
    }
    if (instanceGlow > 0) {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        ["#include <emissivemap_fragment>", `totalEmissiveRadiance += vColor.rgb * ${instanceGlow.toFixed(3)};`].join("\n"),
      );
    }
  };
  material.customProgramCacheKey = () => `starlit-tree-${key}-${translucent ? "t" : "s"}${snow ? "-snow" : ""}${instanceGlow ? `-c${instanceGlow.toFixed(2)}` : ""}`;
  return material;
}

function makeNeedleGeometry(radialSegments) {
  const g = new THREE.ConeGeometry(0.5, 1, radialSegments, 1, true);
  g.translate(0, 0.5, 0);
  return g;
}

function evalBranch(branch, u) {
  const count = branch.pts.length - 1;
  const f = clamp(u, 0, 1) * count;
  const i = Math.min(count - 1, Math.floor(f));
  const a = branch.pts[i];
  const b = branch.pts[i + 1];
  const t = f - i;
  return { p: a.clone().lerp(b, t), tangent: b.clone().sub(a).normalize() };
}

function appendBranch(branches, pts, r0, r1, level, weight) {
  const b = { pts, r0, r1, level, weight, length: 0 };
  for (let i = 1; i < pts.length; i++) b.length += pts[i].distanceTo(pts[i - 1]);
  branches.push(b);
  return b;
}

function buildSkeleton(seed) {
  const rng = mulberry32(seed);
  const branches = [];
  const trunkPts = [];
  const trunkAt = (y) => {
    const t = clamp((y + 0.35) / (TRUNK_TOP + 0.35), 0, 1);
    return new THREE.Vector3(
      0.055 * Math.sin(y * 0.52 + 0.6) * (1 - t * 0.35),
      y,
      0.04 * Math.sin(y * 0.38 + 1.2) * (1 - t * 0.35),
    );
  };
  for (let i = 0; i <= 14; i++) {
    const y = -0.35 + (i / 14) * (TRUNK_TOP + 0.35);
    trunkPts.push(trunkAt(y));
  }
  appendBranch(branches, trunkPts, 0.34, 0.055, 0, 0.05);

  const sideRng = rng;
  for (let level = 0; level < 16; level++) {
    const y0 = 0.93 + level * 0.472;
    const t = clamp((y0 - 0.78) / (TOP_Y - 0.78), 0, 1);
    const baseR = crownRadius(y0);
    const count = Math.max(5, Math.round(lerp(11.4, 5.1, t) * (0.9 + rng() * 0.2)));
    const phase = level * 2.39996323 + rng() * 0.18;
    for (let i = 0; i < count; i++) {
      const az = phase + (i / count) * TAU + (rng() - 0.5) * 0.26;
      const len = baseR * (0.8 + rng() * 0.25) * (i % 3 === 0 ? 0.86 : 1);
      const droop = (0.28 + 0.43 * (1 - t)) * (0.72 + rng() * 0.45);
      const up = 0.09 + rng() * 0.12 + t * 0.045;
      const bend = (rng() - 0.5) * 0.32;
      const base = trunkAt(y0);
      const pts = [];
      for (let s = 0; s <= 7; s++) {
        const u = s / 7;
        const theta = az + bend * Math.sin(u * Math.PI * 0.88);
        const rr = len * Math.pow(Math.sin(u * Math.PI * 0.5), 0.9);
        pts.push(new THREE.Vector3(base.x + Math.cos(theta) * rr, y0 + up * u - droop * u * u, base.z + Math.sin(theta) * rr));
      }
      const primary = appendBranch(branches, pts, 0.048 + (1 - t) * 0.015, 0.009, 1, len * 0.75);

      const ns = Math.max(3, Math.round(lerp(5.2, 3.2, t) + (rng() - 0.5) * 1.2));
      for (let k = 0; k < ns; k++) {
        const s = clamp(0.19 + ((k + 0.45) / ns) * 0.7 + (rng() - 0.5) * 0.08, 0.15, 0.94);
        const { p, tangent } = evalBranch(primary, s);
        const side = k % 2 === 0 ? 1 : -1;
        const thetaBase = Math.atan2(p.z, p.x);
        const theta = thetaBase + side * (0.58 + rng() * 0.38);
        const dir = new THREE.Vector3(Math.cos(theta), 0, Math.sin(theta));
        const sideLen = len * (0.2 + 0.14 * Math.sin(Math.PI * s)) * (0.82 + rng() * 0.35);
        const e = p.clone().addScaledVector(dir, sideLen);
        e.y -= (0.055 + 0.11 * (1 - t)) * (0.65 + rng() * 0.5);
        const m1 = p.clone().lerp(e, 0.45);
        m1.y += 0.018 + rng() * 0.016;
        const m2 = p.clone().lerp(e, 0.76);
        m2.y -= 0.012 + rng() * 0.02;
        const sideBranch = appendBranch(branches, [p.clone(), m1, m2, e], 0.02, 0.0045, 2, sideLen * 1.0);

        const nt = 2;
        for (let j = 0; j < nt; j++) {
          const q = 0.32 + j * 0.28 + rng() * 0.1;
          const ep = evalBranch(sideBranch, q);
          const turn = side * (j === 0 ? 1 : -1) * (0.58 + rng() * 0.32);
          const twDir = new THREE.Vector3(
            Math.cos(theta + turn),
            0,
            Math.sin(theta + turn),
          );
          twDir.addScaledVector(ep.tangent, 0.3).normalize();
          const twLen = sideLen * (0.26 + rng() * 0.17);
          const q2 = ep.p.clone().addScaledVector(twDir, twLen * 0.58);
          q2.y -= 0.02 + rng() * 0.02;
          const q3 = ep.p.clone().addScaledVector(twDir, twLen);
          q3.y -= 0.045 + rng() * 0.035;
          appendBranch(branches, [ep.p.clone(), q2, q3], 0.01, 0.002, 3, twLen * 1.22);
        }
      }
    }
  }
  return branches;
}

function sampleNeedleData(branches, seed) {
  const rng = mulberry32(seed);
  const totalWeight = branches.reduce((sum, b) => sum + (b.level > 0 ? b.weight : 0), 0);
  const cumulative = [];
  let sum = 0;
  for (const b of branches) {
    if (b.level > 0) sum += b.weight;
    cumulative.push(sum);
  }
  const pickBranch = () => {
    const r = rng() * sum;
    let lo = 0;
    let hi = cumulative.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cumulative[mid] < r) lo = mid + 1;
      else hi = mid;
    }
    return Math.max(1, lo);
  };
  const matrices = new Float32Array(NEEDLE_CANDIDATES * 16);
  const colors = new Float32Array(NEEDLE_CANDIDATES * 3);
  const anchors = new Float32Array(NEEDLE_CANDIDATES * 3);
  const exposures = new Float32Array(NEEDLE_CANDIDATES);
  const palette = [0x0e3027, 0x123b2d, 0x184632, 0x214e38, 0x2c583d, 0x3d6243, 0x506b47].map((h) => new THREE.Color(h));
  const dummy = new THREE.Object3D();
  const n1 = new THREE.Vector3();
  const n2 = new THREE.Vector3();
  const perp = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const col = new THREE.Color();
  for (let i = 0; i < NEEDLE_CANDIDATES; i++) {
    const b = branches[pickBranch()];
    const isPrimary = b.level === 1;
    const u = isPrimary ? 0.06 + 0.9 * Math.sqrt(rng()) : rng();
    const { p, tangent } = evalBranch(b, u);
    const ref = Math.abs(tangent.y) > 0.92 ? new THREE.Vector3(1, 0, 0) : UP;
    n1.crossVectors(tangent, ref).normalize();
    n2.crossVectors(tangent, n1).normalize();
    const az = rng() * TAU;
    perp.copy(n1).multiplyScalar(Math.cos(az)).addScaledVector(n2, Math.sin(az));
    const along = 0.08 + rng() * 0.22;
    dir.copy(perp).addScaledVector(tangent, along);
    dir.y += 0.04 + rng() * 0.1;
    dir.normalize();
    const len = (b.level === 3 ? 0.12 : 0.14) + rng() * 0.11;
    const thickness = 0.036 + rng() * 0.018;
    dummy.position.copy(p).addScaledVector(perp, 0.008 + rng() * 0.008);
    dummy.quaternion.setFromUnitVectors(UP, dir);
    dummy.scale.set(thickness, len, thickness);
    dummy.updateMatrix();
    dummy.matrix.toArray(matrices, i * 16);
    anchors[i * 3] = dummy.position.x;
    anchors[i * 3 + 1] = dummy.position.y;
    anchors[i * 3 + 2] = dummy.position.z;

    const radial = clamp(Math.hypot(p.x, p.z) / Math.max(0.3, crownRadius(p.y)), 0, 1);
    const height = clamp((p.y - FLOOR_Y) / (TOP_Y - FLOOR_Y), 0, 1);
    exposures[i] = clamp(radial * 0.68 + height * 0.32, 0, 1);
    const ci = Math.min(palette.length - 1, Math.floor((radial * 0.58 + height * 0.28 + rng() * 0.32) * palette.length));
    col.copy(palette[ci]);
    if (rng() < 0.07) col.lerp(new THREE.Color(0x7c7640), 0.35);
    col.multiplyScalar((0.74 + radial * 0.34 + height * 0.08) * (0.9 + rng() * 0.16));
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  return { matrices, colors, anchors, exposures, totalWeight };
}

function fillInstanced(mesh, matrices, colors, count) {
  for (let i = 0; i < count; i++) mesh.setMatrixAt(i, new THREE.Matrix4().fromArray(matrices, i * 16));
  if (colors) {
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      c.setRGB(colors[i * 3], colors[i * 3 + 1], colors[i * 3 + 2]);
      mesh.setColorAt(i, c);
    }
    mesh.instanceColor.needsUpdate = true;
  }
  mesh.instanceMatrix.needsUpdate = true;
}

export class Tree {
  constructor({ scene, textures, tier = "high", glowTexture }) {
    this.scene = scene;
    this.textures = textures;
    this.tier = tier;
    this.glowTexture = glowTexture;
    this.root = new THREE.Group();
    this.root.name = "hero-christmas-tree";
    this.root.position.set(0, TREE_BASE, 0);
    scene.add(this.root);
    this.solidRoot = new THREE.Group();
    this.solidRoot.name = "tree-solid";
    this.root.add(this.solidRoot);
    this.uniforms = {
      uTime: { value: 0 },
      uReveal: { value: 1.25 },
      uPower: { value: 1 },
      uDissolve: { value: 0 },
      uDpr: { value: 1 },
      uTreeBase: { value: TREE_BASE },
    };
    this._time = 0;
    this.tierCfg = null;
    this.initials = { reveal: 1.25, power: 1 };
    this.ornamentPick = [];
    this.magicExtras = [];
    this._build();
    this.setTier(tier);
    this.update(0);
  }

  _build() {
    const seed = 0x5a17c0de;
    const rng = mulberry32(seed ^ 0x991a);
    const branches = buildSkeleton(seed);
    this.branches = branches;
    const data = sampleNeedleData(branches, 0x1a2b3c4d);
    this.needleMatrices = data.matrices;
    this.needleColors = data.colors;
    this.needlePositions = data.anchors;
    this.branchCount = branches.length;

    // --- Needle instances -------------------------------------------------
    const needleMat = patchTreeMaterial(
      new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0,
      side: THREE.DoubleSide,
      envMapIntensity: 0.06,
      }),
      this.uniforms,
      "needle",
      { translucent: true, snow: true },
    );
    this.needleMat = needleMat;
    this.needleGeometry = makeNeedleGeometry(3);
    this.needleGeometry.setAttribute("aSnowExposure", new THREE.InstancedBufferAttribute(data.exposures, 1));
    this.needleHigh = new THREE.InstancedMesh(this.needleGeometry, needleMat, NEEDLE_CANDIDATES);
    this.needleHigh.name = "needles-3d";
    this.needleLow = new THREE.InstancedMesh(makeNeedleGeometry(2), needleMat, NEEDLE_CANDIDATES);
    this.needleLow.geometry.setAttribute("aSnowExposure", new THREE.InstancedBufferAttribute(data.exposures, 1));
    this.needleLow.name = "needles-simplified";
    for (const mesh of [this.needleHigh, this.needleLow]) {
      fillInstanced(mesh, data.matrices, data.colors, NEEDLE_CANDIDATES);
      mesh.frustumCulled = false;
      // The full needle field is deliberately not rendered into the shadow map:
      // 118k instanced blades would double the scene cost. A sparse real-needle
      // caster below supplies the dappled shadow at a fraction of the cost.
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      this.solidRoot.add(mesh);
    }
    this.needleShadow = new THREE.InstancedMesh(
      this.needleGeometry,
      new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }),
      16000,
    );
    this.needleShadow.name = "needle-shadow-caster";
    fillInstanced(this.needleShadow, data.matrices, null, 16000);
    this.needleShadow.frustumCulled = false;
    this.needleShadow.castShadow = true;
    this.needleShadow.receiveShadow = false;
    this.solidRoot.add(this.needleShadow);

    // --- Branch stems, instanced tapered cylinders -------------------------
    const segs = [];
    for (const b of branches) {
      // The branch lattice is an invisible support for the needle clusters;
      // only the trunk shows through so no brown spokes break the full crown.
      if (b.level >= 1) continue;
      for (let i = 1; i < b.pts.length; i++) {
        const p0 = b.pts[i - 1];
        const p1 = b.pts[i];
        if (p0.y > 1.35) continue;
        const mid = p0.clone().add(p1).multiplyScalar(0.5);
        const dir = p1.clone().sub(p0);
        const len = dir.length();
        if (len < 0.0001) continue;
        const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize());
        const r = lerp(b.r0, b.r1, (i - 0.5) / (b.pts.length - 1));
        const slim = b.level === 2 ? 0.62 : 1;
        const m = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(r * slim, len * 1.04, r * slim));
        segs.push(m);
      }
    }
    const bark = this.textures.bark;
    const stemMat = patchTreeMaterial(
      new THREE.MeshStandardMaterial({
        map: bark.map,
        normalMap: bark.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: bark.roughnessMap,
        roughness: 0.92,
        metalness: 0,
        color: 0x5b4330,
        envMapIntensity: 0.22,
      }),
      this.uniforms,
      "stem",
    );
    this.stemMat = stemMat;
    this.stemMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 5, 1, true), stemMat, segs.length);
    this.stemMesh.name = "branch-stems";
    segs.forEach((m, i) => this.stemMesh.setMatrixAt(i, m));
    this.stemMesh.instanceMatrix.needsUpdate = true;
    this.stemMesh.frustumCulled = false;
    this.stemMesh.castShadow = true;
    this.stemCount = segs.length;
    this.solidRoot.add(this.stemMesh);

    // --- Ornaments --------------------------------------------------------
    this._buildOrnaments(rng);

    // --- Tree lights ------------------------------------------------------
    this._buildLights(rng);

    // --- Star topper ------------------------------------------------------
    this._buildStar();

    // --- Extra magic sample positions ------------------------------------
    this.magicExtras.push({ x: 0, y: STAR_Y, z: 0, weight: 0.012 });
    this._initSway();
  }

  _initSway() {
    this.swayGroups = [];
    const add = (mesh, amp, rot, phase) => {
      if (!mesh) return;
      this.swayGroups.push({ mesh, base: mesh.instanceMatrix.array.slice(), amp, rot, phase });
    };
    for (const key of ["metal", "lacquer", "frost", "pearl", "glassTrans", "glassCheap"]) {
      add(this.ornamentMeshes[key], 0.018, 0.035, 0.7 + this.swayGroups.length * 0.31);
    }
    add(this.crystalMeshes[0], 0.028, 0.055, 2.1);
    add(this.crystalMeshes[1], 0.028, 0.055, 2.1);
    add(this.bellMesh, 0.026, 0.05, 3.3);
    add(this.snowflakeMesh, 0.04, 0.06, 4.7);
    add(this.smallStarMesh, 0.032, 0.055, 5.5);
    add(this.miniGiftMesh, 0.026, 0.045, 6.4);
    add(this.miniLanternMeshes[0], 0.03, 0.05, 7.1);
    add(this.miniLanternMeshes[1], 0.03, 0.05, 7.1);
    for (const bow of this.bowMeshes) add(bow, 0.03, 0.05, 8.2);
  }

  _updateSway(time) {
    if (!this.solidRoot.visible) return;
    for (const set of this.swayGroups) {
      const mesh = set.mesh;
      if (!mesh.visible) continue;
      const n = mesh.count;
      const arr = mesh.instanceMatrix.array;
      const base = set.base;
      for (let i = 0; i < n; i++) {
        const o = i * 16;
        for (let k = 0; k < 16; k++) arr[o + k] = base[o + k];
        const p = set.phase + i * 1.6180339;
        const angle = Math.sin(time * 0.85 + p) * set.rot + Math.sin(time * 0.37 + p * 1.7) * set.rot * 0.35;
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        const c0x = base[o], c0y = base[o + 1], c0z = base[o + 2];
        const c1x = base[o + 4], c1y = base[o + 5], c1z = base[o + 6];
        arr[o] = c0x * c + c1x * s;
        arr[o + 1] = c0y * c + c1y * s;
        arr[o + 2] = c0z * c + c1z * s;
        arr[o + 4] = -c0x * s + c1x * c;
        arr[o + 5] = -c0y * s + c1y * c;
        arr[o + 6] = -c0z * s + c1z * c;
        arr[o + 12] = base[o + 12] + Math.sin(time * 0.7 + p * 1.23) * set.amp;
        arr[o + 14] = base[o + 14] + Math.cos(time * 0.52 + p) * set.amp * 0.55;
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  _buildOrnaments(rng) {
    const gold = 0xffd477;
    const pine = 0x124b35;
    const snowWhite = 0xf5f3ea;
    const christmasRed = 0x922b40;
    const midnightBlue = 0x071c30;
    const finishes = {
      metal: { mat: "metal", colors: [gold, 0xf2bd5c, 0xe1a14a, 0xffe6a6], count: 0 },
      lacquer: { mat: "lacquer", colors: [pine, 0x1d6047, christmasRed, 0xa83b50], count: 0 },
      frost: { mat: "frost", colors: [snowWhite, 0xe6e8e3, 0xcbd9e0], count: 0 },
      pearl: { mat: "pearl", colors: [snowWhite, 0xfff3db, 0xf0dfc5], count: 0 },
      glass: { mat: "glass", colors: [0xdbe9ee, gold, snowWhite], count: 0 },
    };
    const finishNames = ["metal", "metal", "metal", "pearl", "lacquer", "metal", "frost", "metal", "lacquer", "metal", "glass"];
    const groups = { metal: [], lacquer: [], frost: [], pearl: [], glass: [] };
    for (let i = 0; i < 60; i++) {
      const y = 1.05 + Math.pow(i / 60, 1.55) * 6.45 + (rng() - 0.5) * 0.16;
      const theta = i * 2.39996323 + 0.7 + rng() * 0.2;
      const interior = rng() < 0.15 ? 0.72 : 1;
      const radius = (crownRadius(y) * (0.82 + rng() * 0.14) + 0.08) * interior;
      const pos = new THREE.Vector3(Math.sin(theta) * radius, y, Math.cos(theta) * radius);
      const size = (0.103 + rng() * 0.067) * (0.86 + (1 - y / TOP_Y) * 0.15);
      const finish = finishNames[Math.floor(rng() * finishNames.length)];
      const palette = finishes[finish].colors;
      groups[finish].push({ pos, size, color: palette[Math.floor(rng() * palette.length)], rotation: rng() * TAU });
    }
    const capData = [];
    const makeInstanced = (items, mat, count, addCaps = true) => {
      const m = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 22, 16), mat, Math.max(1, count));
      m.name = `ornaments-${mat.name}`;
      const d = new THREE.Object3D();
      items.forEach((it, i) => {
        d.position.copy(it.pos);
        d.rotation.set(0, it.rotation, 0);
        d.scale.set(it.size, it.size * 1.06, it.size);
        d.updateMatrix();
        m.setMatrixAt(i, d.matrix);
        const c = new THREE.Color(it.color);
        c.multiplyScalar(0.85 + rng() * 0.18);
        m.setColorAt(i, c);
        if (addCaps) capData.push({ pos: it.pos, size: it.size, color: it.color });
      });
      m.count = Math.min(count, items.length);
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.castShadow = true;
      m.frustumCulled = false;
      this.solidRoot.add(m);
      return m;
    };
    let physicalIndex = 0;
    const physical = (opts, options = {}) => patchTreeMaterial(new THREE.MeshPhysicalMaterial(opts), this.uniforms, `orn-${opts.name || physicalIndex++}`, options);
    const metalMat = physical({ color: 0xffffff, metalness: 0.97, roughness: 0.34, clearcoat: 0.15, clearcoatRoughness: 0.22, envMapIntensity: 0.65, emissive: 0xffc06a, emissiveIntensity: 0.42 }, { instanceGlow: 0.55 });
    metalMat.name = "metal";
    const lacquerMat = physical({ color: 0xffffff, metalness: 0.12, roughness: 0.28, clearcoat: 0.55, clearcoatRoughness: 0.18, envMapIntensity: 0.55, emissive: 0xb9853d, emissiveIntensity: 0.24 }, { instanceGlow: 0.6 });
    lacquerMat.name = "lacquer";
    const frostMat = physical({ color: 0xffffff, metalness: 0, roughness: 0.72, sheen: 0.4, sheenRoughness: 0.8, envMapIntensity: 0.25, emissive: 0xd8be8c, emissiveIntensity: 0.16 }, { instanceGlow: 0.35 });
    frostMat.name = "frost";
    const pearlMat = physical({ color: 0xffffff, metalness: 0.16, roughness: 0.33, clearcoat: 0.5, clearcoatRoughness: 0.2, iridescence: 0.32, iridescenceIOR: 1.32, envMapIntensity: 0.55, emissive: 0xffdfae, emissiveIntensity: 0.26 }, { instanceGlow: 0.45 });
    pearlMat.name = "pearl";
    const glassTrans = patchTreeMaterial(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        metalness: 0,
        roughness: 0.045,
        transmission: 0.94,
        thickness: 0.35,
        ior: 1.45,
        envMapIntensity: 0.7,
        emissive: 0xffd8a0,
        emissiveIntensity: 0.15,
        specularIntensity: 0.9,
        clearcoat: 0.4,
      }),
      this.uniforms,
      "orn-glass-trans",
      { instanceGlow: 0.3 },
    );
    glassTrans.name = "glass-physical";
    const glassCheap = physical({
      color: 0xffffff,
      metalness: 0.08,
      roughness: 0.08,
      transparent: true,
      opacity: 0.5,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
      envMapIntensity: 0.7,
      emissive: 0xffd8a0,
      emissiveIntensity: 0.15,
      depthWrite: false,
    }, { instanceGlow: 0.32 });
    glassCheap.name = "glass-cheap";

    this.ornamentMeshes = {
      metal: makeInstanced(groups.metal, metalMat, groups.metal.length),
      lacquer: makeInstanced(groups.lacquer, lacquerMat, groups.lacquer.length),
      frost: makeInstanced(groups.frost, frostMat, groups.frost.length),
      pearl: makeInstanced(groups.pearl, pearlMat, groups.pearl.length),
      glassTrans: makeInstanced(groups.glass, glassTrans, groups.glass.length),
      glassCheap: makeInstanced(groups.glass, glassCheap, groups.glass.length, false),
    };
    this.ornamentTotal = 60;
    this.ornamentPositions = Object.values(groups).flat().map((g) => ({ x: g.pos.x, y: g.pos.y, z: g.pos.z, weight: 0.03 }));

    // Gold caps and hanger loops share transforms with the baubles.
    const capMat = patchTreeMaterial(new THREE.MeshStandardMaterial({ color: 0xd6aa62, metalness: 0.9, roughness: 0.36, envMapIntensity: 0.58, emissive: 0xb9853d, emissiveIntensity: 0.2 }), this.uniforms, "cap");
    this.capMat = capMat;
    const capGeo = new THREE.CylinderGeometry(0.22, 0.26, 0.2, 10);
    capGeo.translate(0, 1.07, 0);
    const loopGeo = new THREE.TorusGeometry(0.115, 0.025, 6, 12);
    loopGeo.translate(0, 1.22, 0);
    this.capMesh = new THREE.InstancedMesh(capGeo, capMat, Math.max(1, capData.length));
    this.loopMesh = new THREE.InstancedMesh(loopGeo, capMat, Math.max(1, capData.length));
    capData.forEach((it, i) => {
      const d = new THREE.Object3D();
      d.position.copy(it.pos);
      d.scale.setScalar(it.size);
      d.updateMatrix();
      this.capMesh.setMatrixAt(i, d.matrix);
      this.loopMesh.setMatrixAt(i, d.matrix);
    });
    this.capMesh.instanceMatrix.needsUpdate = true;
    this.loopMesh.instanceMatrix.needsUpdate = true;
    this.capMesh.castShadow = this.loopMesh.castShadow = true;
    this.capMesh.frustumCulled = this.loopMesh.frustumCulled = false;
    this.solidRoot.add(this.capMesh, this.loopMesh);
    this.capCount = capData.length;

    // Crystal drops: elongated octahedra with gold caps, placed like winter jewels.
    const crystalGroup = [];
    for (let i = 0; i < 14; i++) {
      const y = 1.1 + Math.pow(i / 14, 1.5) * 6.1 + (rng() - 0.5) * 0.2;
      const theta = i * 2.39996323 + 2.7;
      const radius = crownRadius(y) * (0.88 + rng() * 0.08) + 0.045;
      crystalGroup.push({
        pos: new THREE.Vector3(Math.sin(theta) * radius, y, Math.cos(theta) * radius),
        size: 0.131 + rng() * 0.05,
        rot: rng() * TAU,
        tilt: (rng() - 0.5) * 0.35,
      });
    }
    const crystalGeo = new THREE.OctahedronGeometry(1, 0);
    const crystalTransMat = physical({
      color: 0xf5f3ea,
      metalness: 0,
      roughness: 0.03,
      transmission: 0.97,
      thickness: 0.28,
      ior: 1.6,
      envMapIntensity: 1.7,
      specularIntensity: 1,
      flatShading: true,
    });
    crystalTransMat.name = "crystal-physical";
    const crystalCheapMat = physical({
      color: 0xf5f3ea,
      metalness: 0.2,
      roughness: 0.08,
      clearcoat: 1,
      envMapIntensity: 1.5,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      flatShading: true,
    });
    crystalCheapMat.name = "crystal-cheap";
    const crystalMats = [patchTreeMaterial(crystalTransMat, this.uniforms, "crystal-trans"), patchTreeMaterial(crystalCheapMat, this.uniforms, "crystal-cheap")];
    this.crystalMeshes = crystalMats.map((mat, mi) => {
      const mesh = new THREE.InstancedMesh(crystalGeo, mat, crystalGroup.length);
      mesh.name = mi === 0 ? "crystal-transmission" : "crystal-cheap";
      const d = new THREE.Object3D();
      crystalGroup.forEach((g, i) => {
        d.position.copy(g.pos);
        d.rotation.set(g.tilt, g.rot, 0.15 * Math.sin(i));
        d.scale.set(g.size * 0.72, g.size * 1.85, g.size * 0.72);
        d.updateMatrix();
        mesh.setMatrixAt(i, d.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = false;
      mesh.frustumCulled = false;
      this.solidRoot.add(mesh);
      return mesh;
    });
    this.crystalPositions = crystalGroup.map((g) => ({ x: g.pos.x, y: g.pos.y, z: g.pos.z, weight: 0.02 }));

    // Brass bells tucked into the boughs.
    const bellPts = [
      [0.17, 0.56], [0.27, 0.45], [0.33, 0.2], [0.44, -0.04], [0.5, -0.26],
      [0.4, -0.32], [0.15, -0.24], [0.07, -0.1],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const bellGeo = new THREE.LatheGeometry(bellPts, 14);
    const bellMat = physical({ color: 0xffd477, metalness: 0.72, roughness: 0.32, envMapIntensity: 0.7, emissive: 0xffb44d, emissiveIntensity: 0.4, side: THREE.DoubleSide });
    bellMat.name = "bell";
    const bellItems = [];
    for (let i = 0; i < 24; i++) {
      const y = 1.1 + Math.pow(i / 24, 1.55) * 6.15 + (rng() - 0.5) * 0.2;
      const theta = i * 2.39996323 + 4.2;
      const r = crownRadius(y) * (0.86 + rng() * 0.07) + 0.06;
      bellItems.push({ pos: new THREE.Vector3(Math.sin(theta) * r, y, Math.cos(theta) * r), s: 0.225 + rng() * 0.075, rot: rng() * 0.5 - 0.25 });
    }
    this.bellMesh = new THREE.InstancedMesh(bellGeo, bellMat, bellItems.length);
    this.bellMesh.name = "brass-bells";
    bellItems.forEach((it, i) => {
      const d = new THREE.Object3D();
      d.position.copy(it.pos);
      d.rotation.z = it.rot;
      d.scale.setScalar(it.s);
      d.updateMatrix();
      this.bellMesh.setMatrixAt(i, d.matrix);
    });
    this.bellMesh.instanceMatrix.needsUpdate = true;
    this.bellMesh.castShadow = true;
    this.bellMesh.frustumCulled = false;
    this.solidRoot.add(this.bellMesh);
    this.bellCount = bellItems.length;

    // Frosted six-point snowflakes hang between the larger baubles.
    const snowflakeMat = patchTreeMaterial(
      new THREE.MeshPhysicalMaterial({
        color: 0xf5f3ea,
        metalness: 0.05,
        roughness: 0.3,
        clearcoat: 0.7,
        clearcoatRoughness: 0.2,
      envMapIntensity: 0.5,
        emissive: 0xd8be8c,
      emissiveIntensity: 0.14,
        side: THREE.DoubleSide,
      }),
      this.uniforms,
      "snowflake",
    );
    const snowflakeItems = [];
    for (let i = 0; i < 24; i++) {
      const y = 1.08 + Math.pow(i / 24, 1.55) * 6.25 + (rng() - 0.5) * 0.2;
      const theta = i * 2.39996323 + 5.6;
      const r = crownRadius(y) * (0.92 + rng() * 0.05) + 0.05;
      snowflakeItems.push({
        pos: new THREE.Vector3(Math.sin(theta) * r, y, Math.cos(theta) * r),
        s: 1.25 + rng() * 0.5625,
        ry: rng() * TAU,
        tilt: (rng() - 0.5) * 0.5,
      });
    }
    this.snowflakeMesh = new THREE.InstancedMesh(makeSnowflakeGeometry(), snowflakeMat, snowflakeItems.length);
    this.snowflakeMesh.name = "frosted-snowflake-pendants";
    snowflakeItems.forEach((it, i) => {
      const d = new THREE.Object3D();
      d.position.copy(it.pos);
      d.rotation.set(it.tilt, it.ry, 0.2 * Math.sin(i));
      d.scale.setScalar(it.s);
      d.updateMatrix();
      this.snowflakeMesh.setMatrixAt(i, d.matrix);
    });
    this.snowflakeMesh.instanceMatrix.needsUpdate = true;
    this.snowflakeMesh.castShadow = false;
    this.snowflakeMesh.frustumCulled = false;
    this.solidRoot.add(this.snowflakeMesh);
    this.snowflakeCount = snowflakeItems.length;
    this.magicExtras.push(...snowflakeItems.map((g) => ({ x: g.pos.x, y: g.pos.y, z: g.pos.z, weight: 0.018 })));

    // Small five-point gold stars add warm glints without touching the
    // deliberately unchanged count of 60 larger baubles.
    const starOrnamentMat = physical({
      color: 0xffd477,
      metalness: 0.55,
      roughness: 0.36,
      envMapIntensity: 0.55,
      emissive: 0xffb650,
      emissiveIntensity: 0.6,
      side: THREE.DoubleSide,
    });
    starOrnamentMat.name = "hanging-star";
    const starItems = [];
    for (let i = 0; i < 18; i++) {
      const y = 1.1 + Math.pow(i / 18, 1.55) * 6.2 + (rng() - 0.5) * 0.2;
      const theta = i * 2.39996323 + 3.1;
      const r = crownRadius(y) * (0.91 + rng() * 0.06) + 0.06;
      starItems.push({
        pos: new THREE.Vector3(Math.sin(theta) * r, y, Math.cos(theta) * r),
        s: 1.0625 + rng() * 0.5,
        ry: rng() * TAU,
        tilt: (rng() - 0.5) * 0.35,
      });
    }
    this.smallStarMesh = new THREE.InstancedMesh(makeHangingStarGeometry(), starOrnamentMat, starItems.length);
    this.smallStarMesh.name = "gold-hanging-stars";
    starItems.forEach((it, i) => {
      const d = new THREE.Object3D();
      d.position.copy(it.pos);
      d.rotation.set(it.tilt, it.ry, 0.15 * Math.sin(i));
      d.scale.setScalar(it.s);
      d.updateMatrix();
      this.smallStarMesh.setMatrixAt(i, d.matrix);
    });
    this.smallStarMesh.instanceMatrix.needsUpdate = true;
    this.smallStarMesh.castShadow = false;
    this.smallStarMesh.frustumCulled = false;
    this.solidRoot.add(this.smallStarMesh);
    this.smallStarCount = starItems.length;
    this.magicExtras.push(...starItems.map((g) => ({ x: g.pos.x, y: g.pos.y, z: g.pos.z, weight: 0.015 })));

    // Small silk bows tucked between the baubles — the same velvet/satin
    // language as the gift ribbons, so the tree reads as one decorated piece.
    const bowGeo = makeMiniBowGeometry();
    const bowMats = [
      patchTreeMaterial(
        new THREE.MeshPhysicalMaterial({
          color: 0x8f2532,
          metalness: 0.1,
          roughness: 0.42,
          sheen: 0.62,
          sheenRoughness: 0.3,
          envMapIntensity: 0.5,
          emissive: 0x8f2532,
          emissiveIntensity: 0.12,
          side: THREE.DoubleSide,
        }),
        this.uniforms,
        "bow-velvet",
      ),
      patchTreeMaterial(
        new THREE.MeshPhysicalMaterial({
          color: 0xe7c47e,
          metalness: 0.2,
          roughness: 0.36,
          sheen: 0.7,
          sheenRoughness: 0.26,
          envMapIntensity: 0.58,
          emissive: 0xb8874a,
          emissiveIntensity: 0.16,
          side: THREE.DoubleSide,
        }),
        this.uniforms,
        "bow-satin",
      ),
    ];
    const bowItems = [];
    for (let i = 0; i < 10; i++) {
      const y = 1.2 + Math.pow(i / 10, 1.55) * 6.0 + (rng() - 0.5) * 0.2;
      const theta = i * 2.39996323 + 1.1;
      const r = crownRadius(y) * (0.9 + rng() * 0.07) + 0.05;
      bowItems.push({
        pos: new THREE.Vector3(Math.sin(theta) * r, y, Math.cos(theta) * r),
        s: 0.525 + rng() * 0.2,
        rot: rng() * TAU,
        kind: i % 2,
      });
    }
    this.bowMeshes = bowMats.map((mat, kind) => {
      const items = bowItems.filter((b) => b.kind === kind);
      const mesh = new THREE.InstancedMesh(bowGeo, mat, items.length);
      mesh.name = kind === 0 ? "tree-velvet-bows" : "tree-satin-bows";
      const d = new THREE.Object3D();
      items.forEach((it, i) => {
        d.position.copy(it.pos);
        d.rotation.set(0, it.rot, 0.05 * Math.sin(i));
        d.scale.setScalar(it.s);
        d.updateMatrix();
        mesh.setMatrixAt(i, d.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      this.solidRoot.add(mesh);
      return mesh;
    });
    this.bowCount = bowItems.length;
    this.magicExtras.push(...bowItems.map((g) => ({ x: g.pos.x, y: g.pos.y, z: g.pos.z, weight: 0.016 })));

    // Two new kinds of gold-led ornaments: little wrapped presents and
    // miniature paper lanterns. Their size sits between the small stars and
    // the main 60 baubles so the crown reads richer without more spheres.
    const miniGiftMat = physical(
      {
        color: 0xffffff,
        roughness: 0.42,
        metalness: 0.16,
        clearcoat: 0.25,
        clearcoatRoughness: 0.25,
        envMapIntensity: 0.5,
        emissive: gold,
        emissiveIntensity: 0.16,
      },
      { instanceGlow: 0.38 },
    );
    miniGiftMat.name = "mini-gift";
    const miniGiftColors = [gold, gold, gold, gold, gold, christmasRed, pine, snowWhite, midnightBlue];
    const miniGiftItems = [];
    for (let i = 0; i < 12; i++) {
      const y = 1.1 + Math.pow(i / 12, 1.5) * 6.15 + (rng() - 0.5) * 0.2;
      const theta = i * 2.39996323 + 0.36;
      const r = crownRadius(y) * (0.9 + rng() * 0.05) + 0.07;
      miniGiftItems.push({
        pos: new THREE.Vector3(Math.sin(theta) * r, y, Math.cos(theta) * r),
        s: 0.8 + rng() * 0.32,
        rot: rng() * TAU,
        tilt: (rng() - 0.5) * 0.35,
        color: miniGiftColors[i % miniGiftColors.length],
      });
    }
    this.miniGiftMesh = new THREE.InstancedMesh(makeMiniGiftGeometry(), miniGiftMat, miniGiftItems.length);
    this.miniGiftMesh.name = "mini-wrapped-gifts";
    miniGiftItems.forEach((it, i) => {
      const d = new THREE.Object3D();
      d.position.copy(it.pos);
      d.rotation.set(it.tilt, it.rot, 0.08 * Math.sin(i));
      d.scale.setScalar(it.s);
      d.updateMatrix();
      this.miniGiftMesh.setMatrixAt(i, d.matrix);
      this.miniGiftMesh.setColorAt(i, new THREE.Color(it.color));
    });
    this.miniGiftMesh.instanceMatrix.needsUpdate = true;
    if (this.miniGiftMesh.instanceColor) this.miniGiftMesh.instanceColor.needsUpdate = true;
    this.miniGiftMesh.castShadow = false;
    this.miniGiftMesh.frustumCulled = false;
    this.solidRoot.add(this.miniGiftMesh);
    this.miniGiftCount = miniGiftItems.length;
    this.magicExtras.push(...miniGiftItems.map((g) => ({ x: g.pos.x, y: g.pos.y, z: g.pos.z, weight: 0.014 })));

    const lanternBodyMat = physical({
      color: gold,
      roughness: 0.4,
      metalness: 0.24,
      envMapIntensity: 0.5,
      emissive: 0xffb347,
      emissiveIntensity: 0.7,
    });
    const lanternCapMat = physical({
      color: christmasRed,
      roughness: 0.58,
      metalness: 0.1,
      envMapIntensity: 0.35,
      emissive: christmasRed,
      emissiveIntensity: 0.26,
    });
    const lanternBodyGeo = new THREE.CapsuleGeometry(0.05, 0.07, 4, 8);
    const lanternCapGeos = [];
    for (const y of [0.083, -0.083]) {
      const cap = new THREE.CylinderGeometry(0.052, 0.052, 0.018, 10);
      cap.translate(0, y, 0);
      lanternCapGeos.push(cap);
    }
    const lanternCapGeo = mergeGeometries(lanternCapGeos, false);
    const miniLanternItems = [];
    for (let i = 0; i < 10; i++) {
      const y = 1.15 + Math.pow(i / 10, 1.5) * 6.0 + (rng() - 0.5) * 0.2;
      const theta = i * 2.39996323 + 5.95;
      const r = crownRadius(y) * (0.89 + rng() * 0.06) + 0.07;
      miniLanternItems.push({
        pos: new THREE.Vector3(Math.sin(theta) * r, y, Math.cos(theta) * r),
        s: 0.82 + rng() * 0.34,
        rot: rng() * TAU,
        tilt: (rng() - 0.5) * 0.35,
      });
    }
    this.miniLanternMeshes = [lanternBodyGeo, lanternCapGeo].map((geo, kind) => {
      const mesh = new THREE.InstancedMesh(geo, kind === 0 ? lanternBodyMat : lanternCapMat, miniLanternItems.length);
      mesh.name = kind === 0 ? "mini-lantern-bodies" : "mini-lantern-caps";
      miniLanternItems.forEach((it, i) => {
        const d = new THREE.Object3D();
        d.position.copy(it.pos);
        d.rotation.set(it.tilt, it.rot, 0.06 * Math.sin(i));
        d.scale.setScalar(it.s);
        d.updateMatrix();
        mesh.setMatrixAt(i, d.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = false;
      mesh.frustumCulled = false;
      this.solidRoot.add(mesh);
      return mesh;
    });
    this.miniLanternCount = miniLanternItems.length;
    this.magicExtras.push(...miniLanternItems.map((g) => ({ x: g.pos.x, y: g.pos.y, z: g.pos.z, weight: 0.016 })));

    this.ornamentPick = [...this.ornamentPositions, ...this.crystalPositions].map((p) => ({ ...p, y: p.y + 0.0 }));
  }

  _buildLights(rng) {
    const positions = [];
    const phases = [];
    const speeds = [];
    const tints = [];
    const heights = [];
    const palette = [
      [1.0, 0.55, 0.18],
      [1.0, 0.64, 0.26],
      [1.0, 0.48, 0.18],
      [1.0, 0.72, 0.32],
      [1.0, 0.86, 0.6],
    ];
    const garlands = [
      { phase: 0.15, turns: 2.35, count: 140 },
      { phase: 2.3, turns: 2.35, count: 140 },
      { phase: 4.45, turns: 2.35, count: 140 },
      { phase: 5.35, turns: -2.2, count: 140 },
    ];
    const garlandRanges = [];
    for (const g of garlands) {
      const start = positions.length;
      for (let i = 0; i < g.count; i++) {
        // A continuous, evenly spaced spiral that hugs the crown. Smooth
        // precession gives it a hand-wound feel without breaking into beads.
        const t = (i + 0.3) / g.count;
        const y = 0.96 + t * (TOP_Y - 1.12);
        const theta = g.phase + t * g.turns * TAU + Math.sin(t * 11.0 + g.phase) * 0.025;
        const rr = crownRadius(y) * 0.97 + 0.15 + Math.sin(t * 43.0 + g.phase) * 0.028;
        positions.push(new THREE.Vector3(Math.sin(theta) * rr, y, Math.cos(theta) * rr));
        phases.push(rng());
        speeds.push(0.55 + rng() * 0.85);
        const tint = palette[Math.floor(rng() * palette.length)];
        const edge = 0.78 + rng() * 0.24;
        tints.push(tint[0] * edge, tint[1] * edge, tint[2] * edge);
        heights.push(clamp((y - 0.95) / (TOP_Y - 0.95), 0, 1));
      }
      garlandRanges.push([start, positions.length]);
    }
    // A few extra practical bulbs tucked at the surface for a less mechanical rhythm.
    for (let i = 0; i < 16; i++) {
      const y = 1.1 + rng() * 6.6;
      const theta = rng() * TAU;
      const rr = crownRadius(y) * (0.9 + rng() * 0.08);
      positions.push(new THREE.Vector3(Math.sin(theta) * rr, y, Math.cos(theta) * rr));
      phases.push(rng());
      speeds.push(0.5 + rng() * 0.9);
      const tint = palette[Math.floor(rng() * palette.length)];
      tints.push(tint[0], tint[1], tint[2]);
      heights.push(clamp((y - 0.95) / (TOP_Y - 0.95), 0, 1));
    }
    const count = positions.length;
    this.bulbPositions = positions;
    this.bulbCount = count;
    this.lightPhases = phases;
    this.lightHeights = heights;
    this.garlandRanges = garlandRanges;

    const bulbGeo = new THREE.SphereGeometry(1, 9, 6);
    bulbGeo.scale(0.045, 0.055, 0.045);
    this.bulbGeo = bulbGeo;
    this.bulbMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: this.uniforms.uTime,
        uReveal: this.uniforms.uReveal,
        uPower: this.uniforms.uPower,
      },
      vertexShader: `
        attribute float aPhase; attribute float aSpeed; attribute float aHeight; attribute vec3 aTint;
        uniform float uTime; uniform float uReveal; uniform float uPower;
        varying vec3 vTint;
        void main(){
          vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
          float wave = smoothstep(aHeight - 0.055, aHeight + 0.025, uReveal);
          float pulse = 0.38 + 0.62 * (0.5 + 0.5 * sin(uTime * 1.15));
          float breath = 0.93 + 0.07 * sin(uTime * (1.25 + aSpeed * 1.8) + aPhase * 31.0);
          float subtle = 0.93 + 0.07 * sin(uTime * 5.0 + aPhase * 91.0);
          vTint = aTint * (0.24 + 1.34 * wave * breath * pulse * uPower * subtle);
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: `
        varying vec3 vTint;
        void main(){
          float glow = max(vTint.r, max(vTint.g, vTint.b));
          vec3 c = mix(vTint, vec3(1.0, 0.72, 0.38) * glow * 1.02, smoothstep(0.85, 2.8, glow) * 0.08);
          gl_FragColor = vec4(c, 1.0);
        }
      `,
    });
    this.bulbMesh = new THREE.InstancedMesh(bulbGeo, this.bulbMat, count);
    this.bulbMesh.name = "fairy-light-bulbs";
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      dummy.position.copy(positions[i]);
      dummy.scale.setScalar(0.8 + phases[i] * 0.45);
      dummy.updateMatrix();
      this.bulbMesh.setMatrixAt(i, dummy.matrix);
    }
    this.bulbMesh.instanceMatrix.needsUpdate = true;
    this.bulbMesh.frustumCulled = false;
    this.bulbMesh.castShadow = false;
    this.root.add(this.bulbMesh);

    // Instanced attributes for the bulbs.
    for (const [key, size] of [["aPhase", 1], ["aSpeed", 1], ["aHeight", 1], ["aTint", 3]]) {
      const array = key === "aPhase" ? phases : key === "aSpeed" ? speeds : key === "aHeight" ? heights : tints;
      bulbGeo.setAttribute(key, new THREE.InstancedBufferAttribute(new Float32Array(array), size));
    }

    // Halo points share the same positions but make the glow soft and photographic.
    const haloGeo = new THREE.BufferGeometry();
    haloGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions.flatMap((p) => [p.x, p.y, p.z]), 3));
    haloGeo.setAttribute("aPhase", new THREE.Float32BufferAttribute(phases, 1));
    haloGeo.setAttribute("aSpeed", new THREE.Float32BufferAttribute(speeds, 1));
    haloGeo.setAttribute("aHeight", new THREE.Float32BufferAttribute(heights, 1));
    haloGeo.setAttribute("aTint", new THREE.Float32BufferAttribute(tints, 3));
    this.haloMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: this.uniforms.uTime,
        uReveal: this.uniforms.uReveal,
        uPower: this.uniforms.uPower,
        uDpr: this.uniforms.uDpr,
      },
      vertexShader: `
        attribute float aPhase; attribute float aSpeed; attribute float aHeight; attribute vec3 aTint;
        uniform float uTime; uniform float uReveal; uniform float uPower; uniform float uDpr;
        varying vec3 vTint; varying float vAlpha; varying float vGlint;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float wave = smoothstep(aHeight - 0.055, aHeight + 0.025, uReveal);
          float pulse = 0.38 + 0.62 * (0.5 + 0.5 * sin(uTime * 1.15));
          float breath = 0.88 + 0.12 * sin(uTime * (1.25 + aSpeed * 1.8) + aPhase * 31.0);
          float on = wave * uPower;
          vTint = aTint * (0.42 + 0.5 * breath * pulse * on);
          vAlpha = on * (0.14 + 0.18 * breath * pulse);
          vGlint = step(0.84, fract(aPhase * 13.7));
          gl_PointSize = clamp((0.38 + aPhase * 0.22) * uDpr * 195.0 / max(1.0, -mv.z), 1.0, 34.0);
        }
      `,
      fragmentShader: `
        varying vec3 vTint; varying float vAlpha; varying float vGlint;
        void main(){
          vec2 p = gl_PointCoord - 0.5; float d = length(p);
          float core = smoothstep(0.32, 0.0, d);
          float soft = smoothstep(0.5, 0.0, d); soft *= soft;
          float cross = max(0.0, 1.0 - abs(p.x) * 11.0) * max(0.0, 1.0 - abs(p.y) * 2.8) + max(0.0, 1.0 - abs(p.y) * 11.0) * max(0.0, 1.0 - abs(p.x) * 2.8);
          float a = core * 0.4 + soft * 0.24 + cross * (0.05 + vGlint * 0.18);
          gl_FragColor = vec4(vTint * (0.66 + core * 0.55), a * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.haloPoints = new THREE.Points(haloGeo, this.haloMat);
    this.haloPoints.name = "fairy-light-halos";
    this.haloPoints.frustumCulled = false;
    this.haloPoints.renderOrder = 3;
    this.root.add(this.haloPoints);

    // Fine gold motes drifting immediately around the spiral wire. They use
    // the same reveal wave as the bulbs and stay tight to the garland, so the
    // light reads as a living ribbon instead of a string of discrete balls.
    const motePositions = [];
    const moteSeeds = [];
    const moteHeights = [];
    for (const [start, end] of garlandRanges) {
      for (let i = start; i < end; i++) {
        const p = positions[i];
        for (let k = 0; k < 3; k++) {
          motePositions.push(p.x, p.y, p.z);
          moteSeeds.push(rng(), rng(), rng(), rng());
          moteHeights.push(heights[i]);
        }
      }
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute("position", new THREE.Float32BufferAttribute(motePositions, 3));
    moteGeo.setAttribute("aSeed", new THREE.Float32BufferAttribute(moteSeeds, 4));
    moteGeo.setAttribute("aHeight", new THREE.Float32BufferAttribute(moteHeights, 1));
    this.garlandMoteTotal = motePositions.length / 3;
    this.garlandMotes = new THREE.Points(
      moteGeo,
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: this.uniforms.uTime,
          uReveal: this.uniforms.uReveal,
          uPower: this.uniforms.uPower,
          uDpr: this.uniforms.uDpr,
        },
        vertexShader: `
          attribute vec4 aSeed; attribute float aHeight;
          uniform float uTime; uniform float uReveal; uniform float uPower; uniform float uDpr;
          varying vec3 vTint; varying float vAlpha;
          void main(){
            vec3 p = position;
            float t = uTime;
            float phase = aSeed.x * 6.2831853;
            float r = 0.025 + aSeed.y * 0.075;
            p.x += cos(t * (0.32 + aSeed.w * 0.5) + phase) * r;
            p.z += sin(t * (0.3 + aSeed.w * 0.42) + phase * 1.27) * r;
            p.y += sin(t * (0.25 + aSeed.w * 0.22) + phase * 0.7) * 0.085 + sin(t * 0.11 + phase) * 0.035;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            float wave = smoothstep(aHeight - 0.055, aHeight + 0.025, uReveal);
            float tw = 0.5 + 0.5 * sin(t * (0.8 + aSeed.w * 1.4) + phase * 7.0);
            vAlpha = (0.3 + 0.5 * tw) * wave * uPower;
            vTint = mix(vec3(1.0, 0.58, 0.2), vec3(1.0, 0.86, 0.56), aSeed.w) * (0.9 + 0.45 * tw);
            gl_PointSize = clamp((0.075 + 0.075 * aSeed.w) * uDpr * 520.0 / max(1.0, -mv.z), 1.0, 10.0);
          }
        `,
        fragmentShader: `
          varying vec3 vTint; varying float vAlpha;
          void main(){
            vec2 q = gl_PointCoord - 0.5; float d = length(q);
            if (d > 0.5) discard;
            float soft = smoothstep(0.5, 0.0, d); soft *= soft;
            float core = smoothstep(0.18, 0.0, d);
            float cross = max(0.0, 1.0 - abs(q.x) * 15.0) * max(0.0, 1.0 - abs(q.y) * 2.4) + max(0.0, 1.0 - abs(q.y) * 15.0) * max(0.0, 1.0 - abs(q.x) * 2.4);
            gl_FragColor = vec4(vTint * (0.72 + core * 0.5), (soft * 0.26 + core * 0.32 + cross * 0.06) * vAlpha);
          }
        `,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    );
    this.garlandMotes.name = "garland-gold-motes";
    this.garlandMotes.frustumCulled = false;
    this.garlandMotes.renderOrder = 3;
    this.root.add(this.garlandMotes);

    // Thin warm cable lying on the boughs, a simple instanced line adds realism.
    const cableMat = new THREE.MeshStandardMaterial({
      color: 0x6a5438,
      roughness: 0.55,
      metalness: 0.3,
      emissive: 0x5a3d1d,
      emissiveIntensity: 0.12,
    });
    const cableSegments = [];
    for (const [start, end] of garlandRanges) {
      for (let i = start + 1; i < end; i++) {
        const a = positions[i - 1];
        const b = positions[i];
        if (a.distanceTo(b) > 0.75) continue;
        const mid = a.clone().add(b).multiplyScalar(0.5);
        const dir = b.clone().sub(a);
        const len = dir.length();
        const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize());
        cableSegments.push(new THREE.Matrix4().compose(mid, q, new THREE.Vector3(0.0032, len, 0.0032)));
      }
    }
    this.cableMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 4, 1, true), cableMat, cableSegments.length);
    cableSegments.forEach((m, i) => this.cableMesh.setMatrixAt(i, m));
    this.cableMesh.instanceMatrix.needsUpdate = true;
    this.cableMesh.frustumCulled = false;
    this.solidRoot.add(this.cableMesh);

    this.magicExtras.push(...positions.map((p) => ({ x: p.x, y: p.y, z: p.z, weight: 0.035 })));
  }

  _buildStar() {
    const starMatOuter = patchTreeMaterial(
      new THREE.MeshPhysicalMaterial({
        color: 0xdab66f,
        metalness: 0.88,
        roughness: 0.26,
        clearcoat: 0.2,
        clearcoatRoughness: 0.24,
        emissive: 0xdb9a45,
        emissiveIntensity: 1.0,
        envMapIntensity: 1.2,
        side: THREE.DoubleSide,
      }),
      this.uniforms,
      "star-outer",
    );
    const starMatInner = patchTreeMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xf4dca4,
        metalness: 0.4,
        roughness: 0.32,
        emissive: 0xffbb5c,
        emissiveIntensity: 2.5,
        envMapIntensity: 0.95,
        side: THREE.DoubleSide,
      }),
      this.uniforms,
      "star-inner",
    );
    this.starMatInner = starMatInner;
    this.starMatOuter = starMatOuter;
    this.starBaseEmissive = { inner: starMatInner.emissiveIntensity, outer: starMatOuter.emissiveIntensity };
    const starGeo = makeFacetedStarGeometry();
    {
      const pos = starGeo.getAttribute("position");
      this.starTopPointUp = false;
      for (let i = 0; i < pos.count; i++) {
        if (Math.abs(pos.getX(i)) < 1e-4 && pos.getY(i) > 0.6) {
          this.starTopPointUp = true;
          break;
        }
      }
    }
    const star = new THREE.Group();
    star.name = "faceted-star-topper";
    star.position.set(0, STAR_Y, 0);
    const body = new THREE.Mesh(starGeo, [starMatInner, starMatOuter]);
    body.castShadow = true;
    star.add(body);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), starMatInner);
    gem.scale.set(0.82, 1.18, 0.55);
    gem.position.z = 0.16;
    gem.castShadow = true;
    star.add(gem);
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTexture,
        color: 0xffd18a,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
        toneMapped: false,
      }),
    );
    halo.scale.set(2.45, 2.45, 1);
    star.add(halo);
    this.starHalo = halo;

    // A few slow motes and tiny four-ray glints orbit the star. They are few
    // and dim on purpose: the star should feel precious, not surrounded by fog.
    const dustRng = mulberry32(0x57a4d057);
    const dustCount = 48;
    const dustSeed = new Float32Array(dustCount * 4);
    for (let i = 0; i < dustSeed.length; i++) dustSeed[i] = dustRng();
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(dustCount * 3), 3));
    dustGeo.setAttribute("aSeed", new THREE.BufferAttribute(dustSeed, 4));
    this.starDustCount = dustCount;
    this.starDustMat = new THREE.ShaderMaterial({
      uniforms: { uTime: this.uniforms.uTime, uDpr: this.uniforms.uDpr, uOpacity: { value: 0.72 } },
      vertexShader: `
        attribute vec4 aSeed;
        uniform float uTime; uniform float uDpr; uniform float uOpacity;
        varying float vAlpha; varying vec3 vTint;
        void main(){
          float t = uTime * (0.035 + 0.055 * aSeed.w) + aSeed.x * 6.2831853;
          float rad = 0.32 + aSeed.y * 0.82;
          vec3 p = vec3(cos(t) * rad, (aSeed.z - 0.5) * 1.15 + sin(t * 1.6 + aSeed.x * 9.0) * 0.14, sin(t) * rad * 0.68 - 0.04);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float tw = 0.55 + 0.45 * sin(uTime * (0.65 + aSeed.w * 1.2) + aSeed.y * 43.0);
          vAlpha = (0.3 + 0.34 * tw) * uOpacity;
          vTint = mix(vec3(1.0, 0.55, 0.24), vec3(1.0, 0.86, 0.6), aSeed.x);
          gl_PointSize = clamp((0.05 + 0.04 * aSeed.w) * uDpr * 540.0 / max(1.0, -mv.z), 1.0, 9.0);
        }
      `,
      fragmentShader: `
        varying float vAlpha; varying vec3 vTint;
        void main(){
          vec2 q = gl_PointCoord - 0.5; float d = length(q) * 2.0;
          if (d > 1.0) discard;
          float core = smoothstep(0.36, 0.0, d);
          float halo = smoothstep(1.0, 0.12, d); halo *= halo;
          float cross = max(0.0, 1.0 - abs(q.x) * 16.0) * smoothstep(0.5, 0.02, abs(q.y)) + max(0.0, 1.0 - abs(q.y) * 16.0) * smoothstep(0.5, 0.02, abs(q.x));
          gl_FragColor = vec4(vTint * (0.9 + core * 0.6), (core * 0.42 + halo * 0.2 + cross * 0.08) * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      fog: false,
    });
    this.starDust = new THREE.Points(dustGeo, this.starDustMat);
    this.starDust.name = "star-dust-orbit";
    this.starDust.frustumCulled = false;
    this.starDust.renderOrder = 4;
    star.add(this.starDust);

    this.starGroup = star;
    const light = new THREE.PointLight(0xffcf86, 1.3, 5.2, 2);
    light.position.set(0, -1.15, 0.2);
    light.castShadow = false;
    star.add(light);
    this.starLight = light;
    this.solidRoot.add(star);

    this.starWorld = new THREE.Vector3(0, TREE_BASE + STAR_Y, 0);
    this.hitArea = new THREE.Mesh(
      new THREE.SphereGeometry(0.8, 12, 8),
      new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, transparent: true, opacity: 0 }),
    );
    this.hitArea.name = "star-pick-volume";
    this.hitArea.position.set(0, STAR_Y, 0);
    this.hitArea.userData.pick = "star";
    this.root.add(this.hitArea);
    this.occluder = new THREE.Mesh(
      new THREE.CylinderGeometry(1.25, 2.75, 6.5, 10, 1, false),
      new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, transparent: true, opacity: 0 }),
    );
    this.occluder.name = "tree-pick-occluder";
    this.occluder.position.set(0, 4.15, 0);
    this.root.add(this.occluder);
  }

  setTier(tier) {
    this.tier = tier;
    const cfg = this.constructor.cfgFor(tier);
    this.tierCfg = cfg;
    const needleCount = Math.min(cfg.needles, NEEDLE_CANDIDATES);
    this.needleHigh.visible = !cfg.needleCard;
    this.needleLow.visible = cfg.needleCard;
    this.needleHigh.count = needleCount;
    this.needleLow.count = needleCount;
    const ornFactor = cfg.ornaments;
    if (this.ornamentMeshes) {
      for (const key of ["metal", "lacquer", "frost", "pearl"]) {
        const m = this.ornamentMeshes[key];
        m.count = Math.max(1, Math.floor(m.instanceMatrix.count * ornFactor));
      }
      for (const key of ["glassTrans", "glassCheap"]) {
        const m = this.ornamentMeshes[key];
        m.count = Math.max(1, Math.floor(m.instanceMatrix.count * ornFactor));
        m.visible = key === (cfg.transmission ? "glassTrans" : "glassCheap");
      }
    }
    this.crystalMeshes[0].visible = cfg.transmission;
    this.crystalMeshes[1].visible = !cfg.transmission;
    this.bellMesh.count = Math.max(1, Math.floor(this.bellMesh.instanceMatrix.count * cfg.bells));
    this.snowflakeMesh.count = Math.max(2, Math.floor(this.snowflakeCount * Math.min(1, ornFactor + 0.08)));
    this.smallStarMesh.count = Math.max(3, Math.floor(this.smallStarCount * Math.min(1, ornFactor + 0.05)));
    this.miniGiftMesh.count = Math.max(4, Math.floor(this.miniGiftCount * Math.min(1, ornFactor + 0.05)));
    this.miniLanternMeshes.forEach((m) => (m.count = Math.max(3, Math.floor(this.miniLanternCount * Math.min(1, ornFactor + 0.05)))));
    this.bowMeshes.forEach((m) => (m.count = Math.max(1, Math.floor(m.instanceMatrix.count * Math.min(1, ornFactor + 0.06)))));
    const capFactor = Math.max(ornFactor, 0.5);
    this.capMesh.count = Math.max(1, Math.floor(this.capCount * Math.min(1, capFactor)));
    this.loopMesh.count = this.capMesh.count;
    const cast = cfg.shadowCasters;
    for (const mesh of [this.stemMesh, this.capMesh, this.loopMesh]) {
      if ("castShadow" in mesh) mesh.castShadow = cast;
    }
    this.solidRoot.traverse((o) => {
      if (o.isMesh && o.material && !o.material.isShaderMaterial) o.castShadow = cast;
    });
    this.needleHigh.castShadow = false;
    this.needleLow.castShadow = false;
    this.needleShadow.count = tier === "high" ? 16000 : tier === "medium" ? 8000 : 0;
    this.needleShadow.castShadow = cast;
    this.needleShadow.visible = cast;
    this.starLight.intensity = tier === "high" ? 1.3 : tier === "medium" ? 1.0 : 0.7;
    this.starLightBase = this.starLight.intensity;
    this.starDust.geometry.setDrawRange(0, tier === "high" ? 48 : tier === "medium" ? 30 : 16);
    this.starDustMat.uniforms.uOpacity.value = tier === "high" ? 0.56 : tier === "medium" ? 0.46 : 0.32;
    this.garlandMotes.geometry.setDrawRange(0, Math.floor(this.garlandMoteTotal * (tier === "high" ? 1 : tier === "medium" ? 0.66 : 0.32)));
    this.root.userData.tier = tier;
  }

  static cfgFor(tier) {
    return {
      needles: tier === "high" ? 105000 : tier === "medium" ? 56000 : 48000,
      needleCard: tier === "low",
      ornaments: tier === "high" ? 1 : tier === "medium" ? 0.78 : 0.7,
      bells: tier === "high" ? 1 : tier === "medium" ? 0.7 : 0.55,
      transmission: tier === "high",
      pointLights: tier === "high" ? 4 : tier === "medium" ? 2 : 1,
      shadowCasters: tier !== "low",
    };
  }

  setReveal(value) {
    this.uniforms.uReveal.value = value;
    this.uniforms.uPower.value = 1;
    this.root.visible = true;
    this.solidRoot.visible = true;
    this.uniforms.uDissolve.value = 0;
  }

  /**
   * The single continuous star-wish clock. Tree dissolve, lamp dimming and the
   * relighting sweep are all pure functions of this time so seeking/skip/replay
   * always lands on a coherent frame.
   */
  setMagicTime(t) {
    const d = smoothstep(2.4, 5.1, t) * (1 - smoothstep(11.65, 14.1, t));
    this.uniforms.uDissolve.value = d * 1.03;
    const solidVisible = d < 0.999;
    this.solidRoot.visible = solidVisible;
    // Bulb halos trace the garlands; hide them once the body has turned to
    // dust, otherwise they linger as ghostly arcs over the heart.
    const bulbsVisible = d < 0.9;
    this.bulbMesh.visible = bulbsVisible;
    this.haloPoints.visible = bulbsVisible;
    this.garlandMotes.visible = bulbsVisible;
    this.needleShadow.visible = this.tierCfg?.shadowCasters !== false && d < 0.42;
    let reveal = 1.25;
    let power = 1;
    if (t < 0.9) reveal = lerp(1.25, 0.1, smoothstep(0, 0.9, t));
    else if (t < 2.7) reveal = lerp(0.1, 1.25, smoothstep(0.9, 2.7, t));
    if (t < 0.9) power = lerp(1, 0.62, smoothstep(0, 0.9, t));
    else if (t < 2.7) power = lerp(0.62, 1.3, smoothstep(0.9, 2.7, t));
    else if (t < 11.6) power = 1.25;
    else power = lerp(1.25, 1, smoothstep(11.6, 14.4, t));
    power *= Math.max(0, 1 - d * 1.12);
    this.uniforms.uReveal.value = reveal;
    this.uniforms.uPower.value = power;
    let starRise = 1;
    let starFlare = 1;
    if (t > 0 && t < 14.45) {
      // The star keeps the same sweep as the bulbs: dim while the garlands
      // gather, then ignite only after the full top-to-bottom wave is lit.
      starRise = 1 - 0.92 * smoothstep(0, 0.8, t);
      starRise = Math.max(starRise, smoothstep(1.9, 2.72, t));
      // Once every lamp is lit the star flares brighter than steady state;
      // this brief peak is intentional and ends as the crown dissolves.
      if (t > 2.2) {
        starFlare = 1 + 0.95 * smoothstep(2.35, 2.9, t) * (1 - smoothstep(4.2, 5.1, t));
      }
    }
    const starGain = starRise * starFlare;
    this.starMatInner.emissiveIntensity = this.starBaseEmissive.inner * starGain;
    this.starMatOuter.emissiveIntensity = this.starBaseEmissive.outer * starGain;
    this.starHalo.material.opacity = 0.34 * starGain;
    if (this.starLightBase != null) this.starLight.intensity = this.starLightBase * starGain;
    if (t <= 0 || t >= 14.45) {
      this.uniforms.uDissolve.value = 0;
      this.solidRoot.visible = true;
      this.uniforms.uReveal.value = 1.25;
      this.uniforms.uPower.value = 1;
      this.starMatInner.emissiveIntensity = this.starBaseEmissive.inner;
      this.starMatOuter.emissiveIntensity = this.starBaseEmissive.outer;
      this.starHalo.material.opacity = 0.34;
      if (this.starLightBase != null) this.starLight.intensity = this.starLightBase;
    }
  }

  setPixelRatio(dpr) {
    this.uniforms.uDpr.value = dpr;
  }

  update(time) {
    this._time = time;
    this.uniforms.uTime.value = time;
    this.starHalo.material.opacity = 0.34 + Math.sin(time * 1.25) * 0.03;
    this.starDustMat.uniforms.uTime.value = time;
    this._updateSway(time);
  }

  /** Sample real surface positions from the fully detailed tree for the magic cloud. */
  sampleMagicOrigins(count, rng) {
    const out = new Float32Array(count * 3);
    const totalExtra = this.magicExtras.length;
    const needlePool = 118000;
    for (let i = 0; i < count; i++) {
      const r = rng();
      if (r < 0.8) {
        const idx = Math.floor(rng() * needlePool);
        out[i * 3] = this.needlePositions[idx * 3];
        out[i * 3 + 1] = this.needlePositions[idx * 3 + 1];
        out[i * 3 + 2] = this.needlePositions[idx * 3 + 2];
      } else if (r < 0.935 && this.ornamentPick.length) {
        const p = this.ornamentPick[Math.floor(rng() * this.ornamentPick.length)];
        out[i * 3] = p.x;
        out[i * 3 + 1] = p.y;
        out[i * 3 + 2] = p.z;
      } else {
        const p = this.magicExtras[Math.floor(rng() * totalExtra)];
        out[i * 3] = p.x;
        out[i * 3 + 1] = p.y;
        out[i * 3 + 2] = p.z;
      }
      out[i * 3 + 1] += TREE_BASE;
    }
    return out;
  }

  getStarWorld(target = new THREE.Vector3()) {
    return target.set(0, TREE_BASE + STAR_Y, 0);
  }

  getDebugInfo() {
    return {
      name: "procedural fir with instanced needles",
      tier: this.tier,
      reveal: this.uniforms.uReveal.value,
      lightPower: this.uniforms.uPower.value,
      dissolve: this.uniforms.uDissolve.value,
      solidVisible: this.solidRoot.visible,
      needles: this.needleLow.visible ? this.needleLow.count : this.needleHigh.count,
      needleCandidates: NEEDLE_CANDIDATES,
      needleGeometry: this.needleLow.visible ? "simplified-2-sided" : "3-sided-prism",
      instancedNeedles: true,
      branches: this.branchCount,
      branchLevels: 4,
      branchStemSegments: this.stemCount,
      snowOnNeedles: true,
      snowGeometry: false,
      snowShader: "world-normal+branch+height+noise",
      ornaments: 60,
      ornamentInstances: this.ornamentMeshes
        ? Object.entries(this.ornamentMeshes)
            .filter(([k, m]) => m.visible && k !== "glassCheap")
            .reduce((n, [, m]) => n + m.count, 0)
        : 0,
      crystals: this.crystalMeshes[0].visible ? this.crystalMeshes[0].count : this.crystalMeshes[1].count,
      bells: this.bellMesh.count,
      snowflakes: this.snowflakeMesh.count,
      smallStars: this.smallStarMesh.count,
      miniGifts: this.miniGiftMesh.count,
      miniLanterns: this.miniLanternMeshes[0].count,
      ornamentTypes: ["baubles", "bells", "snowflakes", "hanging stars", "crystals", "bows", "mini gifts", "mini lanterns"],
      bows: this.bowMeshes.reduce((sum, m) => sum + m.count, 0),
      bulbs: this.bulbCount,
      garlandStrands: this.garlandRanges?.length || 0,
      garlandTurnsPerStrand: 2.35,
      garlandMotes: this.garlandMotes.geometry.drawRange.count,
      garlands: 3,
      bulbBreathing: true,
      sway: true,
      swayGroups: this.swayGroups.length,
      pointLights: 1,
      star: {
        position: [0, TREE_BASE + STAR_Y, 0],
        faceted: true,
        topPointUp: this.starTopPointUp,
        coil: false,
        emissive: +this.starMatInner.emissiveIntensity.toFixed(3),
        emissiveBase: +this.starBaseEmissive.inner.toFixed(3),
        solid3d: true,
        crossed3d: false,
        dust: this.starDust.geometry.drawRange.count,
        meshCount: this.starGroup.children.filter((c) => c.isMesh).length,
      },
      dissolveShader: true,
      translucentFoliage: true,
      materials: {
        foliage: "MeshStandardMaterial + shader patch",
        ornaments: ["metal", "lacquer", "frost", "pearl", "glass"],
        glassTransmission: this.tier === "high",
      },
      wind: "static, snow caps attached to branches",
    };
  }

  dispose() {
    this.root.traverse((o) => {
      o.geometry?.dispose();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) m.dispose?.();
    });
    this.scene.remove(this.root);
  }
}
