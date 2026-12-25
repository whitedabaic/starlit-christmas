import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { BokehPass } from "three/addons/postprocessing/BokehPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { SMAAPass } from "three/addons/postprocessing/SMAAPass.js";
import { N8AOPass } from "n8ao";
import { QUALITY } from "../core/quality.js";

/**
 * One HDR beauty pass feeds a restrained post chain:
 *   occlusion -> HDR-threshold bloom -> subtle depth of field -> ACES/output.
 * Bloom is selective by luminance: diffuse snow and paper stay below 1.0,
 * while bulbs, particles, fireworks and star cores are authored in HDR.
 */
export class RenderPipeline {
  constructor({ canvas, scene, camera, tier = "high", width, height, pixelRatio, onContextLost }) {
    this.canvas = canvas;
    this.scene = scene;
    this.camera = camera;
    this.tier = tier;
    this.width = width;
    this.height = height;
    this.pixelRatio = pixelRatio;
    this.cinematic = false;
    this.focusPoint = new THREE.Vector3(0, 4.3, 0);
    this.onContextLost = onContextLost;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      stencil: false,
      powerPreference: "high-performance",
      depth: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = true;
    // r187 removed PCFSoftShadowMap; PCFShadowMap with a normal bias and a
    // generous sharp map gives clean fir shadows without VSM light bleeding.
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // The world and its directional moon are static; orbits only move the
    // camera, which does not invalidate a light-space shadow map. Refresh it
    // only when geometry/visibility changes (gift lids, tier swaps, dissolve).
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.setClearColor(0x050b14, 1);
    this.renderer.info.autoReset = false;
    this.maxAnisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.hdr = !!(
      this.renderer.extensions.has("EXT_color_buffer_float") ||
      this.renderer.extensions.has("EXT_color_buffer_half_float")
    );
    this._onLost = (event) => {
      event.preventDefault();
      this.onContextLost?.(event);
    };
    this.canvas.addEventListener("webglcontextlost", this._onLost, false);

    this._buildComposer();
    this.resize(width, height, pixelRatio);
  }

  _disposeComposer() {
    if (!this.composer) return;
    for (const pass of this.composer.passes) {
      pass.dispose?.();
    }
    this.composer.dispose();
    this.composer = null;
    this.n8ao = null;
    this.bloom = null;
    this.bokeh = null;
    this.renderPass = null;
    this.output = null;
    this.smaa = null;
  }

  _buildComposer() {
    this._disposeComposer();
    const cfg = QUALITY[this.tier];
    const w = Math.max(2, Math.floor(this.width));
    const h = Math.max(2, Math.floor(this.height));
    const target = new THREE.WebGLRenderTarget(w, h, {
      type: this.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
    });
    target.texture.name = `beauty-${this.tier}`;
    const composer = new EffectComposer(this.renderer, target);
    composer.setPixelRatio(this.pixelRatio);
    composer.setSize(this.width, this.height);

    if (cfg.ao) {
      const ao = new N8AOPass(this.scene, this.camera, w, h);
      ao.configuration.gammaCorrection = false;
      ao.configuration.aoRadius = 0.58;
      ao.configuration.distanceFalloff = 0.7;
      ao.configuration.intensity = cfg.aoHalf ? 1.65 : 2.15;
      ao.configuration.color = new THREE.Color(0x07121c);
      ao.configuration.halfRes = !!cfg.aoHalf;
      ao.setQualityMode(cfg.aoHalf ? "Low" : "Medium");
      ao.enabled = true;
      composer.addPass(ao);
      this.n8ao = ao;
    } else {
      const pass = new RenderPass(this.scene, this.camera);
      composer.addPass(pass);
      this.renderPass = pass;
    }

    if (cfg.bloom) {
      const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.2, 0.52, this.hdr ? 1.16 : 0.76);
      bloom.threshold = this.hdr ? 1.16 : 0.76;
      bloom.strength = cfg.bloomScale < 0.5 ? 0.14 : 0.24;
      bloom.radius = 0.52;
      bloom.enabled = true;
      if (cfg.bloomScale < 1) bloom.setSize(w * cfg.bloomScale, h * cfg.bloomScale);
      composer.addPass(bloom);
      this.bloom = bloom;
    }

    if (cfg.dof) {
      const bokeh = new BokehPass(this.scene, this.camera, {
        focus: 18,
        aperture: 0.00011,
        maxblur: 0.0038,
      });
      bokeh.enabled = !this.cinematic;
      composer.addPass(bokeh);
      this.bokeh = bokeh;
    }

    const output = new OutputPass();
    composer.addPass(output);
    this.output = output;

    if (cfg.ao) {
      const smaa = new SMAAPass();
      composer.addPass(smaa);
      this.smaa = smaa;
    }

    this.composer = composer;
    this.passInfo = {
      ao: cfg.ao ? (cfg.aoHalf ? "low-half-res" : "medium") : "off",
      bloom: cfg.bloom ? "unreal" : "off",
      dof: cfg.dof ? "bokeh" : "off",
      smaa: cfg.ao,
      hdr: this.hdr,
    };
  }

  setTier(tier) {
    if (tier === this.tier || !QUALITY[tier]) return;
    this.tier = tier;
    this._buildComposer();
    this.renderer.shadowMap.needsUpdate = true;
  }

  setCinematic(on) {
    this.cinematic = !!on;
    if (this.bokeh) this.bokeh.enabled = !this.cinematic;
  }

  setFocus(point) {
    this.focusPoint.copy(point);
  }

  setExposure(value) {
    this.renderer.toneMappingExposure = value;
  }

  resize(width, height, pixelRatio) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.pixelRatio = pixelRatio;
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(this.width, this.height, false);
    if (this.composer) {
      this.composer.setPixelRatio(pixelRatio);
      this.composer.setSize(this.width, this.height);
    }
    if (this.bloom && QUALITY[this.tier].bloomScale < 1) {
      const scale = QUALITY[this.tier].bloomScale;
      this.bloom.setSize(this.width * scale, this.height * scale);
    }
  }

  render(dt) {
    if (this.bokeh?.enabled) {
      const focus = this.camera.position.distanceTo(this.focusPoint);
      this.bokeh.uniforms.focus.value = focus;
    }
    this.renderer.info.reset();
    this.composer.render(dt);
  }

  getDebugInfo() {
    return {
      tier: this.tier,
      hdr: this.hdr,
      passes: { ...this.passInfo },
      pixelRatio: this.pixelRatio,
      width: this.width,
      height: this.height,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      points: this.renderer.info.render.points,
      exposure: this.renderer.toneMappingExposure,
      outputColorSpace: this.renderer.outputColorSpace,
      toneMapping: "ACESFilmic",
      nestedPasses: QUALITY[this.tier].ao ? 2 : 1,
    };
  }

  dispose() {
    this.canvas.removeEventListener("webglcontextlost", this._onLost);
    this._disposeComposer();
    this.renderer.dispose();
  }
}
