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

  function ridgePoints(rng, w, baseY, amplitude, step) {
    var p1 = rng() * TAU;
    var p2 = rng() * TAU;
    var p3 = rng() * TAU;
    var phase = rng() * TAU;
    var points = [];
    var count = Math.ceil(w / step) + 2;
    for (var i = 0; i < count; i++) {
      var x = (i / (count - 1)) * w;
      var u = x * 0.0042;
      var profile =
        0.48 +
        0.25 * Math.sin(u * 1.25 + p1) +
        0.17 * Math.sin(u * 3.1 + p2 + phase) +
        0.1 * Math.sin(u * 7.3 + p3);
      // A couple of broad peaks keep the horizon from feeling mechanical.
      profile += 0.34 * Math.exp(-Math.pow((x - w * 0.22) / (w * 0.13), 2));
      profile += 0.27 * Math.exp(-Math.pow((x - w * 0.76) / (w * 0.16), 2));
      points.push({ x: x, y: baseY - amplitude * clamp(profile, 0.08, 1.05) });
    }
    return points;
  }

  function drawPine(ctx, x, baseY, height, color, snowAlpha, tiers) {
    var width = height * 0.46;
    var count = tiers || 4;
    ctx.fillStyle = color;
    ctx.fillRect(x - width * 0.035, baseY - height * 0.12, width * 0.07, height * 0.16);

    for (var i = 0; i < count; i++) {
      var progress = i / count;
      var top = baseY - height + height * 0.155 * i;
      var tierHalf = width * (0.2 + progress * 0.62);
      var bottom = top + height * 0.38;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x + tierHalf, bottom);
      ctx.lineTo(x - tierHalf, bottom);
      ctx.closePath();
      ctx.fill();

      if (snowAlpha > 0) {
        ctx.fillStyle = "rgba(210,232,235," + snowAlpha + ")";
        ctx.beginPath();
        ctx.moveTo(x, top);
        ctx.lineTo(x + tierHalf * 0.35, top + height * 0.1);
        ctx.lineTo(x + tierHalf * 0.16, top + height * 0.085);
        ctx.lineTo(x + tierHalf * 0.03, top + height * 0.125);
        ctx.lineTo(x - tierHalf * 0.13, top + height * 0.08);
        ctx.lineTo(x - tierHalf * 0.34, top + height * 0.1);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  function drawAurora(ctx, w, h, baseY, height, colors, phase) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    if ("filter" in ctx) ctx.filter = "blur(" + Math.max(12, h * 0.024) + "px)";

    var steps = 24;
    var top = [];
    var bottom = [];
    for (var i = 0; i <= steps; i++) {
      var u = i / steps;
      var x = u * w;
      var wave =
        Math.sin(u * 5.4 + phase) * h * 0.02 +
        Math.sin(u * 2.1 + phase * 1.7) * h * 0.018;
      var topY = baseY + wave;
      top.push({ x: x, y: topY });
      bottom.push({
        x: x,
        y: topY + height * (0.72 + 0.28 * Math.sin(u * 6.5 + phase * 1.3)),
      });
    }
    var g = ctx.createLinearGradient(0, baseY - height * 0.35, 0, baseY + height * 1.3);
    g.addColorStop(0, colors[0]);
    g.addColorStop(0.45, colors[1]);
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

  function drawCabin(ctx, w, h, x, baseY, size) {
    var s = size;
    var warm = function (stops, rx, ry, cx, cy) {
      ellipseGlow(ctx, cx, cy, rx, ry, stops, "screen");
    };

    // Chimney smoke—soft, cool, and barely there.
    for (var i = 0; i < 4; i++) {
      var puffX = x + s * 0.35 + i * s * 0.085 + Math.sin(i * 1.4) * s * 0.05;
      var puffY = baseY - s * 1.03 - i * s * 0.19;
      ellipseGlow(
        ctx,
        puffX,
        puffY,
        s * (0.14 + i * 0.035),
        s * (0.09 + i * 0.025),
        [
          [0, "rgba(190,215,215,0.095)"],
          [0.6, "rgba(165,200,205,0.035)"],
          [1, "rgba(150,190,200,0)"],
        ]
      );
    }

    warm(
      [
        [0, "rgba(255,188,103,0.22)"],
        [0.32, "rgba(255,176,86,0.09)"],
        [1, "rgba(255,170,75,0)"],
      ],
      s * 2.3,
      s * 1.75,
      x - s * 0.08,
      baseY - s * 0.35
    );

    // Timber wall and a gable shadow.
    ctx.fillStyle = "#281f1b";
    ctx.fillRect(x - s * 0.5, baseY - s * 0.54, s, s * 0.57);
    ctx.fillStyle = "rgba(10,18,20,0.45)";
    ctx.beginPath();
    ctx.moveTo(x - s * 0.5, baseY - s * 0.54);
    ctx.lineTo(x, baseY - s * 0.91);
    ctx.lineTo(x + s * 0.5, baseY - s * 0.54);
    ctx.closePath();
    ctx.fill();

    // Sparse horizontal timber lines.
    ctx.strokeStyle = "rgba(197,148,98,0.16)";
    ctx.lineWidth = Math.max(0.7, s * 0.012);
    for (var k = 1; k < 4; k++) {
      ctx.beginPath();
      ctx.moveTo(x - s * 0.48, baseY - s * (0.5 - k * 0.105));
      ctx.lineTo(x + s * 0.48, baseY - s * (0.5 - k * 0.105));
      ctx.stroke();
    }

    // Chimney.
    ctx.fillStyle = "#1a2425";
    ctx.fillRect(x + s * 0.25, baseY - s * 1.02, s * 0.14, s * 0.38);
    ctx.fillStyle = "rgba(219,235,235,0.82)";
    ctx.beginPath();
    ctx.ellipse(x + s * 0.32, baseY - s * 1.035, s * 0.09, s * 0.035, 0, 0, TAU);
    ctx.fill();

    // Dark eave under a thick cap of snow.
    ctx.fillStyle = "#0b1a1e";
    ctx.beginPath();
    ctx.moveTo(x - s * 0.73, baseY - s * 0.53);
    ctx.lineTo(x, baseY - s * 1.06);
    ctx.lineTo(x + s * 0.73, baseY - s * 0.53);
    ctx.closePath();
    ctx.fill();

    var snowGrad = ctx.createLinearGradient(0, baseY - s * 1.06, 0, baseY - s * 0.48);
    snowGrad.addColorStop(0, "#d9e6e4");
    snowGrad.addColorStop(0.5, "#a9c2c6");
    snowGrad.addColorStop(1, "#7898a2");
    ctx.fillStyle = snowGrad;
    ctx.beginPath();
    ctx.moveTo(x - s * 0.76, baseY - s * 0.51);
    ctx.quadraticCurveTo(x - s * 0.47, baseY - s * 0.62, x - s * 0.31, baseY - s * 0.76);
    ctx.quadraticCurveTo(x - s * 0.13, baseY - s * 0.95, x, baseY - s * 1.085);
    ctx.quadraticCurveTo(x + s * 0.17, baseY - s * 0.94, x + s * 0.34, baseY - s * 0.76);
    ctx.quadraticCurveTo(x + s * 0.5, baseY - s * 0.61, x + s * 0.76, baseY - s * 0.51);
    ctx.quadraticCurveTo(x + s * 0.66, baseY - s * 0.48, x + s * 0.51, baseY - s * 0.52);
    ctx.quadraticCurveTo(x + s * 0.19, baseY - s * 0.56, x, baseY - s * 0.58);
    ctx.quadraticCurveTo(x - s * 0.22, baseY - s * 0.55, x - s * 0.48, baseY - s * 0.52);
    ctx.quadraticCurveTo(x - s * 0.67, baseY - s * 0.48, x - s * 0.76, baseY - s * 0.51);
    ctx.closePath();
    ctx.fill();

    // Warm windows; the amber panes are the cabin's heartbeat.
    var windows = [
      { x: x - s * 0.33, y: baseY - s * 0.43, w: s * 0.28, h: s * 0.24 },
      { x: x + s * 0.08, y: baseY - s * 0.43, w: s * 0.28, h: s * 0.24 },
    ];
    warm(
      [
        [0, "rgba(255,183,88,0.3)"],
        [1, "rgba(255,170,70,0)"],
      ],
      s * 0.56,
      s * 0.46,
      x - s * 0.08,
      baseY - s * 0.31
    );
    windows.forEach(function (win) {
      ctx.fillStyle = "#151b1d";
      ctx.fillRect(win.x - s * 0.035, win.y - s * 0.035, win.w + s * 0.07, win.h + s * 0.07);
      var wg = ctx.createLinearGradient(win.x, win.y, win.x, win.y + win.h);
      wg.addColorStop(0, "#fff0ba");
      wg.addColorStop(0.5, "#ffc66d");
      wg.addColorStop(1, "#e89a46");
      ctx.fillStyle = wg;
      ctx.fillRect(win.x, win.y, win.w, win.h);
      ctx.strokeStyle = "rgba(91,55,28,0.8)";
      ctx.lineWidth = Math.max(0.8, s * 0.017);
      ctx.beginPath();
      ctx.moveTo(win.x + win.w * 0.5, win.y);
      ctx.lineTo(win.x + win.w * 0.5, win.y + win.h);
      ctx.moveTo(win.x, win.y + win.h * 0.5);
      ctx.lineTo(win.x + win.w, win.y + win.h * 0.5);
      ctx.stroke();
    });

    // Spilled light on the snow at the threshold.
    ellipseGlow(
      ctx,
      x - s * 0.08,
      baseY + s * 0.08,
      s * 1.15,
      s * 0.24,
      [
        [0, "rgba(255,193,106,0.22)"],
        [0.55, "rgba(255,180,86,0.07)"],
        [1, "rgba(255,170,75,0)"],
      ],
      "screen"
    );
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
    this.moon = { x: 0, y: 0, r: 24 };
    this.horizon = 0;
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
    var aspect = w / h;
    var horizon = h * 0.695;
    var horizonY = horizon;
    var moonX = w * (aspect < 0.8 ? 0.17 : 0.165);
    var moonY = h * (aspect < 0.8 ? 0.118 : 0.2);
    var moonR = clamp(Math.min(w, h) * 0.034, 19, 31);
    this.horizon = horizon;
    this.moon = { x: moonX, y: moonY, r: moonR };

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, w, h);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    // Night-sky foundation.
    var sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#020e18");
    sky.addColorStop(0.28, "#061b29");
    sky.addColorStop(0.52, "#0d2c3a");
    sky.addColorStop(0.665, "#234755");
    sky.addColorStop(0.706, "#294b58");
    sky.addColorStop(0.79, "#173341");
    sky.addColorStop(1, "#061720");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Soft nebula washes.
    ellipseGlow(
      ctx,
      w * 0.72,
      h * 0.22,
      Math.max(w * 0.25, 250),
      h * 0.28,
      [
        [0, "rgba(55,120,144,0.17)"],
        [0.5, "rgba(33,88,112,0.07)"],
        [1, "rgba(20,65,86,0)"],
      ],
      "screen"
    );
    ellipseGlow(
      ctx,
      w * 0.27,
      h * 0.43,
      Math.max(w * 0.2, 220),
      h * 0.22,
      [
        [0, "rgba(90,88,150,0.11)"],
        [0.6, "rgba(61,68,122,0.04)"],
        [1, "rgba(40,55,100,0)"],
      ],
      "screen"
    );

    // Aurora curtains, kept low in contrast so the card and tree stay lead.
    drawAurora(ctx, w, h, h * 0.27, h * 0.22, ["rgba(76,201,170,0.22)", "rgba(63,158,157,0.08)"], 0.8);
    drawAurora(ctx, w, h, h * 0.22, h * 0.2, ["rgba(118,118,217,0.13)", "rgba(82,101,187,0.04)"], 3.25);

    // Stars (positions kept for the live twinkle pass).
    this.stars = [];
    var starCount = clamp(Math.round((w * h) / 8500), 70, 190);
    for (var i = 0; i < starCount; i++) {
      var sx = rng() * w;
      var sy = Math.pow(rng(), 1.18) * horizon * 0.94 + h * 0.012;
      var sr = 0.35 + Math.pow(rng(), 3.3) * 1.25;
      var star = {
        x: sx,
        y: sy,
        r: sr,
        a: 0.26 + rng() * 0.58,
        speed: 0.45 + rng() * 1.75,
        phase: rng() * TAU,
        cross: rng() > 0.93,
      };
      this.stars.push(star);
    }

    // Moon and its broad, quiet halo.
    ellipseGlow(
      ctx,
      moonX,
      moonY,
      moonR * 9.5,
      moonR * 9.5,
      [
        [0, "rgba(252,226,173,0.22)"],
        [0.25, "rgba(224,214,185,0.085)"],
        [0.6, "rgba(151,190,205,0.035)"],
        [1, "rgba(100,160,185,0)"],
      ],
      "screen"
    );
    ellipseGlow(
      ctx,
      moonX,
      moonY,
      moonR * 2.6,
      moonR * 2.6,
      [
        [0, "rgba(255,235,194,0.45)"],
        [0.5, "rgba(249,219,170,0.11)"],
        [1, "rgba(245,215,165,0)"],
      ],
      "screen"
    );
    var moonGrad = ctx.createRadialGradient(
      moonX - moonR * 0.35,
      moonY - moonR * 0.35,
      moonR * 0.08,
      moonX,
      moonY,
      moonR
    );
    moonGrad.addColorStop(0, "#fff8e3");
    moonGrad.addColorStop(0.55, "#f0dfbd");
    moonGrad.addColorStop(1, "#c7b796");
    ctx.fillStyle = moonGrad;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "rgba(111,106,93,0.13)";
    ctx.beginPath();
    ctx.arc(moonX - moonR * 0.28, moonY - moonR * 0.18, moonR * 0.19, 0, TAU);
    ctx.arc(moonX + moonR * 0.29, moonY + moonR * 0.22, moonR * 0.25, 0, TAU);
    ctx.arc(moonX + moonR * 0.08, moonY - moonR * 0.38, moonR * 0.1, 0, TAU);
    ctx.fill();

    // Distant mountain silhouettes: two receding layers, snow-lined ridges.
    var backRidge = ridgePoints(rng, w, horizon + h * 0.014, h * 0.135, 18);
    var backGrad = ctx.createLinearGradient(0, horizon - h * 0.13, 0, horizon + h * 0.03);
    backGrad.addColorStop(0, "#294a5a");
    backGrad.addColorStop(0.48, "#173746");
    backGrad.addColorStop(1, "#102b37");
    ctx.beginPath();
    ctx.moveTo(0, horizon + h * 0.08);
    backRidge.forEach(function (p, idx) {
      if (idx === 0) ctx.lineTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.lineTo(w, horizon + h * 0.08);
    ctx.closePath();
    ctx.fillStyle = backGrad;
    ctx.fill();
    ctx.strokeStyle = "rgba(204,228,231,0.24)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    backRidge.forEach(function (p, idx) {
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    ctx.strokeStyle = "rgba(217,235,235,0.11)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    backRidge.forEach(function (p, idx) {
      if (idx === 0) ctx.moveTo(p.x, p.y + 3);
      else ctx.lineTo(p.x, p.y + 3);
    });
    ctx.stroke();

    var midRidge = ridgePoints(rng, w, horizon + h * 0.032, h * 0.08, 15);
    var midGrad = ctx.createLinearGradient(0, horizon - h * 0.06, 0, horizon + h * 0.07);
    midGrad.addColorStop(0, "#1e3d49");
    midGrad.addColorStop(0.55, "#102d39");
    midGrad.addColorStop(1, "#0a222c");
    ctx.beginPath();
    ctx.moveTo(0, horizon + h * 0.1);
    midRidge.forEach(function (p) {
      ctx.lineTo(p.x, p.y);
    });
    ctx.lineTo(w, horizon + h * 0.1);
    ctx.closePath();
    ctx.fillStyle = midGrad;
    ctx.fill();
    ctx.strokeStyle = "rgba(201,226,230,0.2)";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    midRidge.forEach(function (p, idx) {
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();

    // Thin mist collecting in the valley.
    ellipseGlow(
      ctx,
      w * 0.5,
      horizon + h * 0.012,
      w * 0.68,
      h * 0.075,
      [
        [0, "rgba(151,190,199,0.16)"],
        [0.55, "rgba(109,159,171,0.07)"],
        [1, "rgba(80,130,150,0)"],
      ],
      "screen"
    );

    // Snowy ground plane.
    var ground = ctx.createLinearGradient(0, horizon, 0, h);
    ground.addColorStop(0, "#6f8f99");
    ground.addColorStop(0.07, "#4f707d");
    ground.addColorStop(0.22, "#294b5c");
    ground.addColorStop(0.48, "#143041");
    ground.addColorStop(0.8, "#0a2130");
    ground.addColorStop(1, "#05141e");
    ctx.fillStyle = ground;
    ctx.beginPath();
    ctx.moveTo(0, horizon + h * 0.02);
    ctx.bezierCurveTo(w * 0.2, horizon - h * 0.018, w * 0.44, horizon + h * 0.018, w * 0.65, horizon - h * 0.004);
    ctx.bezierCurveTo(w * 0.82, horizon - h * 0.02, w * 0.94, horizon + h * 0.003, w, horizon + h * 0.008);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Moonlit clearing behind the tree.
    ellipseGlow(
      ctx,
      w * 0.5,
      horizon + h * 0.075,
      Math.max(w * 0.36, 280),
      h * 0.095,
      [
        [0, "rgba(126,172,184,0.23)"],
        [0.5, "rgba(73,121,139,0.1)"],
        [1, "rgba(40,82,103,0)"],
      ],
      "screen"
    );
    ellipseGlow(
      ctx,
      w * 0.5,
      horizon + h * 0.12,
      Math.min(w * 0.29, 430),
      h * 0.16,
      [
        [0, "rgba(255,192,112,0.12)"],
        [0.55, "rgba(219,152,96,0.045)"],
        [1, "rgba(180,130,90,0)"],
      ],
      "screen"
    );

    // Forest in two ranks behind the cabin. Draw order matters.
    var farCount = clamp(Math.round(w / 48), 12, 34);
    for (var f = 0; f < farCount; f++) {
      var fx = ((f + rng() * 0.8) / farCount) * w * 1.04 - w * 0.02;
      var fy = horizon + h * (0.022 + rng() * 0.022);
      var fh = h * (0.032 + rng() * 0.037);
      drawPine(ctx, fx, fy, fh, "#0a222b", 0.11, 4);
    }

    var cabinSize = clamp(h * 0.09, 47, 86);
    var cabinX = w * (aspect < 0.8 ? 0.815 : 0.81);
    var cabinBase = horizon + h * 0.07;
    drawCabin(ctx, w, h, cabinX, cabinBase, cabinSize);

    var nearCount = clamp(Math.round(w / 72), 8, 24);
    for (var n = 0; n < nearCount; n++) {
      var nx = ((n + rng() * 0.84) / nearCount) * w * 1.05 - w * 0.025;
      // Leave a small window around the cabin so its warm light stays visible.
      if (Math.abs(nx - cabinX) < cabinSize * 0.92) nx += cabinSize * 1.65;
      if (nx > w + 14) nx -= w + 28;
      var ny = horizon + h * (0.047 + rng() * 0.03);
      var nh = h * (0.044 + rng() * 0.052);
      drawPine(ctx, nx, ny, nh, "#061b23", 0.17, 4);
    }

    // Low snow swells. Each band adds a little depth without drawing attention.
    ctx.fillStyle = "rgba(142,178,188,0.16)";
    ctx.beginPath();
    ctx.moveTo(0, horizon + h * 0.12);
    ctx.bezierCurveTo(w * 0.24, horizon + h * 0.085, w * 0.42, horizon + h * 0.135, w * 0.63, horizon + h * 0.108);
    ctx.bezierCurveTo(w * 0.82, horizon + h * 0.085, w * 0.93, horizon + h * 0.122, w, horizon + h * 0.116);
    ctx.lineTo(w, horizon + h * 0.18);
    ctx.bezierCurveTo(w * 0.72, horizon + h * 0.155, w * 0.35, horizon + h * 0.2, 0, horizon + h * 0.16);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "rgba(6,25,35,0.52)";
    ctx.beginPath();
    ctx.moveTo(0, h * 0.85);
    ctx.bezierCurveTo(w * 0.2, h * 0.825, w * 0.31, h * 0.88, w * 0.5, h * 0.866);
    ctx.bezierCurveTo(w * 0.7, h * 0.85, w * 0.83, h * 0.83, w, h * 0.865);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Sparse snow glints on the ground.
    var glintCount = clamp(Math.round((w * h) / 5200), 50, 180);
    for (var g = 0; g < glintCount; g++) {
      var gx = rng() * w;
      var gy = horizon + h * 0.055 + Math.pow(rng(), 0.72) * (h - horizon - h * 0.07);
      var depth = (gy - horizon) / (h - horizon);
      var ga = (0.06 + rng() * 0.24) * (1 - depth * 0.56);
      ctx.fillStyle = "rgba(211,235,239," + ga.toFixed(3) + ")";
      ctx.beginPath();
      ctx.arc(gx, gy, 0.45 + rng() * 1.05, 0, TAU);
      ctx.fill();
    }

    // Framing pines in the foreground corners on wider screens.
    if (w > 760) {
      drawPine(ctx, -w * 0.008, h * 1.065, h * 0.54, "#03131b", 0.24, 5);
      drawPine(ctx, w * 0.045, h * 1.055, h * 0.37, "#051821", 0.2, 4);
      drawPine(ctx, w * 1.007, h * 1.075, h * 0.57, "#03131b", 0.22, 5);
      drawPine(ctx, w * 0.948, h * 1.065, h * 0.34, "#051821", 0.18, 4);
    }

    // Final lower-corner darkening for readable HUD and copy.
    var foot = ctx.createLinearGradient(0, h * 0.64, 0, h);
    foot.addColorStop(0, "rgba(2,11,17,0)");
    foot.addColorStop(0.7, "rgba(2,11,17,0.2)");
    foot.addColorStop(1, "rgba(1,7,12,0.52)");
    ctx.fillStyle = foot;
    ctx.fillRect(0, h * 0.64, w, h * 0.36);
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

    // Lively twinkle pass.
    ctx.globalCompositeOperation = "lighter";
    for (var i = 0; i < this.stars.length; i++) {
      var s = this.stars[i];
      var tw = 0.64 + 0.36 * Math.sin(time * s.speed + s.phase);
      var alpha = s.a * tw;
      ctx.fillStyle = "rgba(224,239,246," + alpha.toFixed(3) + ")";
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, TAU);
      ctx.fill();
      if (s.cross) {
        ctx.strokeStyle = "rgba(236,246,250," + (alpha * 0.62).toFixed(3) + ")";
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(s.x - s.r * 5.2, s.y);
        ctx.lineTo(s.x + s.r * 5.2, s.y);
        ctx.moveTo(s.x, s.y - s.r * 5.2);
        ctx.lineTo(s.x, s.y + s.r * 5.2);
        ctx.stroke();
      }
    }

    // A slow breath of light in the aurora and the moon halo.
    var breath = 0.5 + 0.5 * Math.sin(time * 0.17);
    ellipseGlow(
      ctx,
      w * 0.32 + Math.sin(time * 0.045) * w * 0.045,
      h * 0.3,
      Math.max(w * 0.27, 230),
      h * 0.19,
      [
        [0, "rgba(79,192,159," + (0.028 + breath * 0.026).toFixed(3) + ")"],
        [1, "rgba(75,130,164,0)"],
      ],
      "lighter"
    );
    ellipseGlow(
      ctx,
      this.moon.x,
      this.moon.y,
      this.moon.r * 4.3,
      this.moon.r * 4.3,
      [
        [0, "rgba(250,223,172," + (0.027 + breath * 0.024).toFixed(3) + ")"],
        [1, "rgba(240,210,160,0)"],
      ],
      "lighter"
    );

    // Occasional shooting star, high above the horizon.
    var period = 15;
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
