import { mulberry32, TAU } from "../core/utils.js";

/** Last-resort ambient snow. No Three.js, no WebGL, no network. */
export class FallbackSnow {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.rng = mulberry32(0xf011bac);
    this.flakes = Array.from({ length: 115 }, () => ({
      x: this.rng(), y: this.rng(), r: 0.7 + this.rng() * 2.2, s: 0.025 + this.rng() * 0.055, p: this.rng() * TAU,
    }));
    this.time = 0;
    this.last = 0;
    this.reduced = false;
    this.w = 1;
    this.h = 1;
    this.resize();
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  update(now, reduced = false) {
    this.reduced = reduced;
    const dt = Math.min(0.05, this.last ? (now - this.last) / 1000 : 0.016);
    this.last = now;
    this.time += dt * (reduced ? 0.28 : 1);
    const { ctx, w, h } = this;
    ctx.clearRect(0, 0, w, h);
    // Low blue ridge line and a handful of pine silhouettes keep the fallback in the same world.
    const horizon = h * 0.79;
    const sky = ctx.createLinearGradient(0, h * 0.45, 0, h);
    sky.addColorStop(0, "rgba(17, 47, 66, 0)");
    sky.addColorStop(0.55, "rgba(17, 47, 66, 0.52)");
    sky.addColorStop(1, "rgba(3, 11, 17, 0.86)");
    ctx.fillStyle = sky;
    ctx.fillRect(0, h * 0.45, w, h * 0.55);
    ctx.fillStyle = "rgba(4, 14, 22, 0.72)";
    ctx.beginPath();
    ctx.moveTo(0, horizon);
    for (let x = 0; x <= w; x += 24) {
      const y = horizon - 26 - Math.sin(x * 0.012 + 0.4) * 15 - Math.sin(x * 0.031) * 8;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
    for (let i = 0; i < 17; i++) {
      const x = (i / 16) * w + Math.sin(i * 8.2) * 22;
      const hgt = 35 + ((i * 37) % 46);
      const baseY = horizon + 5;
      ctx.fillStyle = "rgba(3, 13, 19, 0.82)";
      ctx.beginPath();
      ctx.moveTo(x, baseY - hgt);
      ctx.lineTo(x + hgt * 0.27, baseY);
      ctx.lineTo(x - hgt * 0.27, baseY);
      ctx.closePath();
      ctx.fill();
    }
    for (const f of this.flakes) {
      const x = ((f.x * w + Math.sin(this.time * 0.4 + f.p) * 28 + this.time * 9) % (w + 30) + w + 30) % (w + 30) - 15;
      const y = ((f.y * h + this.time * f.s * h) % (h + 16)) - 8;
      ctx.beginPath();
      ctx.fillStyle = `rgba(224, 235, 244, ${0.22 + f.r * 0.14})`;
      ctx.arc(x, y, f.r, 0, TAU);
      ctx.fill();
    }
  }

  dispose() {
    this.ctx?.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
}
