(function () {
  "use strict";

  var C = window.Christmas;
  var clamp = C.clamp;
  var lerp = C.lerp;
  var TAU = C.TAU;
  var mulberry32 = C.mulberry32;

  function rgbString(color) {
    return Math.round(color[0]) + "," + Math.round(color[1]) + "," + Math.round(color[2]);
  }

  function mixColor(a, b, t) {
    return [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
    ];
  }

  // ---------------------------------------------------------------------------
  // Snowfall: three depth layers of soft flakes. No shadow blur in the hot loop.
  // ---------------------------------------------------------------------------

  function makeSnowSprite() {
    var sprite = document.createElement("canvas");
    sprite.width = 64;
    sprite.height = 64;
    var ctx = sprite.getContext("2d");
    var g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.18, "rgba(250,253,255,0.96)");
    g.addColorStop(0.42, "rgba(236,247,252,0.62)");
    g.addColorStop(0.7, "rgba(226,242,249,0.18)");
    g.addColorStop(1, "rgba(220,240,248,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    return sprite;
  }

  function Snowfall(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.sprite = makeSnowSprite();
    this.flakes = [];
    this.w = 0;
    this.h = 0;
    this.dpr = 1;
    this.rng = mulberry32(0x5a0f1a);
    this.reduced = C.prefersReducedMotion();
    this.quality = 1;
  }

  Snowfall.prototype._makeFlake = function (atTop) {
    var r = this.rng;
    var roll = r();
    var layer;
    var size;
    var speed;
    var alpha;
    var wind;
    if (roll < 0.5) {
      layer = 0;
      size = 2.0 + r() * 2.2;
      speed = 18 + r() * 18;
      alpha = 0.36 + r() * 0.25;
      wind = 0.42;
    } else if (roll < 0.86) {
      layer = 1;
      size = 3.6 + r() * 2.6;
      speed = 38 + r() * 27;
      alpha = 0.52 + r() * 0.25;
      wind = 0.7;
    } else {
      layer = 2;
      size = 6.2 + r() * 5.4;
      speed = 82 + r() * 44;
      alpha = 0.44 + r() * 0.3;
      wind = 1;
    }
    return {
      x: r() * this.w,
      y: atTop ? -size * 1.5 - r() * this.h * 0.3 : r() * this.h,
      size: size,
      speed: speed,
      alpha: alpha,
      layer: layer,
      wind: wind,
      swayAmp: 5 + r() * 17 * (0.45 + layer * 0.45),
      swayFreq: 0.55 + r() * 1.2,
      phase: r() * TAU,
      twinkle: 0.72 + r() * 0.28,
      twinkleFreq: 0.8 + r() * 1.9,
      squash: 0.78 + r() * 0.22,
      lean: (r() - 0.5) * 0.45,
    };
  };

  Snowfall.prototype.resize = function (w, h, dpr) {
    w = Math.max(1, w);
    h = Math.max(1, h);
    dpr = clamp(dpr || 1, 1, 2);
    var oldW = this.w || w;
    var oldH = this.h || h;
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var target = clamp(Math.round(((w * h) / 6900) * this.quality), this.quality < 1 ? 44 : 74, 230);
    if (this.flakes.length) {
      for (var i = 0; i < this.flakes.length; i++) {
        this.flakes[i].x = (this.flakes[i].x / oldW) * w;
        this.flakes[i].y = (this.flakes[i].y / oldH) * h;
      }
    }
    while (this.flakes.length > target) this.flakes.pop();
    while (this.flakes.length < target) this.flakes.push(this._makeFlake(false));
  };

  Snowfall.prototype.shiftHorizontal = function (delta) {
    if (!delta) return;
    var w = this.w;
    for (var i = 0; i < this.flakes.length; i++) {
      var f = this.flakes[i];
      f.x -= delta * (24 + f.layer * 94 + f.size * 8);
      if (f.x < -40) f.x += w + 80;
      else if (f.x > w + 40) f.x -= w + 80;
    }
  };

  Snowfall.prototype.draw = function (dt, time) {
    var w = this.w;
    var h = this.h;
    if (!w || !h) return;
    var ctx = this.ctx;
    var flakes = this.flakes;
    var calm = this.reduced ? 0.28 : 1;
    var wind = (10 + 7 * Math.sin(time * 0.23) + 4 * Math.sin(time * 0.71)) * calm;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      f.x += (wind * f.wind + Math.sin(time * f.swayFreq + f.phase) * f.swayAmp) * dt * calm;
      f.y += f.speed * dt * calm;
      if (f.y > h + f.size * 2.4) {
        f.y = -f.size * 2.2 - Math.random() * 30;
        f.x = Math.random() * w;
      }
      if (f.x < -45) f.x += w + 90;
      else if (f.x > w + 45) f.x -= w + 90;

      var s = f.size * 2.5;
      var flicker = f.twinkle * (0.86 + 0.14 * Math.sin(time * f.twinkleFreq + f.phase));
      ctx.globalAlpha = f.alpha * flicker;
      // The near flakes get slightly larger and softer, like out-of-focus snow.
      if (f.layer === 2) {
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.lean);
        ctx.scale(1, f.squash);
        ctx.drawImage(this.sprite, -s * 0.5, -s * 0.5, s, s);
        ctx.restore();
      } else {
        ctx.drawImage(this.sprite, f.x - s * 0.5, f.y - s * 0.5, s, s);
      }
    }
    ctx.globalAlpha = 1;
  };

  // ---------------------------------------------------------------------------
  // Fireworks: rockets + four shell families, rendered additively on 2D canvas.
  // Trail persistence comes from a cheap destination-out fade each frame.
  // ---------------------------------------------------------------------------

  var PALETTES = [
    { main: [255, 207, 111], alt: [255, 239, 192] }, // champagne gold
    { main: [255, 123, 156], alt: [255, 196, 186] }, // rose
    { main: [143, 216, 255], alt: [212, 240, 255] }, // glacier blue
    { main: [127, 239, 195], alt: [221, 255, 226] }, // mint
    { main: [255, 164, 108], alt: [255, 221, 168] }, // coral
    { main: [192, 153, 255], alt: [246, 198, 255] }, // violet
  ];
  var GOLD = { main: [255, 201, 102], alt: [255, 233, 175] };
  var WHITE = [255, 243, 215];
  var TYPES = ["peony", "chrysanthemum", "ring", "willow", "heart", "peony", "chrysanthemum", "ring", "strobe"];

  function Fireworks(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.w = 0;
    this.h = 0;
    this.dpr = 1;
    this.particles = [];
    this.rockets = [];
    this.flashes = [];
    this.mode = "card";
    this.autoTimer = 0.35;
    this.manualLaunches = 0;
    this.autoLaunches = 0;
    this.quality = 1;
    this.maxParticles = 1800;
    this.lastPalette = -1;
    this.hasResidue = false;
    this.heartBursts = 0;
    this.performance = 1;
  }

  Fireworks.prototype.clearCanvas = function () {
    var ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.hasResidue = false;
  };

  Fireworks.prototype.resize = function (w, h, dpr) {
    this.w = Math.max(1, w);
    this.h = Math.max(1, h);
    this.dpr = clamp(dpr || 1, 1, 2);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.quality = this.w < 640 ? 0.7 : 1;
    if (this.performance) this.quality *= this.performance;
    this.maxParticles = this.w < 640 ? 1050 : 1800;
    if (this.performance) this.maxParticles = Math.round(this.maxParticles * Math.max(0.62, this.performance));
    this.particles.length = 0;
    this.rockets.length = 0;
    this.flashes.length = 0;
    this.clearCanvas();
    this.autoTimer = Math.min(this.autoTimer, 0.42);
  };

  Fireworks.prototype.setMode = function (mode) {
    if (this.mode === mode) return;
    this.mode = mode;
    this.autoTimer = mode === "card" ? 0.32 : 1.15;
  };

  Fireworks.prototype._pickPalette = function () {
    var roll = Math.random();
    var index;
    if (roll < 0.37) index = 0;
    else if (roll < 0.57) index = 1;
    else if (roll < 0.72) index = 2;
    else if (roll < 0.82) index = 3;
    else if (roll < 0.92) index = 4;
    else index = 5;
    if (index === this.lastPalette) index = (index + 2) % PALETTES.length;
    this.lastPalette = index;
    return PALETTES[index];
  };

  Fireworks.prototype._pickType = function () {
    return TYPES[Math.floor(Math.random() * TYPES.length)];
  };

  Fireworks.prototype._addParticle = function (x, y, vx, vy, life, size, color, opts) {
    if (this.particles.length >= this.maxParticles) return;
    opts = opts || {};
    this.particles.push({
      x: x,
      y: y,
      px: x,
      py: y,
      vx: vx,
      vy: vy,
      age: 0,
      life: life,
      size: size,
      rgb: rgbString(color),
      gravity: opts.gravity === undefined ? 26 : opts.gravity,
      drag: opts.drag === undefined ? 1.15 : opts.drag,
      twinkle: opts.twinkle || 0,
      twinkleFreq: opts.twinkleFreq || 18,
      phase: Math.random() * TAU,
      core: Math.random() < 0.16,
    });
  };

  Fireworks.prototype.launch = function (targetX, targetY, options) {
    options = options || {};
    var w = this.w;
    var h = this.h;
    if (!w || !h) return;
    targetX = clamp(targetX, w * 0.04, w * 0.96);
    targetY = clamp(targetY, h * 0.06, h * 0.72);

    var palette = options.palette || this._pickPalette();
    var type = options.type || this._pickType();
    if (type === "willow" && !options.palette && Math.random() < 0.72) palette = GOLD;
    var radius =
      options.radius ||
      clamp(Math.min(w, h) * (options.manual ? 0.13 : 0.108), options.manual ? 78 : 70, options.manual ? 170 : 145) *
        (0.86 + Math.random() * 0.26);
    var startY = Math.max(targetY + 86, h * 0.82);
    var startX = clamp(targetX + (Math.random() - 0.5) * Math.min(110, w * 0.1), 8, w - 8);
    var dur = 0.5 + clamp((startY - targetY) / (h * 0.65), 0, 1) * 0.25;
    var delay = options.delay || 0;
    var manual = !!options.manual;
    this.rockets.push({
      startX: startX,
      startY: startY,
      tx: targetX,
      ty: targetY,
      x: startX,
      y: startY,
      px: startX,
      py: startY,
      t: 0,
      dur: dur,
      delay: delay,
      palette: palette,
      type: type,
      radius: radius,
      countScale: options.countScale || 1,
      manual: manual,
      emberAcc: 0,
    });
    if (manual && delay === 0) this.manualLaunches++;
    else if (!manual) this.autoLaunches++;
  };

  Fireworks.prototype.launchClick = function (x, y) {
    this.launch(x, y, {
      manual: true,
      type: this._pickType(),
      radius: clamp(Math.min(this.w, this.h) * 0.15, 92, 190) * (0.9 + Math.random() * 0.22),
    });
    this.autoTimer = Math.max(this.autoTimer, 0.9);
  };

  Fireworks.prototype.welcome = function () {
    var w = this.w;
    var h = this.h;
    if (!w || !h) return;
    var s = Math.min(w, h);
    if (w / h < 0.72) {
      // Portrait: most of the air around the card is above and beside it.
      this.launch(w * 0.24, h * 0.088, {
        type: "chrysanthemum",
        palette: PALETTES[0],
        radius: clamp(s * 0.13, 68, 106),
        countScale: 0.9,
      });
      this.launch(w * 0.77, h * 0.1, {
        type: "peony",
        palette: PALETTES[1],
        radius: clamp(s * 0.12, 62, 98),
        countScale: 0.9,
        delay: 0.4,
      });
      this.launch(w * 0.07, h * 0.27, {
        type: "ring",
        palette: PALETTES[2],
        radius: clamp(s * 0.092, 48, 80),
        countScale: 0.8,
        delay: 0.85,
      });
    } else {
      this.launch(w * 0.155, h * 0.285, {
        type: "chrysanthemum",
        palette: PALETTES[0],
        radius: clamp(s * 0.13, 92, 145),
        countScale: 0.95,
      });
      this.launch(w * 0.845, h * 0.255, {
        type: "peony",
        palette: PALETTES[1],
        radius: clamp(s * 0.125, 92, 140),
        countScale: 0.95,
        delay: 0.42,
      });
      this.launch(w * 0.26, h * 0.125, {
        type: "ring",
        palette: PALETTES[2],
        radius: clamp(s * 0.09, 76, 112),
        countScale: 0.82,
        delay: 1.0,
      });
    }
    this.autoTimer = 2.35;
  };

  Fireworks.prototype.finale = function () {
    var w = this.w;
    var h = this.h;
    if (!w || !h) return;
    this.manualLaunches++;
    var s = Math.min(w, h);
    var big = clamp(s * 0.13, 80, 165);
    this.launch(w * 0.3, h * 0.27, {
      type: "chrysanthemum",
      palette: PALETTES[1],
      radius: big * 0.95,
      manual: true,
      delay: 0.02,
    });
    this.launch(w * 0.53, h * 0.17, {
      type: "peony",
      palette: PALETTES[0],
      radius: big * 1.06,
      manual: true,
      delay: 0.2,
    });
    this.launch(w * 0.72, h * 0.28, {
      type: "ring",
      palette: GOLD,
      radius: big * 0.86,
      manual: true,
      delay: 0.38,
    });
    var portrait = w / h < 0.72;
    this.launch(portrait ? w * 0.81 : w * 0.17, portrait ? h * 0.27 : h * 0.43, {
      type: "heart",
      palette: PALETTES[1],
      radius: big * 0.9,
      manual: true,
      delay: 0.56,
      countScale: 0.96,
    });
    this.autoTimer = Math.max(this.autoTimer, 1.6);
  };

  Fireworks.prototype._burst = function (x, y, palette, type, radius, countScale) {
    var rng = Math.random;
    var scale = this.quality * (countScale || 1);
    var main = palette.main;
    var alt = palette.alt;
    var add = this._addParticle.bind(this);
    var i;
    var angle;
    var speed;
    var vx;
    var vy;
    var color;

    this.flashes.push({
      x: x,
      y: y,
      age: 0,
      life: 0.36,
      radius: radius * 1.12,
      palette: palette,
    });

    if (type === "peony") {
      var peonyCount = Math.round(128 * scale * (0.86 + rng() * 0.28));
      for (i = 0; i < peonyCount; i++) {
        angle = rng() * TAU;
        speed = radius * (0.86 + 0.85 * Math.pow(rng(), 0.72));
        color = mixColor(main, alt, rng() < 0.56 ? rng() * 0.25 : 0.55 + rng() * 0.45);
        add(
          x,
          y,
          Math.cos(angle) * speed,
          Math.sin(angle) * speed,
          1.45 + rng() * 0.85,
          1.45 + rng() * 1.15,
          color,
          {
            gravity: 27,
            drag: 1.22,
            twinkle: rng() < 0.15 ? 12 + rng() * 20 : 0,
            twinkleFreq: 22 + rng() * 20,
          }
        );
      }
      this._addCore(x, y, radius * 0.42, 15, 0.56, main);
    } else if (type === "chrysanthemum") {
      var chrysCount = Math.round(154 * scale * (0.86 + rng() * 0.24));
      for (i = 0; i < chrysCount; i++) {
        angle = rng() * TAU;
        speed = radius * (0.65 + 0.94 * Math.pow(rng(), 0.75));
        color = mixColor(main, alt, rng() < 0.64 ? rng() * 0.35 : 0.55 + rng() * 0.45);
        add(
          x,
          y,
          Math.cos(angle) * speed,
          Math.sin(angle) * speed,
          1.95 + rng() * 0.95,
          1.34 + rng() * 1.14,
          color,
          {
            gravity: 29,
            drag: 0.92,
            twinkle: rng() < 0.1 ? 16 + rng() * 22 : 0,
            twinkleFreq: 20 + rng() * 18,
          }
        );
      }
      // Bright stragglers give a chrysanthemum its fine, hairy outline.
      for (i = 0; i < Math.round(28 * scale); i++) {
        angle = rng() * TAU;
        speed = radius * (0.92 + rng() * 0.45);
        add(
          x,
          y,
          Math.cos(angle) * speed,
          Math.sin(angle) * speed,
          2.05 + rng() * 0.8,
          0.9 + rng() * 0.65,
          mixColor(alt, WHITE, 0.3 + rng() * 0.5),
          { gravity: 26, drag: 0.78, twinkle: 14 + rng() * 18 }
        );
      }
      this._addCore(x, y, radius * 0.44, 17, 0.6, main);
    } else if (type === "ring") {
      var tilt = (rng() - 0.5) * 1.15;
      var flatX = Math.cos(tilt);
      var flatY = Math.sin(tilt);
      var flatten = 0.48 + rng() * 0.14;
      var outerCount = Math.round(82 * scale);
      var innerCount = Math.round(42 * scale);
      function ringVelocity(a, ringRadius) {
        var ux = Math.cos(a) * ringRadius;
        var uy = Math.sin(a) * ringRadius * flatten;
        return {
          vx: ux * flatX - uy * flatY,
          vy: ux * flatY + uy * flatX,
        };
      }
      for (i = 0; i < outerCount; i++) {
        angle = (i / outerCount) * TAU + (rng() - 0.5) * 0.04;
        speed = radius * 1.78 * (0.975 + rng() * 0.06);
        var outerV = ringVelocity(angle, speed);
        color = mixColor(main, alt, rng() < 0.55 ? 0.25 + rng() * 0.35 : 0.72 + rng() * 0.25);
        add(x, y, outerV.vx, outerV.vy, 1.55 + rng() * 0.36, 1.7 + rng() * 0.72, color, {
          gravity: 20,
          drag: 1.08,
          twinkle: rng() < 0.22 ? 9 + rng() * 11 : 0,
        });
      }
      for (i = 0; i < innerCount; i++) {
        angle = (i / innerCount) * TAU + 0.035 + (rng() - 0.5) * 0.04;
        speed = radius * 1.12 * (0.98 + rng() * 0.06);
        var innerV = ringVelocity(angle + Math.PI, speed);
        color = mixColor(alt, WHITE, rng() * 0.38);
        add(x, y, innerV.vx, innerV.vy, 1.5 + rng() * 0.35, 1.35 + rng() * 0.56, color, {
          gravity: 20,
          drag: 1.08,
          twinkle: rng() < 0.16 ? 9 + rng() * 10 : 0,
        });
      }
      for (i = 0; i < Math.round(25 * scale); i++) {
        angle = rng() * TAU;
        speed = radius * (0.22 + rng() * 0.34);
        add(
          x,
          y,
          Math.cos(angle) * speed,
          Math.sin(angle) * speed,
          1.0 + rng() * 0.45,
          1.15 + rng() * 0.7,
          mixColor(main, alt, rng()),
          { gravity: 24, drag: 1.5 }
        );
      }
      this._addCore(x, y, radius * 0.38, 11, 0.48, main);
    } else if (type === "heart") {
      var heartCount = Math.round(116 * scale);
      var heartSpeed = radius * 1.9 / 17;
      for (i = 0; i < heartCount; i++) {
        var heartT = (i / heartCount) * TAU + (rng() - 0.5) * 0.018;
        var heartX = 16 * Math.pow(Math.sin(heartT), 3);
        var heartY = 13 * Math.cos(heartT) - 5 * Math.cos(2 * heartT) - 2 * Math.cos(3 * heartT) - Math.cos(4 * heartT);
        var heartBoost = 0.94 + rng() * 0.11;
        color = mixColor(main, alt, rng() < 0.45 ? rng() * 0.28 : 0.6 + rng() * 0.35);
        add(
          x,
          y,
          heartX * heartSpeed * heartBoost,
          -heartY * heartSpeed * heartBoost,
          1.7 + rng() * 0.6,
          1.5 + rng() * 0.82,
          color,
          {
            gravity: 18,
            drag: 1.02,
            twinkle: rng() < 0.16 ? 11 + rng() * 18 : 0,
            twinkleFreq: 20 + rng() * 16,
          }
        );
      }
      var innerHeartCount = Math.round(34 * scale);
      for (i = 0; i < innerHeartCount; i++) {
        var innerT = (i / innerHeartCount) * TAU;
        var innerX = 16 * Math.pow(Math.sin(innerT), 3);
        var innerY = 13 * Math.cos(innerT) - 5 * Math.cos(2 * innerT) - 2 * Math.cos(3 * innerT) - Math.cos(4 * innerT);
        add(
          x,
          y,
          innerX * heartSpeed * 0.62,
          -innerY * heartSpeed * 0.62,
          1.2 + rng() * 0.35,
          1.05 + rng() * 0.45,
          mixColor(alt, WHITE, 0.38 + rng() * 0.4),
          { gravity: 16, drag: 1.04, twinkle: 10 + rng() * 12 }
        );
      }
      this._addCore(x, y, radius * 0.16, 10, 0.46, main);
      this.heartBursts++;
    } else if (type === "willow") {
      var willowCount = Math.round(118 * scale * (0.9 + rng() * 0.22));
      for (i = 0; i < willowCount; i++) {
        angle = rng() * TAU;
        // A slight upward bias makes the trails rise before gravity takes over.
        speed = radius * (0.63 + 0.7 * Math.pow(rng(), 0.8));
        color = mixColor(main, alt, rng() * 0.67);
        add(
          x,
          y,
          Math.cos(angle) * speed,
          Math.sin(angle) * speed - radius * 0.16,
          2.25 + rng() * 1.08,
          1.5 + rng() * 0.95,
          color,
          {
            gravity: 57,
            drag: 1.16,
            twinkle: rng() < 0.14 ? 9 + rng() * 10 : 0,
            twinkleFreq: 16 + rng() * 12,
          }
        );
      }
      this._addCore(x, y, radius * 0.35, 13, 0.55, main);
    } else {
      // Strobe crackle: a tight bouquet of hard little twinkles.
      var strobeCount = Math.round(108 * scale * (0.88 + rng() * 0.26));
      for (i = 0; i < strobeCount; i++) {
        angle = rng() * TAU;
        speed = radius * (0.72 + 0.82 * Math.pow(rng(), 0.65));
        color = mixColor(alt, WHITE, rng() < 0.45 ? 0.2 + rng() * 0.5 : 0);
        add(
          x,
          y,
          Math.cos(angle) * speed,
          Math.sin(angle) * speed,
          1.25 + rng() * 0.85,
          1.3 + rng() * 0.72,
          color,
          {
            gravity: 22,
            drag: 1.32,
            twinkle: 24 + rng() * 24,
            twinkleFreq: 24 + rng() * 22,
          }
        );
      }
      this._addCore(x, y, radius * 0.36, 10, 0.5, main);
    }
  };

  Fireworks.prototype._addCore = function (x, y, reach, count, life, main) {
    for (var i = 0; i < count; i++) {
      var a = Math.random() * TAU;
      var s = reach * (0.25 + Math.random() * 0.75) * 2.2;
      this._addParticle(
        x,
        y,
        Math.cos(a) * s,
        Math.sin(a) * s,
        life * (0.6 + Math.random() * 0.55),
        1.25 + Math.random() * 1.3,
        mixColor(main, WHITE, 0.55 + Math.random() * 0.45),
        { gravity: 12, drag: 2.0, twinkle: 0 }
      );
    }
  };

  Fireworks.prototype._autoLaunch = function () {
    var w = this.w;
    var h = this.h;
    var aspect = w / h;
    var s = Math.min(w, h);
    var x;
    var y;
    var type = this._pickType();
    var radius;
    var palette = null;

    if (this.mode === "card") {
      if (aspect < 0.72 && Math.random() < 0.55) {
        // Above the card on portrait screens.
        x = w * (0.2 + Math.random() * 0.6);
        y = h * (0.055 + Math.random() * 0.055);
        radius = clamp(s * (0.095 + Math.random() * 0.03), 58, 95);
      } else {
        var left = Math.random() < 0.5;
        x = left ? w * (0.04 + Math.random() * 0.2) : w * (0.76 + Math.random() * 0.2);
        y = h * (0.1 + Math.random() * 0.33);
        radius = clamp(s * (0.08 + Math.random() * 0.035), 62, 116);
      }
      // Gentle short-lived shells around the greeting card.
      if (type === "willow") type = Math.random() < 0.5 ? "peony" : "ring";
      this.autoTimer = 1.2 + Math.random() * 0.75;
    } else {
      x = w * (0.15 + Math.random() * 0.7);
      y = h * (0.11 + Math.random() * 0.28);
      radius = clamp(s * (0.105 + Math.random() * 0.055), 90, 176);
      this.autoTimer = 2.9 + Math.random() * 2.1;
    }

    if (type === "willow") palette = GOLD;
    else if (type === "ring") palette = Math.random() < 0.5 ? PALETTES[2] : PALETTES[1];
    else if (type === "chrysanthemum") palette = Math.random() < 0.45 ? PALETTES[0] : palette;
    this.launch(x, y, {
      type: type,
      palette: palette || undefined,
      radius: radius,
      manual: false,
      countScale: this.mode === "card" ? 0.86 : 1,
    });
  };

  Fireworks.prototype.update = function (dt, time) {
    if (!this.w || !this.h) return;
    dt = clamp(dt, 0, 0.04);
    var w = this.w;
    var h = this.h;
    var ctx = this.ctx;
    var i;
    var p;
    var f;
    var r;

    this.autoTimer -= dt;
    if (this.autoTimer <= 0) {
      this._autoLaunch();
    }

    // Rocket ascent.
    for (i = this.rockets.length - 1; i >= 0; i--) {
      r = this.rockets[i];
      if (r.delay > 0) {
        r.delay -= dt;
        continue;
      }
      r.t += dt;
      var u = clamp(r.t / r.dur, 0, 1);
      var ease = 1 - Math.pow(1 - u, 2.2);
      r.px = r.x;
      r.py = r.y;
      r.x = r.startX + (r.tx - r.startX) * (u * u * (3 - 2 * u));
      r.y = r.startY + (r.ty - r.startY) * ease;

      r.emberAcc += dt;
      while (r.emberAcc > 0.026) {
        r.emberAcc -= 0.026;
        this._addParticle(
          r.x + (Math.random() - 0.5) * 5,
          r.y + (Math.random() - 0.5) * 5,
          (Math.random() - 0.5) * 34,
          16 + Math.random() * 36,
          0.25 + Math.random() * 0.34,
          0.8 + Math.random() * 1.0,
          Math.random() < 0.55 ? WHITE : r.palette.alt,
          { gravity: 38 + Math.random() * 35, drag: 1.2, twinkle: 0 }
        );
      }

      if (u >= 1) {
        this.rockets.splice(i, 1);
        this._burst(r.tx, r.ty, r.palette, r.type, r.radius, r.countScale);
      }
    }

    // Per-particle drag, gravity, and fading.
    for (i = this.particles.length - 1; i >= 0; i--) {
      p = this.particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.particles[i] = this.particles[this.particles.length - 1];
        this.particles.pop();
        continue;
      }
      var dragF = Math.exp(-p.drag * dt);
      p.vx *= dragF;
      p.vy = p.vy * dragF + p.gravity * dt;
      p.px = p.x;
      p.py = p.y;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    // Flash cores.
    for (i = this.flashes.length - 1; i >= 0; i--) {
      f = this.flashes[i];
      f.age += dt;
      if (f.age >= f.life) {
        this.flashes.splice(i, 1);
      }
    }

    // A canvas trail-fade is asymptotic: once alpha gets down to 8-bit values
    // like 1/255, repeated destination-out blending can round it back to the
    // same value forever. Clear the whole canvas explicitly as soon as the
    // last particle, rocket and flash are gone, so no firework ghost survives.
    if (this.particles.length === 0 && this.rockets.length === 0 && this.flashes.length === 0) {
      if (this.hasResidue) this.clearCanvas();
      return;
    }
    this.hasResidue = true;

    // Fade old light rather than clearing: that persistence draws the trails.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "destination-out";
    var fade = 1 - Math.pow(0.895, dt * 60);
    ctx.fillStyle = "rgba(0,0,0," + fade.toFixed(4) + ")";
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Burst flash halos.
    for (i = 0; i < this.flashes.length; i++) {
      f = this.flashes[i];
      var ft = f.age / f.life;
      var flashR = f.radius * (0.3 + (1 - Math.pow(1 - ft, 2)) * 0.54);
      var fg = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, flashR);
      var mainRgb = rgbString(f.palette.main);
      var altRgb = rgbString(f.palette.alt);
      var flashAlpha = Math.pow(1 - ft, 1.6);
      fg.addColorStop(0, "rgba(" + altRgb + "," + (0.72 * flashAlpha).toFixed(3) + ")");
      fg.addColorStop(0.26, "rgba(" + mainRgb + "," + (0.3 * flashAlpha).toFixed(3) + ")");
      fg.addColorStop(0.64, "rgba(" + mainRgb + "," + (0.07 * flashAlpha).toFixed(3) + ")");
      fg.addColorStop(1, "rgba(" + mainRgb + ",0)");
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(f.x, f.y, flashR, 0, TAU);
      ctx.fill();
    }

    // Burst particles: a short luminous stroke from the previous position.
    for (i = 0; i < this.particles.length; i++) {
      p = this.particles[i];
      var ratio = p.age / p.life;
      var fadeV = 1 - ratio;
      var alpha = Math.pow(fadeV, 1.16);
      if (p.twinkle > 0) {
        alpha *= 0.44 + 0.56 * Math.pow(0.5 + 0.5 * Math.sin(p.age * p.twinkleFreq + p.phase), 2.0);
      }
      ctx.strokeStyle = "rgba(" + p.rgb + "," + alpha.toFixed(3) + ")";
      ctx.lineWidth = p.size * (0.5 + fadeV * 0.5);
      ctx.beginPath();
      ctx.moveTo(p.px, p.py);
      ctx.lineTo(p.x + 0.015, p.y + 0.015);
      ctx.stroke();

      if (fadeV > 0.16 && p.size > 1.25) {
        ctx.strokeStyle = "rgba(" + p.rgb + "," + (alpha * 0.15).toFixed(3) + ")";
        ctx.lineWidth = p.size * 3.15;
        ctx.beginPath();
        ctx.moveTo(p.px, p.py);
        ctx.lineTo(p.x + 0.015, p.y + 0.015);
        ctx.stroke();
      }

      if (p.core && fadeV > 0.38) {
        ctx.fillStyle = "rgba(255,245,219," + (alpha * 0.62).toFixed(3) + ")";
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.55, 0, TAU);
        ctx.fill();
      }
    }

    // Rockets: a thin warm core with a wider translucent afterglow.
    for (i = 0; i < this.rockets.length; i++) {
      r = this.rockets[i];
      if (r.delay > 0 || r.t <= 0) continue;
      var tx = r.px + (r.x - r.px) * 3.2;
      var ty = r.py + (r.y - r.py) * 3.2;
      ctx.strokeStyle = "rgba(255,197,115,0.18)";
      ctx.lineWidth = 4.4;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(r.x, r.y);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,243,207,0.95)";
      ctx.lineWidth = 1.55;
      ctx.beginPath();
      ctx.moveTo(r.px, r.py);
      ctx.lineTo(r.x, r.y);
      ctx.stroke();
      ctx.fillStyle = "rgba(255,239,186,0.85)";
      ctx.beginPath();
      ctx.arc(r.x, r.y, 1.45, 0, TAU);
      ctx.fill();
    }

    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
  };

  Fireworks.prototype.getDebugInfo = function () {
    return {
      particles: this.particles.length,
      rockets: this.rockets.length,
      flashes: this.flashes.length,
      manualLaunches: this.manualLaunches,
      autoLaunches: this.autoLaunches,
      mode: this.mode,
      nextAutoIn: this.autoTimer,
      heartBursts: this.heartBursts,
    };
  };

  // ---------------------------------------------------------------------------
  // Magic layer: ambient gold dust, intro gathering and touch wish effects
  // ---------------------------------------------------------------------------

  function makeMoteSprite() {
    var sprite = document.createElement("canvas");
    sprite.width = 48;
    sprite.height = 48;
    var ctx = sprite.getContext("2d");
    var g = ctx.createRadialGradient(24, 24, 0, 24, 24, 24);
    g.addColorStop(0, "rgba(255,251,231,1)");
    g.addColorStop(0.12, "rgba(255,231,168,0.98)");
    g.addColorStop(0.34, "rgba(255,199,108,0.48)");
    g.addColorStop(0.68, "rgba(238,153,63,0.1)");
    g.addColorStop(1, "rgba(220,126,40,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 48, 48);
    return sprite;
  }

  function drawHeart(ctx, x, y, size, rotation) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation || 0);
    ctx.scale(size, size);
    ctx.beginPath();
    ctx.moveTo(0, 0.34);
    ctx.bezierCurveTo(-0.54, -0.08, -0.57, -0.6, -0.25, -0.62);
    ctx.bezierCurveTo(-0.09, -0.63, -0.02, -0.5, 0, -0.35);
    ctx.bezierCurveTo(0.02, -0.5, 0.09, -0.63, 0.25, -0.62);
    ctx.bezierCurveTo(0.57, -0.6, 0.54, -0.08, 0, 0.34);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawSpark(ctx, x, y, size, rotation) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation || 0);
    ctx.beginPath();
    for (var i = 0; i < 8; i++) {
      var a = (i / 8) * TAU;
      var r = i % 2 === 0 ? size : size * 0.3;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function MagicLayer(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.w = 0;
    this.h = 0;
    this.dpr = 1;
    this.rng = mulberry32(0x51a7d057);
    this.sprite = makeMoteSprite();
    this.dust = [];
    this.particles = [];
    this.gather = null;
    this.ambient = 1;
    this.starWishes = 0;
    this.giftSparkles = 0;
    this.dustScale = 1;
    this.reduced = false;
  }

  MagicLayer.prototype._makeDust = function (seeded) {
    var r = this.rng;
    return {
      angle: (seeded ? r() : Math.random()) * TAU,
      orbit: 0.38 + (seeded ? r() : Math.random()) * 0.86,
      height: seeded ? r() : Math.random(),
      rise: 0.012 + (seeded ? r() : Math.random()) * 0.028,
      spin: (seeded ? r() : Math.random()) < 0.5 ? -1 : 1,
      spinSpeed: 0.03 + (seeded ? r() : Math.random()) * 0.1,
      size: 1.1 + (seeded ? r() : Math.random()) * 2.3,
      phase: (seeded ? r() : Math.random()) * TAU,
      twinkle: 0.9 + (seeded ? r() : Math.random()) * 2.1,
      alpha: 0.22 + (seeded ? r() : Math.random()) * 0.42,
    };
  };

  MagicLayer.prototype.resize = function (w, h, dpr) {
    this.w = Math.max(1, w);
    this.h = Math.max(1, h);
    this.dpr = Math.min(dpr || 1, 1.5);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.buildDust();
  };

  MagicLayer.prototype.setDustScale = function (scale) {
    scale = clamp(scale, 0.25, 1);
    if (Math.abs(scale - this.dustScale) < 0.01) return;
    this.dustScale = scale;
    this.buildDust();
  };

  MagicLayer.prototype.buildDust = function () {
    var target = clamp(Math.round((this.w * this.h) / 14500), 28, 88);
    target = Math.max(12, Math.round(target * this.dustScale));
    this.dust.length = 0;
    for (var i = 0; i < target; i++) this.dust.push(this._makeDust(true));
  };

  MagicLayer.prototype._addParticle = function (p) {
    if (this.particles.length >= 220) return;
    this.particles.push(p);
  };

  MagicLayer.prototype.starWish = function (x, y) {
    this.starWishes++;
    var i;
    var a;
    var s;
    for (i = 0; i < 52; i++) {
      a = Math.random() * TAU;
      s = 54 + Math.random() * 180;
      this._addParticle({
        kind: "spark",
        x: x,
        y: y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 12,
        age: 0,
        life: 0.65 + Math.random() * 1.3,
        size: 2 + Math.random() * 4.8,
        drag: 2.15,
        gravity: 18,
        rotation: Math.random() * TAU,
        vr: (Math.random() - 0.5) * 5,
        color: Math.random() < 0.56 ? [255, 214, 138] : [255, 239, 190],
      });
    }
    for (i = 0; i < 18; i++) {
      a = Math.random() * TAU;
      s = 18 + Math.random() * 54;
      this._addParticle({
        kind: "heart",
        x: x + (Math.random() - 0.5) * 22,
        y: y + (Math.random() - 0.5) * 16,
        vx: Math.cos(a) * s,
        vy: -22 - Math.random() * 64,
        age: 0,
        life: 1.8 + Math.random() * 1.55,
        size: 7 + Math.random() * 10,
        drag: 0.72,
        gravity: -9,
        rotation: (Math.random() - 0.5) * 0.42,
        vr: (Math.random() - 0.5) * 0.65,
        color: Math.random() < 0.55 ? [255, 149, 161] : [255, 198, 134],
      });
    }
  };

  MagicLayer.prototype.giftSparkle = function (x, y, palette) {
    this.giftSparkles++;
    var colors = palette || [[255, 222, 150], [255, 241, 207], [250, 178, 162]];
    for (var i = 0; i < 28; i++) {
      var a = Math.random() * TAU;
      var s = 26 + Math.random() * 115;
      this._addParticle({
        kind: i % 3 === 0 ? "spark" : "dot",
        x: x,
        y: y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 16,
        age: 0,
        life: 0.5 + Math.random() * 0.95,
        size: 1.5 + Math.random() * 3.3,
        drag: 2.7,
        gravity: 30,
        rotation: Math.random() * TAU,
        vr: (Math.random() - 0.5) * 4,
        color: colors[i % colors.length],
      });
    }
  };

  MagicLayer.prototype.beginGather = function (targetX, targetY, duration) {
    var r = this.rng;
    var count = clamp(Math.round((this.w * this.h) / 12000), 38, 96);
    var parts = [];
    for (var i = 0; i < count; i++) {
      var angle = r() * TAU;
      var distance = Math.max(this.w, this.h) * (0.35 + r() * 0.42);
      parts.push({
        sx: targetX + Math.cos(angle) * distance,
        sy: targetY + Math.sin(angle) * distance * 0.72,
        delay: r() * duration * 0.32,
        dur: duration * (0.5 + r() * 0.22),
        size: 1.5 + r() * 3.2,
        phase: r() * TAU,
        arc: (r() - 0.5) * 2.9,
        swirl: 10 + r() * 44,
      });
    }
    this.gather = { age: 0, duration: duration, targetX: targetX, targetY: targetY, parts: parts };
  };

  MagicLayer.prototype.clearGather = function () {
    this.gather = null;
  };

  MagicLayer.prototype.update = function (dt) {
    var calm = this.reduced ? 0.2 : 1;
    var i;
    for (i = 0; i < this.dust.length; i++) {
      var d = this.dust[i];
      d.angle += d.spin * d.spinSpeed * dt * calm;
      d.height += d.rise * dt * calm;
      if (d.height > 1.04) {
        d.height = -0.03;
        d.angle = Math.random() * TAU;
      }
    }
    if (this.gather) {
      this.gather.age += dt * 1000;
      if (this.gather.age > this.gather.duration + 140) this.gather = null;
    }
    for (i = this.particles.length - 1; i >= 0; i--) {
      var p = this.particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.particles.splice(i, 1);
        continue;
      }
      var drag = Math.exp(-p.drag * dt);
      p.vx *= drag;
      p.vy = p.vy * drag + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.vr * dt;
    }
  };

  MagicLayer.prototype.draw = function (time) {
    var ctx = this.ctx;
    var w = this.w;
    var h = this.h;
    var dpr = this.dpr;
    var i;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = "lighter";

    // Gold dust rises in a loose, slowly turning helix around the tree.
    var ambient = this.ambient * (this.reduced ? 0.6 : 1);
    var rx = Math.min(w * 0.205, h * 0.285);
    var bottom = h * 0.795;
    var span = h * 0.62;
    for (i = 0; i < this.dust.length; i++) {
      var d = this.dust[i];
      if (d.height < 0) continue;
      var taper = 1 - 0.69 * Math.min(1, d.height);
      var rr = rx * d.orbit * taper;
      var x = w * 0.5 + Math.cos(d.angle) * rr;
      var y = bottom - d.height * span + Math.sin(d.angle) * rr * 0.075;
      var twinkle = 0.64 + 0.36 * Math.sin(time * d.twinkle + d.phase);
      var alpha = d.alpha * twinkle * ambient * (1 - Math.max(0, d.height - 0.92) / 0.08);
      if (alpha <= 0.01) continue;
      var s = d.size * (0.72 + 0.44 * d.height) * 6.4;
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.drawImage(this.sprite, x - s * 0.5, y - s * 0.5, s, s);
    }
    ctx.globalAlpha = 1;

    if (this.gather) {
      var gathering = this.gather;
      for (i = 0; i < gathering.parts.length; i++) {
        var gp = gathering.parts[i];
        var u = clamp((gathering.age - gp.delay) / gp.dur, 0, 1);
        if (u <= 0 || u >= 1) continue;
        var e = u * u * (3 - 2 * u);
        var inv = 1 - e;
        var wob = gp.phase + gathering.age * 0.0019;
        var gx = lerp(gp.sx, gathering.targetX, e) + Math.cos(wob) * gp.swirl * inv + Math.sin(wob * 1.7) * gp.arc * 10 * inv;
        var gy = lerp(gp.sy, gathering.targetY, e) + Math.sin(wob * 1.3) * gp.swirl * inv - gp.arc * 8 * inv;
        var ga = Math.sin(Math.PI * u) * (0.55 + 0.32 * Math.sin(gp.phase + gathering.age * 0.01));
        if (ga <= 0.01) continue;
        var gs = gp.size * (1.25 - 0.55 * e) * 5.8;
        ctx.globalAlpha = clamp(ga, 0, 1);
        ctx.drawImage(this.sprite, gx - gs * 0.5, gy - gs * 0.5, gs, gs);
      }
      ctx.globalAlpha = 1;
    }

    for (i = 0; i < this.particles.length; i++) {
      var p = this.particles[i];
      var fade = Math.pow(1 - p.age / p.life, 1.1);
      var col = p.color;
      if (p.kind === "heart") {
        ctx.globalAlpha = clamp(fade * 0.9, 0, 1);
        ctx.fillStyle = "rgb(" + col[0] + "," + col[1] + "," + col[2] + ")";
        drawHeart(ctx, p.x, p.y, p.size, p.rotation);
      } else if (p.kind === "spark") {
        ctx.globalAlpha = clamp(fade, 0, 1);
        ctx.fillStyle = "rgb(" + col[0] + "," + col[1] + "," + col[2] + ")";
        drawSpark(ctx, p.x, p.y, p.size * (0.6 + fade * 0.6), p.rotation);
      } else {
        var ds = p.size * (0.6 + fade * 0.7) * 5.2;
        ctx.globalAlpha = clamp(fade, 0, 1);
        ctx.drawImage(this.sprite, p.x - ds * 0.5, p.y - ds * 0.5, ds, ds);
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  };

  MagicLayer.prototype.getDebugInfo = function () {
    return {
      dust: this.dust.length,
      particles: this.particles.length,
      gatherActive: !!this.gather,
      starWishes: this.starWishes,
      giftSparkles: this.giftSparkles,
    };
  };

  C.MagicLayer = MagicLayer;
  C.Snowfall = Snowfall;
  C.Fireworks = Fireworks;
})();
