(function () {
  "use strict";

  var C = window.Christmas;
  var clamp = C.clamp;
  var TAU = C.TAU;
  var mulberry32 = C.mulberry32;

  function ellipseGlow(ctx, cx, cy, rx, ry, colorStops, composite) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(rx, ry);
    var g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (var i = 0; i < colorStops.length; i++) {
      g.addColorStop(colorStops[i][0], colorStops[i][1]);
    }
    ctx.fillStyle = g;
    if (composite) ctx.globalCompositeOperation = composite;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawAurora(ctx, w, h, baseY, height, colors, phase) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    if ("filter" in ctx) ctx.filter = "blur(" + Math.max(14, h * 0.026) + "px)";

    var steps = 26;
    var top = [];
    var bottom = [];
    for (var i = 0; i <= steps; i++) {
      var u = i / steps;
      var x = u * w;
      var wave =
        Math.sin(u * 5.1 + phase) * h * 0.022 +
        Math.sin(u * 2.0 + phase * 1.7) * h * 0.018;
      var topY = baseY + wave;
      top.push({ x: x, y: topY });
      bottom.push({
        x: x,
        y: topY + height * (0.7 + 0.3 * Math.sin(u * 6.2 + phase * 1.3)),
      });
    }
    var g = ctx.createLinearGradient(0, baseY - height * 0.4, 0, baseY + height * 1.3);
    g.addColorStop(0, colors[0]);
    g.addColorStop(0.46, colors[1]);
    g.addColorStop(1, "rgba(20,80,86,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(top[0].x, top[0].y);
    for (var t = 1; t < top.length; t++) ctx.lineTo(top[t].x, top[t].y);
    for (var b = bottom.length - 1; b >= 0; b--) ctx.lineTo(bottom[b].x, bottom[b].y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawRidge(ctx, w, h, baseY, amplitude, phase, topColor, bottomColor, snowLine) {
    var points = [];
    var steps = Math.max(48, Math.round(w / 14));
    ctx.save();
    if ("filter" in ctx) ctx.filter = "blur(" + Math.max(0.8, h * 0.0018) + "px)";
    var gradient = ctx.createLinearGradient(0, baseY - amplitude, 0, baseY + h * 0.1);
    gradient.addColorStop(0, topColor);
    gradient.addColorStop(0.55, topColor);
    gradient.addColorStop(1, bottomColor);
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(-20, baseY);
    for (var i = 0; i <= steps; i++) {
      var u = i / steps;
      var v =
        0.22 +
        0.38 * (1 - Math.abs(Math.sin(u * 8.8 + phase))) +
        0.23 * (1 - Math.abs(Math.sin(u * 18.3 + phase * 1.8))) +
        0.1 * (1 - Math.abs(Math.sin(u * 34.1 + phase * 0.7))) +
        0.06 * Math.sin(u * 46 + phase * 2.2);
      var y = baseY - amplitude * clamp(v, 0.04, 1.03);
      points.push([u * w, y]);
      ctx.lineTo(u * w, y);
    }
    ctx.lineTo(w, baseY + h * 0.1);
    ctx.lineTo(0, baseY + h * 0.1);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    if (snowLine) {
      ctx.save();
      if ("filter" in ctx) ctx.filter = "blur(1px)";
      ctx.strokeStyle = snowLine;
      ctx.lineWidth = Math.max(0.8, h * 0.0014);
      ctx.beginPath();
      for (var j = 0; j < points.length; j++) {
        if (j === 0) ctx.moveTo(points[j][0], points[j][1]);
        else ctx.lineTo(points[j][0], points[j][1]);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawPineSilhouette(ctx, x, baseY, height, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (var j = 0; j < 4; j++) {
      var top = baseY - height + height * j * 0.18;
      var bottom = baseY - height * (0.66 - j * 0.22);
      var half = height * (0.082 + j * 0.057);
      ctx.moveTo(x, top);
      ctx.lineTo(x - half, bottom);
      ctx.lineTo(x + half, bottom);
      ctx.closePath();
    }
    ctx.fillRect(x - height * 0.032, baseY - height * 0.24, height * 0.064, height * 0.24);
    ctx.fill();
  }

  function buildDistantLandscape(ctx, w, h) {
    drawRidge(
      ctx,
      w,
      h,
      h * 0.438,
      h * 0.125,
      2.1,
      "rgba(74,105,130,0.38)",
      "rgba(19,47,66,0.82)",
      "rgba(191,216,230,0.21)"
    );
    drawRidge(
      ctx,
      w,
      h,
      h * 0.452,
      h * 0.08,
      5.4,
      "rgba(24,55,77,0.78)",
      "rgba(9,30,45,0.94)",
      "rgba(153,190,210,0.13)"
    );

    var rng = mulberry32(0x51a0f0e5);
    var haze = "rgba(8,29,41,";
    ctx.save();
    if ("filter" in ctx) ctx.filter = "blur(" + (w < 700 ? 1.1 : 1.8) + "px)";
    var farCount = Math.max(10, Math.round(w / 54));
    for (var i = 0; i < farCount; i++) {
      var fx = (i + 0.22 + rng() * 0.56) * (w / farCount);
      var fh = h * (0.036 + rng() * 0.04);
      var edgeWeight = Math.abs(fx / w - 0.5) * 2;
      drawPineSilhouette(ctx, fx, h * 0.392, fh, haze + (0.3 + edgeWeight * 0.22).toFixed(2) + ")");
    }
    if ("filter" in ctx) ctx.filter = "blur(" + (w < 700 ? 2 : 3.1) + "px)";
    var nearCount = Math.max(6, Math.round(w / 124));
    for (var j = 0; j < nearCount; j++) {
      var nx = (j + 0.16 + rng() * 0.68) * (w / nearCount);
      var nh = h * (0.06 + rng() * 0.045);
      var nearWeight = Math.abs(nx / w - 0.5) * 2;
      drawPineSilhouette(ctx, nx, h * 0.414, nh, haze + (0.42 + nearWeight * 0.28).toFixed(2) + ")");
    }
    ctx.restore();
  }

  function Backdrop(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.base = document.createElement("canvas");
    this.bctx = this.base.getContext("2d");
    this.w = 0;
    this.h = 0;
    this.dpr = 1;
    this.stars = [];
  }

  Backdrop.prototype.resize = function (w, h, dpr) {
    dpr = Math.min(dpr || 1, 1.5);
    if (w === this.w && h === this.h && dpr === this.dpr) return;
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.round(w * dpr));
    this.canvas.height = Math.max(1, Math.round(h * dpr));
    this.base.width = this.canvas.width;
    this.base.height = this.canvas.height;
    this.build();
  };

  Backdrop.prototype.build = function () {
    var w = this.w;
    var h = this.h;
    var ctx = this.bctx;
    var rng = mulberry32(0x25c0ffee);

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, w, h);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    // Clear winter-night sky. The snowfield below is drawn by WebGL in 3D, so
    // this layer stays deliberately clean: sky, airglow, stars and aurora.
    var sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#020a14");
    sky.addColorStop(0.26, "#041522");
    sky.addColorStop(0.52, "#092233");
    sky.addColorStop(0.72, "#0f2b3e");
    sky.addColorStop(0.86, "#123247");
    sky.addColorStop(1, "#15394e");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Deep blue and violet nebula washes.
    ellipseGlow(
      ctx,
      w * 0.72,
      h * 0.25,
      Math.max(w * 0.32, 280),
      h * 0.3,
      [
        [0, "rgba(45,118,148,0.2)"],
        [0.47, "rgba(28,83,110,0.09)"],
        [1, "rgba(20,65,86,0)"],
      ],
      "screen"
    );
    ellipseGlow(
      ctx,
      w * 0.25,
      h * 0.44,
      Math.max(w * 0.23, 230),
      h * 0.22,
      [
        [0, "rgba(90,84,157,0.13)"],
        [0.58, "rgba(55,61,120,0.05)"],
        [1, "rgba(40,55,100,0)"],
      ],
      "screen"
    );

    // Whisper-thin aurora curtains; kept quiet so the snow tree stays lead.
    drawAurora(
      ctx,
      w,
      h,
      h * 0.27,
      h * 0.2,
      ["rgba(74,199,167,0.2)", "rgba(58,148,153,0.075)"],
      0.8
    );
    drawAurora(
      ctx,
      w,
      h,
      h * 0.215,
      h * 0.18,
      ["rgba(118,113,214,0.115)", "rgba(79,96,180,0.035)"],
      3.25
    );
    buildDistantLandscape(ctx, w, h);

    // Sparse, fine winter stars. Density is higher toward the zenith.
    this.stars = [];
    var starCount = clamp(Math.round((w * h) / 6200), 90, 240);
    var tints = [
      [224, 238, 250],
      [244, 237, 217],
      [203, 228, 248],
      [233, 241, 252],
    ];
    for (var i = 0; i < starCount; i++) {
      var sx = rng() * w;
      var sy = Math.pow(rng(), 1.25) * h * 0.27 + h * 0.01;
      var sr = 0.32 + Math.pow(rng(), 3.5) * 1.35;
      this.stars.push({
        x: sx,
        y: sy,
        r: sr,
        a: 0.22 + rng() * 0.58,
        speed: 0.4 + rng() * 1.8,
        phase: rng() * TAU,
        cross: rng() > 0.935,
        tint: tints[Math.floor(rng() * tints.length)],
      });
    }

    // A few almost-invisible clouds drift across the night air.
    ellipseGlow(
      ctx,
      w * 0.68,
      h * 0.315,
      Math.max(w * 0.22, 220),
      h * 0.026,
      [
        [0, "rgba(109,148,168,0.075)"],
        [1, "rgba(70,110,135,0)"],
      ]
    );
    ellipseGlow(
      ctx,
      w * 0.29,
      h * 0.265,
      Math.max(w * 0.16, 180),
      h * 0.018,
      [
        [0, "rgba(121,157,172,0.065)"],
        [1, "rgba(70,110,135,0)"],
      ]
    );

    // Slight blue lift at the horizon so the far snowfield melts into the sky.
    ellipseGlow(
      ctx,
      w * 0.5,
      h * 0.64,
      Math.max(w * 0.65, 420),
      h * 0.1,
      [
        [0, "rgba(36,83,108,0.28)"],
        [0.55, "rgba(23,62,86,0.11)"],
        [1, "rgba(14,42,61,0)"],
      ],
      "screen"
    );
  };

  Backdrop.prototype.draw = function (time) {
    if (!this.w || !this.h) return;
    var w = this.w;
    var h = this.h;
    var dpr = this.dpr;
    var ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.drawImage(this.base, 0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Twinkling stars.
    ctx.globalCompositeOperation = "lighter";
    for (var i = 0; i < this.stars.length; i++) {
      var s = this.stars[i];
      var tw = 0.64 + 0.36 * Math.sin(time * s.speed + s.phase);
      var alpha = s.a * tw;
      var tint = s.tint;
      ctx.fillStyle = "rgba(" + tint[0] + "," + tint[1] + "," + tint[2] + "," + alpha.toFixed(3) + ")";
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, TAU);
      ctx.fill();
      if (s.cross) {
        ctx.strokeStyle = "rgba(" + tint[0] + "," + tint[1] + "," + tint[2] + "," + (alpha * 0.62).toFixed(3) + ")";
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(s.x - s.r * 5.2, s.y);
        ctx.lineTo(s.x + s.r * 5.2, s.y);
        ctx.moveTo(s.x, s.y - s.r * 5.2);
        ctx.lineTo(s.x, s.y + s.r * 5.2);
        ctx.stroke();
      }
    }

    // A slow breath of light in the aurora.
    var breath = 0.5 + 0.5 * Math.sin(time * 0.17);
    ellipseGlow(
      ctx,
      w * 0.33 + Math.sin(time * 0.045) * w * 0.045,
      h * 0.29,
      Math.max(w * 0.28, 230),
      h * 0.18,
      [
        [0, "rgba(79,192,159," + (0.025 + breath * 0.023).toFixed(3) + ")"],
        [1, "rgba(75,130,164,0)"],
      ],
      "lighter"
    );
    // Occasional high shooting star.
    var period = 16;
    var local = (time + 4) % period;
    if (local > 10.2 && local < 11.15) {
      var u = (local - 10.2) / 0.95;
      var headX = w * (0.82 - u * 0.26);
      var headY = h * (0.075 + u * 0.13);
      var tailX = headX + w * 0.075;
      var tailY = headY - h * 0.038;
      var tailGrad = ctx.createLinearGradient(tailX, tailY, headX, headY);
      tailGrad.addColorStop(0, "rgba(230,241,255,0)");
      tailGrad.addColorStop(0.82, "rgba(230,241,255,0.36)");
      tailGrad.addColorStop(1, "rgba(255,250,235,0.92)");
      ctx.strokeStyle = tailGrad;
      ctx.lineWidth = 1.45;
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(headX, headY);
      ctx.stroke();
      ctx.fillStyle = "rgba(255,250,237,0.9)";
      ctx.beginPath();
      ctx.arc(headX, headY, 1.6, 0, TAU);
      ctx.fill();
    }

    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
  };

  C.Backdrop = Backdrop;
})();
