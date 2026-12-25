import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import gsap from "gsap";
import { clamp, mulberry32, TAU } from "../core/utils.js";
import { snowHeight, TREE_BASE } from "../world/World.js";
import { makeGlowTexture } from "../render/textures.js";

/** A flat ribbon band made from a sweep along a 3D curve. */
function ribbonStrip(points, width, { segments = 26, twist = 0.2, closed = false, zAxis = new THREE.Vector3(0, 0, 1) } = {}) {
  const curve = new THREE.CatmullRomCurve3(points, closed, "centripetal");
  const positions = [];
  const uvs = [];
  const indices = [];
  const up = zAxis.clone().normalize();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t).normalize();
    const side = new THREE.Vector3().crossVectors(tan, up);
    if (side.lengthSq() < 0.0001) side.set(1, 0, 0);
    side.normalize().applyAxisAngle(tan, twist * (t - 0.5));
    positions.push(p.x + side.x * width * 0.5, p.y + side.y * width * 0.5, p.z + side.z * width * 0.5);
    positions.push(p.x - side.x * width * 0.5, p.y - side.y * width * 0.5, p.z - side.z * width * 0.5);
    uvs.push(t * 4, 0, t * 4, 1);
    if (i < segments) {
      const a = i * 2;
      indices.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function makeBowGeometry(scale) {
  const parts = [];
  const loopWidth = 0.1 * scale;
  const left = [
    [0, 0.045, 0], [-0.06, 0.17, 0.018], [-0.2, 0.265, 0.035], [-0.335, 0.235, 0.018],
    [-0.35, 0.135, 0], [-0.25, 0.06, -0.015], [-0.1, 0.07, -0.018], [0, 0.09, 0],
  ].map(([x, y, z]) => new THREE.Vector3(x * scale, y * scale, z * scale));
  const right = left.map((p) => new THREE.Vector3(-p.x, p.y, p.z));
  parts.push(ribbonStrip(left, loopWidth, { segments: 28, twist: 0.4 }));
  parts.push(ribbonStrip(right, loopWidth, { segments: 28, twist: -0.4 }));
  const tailL = [
    [0.015, 0.055, 0.01], [-0.07, -0.02, 0.055], [-0.17, -0.15, 0.13], [-0.245, -0.31, 0.15],
  ].map(([x, y, z]) => new THREE.Vector3(x * scale, y * scale, z * scale));
  const tailR = [
    [-0.015, 0.055, 0.012], [0.065, -0.03, 0.06], [0.155, -0.16, 0.125], [0.205, -0.29, 0.155],
  ].map(([x, y, z]) => new THREE.Vector3(x * scale, y * scale, z * scale));
  parts.push(ribbonStrip(tailL, loopWidth * 0.84, { segments: 18, twist: 0.32 }));
  parts.push(ribbonStrip(tailR, loopWidth * 0.84, { segments: 18, twist: -0.32 }));
  return mergeGeometries(parts, false);
}

function makeRibbonBandGeometry(w, h, d, rw, thickness = 0.008) {
  const parts = [];
  const xBand = new RoundedBoxGeometry(rw, h, thickness, 2, Math.min(0.008, rw * 0.2));
  const front = xBand.clone();
  front.translate(0, h * 0.5, d * 0.5 + 0.004);
  const back = xBand.clone();
  back.translate(0, h * 0.5, -d * 0.5 - 0.004);
  parts.push(front, back);
  const zBandGeo = new RoundedBoxGeometry(thickness, h, rw, 2, Math.min(0.008, rw * 0.2));
  const left = zBandGeo.clone();
  left.translate(-w * 0.5 - 0.004, h * 0.5, 0);
  const right = zBandGeo.clone();
  right.translate(w * 0.5 + 0.004, h * 0.5, 0);
  parts.push(left, right);
  xBand.dispose();
  zBandGeo.dispose();
  return mergeGeometries(parts, false);
}

function makeLidRibbonGeometry(w, h, rw, thickness = 0.008) {
  const a = new RoundedBoxGeometry(rw, thickness, w, 2, Math.min(0.008, rw * 0.2));
  a.translate(0, h * 0.5 + 0.004, 0);
  const b = new RoundedBoxGeometry(w, thickness, rw, 2, Math.min(0.008, rw * 0.2));
  b.translate(0, h * 0.5 + 0.004, 0);
  const merged = mergeGeometries([a, b], false);
  a.dispose();
  b.dispose();
  return merged;
}

function invisibleMat() {
  return new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, transparent: true, opacity: 0, side: THREE.DoubleSide });
}

function makeFoilSealGeometry() {
  const shape = new THREE.Shape();
  const outer = 0.085;
  const inner = 0.038;
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i / 10) * TAU;
    const radius = i % 2 === 0 ? outer : inner;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelSegments: 1,
    bevelSize: 0.006,
    bevelThickness: 0.005,
    steps: 1,
    curveSegments: 1,
  });
  geo.center();
  return geo;
}

const PALETTES = [
  { paper: 0x144a3b, ribbon: 0xe9cf92, ink: 0x07231c, label: "emerald" },
  { paper: 0x23436e, ribbon: 0xf0d9a6, ink: 0x0a1628, label: "midnight" },
  { paper: 0x6f2432, ribbon: 0xe9c98f, ink: 0x2a0c12, label: "burgundy" },
  { paper: 0xd8bd8a, ribbon: 0x5e1e29, ink: 0x4b3e2e, label: "champagne" },
  { paper: 0xede0c6, ribbon: 0x1c5a43, ink: 0x4b3e2e, label: "cream" },
];

export class Gifts {
  constructor({ scene, textures, glowTexture, tier = "high" }) {
    this.scene = scene;
    this.textures = textures;
    this.glowTexture = glowTexture || makeGlowTexture(128);
    this.root = new THREE.Group();
    this.root.name = "sixteen-gift-vignettes";
    scene.add(this.root);
    this.gifts = [];
    this.openIndex = -1;
    this.timeline = null;
    this.tier = tier;
    this.lidDirty = false;
    this._tmp = new THREE.Vector3();

    this.light = new THREE.PointLight(0xffc98a, 0, 4.6, 2);
    this.light.position.set(0, 2, 5);
    this.light.castShadow = false;
    this.root.add(this.light);

    this._buildMaterials();
    this._buildGifts();
    this.setTier(tier);
  }

  _buildMaterials() {
    const p = this.textures.paper;
    p.map.repeat.set(2.4, 2.4);
    p.normalMap.repeat.set(2.4, 2.4);
    p.roughnessMap.repeat.set(2.4, 2.4);
    const s = this.textures.satin;
    s.normalMap.repeat.set(3, 1.4);
    s.map.repeat.set(3, 1.4);
    s.roughnessMap.repeat.set(3, 1.4);
    this.paperMats = PALETTES.map((pal) => {
      const m = new THREE.MeshPhysicalMaterial({
        color: pal.paper,
        map: p.map,
        normalMap: p.normalMap,
        normalScale: new THREE.Vector2(0.35, 0.35),
        roughnessMap: p.roughnessMap,
        roughness: 0.84,
        metalness: 0,
        sheen: 0.22,
        sheenRoughness: 0.65,
        sheenColor: new THREE.Color(0xffffff),
        clearcoat: 0.06,
        envMapIntensity: 0.4,
        emissive: new THREE.Color(pal.paper).multiplyScalar(1.65),
        emissiveIntensity: 0.22,
      });
      m.name = `paper-${pal.label}`;
      return m;
    });
    this.ribbonMats = PALETTES.map((pal) => {
      const m = new THREE.MeshPhysicalMaterial({
        color: pal.ribbon,
        map: s.map,
        normalMap: s.normalMap,
        normalScale: new THREE.Vector2(0.38, 0.38),
        roughnessMap: s.roughnessMap,
        roughness: 0.4,
      metalness: pal.label === "emerald" || pal.label === "burgundy" || pal.label === "champagne" || pal.label === "cream" ? 0.14 : 0.08,
        sheen: 0.9,
        sheenRoughness: 0.28,
        sheenColor: new THREE.Color(0xffe4b6),
        side: THREE.DoubleSide,
        envMapIntensity: 0.48,
        emissive: new THREE.Color(pal.ribbon).multiplyScalar(1.35),
        emissiveIntensity: 0.22,
      });
      m.name = `satin-${pal.label}`;
      return m;
    });
    const g = this.textures.gold;
    g.normalMap.repeat.set(3, 3);
    this.goldMat = new THREE.MeshPhysicalMaterial({
      color: 0xe0b46e,
      metalness: 0.98,
      roughness: 0.3,
      normalMap: g.normalMap,
      normalScale: new THREE.Vector2(0.28, 0.28),
      envMapIntensity: 0.65,
      clearcoat: 0.15,
      emissive: 0xffc776,
      emissiveIntensity: 0.14,
    });
    this.goldMat.name = "gold-foil";
    this.knotMat = new THREE.MeshPhysicalMaterial({ color: 0xe2bd7a, metalness: 0.72, roughness: 0.4, sheen: 0.3, envMapIntensity: 0.52, emissive: 0xffc776, emissiveIntensity: 0.12 });
    this.knotMat.name = "ribbon-knot";
    this.foilSealGeo = makeFoilSealGeometry();
  }

  _buildGifts() {
    const rng = mulberry32(0x61f75a12);
    const snowMat = new THREE.MeshStandardMaterial({ map: this.textures.snow.map, normalMap: this.textures.snow.normalMap, roughness: 0.95 });
    snowMat.map.repeat.set(0.6, 0.6);
    const contactGeo = new THREE.PlaneGeometry(1, 1);
    const contactMat = new THREE.MeshBasicMaterial({
      map: this.glowTexture,
      color: 0x010609,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
      toneMapped: false,
      fog: false,
      blending: THREE.NormalBlending,
    });
    // Use a canvas-free radial alpha texture from the glow texture (white->alpha).
    contactMat.map = this.glowTexture;
    this.contactMat = contactMat;

    // One loose, hand-arranged ring around the root of the tree. Sixteen
    // boxes at slightly different radii keep the full circle feeling organic
    // without the old four-corner piles.
    for (let index = 0; index < 16; index++) {
      const angle = 0.12 + (index / 16) * TAU + Math.sin(index * 2.4) * 0.045;
      const radius = 4.32 + 0.2 * Math.sin(index * 1.73 + 0.5) + 0.09 * Math.cos(index * 2.1);
      const radial = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
      const tangent = new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle));
      const w = 0.64 + rng() * 0.32;
      const h = 0.46 + rng() * 0.38;
      const d = 0.6 + rng() * 0.32;
      const offT = (rng() - 0.5) * 0.1;
      const offR = (rng() - 0.5) * 0.14;
      const x = radial.x * (radius + offR) + tangent.x * offT;
      const z = radial.z * (radius + offR) + tangent.z * offT;
        const baseY = snowHeight(x, z) - 0.025;
        const group = new THREE.Group();
        group.name = `gift-${index}`;
        group.position.set(x, baseY, z);
        group.rotation.y = angle + (rng() - 0.5) * 0.22;
        this.root.add(group);

        const palette = index % 5;
        const paperMat = this.paperMats[palette];
        const ribbonMat = this.ribbonMats[palette];
        const bodyGeo = new RoundedBoxGeometry(w, h, d, 4, Math.min(0.035, w * 0.055));
        const body = new THREE.Mesh(bodyGeo, paperMat);
        body.position.y = h * 0.5;
        body.castShadow = true;
        body.receiveShadow = true;
        group.add(body);

        const lidGroup = new THREE.Group();
        lidGroup.position.set(0, h + 0.014, -d / 2);
        group.add(lidGroup);
        const lidGeo = new RoundedBoxGeometry(w + 0.035, 0.13, d + 0.035, 4, 0.026);
        const lid = new THREE.Mesh(lidGeo, paperMat);
        lid.position.set(0, 0.065, d / 2);
        lid.castShadow = true;
        lid.receiveShadow = true;
        lidGroup.add(lid);

        const rw = clamp(Math.min(w, d) * 0.14, 0.07, 0.13);
        const bodyBandGeo = makeRibbonBandGeometry(w, h, d, rw);
        const bodyBand = new THREE.Mesh(bodyBandGeo, ribbonMat);
        bodyBand.castShadow = true;
        group.add(bodyBand);

        const lidBandGeo = makeLidRibbonGeometry(w + 0.035, 0.13, rw, 0.008);
        const lidBand = new THREE.Mesh(lidBandGeo, ribbonMat);
        lidBand.position.set(0, 0.065, d / 2);
        lidBand.castShadow = true;
        lidGroup.add(lidBand);

        // The warm cavity is visible only when the lid lifts away.
        const interiorMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffb05a).multiplyScalar(0.85),
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
          fog: false,
        });
        const interior = new THREE.Mesh(new RoundedBoxGeometry(w * 0.8, 0.016, d * 0.8, 3, 0.04), interiorMat);
        interior.position.y = h + 0.012;
        interior.renderOrder = 2;
        group.add(interior);

        const bowScale = clamp(Math.min(w, d) * 1.0, 0.62, 1.02);
        const bowGroup = new THREE.Group();
        // Centre the bow on the lid and lift its base above the lid rim so
        // the tails rest on the paper instead of cutting through the box.
        bowGroup.position.set(0, 0.065 + 0.255 * bowScale, d * 0.48);
        bowGroup.rotation.x = -0.32;
        const bow = new THREE.Mesh(makeBowGeometry(bowScale), ribbonMat);
        bow.castShadow = true;
        bowGroup.add(bow);
        const knot = new THREE.Mesh(new RoundedBoxGeometry(bowScale * 0.115, bowScale * 0.095, bowScale * 0.12, 2, 0.025), this.knotMat);
        knot.position.set(0, 0.052 * bowScale, 0.012 * bowScale);
        knot.castShadow = true;
        bowGroup.add(knot);
        lidGroup.add(bowGroup);

        // A small embossed gold-foil star pressed into the lid paper. The
        // hammered normal map is the same local texture used by the knot metal.
        const foilSeal = new THREE.Mesh(this.foilSealGeo, this.goldMat);
        foilSeal.position.set(-w * 0.27, 0.132, d * 0.26);
        foilSeal.rotation.x = -Math.PI / 2;
        foilSeal.rotation.z = (rng() - 0.5) * 0.6;
        foilSeal.scale.setScalar(1.05 + rng() * 0.34);
        lidGroup.add(foilSeal);

        const proxy = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, h + 0.37, d + 0.1), invisibleMat());
        proxy.position.set(0, (h + 0.37) * 0.5, 0.01);
        proxy.userData.pick = "gift";
        proxy.userData.giftIndex = index;
        proxy.name = `gift-pick-${index}`;
        group.add(proxy);

        const contact = new THREE.Mesh(contactGeo, contactMat);
        contact.rotation.x = -Math.PI / 2;
        contact.scale.set(w * 2.45, d * 2.15, 1);
        contact.position.set(0.06, 0.045, 0.08);
        contact.renderOrder = 1;
        group.add(contact);

        const g = {
          index,
          group,
          body,
          lidGroup,
          lid,
          bowGroup,
          interior,
          interiorMat,
          proxy,
          width: w,
          height: h,
          depth: d,
          palette,
          anim: { lid: 0, glow: 0 },
          glowY: h + 0.16,
          opened: false,
        };
        this.gifts.push(g);
    }
    this.pickProxies = this.gifts.map((g) => g.proxy);
    this.giftCount = this.gifts.length;
  }

  _sync(g) {
    const lid = clamp(g.anim.lid, 0, 1);
    const glow = clamp(g.anim.glow, 0, 1);
    const eased = lid * lid * (3 - 2 * lid);
    g.lidGroup.rotation.x = -1.16 * eased;
    g.lidGroup.position.y = g.height + 0.014 + eased * 0.07;
    g.interiorMat.opacity = glow * 0.7;
    g.interior.visible = glow > 0.002;
    g.group.scale.setScalar(1 + eased * 0.018);
    g.opened = lid > 0.65;
  }

  setTier(tier) {
    this.tier = tier;
    const cast = tier !== "low";
    for (const g of this.gifts) {
      g.proxy.visible = true;
      g.group.traverse?.((o) => {
        if (o.isMesh) {
          o.castShadow = cast && o !== g.proxy && o !== g.interior && o.material !== this.contactMat;
        }
      });
    }
  }

  open(index, { immediate = false } = {}) {
    if (index < 0 || index >= this.gifts.length) return Promise.resolve(false);
    this._killTweens();
    this.openIndex = index;
    const target = this.gifts[index];
    if (immediate) {
      for (const g of this.gifts) {
        g.anim.lid = g === target ? 1 : 0;
        g.anim.glow = g === target ? 1 : 0;
        this._sync(g);
      }
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      const tl = gsap.timeline({
        defaults: { overwrite: "auto" },
        onComplete: () => {
          this.timeline = null;
          resolve(true);
        },
      });
      this.timeline = tl;
      for (const g of this.gifts) {
        const isTarget = g === target;
        if (isTarget) {
          tl.to(g.anim, { lid: 1, duration: 0.95, ease: "power3.inOut" }, 0.05);
          tl.to(g.anim, { glow: 1, duration: 0.8, ease: "power2.out" }, 0.26);
        } else if (g.anim.lid > 0.001 || g.anim.glow > 0.001) {
          tl.to(g.anim, { lid: 0, glow: 0, duration: 0.42, ease: "power2.inOut" }, 0);
        }
      }
    });
  }

  closeCurrent({ immediate = false } = {}) {
    if (this.openIndex < 0 && !this.timeline) return Promise.resolve(false);
    this._killTweens();
    this.openIndex = -1;
    if (immediate) {
      for (const g of this.gifts) {
        g.anim.lid = 0;
        g.anim.glow = 0;
        this._sync(g);
      }
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      const tl = gsap.timeline({
        onComplete: () => {
          this.timeline = null;
          resolve(true);
        },
      });
      this.timeline = tl;
      for (const g of this.gifts) {
        if (g.anim.lid > 0.001 || g.anim.glow > 0.001) {
          tl.to(g.anim, { lid: 0, glow: 0, duration: 0.5, ease: "power2.inOut" }, 0);
        }
      }
      if (tl.duration() === 0) {
        this.timeline = null;
        resolve(true);
      }
    });
  }

  _killTweens() {
    if (this.timeline) {
      this.timeline.kill();
      this.timeline = null;
    }
    for (const g of this.gifts) gsap.killTweensOf(g.anim);
  }

  closeAll(immediate = false) {
    return this.closeCurrent({ immediate });
  }

  update(time, dt) {
    let maxGlow = 0;
    let maxGift = null;
    let lidDirty = false;
    for (const g of this.gifts) {
      const previousLid = g._previousLid ?? g.anim.lid;
      this._sync(g);
      if (Math.abs(g.anim.lid - previousLid) > 0.0001) lidDirty = true;
      g._previousLid = g.anim.lid;
      if (g.anim.glow > maxGlow) {
        maxGlow = g.anim.glow;
        maxGift = g;
      }
    }
    this.lidDirty = lidDirty;
    this.light.intensity = maxGlow * 2.1;
    // Keep this light in the lighting state even at zero intensity. Toggling a
    // light's visible flag changes the shader light count, which would force a
    // full warm-up recompile of every lit material the first time a box opens.
    this.light.visible = true;
    if (maxGift) {
      maxGift.group.getWorldPosition(this._tmp);
      this.light.position.copy(this._tmp);
      this.light.position.y += maxGift.glowY;
      this.light.position.z += 0.16;
    }
  }

  getGiftWorld(index) {
    const g = this.gifts[index];
    const v = new THREE.Vector3(0, g.glowY, 0.05);
    g.group.localToWorld(v);
    return v;
  }

  getDebugInfo() {
    return {
      boxes: this.gifts.length,
      layout: "ring",
      clusters: 1,
      wishes: 16,
      lidGeometry: "independent hinged lid with beveled edges",
      ribbon: "3D swept satin ribbon + bow loops/knot",
      paper: "MeshPhysicalMaterial + local fiber/normal textures",
      raycastProxies: this.pickProxies.length,
      openIndex: this.openIndex,
      lidOpen: this.openIndex >= 0 ? this.gifts[this.openIndex].anim.lid : 0,
      glow: this.openIndex >= 0 ? this.gifts[this.openIndex].anim.glow : 0,
    };
  }

  dispose() {
    this._killTweens();
    for (const g of this.gifts) {
      g.interiorMat.dispose();
    }
    this.root.traverse((o) => {
      o.geometry?.dispose();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) if (!Object.values(this).includes(m)) m.dispose?.();
    });
    this.scene.remove(this.root);
  }
}
