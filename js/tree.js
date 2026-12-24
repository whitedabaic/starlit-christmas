(function () {
  "use strict";

  var C = window.Christmas;
  var clamp = C.clamp;
  var lerp = C.lerp;
  var TAU = C.TAU;
  var mulberry32 = C.mulberry32;

  var TREE_BASE_Y = 0.3;
  var TREE_TOP_Y = 10.02;
  var TREE_BASE_RADIUS = 3.25;
  var STAR_Y = TREE_TOP_Y + 0.17;

  // ---------------------------------------------------------------------------
  // Tiny matrix helpers (column-major, WebGL convention)
  // ---------------------------------------------------------------------------

  function perspective(fovY, aspect, near, far) {
    var f = 1 / Math.tan(fovY / 2);
    var nf = 1 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0,
    ]);
  }

  function lookAt(eye, target, up) {
    var zx = eye[0] - target[0];
    var zy = eye[1] - target[1];
    var zz = eye[2] - target[2];
    var zl = Math.hypot(zx, zy, zz);
    zx /= zl;
    zy /= zl;
    zz /= zl;

    var xx = up[1] * zz - up[2] * zy;
    var xy = up[2] * zx - up[0] * zz;
    var xz = up[0] * zy - up[1] * zx;
    var xl = Math.hypot(xx, xy, xz);
    xx /= xl;
    xy /= xl;
    xz /= xl;

    var yx = zy * xz - zz * xy;
    var yy = zz * xx - zx * xz;
    var yz = zx * xy - zy * xx;

    return new Float32Array([
      xx, yx, zx, 0,
      xy, yy, zy, 0,
      xz, yz, zz, 0,
      -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
      -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
      -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
      1,
    ]);
  }

  function multiply(a, b) {
    var out = new Float32Array(16);
    for (var col = 0; col < 4; col++) {
      for (var row = 0; row < 4; row++) {
        out[col * 4 + row] =
          a[row] * b[col * 4] +
          a[4 + row] * b[col * 4 + 1] +
          a[8 + row] * b[col * 4 + 2] +
          a[12 + row] * b[col * 4 + 3];
      }
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // Tree geometry
  // ---------------------------------------------------------------------------

  function radiusAt(y) {
    var t = clamp((y - TREE_BASE_Y) / (TREE_TOP_Y - TREE_BASE_Y), 0, 1);
    return TREE_BASE_RADIUS * Math.pow(1 - t, 0.93) + 0.045;
  }

  function mixColor(a, b, t) {
    t = clamp(t, 0, 1);
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  }

  function buildGeometry() {
    var rng = mulberry32(0xdec25a);
    var values = [];
    var counts = { needles: 0, lights: 0, frost: 0, ornaments: 0 };

    function add(x, y, z, color, size, phase, kind) {
      values.push(
        x,
        y,
        z,
        clamp(color[0] / 255, 0, 1),
        clamp(color[1] / 255, 0, 1),
        clamp(color[2] / 255, 0, 1),
        size,
        phase,
        kind
      );
      if (kind === 0) counts.needles++;
      else if (kind === 1) counts.lights++;
      else if (kind === 2) counts.frost++;
      else counts.ornaments++;
    }

    var NEEDLE_LOW = [7, 45, 32];
    var NEEDLE_MID = [16, 94, 57];
    var NEEDLE_TIP = [50, 150, 86];
    var NEEDLE_BRIGHT = [102, 199, 119];
    var SNOW_A = [205, 231, 232];
    var SNOW_B = [151, 203, 211];

    // A warm trunk peeks out below the lowest boughs.
    for (var tr = 0; tr < 130; tr++) {
      var ty = -0.16 + rng() * 0.9;
      var trr = Math.sqrt(rng()) * 0.22 * (0.84 + 0.16 * (1 - clamp(ty, 0, 1)));
      var ta = rng() * TAU;
      var tcol = mixColor([51, 30, 21], [100, 61, 36], rng());
      add(Math.cos(ta) * trr, ty, Math.sin(ta) * trr, tcol, 0.05 + rng() * 0.045, rng() * TAU, 0);
    }

    // 36 bough tiers. Each tier has radial branches, side twigs, and occasional
    // frost gathered towards the outer needles.
    var levels = 36;
    for (var level = 0; level < levels; level++) {
      var lt = (level + 0.55) / levels;
      var tierY = TREE_BASE_Y + 0.18 + lt * (TREE_TOP_Y - TREE_BASE_Y - 0.58);
      var coneR = radiusAt(tierY);
      var branchCount = Math.round(10 + 16 * Math.pow(1 - lt, 0.72));
      var tierStart = level * 2.39996323 + rng() * 0.3;
      var branchTint = 0.85 + 0.34 * rng();

      for (var b = 0; b < branchCount; b++) {
        var theta = tierStart + (b / branchCount) * TAU + (rng() - 0.5) * 0.34;
        var endRadius = coneR * (0.76 + 0.24 * rng()) + 0.015;
        var startRadius = coneR * (0.07 + 0.13 * rng());
        var droop = (0.27 + 0.34 * (1 - lt)) * (0.72 + 0.34 * rng());
        var fan = (rng() - 0.5) * 0.28;
        var pointCount = 10 + Math.floor(rng() * 4);

        for (var k = 0; k < pointCount; k++) {
          var u = Math.pow((k + 0.5) / pointCount, 0.9);
          var r = startRadius + (endRadius - startRadius) * u;
          var angle = theta + fan * u + Math.sin(u * Math.PI * 1.2 + level) * 0.035;
          var yy = tierY - droop * Math.pow(u, 1.48) + (rng() - 0.5) * 0.1;
          var rr = r + (rng() - 0.5) * 0.09;

          var ct = clamp(u + (rng() - 0.5) * 0.24, 0, 1);
          var col = mixColor(NEEDLE_LOW, NEEDLE_MID, clamp(ct * 1.75, 0, 1));
          if (ct > 0.42) {
            var tipMix = (ct - 0.42) / 0.58;
            col = mixColor(col, tipMix > 0.72 && rng() > 0.58 ? NEEDLE_BRIGHT : NEEDLE_TIP, tipMix * (0.55 + 0.4 * rng()));
          }
          col = [
            clamp(col[0] * branchTint + (rng() - 0.5) * 6, 0, 255),
            clamp(col[1] * branchTint + (rng() - 0.5) * 7, 0, 255),
            clamp(col[2] * branchTint + (rng() - 0.5) * 6, 0, 255),
          ];
          add(
            Math.cos(angle) * rr,
            yy,
            Math.sin(angle) * rr,
            col,
            0.05 + u * 0.035 + rng() * 0.024,
            rng() * TAU,
            0
          );
        }

        // A feathery fan at the outer end of every bough. These brighter
        // clusters give the silhouette its scalloped pine-branch edge.
        var fanCount = 4 + Math.floor(rng() * 3);
        for (var fn = 0; fn < fanCount; fn++) {
          var fU = 0.77 + rng() * 0.25;
          var fR = startRadius + (endRadius - startRadius) * fU;
          var fA = theta + fan * fU + (rng() - 0.5) * 0.3;
          var fY = tierY - droop * Math.pow(fU, 1.48) + (rng() - 0.5) * 0.12 - 0.018;
          var fCol = mixColor(NEEDLE_TIP, NEEDLE_BRIGHT, 0.12 + rng() * 0.74);
          fCol = [
            clamp(fCol[0] * branchTint, 0, 255),
            clamp(fCol[1] * branchTint, 0, 255),
            clamp(fCol[2] * branchTint, 0, 255),
          ];
          add(
            Math.cos(fA) * (fR + (rng() - 0.5) * 0.12),
            fY,
            Math.sin(fA) * (fR + (rng() - 0.5) * 0.12),
            fCol,
            0.052 + rng() * 0.03,
            rng() * TAU,
            0
          );
        }

        // Forked twig on some branches gives the silhouette an organic edge.
        if (rng() < 0.45) {
          var dir = rng() < 0.5 ? -1 : 1;
          var forkU = 0.33 + 0.35 * rng();
          var forkTheta = theta + fan * forkU + dir * (0.22 + 0.18 * rng());
          var forkStartR = startRadius + (endRadius - startRadius) * forkU;
          var forkEndR = forkStartR + (endRadius - forkStartR) * (0.55 + 0.28 * rng());
          var forkPoints = 3 + Math.floor(rng() * 2);
          for (var fk = 0; fk < forkPoints; fk++) {
            var fv = (fk + 1) / forkPoints;
            var fr = forkStartR + (forkEndR - forkStartR) * fv;
            var fu = clamp(forkU + (1 - forkU) * fv * 0.96, 0, 1);
            var fy = tierY - droop * Math.pow(fu, 1.48) - 0.028 * fv + (rng() - 0.5) * 0.055;
            var fcol = mixColor(NEEDLE_MID, NEEDLE_TIP, 0.3 + fv * 0.64);
            fcol = fcol.map(function (channel) {
              return clamp(channel * branchTint, 0, 255);
            });
            add(
              Math.cos(forkTheta) * fr,
              fy,
              Math.sin(forkTheta) * fr,
              fcol,
              0.046 + 0.027 * rng(),
              rng() * TAU,
              0
            );
          }
        }

        // Snow caught on the outer half of some boughs.
        if (rng() < 0.18) {
          for (var q = 0; q < 3; q++) {
            var su = 0.74 + q * 0.095 + (rng() - 0.5) * 0.05;
            var sr = startRadius + (endRadius - startRadius) * su;
            var sangle = theta + fan * su + (rng() - 0.5) * 0.07;
            var sy = tierY - droop * Math.pow(su, 1.48) + 0.038 + rng() * 0.06;
            var scol = mixColor(SNOW_B, SNOW_A, rng());
            add(Math.cos(sangle) * sr, sy, Math.sin(sangle) * sr, scol, 0.05 + rng() * 0.032, rng() * TAU, 2);
          }
        }
      }

      // Small frost clusters sprinkled over the surface.
      for (var sf = 0; sf < 2; sf++) {
        if (rng() < 0.6) {
          var fa = rng() * TAU;
          var fyr = tierY - 0.12 - rng() * 0.09;
          var frr = radiusAt(fyr) * (0.76 + 0.23 * rng());
          for (var fi = 0; fi < 2; fi++) {
            var fangle = fa + (rng() - 0.5) * 0.09;
            var fr2 = frr + (rng() - 0.5) * 0.07;
            add(
              Math.cos(fangle) * fr2,
              fyr + (rng() - 0.5) * 0.06,
              Math.sin(fangle) * fr2,
              mixColor(SNOW_B, SNOW_A, rng()),
              0.046 + rng() * 0.036,
              rng() * TAU,
              2
            );
          }
        }
      }
    }

    // A finer, brighter crown closes the silhouette at the top.
    for (var tip = 0; tip < 52; tip++) {
      var tipY = 9.5 + rng() * 0.53;
      var tipR = Math.max(radiusAt(tipY) * (0.45 + 0.55 * rng()), 0.025);
      var tipA = rng() * TAU;
      var tipCol = mixColor(NEEDLE_MID, NEEDLE_BRIGHT, 0.35 + rng() * 0.55);
      add(Math.cos(tipA) * tipR, tipY, Math.sin(tipA) * tipR, tipCol, 0.045 + rng() * 0.027, rng() * TAU, 0);
    }

    // Three golden light helices wind up the full height of the tree.
    var strands = 3;
    var perStrand = 126;
    var lightYStart = 0.62;
    var lightYSpan = TREE_TOP_Y - TREE_BASE_Y - 1.12;
    for (var s = 0; s < strands; s++) {
      for (var li = 0; li < perStrand; li++) {
        var ltt = li / (perStrand - 1);
        var ly = lightYStart + ltt * lightYSpan;
        var la = s * (TAU / strands) + ltt * TAU * 2.92 + 0.36;
        var lr = radiusAt(ly) + 0.085 + (rng() - 0.5) * 0.035;
        var lx = Math.cos(la) * lr;
        var lz = Math.sin(la) * lr;
        var ly2 = ly - 0.07 + Math.sin(la * 3.0 + s) * 0.025 + (rng() - 0.5) * 0.03;

        var lcolor;
        var pick = rng();
        if (pick < 0.76) lcolor = [255, 207, 120];
        else if (pick < 0.9) lcolor = [255, 238, 194];
        else lcolor = [255, 132, 122];

        var big = li % 4 === 0;
        var lsize = big ? 0.18 + rng() * 0.058 : 0.11 + rng() * 0.045;
        add(lx, ly2, lz, lcolor, lsize, rng() * TAU, 1);
      }
    }

    // Jewel-toned ornaments, with a tiny golden cap-light above each one.
    var ornamentPalette = [
      { color: [255, 85, 84], weight: 0.3 },
      { color: [255, 202, 108], weight: 0.24 },
      { color: [240, 231, 204], weight: 0.16 },
      { color: [104, 231, 185], weight: 0.13 },
      { color: [115, 173, 255], weight: 0.11 },
      { color: [255, 130, 174], weight: 0.06 },
    ];
    function pickOrnamentColor() {
      var roll = rng();
      var total = 0;
      for (var i = 0; i < ornamentPalette.length; i++) {
        total += ornamentPalette[i].weight;
        if (roll <= total) return ornamentPalette[i].color;
      }
      return ornamentPalette[0].color;
    }

    for (var oi = 0; oi < 60; oi++) {
      var ot = Math.pow((oi + rng()) / 60, 1.18);
      var oy = 1.02 + ot * 8.25;
      var or = radiusAt(oy) + 0.07;
      var oa = rng() * TAU;
      var osize = 0.22 + rng() * 0.115;
      var ox = Math.cos(oa) * or;
      var oz = Math.sin(oa) * or;
      add(ox, oy, oz, pickOrnamentColor(), osize, rng() * TAU, 3);

      // The little golden hanger sits just above and slightly inside the bauble.
      add(
        Math.cos(oa) * (or - 0.035),
        oy + osize * 0.54,
        Math.sin(oa) * (or - 0.035),
        [255, 218, 145],
        0.046 + rng() * 0.016,
        rng() * TAU,
        1
      );
    }

    return {
      data: new Float32Array(values),
      count: values.length / 9,
      counts: counts,
    };
  }

  // ---------------------------------------------------------------------------
  // Shaders
  // ---------------------------------------------------------------------------

  var VERTEX_SHADER = [
    "#version 300 es",
    "precision highp float;",
    "layout(location=0) in vec3 aPos;",
    "layout(location=1) in vec3 aColor;",
    "layout(location=2) in float aSize;",
    "layout(location=3) in float aPhase;",
    "layout(location=4) in float aKind;",
    "uniform mat4 uViewProj;",
    "uniform float uSizeScale;",
    "out vec3 vColor;",
    "out float vPhase;",
    "out float vKind;",
    "void main() {",
    "  vec4 clip = uViewProj * vec4(aPos, 1.0);",
    "  gl_Position = clip;",
    "  gl_PointSize = max(1.0, aSize * uSizeScale / max(clip.w, 0.15));",
    "  vColor = aColor;",
    "  vPhase = aPhase;",
    "  vKind = aKind;",
    "}",
  ].join("\n");

  var FRAGMENT_SHADER = [
    "#version 300 es",
    "precision highp float;",
    "in vec3 vColor;",
    "in float vPhase;",
    "in float vKind;",
    "uniform float uTime;",
    "out vec4 outColor;",
    "void main() {",
    "  vec2 p = gl_PointCoord - 0.5;",
    "  float d = length(p) * 2.2;",
    "  if (d > 1.0) discard;",
    "  float disk = max(0.0, 1.0 - d);",
    "  float core = exp(-d * d * 15.0);",
    "  vec3 col;",
    "  if (vKind < 0.5) {",
    "    float shimmer = 0.86 + 0.14 * sin(uTime * 0.8 + vPhase * 2.0);",
    "    col = vColor * (core * 0.82 + pow(disk, 2.1) * 0.38) * shimmer;",
    "  } else if (vKind < 1.5) {",
    "    float pulse = 0.78 + 0.22 * sin(uTime * 1.65 + vPhase);",
    "    float spark = 0.88 + 0.12 * sin(uTime * 4.7 + vPhase * 1.9);",
    "    float bulbCore = exp(-d * d * 26.0);",
    "    float halo = pow(disk, 2.6);",
    "    col = vColor * (bulbCore * 1.45 + halo * 0.6) * pulse * spark;",
    "    col += vec3(1.0, 0.93, 0.78) * bulbCore * bulbCore * 0.34;",
    "  } else if (vKind < 2.5) {",
    "    float twinkle = 0.56 + 0.44 * sin(uTime * 1.6 + vPhase);",
    "    float frostCore = exp(-d * d * 18.0);",
    "    col = vColor * (frostCore * 1.12 + pow(disk, 2.1) * 0.55) * twinkle;",
    "  } else {",
    "    float z = sqrt(max(0.0001, 1.0 - d * d));",
    "    vec3 normal = vec3(p.x * 2.2, -p.y * 2.2, z);",
    "    vec3 light = normalize(vec3(-0.42, 0.58, 0.70));",
    "    float diffuse = max(dot(normal, light), 0.0);",
    "    float spec = pow(max(dot(reflect(-light, normal), vec3(0.0, 0.0, 1.0)), 0.0), 26.0);",
    "    vec3 body = vColor * (0.24 + 0.86 * diffuse);",
    "    body += vec3(1.0, 0.96, 0.86) * spec * 1.02;",
    "    body += vColor * pow(1.0 - z, 2.2) * 0.23;",
    "    float inside = smoothstep(1.0, 0.86, d);",
    "    float halo = 0.26 * pow(disk, 3.0);",
    "    col = body * inside + vColor * (inside * 0.045 + halo);",
    "    col += vec3(1.0, 0.95, 0.82) * spec * inside * 0.32;",
    "    col *= 0.93 + 0.07 * sin(uTime * 1.1 + vPhase);",
    "  }",
    "  outColor = vec4(col, 1.0);",
    "}",
  ].join("\n");

  function compileShader(gl, type, source) {
    var shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      var info = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error("Shader compile failed: " + info);
    }
    return shader;
  }

  function createProgram(gl) {
    var vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    var fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    var program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      var info = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error("Program link failed: " + info);
    }
    return program;
  }

  // ---------------------------------------------------------------------------
  // 2D gilding layer: snow-bank light + the star at the top
  // ---------------------------------------------------------------------------

  function starPath(ctx, outer, inner, points, rotation) {
    ctx.beginPath();
    for (var i = 0; i < points * 2; i++) {
      var angle = rotation + (i * Math.PI) / points;
      var radius = i % 2 === 0 ? outer : inner;
      var x = Math.cos(angle) * radius;
      var y = Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function sparklePath(ctx, x, y, radius) {
    ctx.beginPath();
    ctx.moveTo(x, y - radius);
    ctx.quadraticCurveTo(x + radius * 0.16, y - radius * 0.16, x + radius, y);
    ctx.quadraticCurveTo(x + radius * 0.16, y + radius * 0.16, x, y + radius);
    ctx.quadraticCurveTo(x - radius * 0.16, y + radius * 0.16, x - radius, y);
    ctx.quadraticCurveTo(x - radius * 0.16, y - radius * 0.16, x, y - radius);
    ctx.closePath();
  }

  function ellipseGradient(ctx, cx, cy, rx, ry, stops, composite, rotation) {
    ctx.save();
    ctx.translate(cx, cy);
    if (rotation) ctx.rotate(rotation);
    ctx.scale(rx, ry);
    var g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (var i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
    ctx.globalCompositeOperation = composite || "source-over";
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // TreeRenderer
  // ---------------------------------------------------------------------------

  function TreeRenderer(canvas, overlayCanvas) {
    this.canvas = canvas;
    this.overlay = overlayCanvas;
    this.overlayCtx = overlayCanvas.getContext("2d");
    this.gl = null;
    this.ok = false;
    this.renderer = "";
    this.reason = "";
    this.w = 0;
    this.h = 0;
    this.dpr = 1;
    this.angle = 0;
    this.tilt = 0.11;
    this.distance = 20.8;
    this.fovY = (40 * Math.PI) / 180;
    this.tanHalf = Math.tan(this.fovY / 2);
    this.targetY = 4.9;
    this.eye = [0, 6.2, 20.8];
    this.projection = null;
    this.view = null;
    this.viewProj = null;
    this.geometry = buildGeometry();
    this.contextLost = false;
    this.program = null;
    this.vao = null;
    this.vbo = null;
    this.uniforms = {};

    this._initGL();
    this.resize(window.innerWidth || 1, window.innerHeight || 1, window.devicePixelRatio || 1);
    this.setView(0, 0.11);

    var self = this;
    canvas.addEventListener("webglcontextlost", function (event) {
      event.preventDefault();
      self.contextLost = true;
    });
    canvas.addEventListener("webglcontextrestored", function () {
      self.contextLost = false;
      self._initGL();
      if (self.ok) self.setView(self.angle, self.tilt);
    });
  }

  TreeRenderer.prototype._initGL = function () {
    try {
      var gl = this.gl;
      if (!gl) {
        gl = this.canvas.getContext("webgl2", {
          alpha: true,
          antialias: false,
          depth: false,
          stencil: false,
          premultipliedAlpha: true,
          powerPreference: "high-performance",
          preserveDrawingBuffer: false,
        });
        this.gl = gl;
      }
      if (!gl) {
        this.ok = false;
        this.reason = "webgl2-unavailable";
        return;
      }
      this.program = createProgram(gl);
      this.vao = gl.createVertexArray();
      gl.bindVertexArray(this.vao);
      this.vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, this.geometry.data, gl.STATIC_DRAW);

      var stride = 9 * 4;
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 3 * 4);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 6 * 4);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 7 * 4);
      gl.enableVertexAttribArray(4);
      gl.vertexAttribPointer(4, 1, gl.FLOAT, false, stride, 8 * 4);
      gl.bindVertexArray(null);

      this.uniforms.viewProj = gl.getUniformLocation(this.program, "uViewProj");
      this.uniforms.sizeScale = gl.getUniformLocation(this.program, "uSizeScale");
      this.uniforms.time = gl.getUniformLocation(this.program, "uTime");

      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      // Additive RGB, unchanged alpha. With a premultiplied transparent canvas
      // this composites like pure light over the painted backdrop.
      gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
      gl.clearColor(0, 0, 0, 0);

      var dbg = gl.getExtension("WEBGL_debug_renderer_info");
      this.renderer = dbg
        ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL))
        : String(gl.getParameter(gl.RENDERER));
      this.ok = true;
      this.reason = "";
    } catch (error) {
      this.ok = false;
      this.reason = error && error.message ? error.message : String(error);
      if (window.console && console.warn) console.warn("[Christmas tree]", error);
    }
  };

  TreeRenderer.prototype.resize = function (w, h, dpr) {
    w = Math.max(1, w);
    h = Math.max(1, h);
    dpr = clamp(dpr || 1, 1, 2);
    if (this.w === w && this.h === h && this.dpr === dpr) return;
    this.w = w;
    this.h = h;
    this.dpr = dpr;

    var pixelW = Math.round(w * dpr);
    var pixelH = Math.round(h * dpr);
    this.canvas.width = pixelW;
    this.canvas.height = pixelH;
    this.overlay.width = pixelW;
    this.overlay.height = pixelH;

    var aspect = w / h;
    var dist = Math.max(20.8, 3.5 / (0.78 * this.tanHalf * aspect) + 2.4);
    if (h < 560 && aspect > 1) dist *= 1.12;
    this.distance = Math.min(dist, 40);
    this._updateCamera();
  };

  TreeRenderer.prototype.setView = function (angle, tilt) {
    this.angle = angle;
    this.tilt = clamp(tilt, -0.02, 0.56);
    this._updateCamera();
  };

  TreeRenderer.prototype._updateCamera = function () {
    if (!this.w || !this.h) return;
    var aspect = this.w / this.h;
    var d = this.distance;
    var cosTilt = Math.cos(this.tilt);
    this.eye = [
      Math.sin(this.angle) * cosTilt * d,
      this.targetY + Math.sin(this.tilt) * d,
      Math.cos(this.angle) * cosTilt * d,
    ];
    this.projection = perspective(this.fovY, aspect, 0.1, 120);
    this.view = lookAt(this.eye, [0, this.targetY, 0], [0, 1, 0]);
    this.viewProj = multiply(this.projection, this.view);
  };

  TreeRenderer.prototype.project = function (x, y, z) {
    var m = this.viewProj;
    var cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    var cx = m[0] * x + m[4] * y + m[8] * z + m[12];
    var cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    var invW = 1 / Math.max(cw, 0.0001);
    return {
      x: (cx * invW * 0.5 + 0.5) * this.w,
      y: (1 - (cy * invW * 0.5 + 0.5)) * this.h,
      depth: cw,
      pixelsPerUnit: (this.h * 0.5) / this.tanHalf * invW,
    };
  };

  TreeRenderer.prototype.render = function (time) {
    if (!this.ok || this.contextLost) return;
    var gl = this.gl;
    var pixelW = this.canvas.width;
    var pixelH = this.canvas.height;
    gl.viewport(0, 0, pixelW, pixelH);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    gl.uniformMatrix4fv(this.uniforms.viewProj, false, this.viewProj);
    gl.uniform1f(this.uniforms.sizeScale, this.dpr * (this.h * 0.5) / this.tanHalf);
    gl.uniform1f(this.uniforms.time, time);
    gl.drawArrays(gl.POINTS, 0, this.geometry.count);
    gl.bindVertexArray(null);

    this._renderOverlay(time);
  };

  TreeRenderer.prototype._renderOverlay = function (time) {
    var ctx = this.overlayCtx;
    var w = this.w;
    var h = this.h;
    var dpr = this.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.overlay.width, this.overlay.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!this.viewProj) return;

    var base = this.project(0, TREE_BASE_Y + 0.02, 0);
    var top = this.project(0, STAR_Y, 0);
    var reduce = C.prefersReducedMotion();

    // Snow bank and warm light pooled beneath the lowest branches.
    var rx = Math.min(w * 0.46, base.pixelsPerUnit * 3.7);
    var ry = rx * 0.25;
    ellipseGradient(ctx, base.x, base.y + ry * 0.3, rx, ry, [
      [0, "rgba(179,213,220,0.28)"],
      [0.4, "rgba(100,149,165,0.25)"],
      [0.77, "rgba(31,76,96,0.1)"],
      [1, "rgba(9,31,47,0)"],
    ]);
    ellipseGradient(ctx, base.x, base.y + ry * 0.05, rx * 0.8, ry * 0.72, [
      [0, "rgba(255,197,114,0.2)"],
      [0.42, "rgba(242,165,89,0.105)"],
      [1, "rgba(230,145,75,0)"],
    ], "lighter");
    ellipseGradient(ctx, base.x, base.y + ry * 0.65, rx * 1.08, ry * 0.4, [
      [0, "rgba(119,164,178,0.14)"],
      [1, "rgba(70,115,135,0)"],
    ], "lighter");

    // ------------------------------------------------------------------
    // Star topper
    // ------------------------------------------------------------------
    var r = clamp(Math.min(w, h) * 0.059, 29, 55);
    var cx = top.x;
    var cy = top.y;
    var breathe = reduce ? 0.5 : 0.5 + 0.5 * Math.sin(time * 1.55);
    var haloRadius = r * (3.35 + breathe * 0.28);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalCompositeOperation = "lighter";
    var halo = ctx.createRadialGradient(0, 0, 0, 0, 0, haloRadius);
    halo.addColorStop(0, "rgba(255,231,165," + (0.4 + breathe * 0.06).toFixed(3) + ")");
    halo.addColorStop(0.2, "rgba(255,201,112," + (0.2 + breathe * 0.04).toFixed(3) + ")");
    halo.addColorStop(0.53, "rgba(255,181,96,0.06)");
    halo.addColorStop(1, "rgba(255,170,80,0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, haloRadius, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.rotate(reduce ? 0.06 : Math.sin(time * 0.24) * 0.075);
    this._drawRay(ctx, r * (4.7 + breathe * 0.55), Math.max(1.1, r * 0.035), 0, "rgba(255,221,151,");
    this._drawRay(ctx, r * (2.9 + breathe * 0.25), Math.max(1, r * 0.028), Math.PI / 2, "rgba(255,227,170,");
    this._drawRay(ctx, r * 1.75, Math.max(0.8, r * 0.022), Math.PI / 4, "rgba(255,214,142,");
    this._drawRay(ctx, r * 1.75, Math.max(0.8, r * 0.022), -Math.PI / 4, "rgba(255,214,142,");
    ctx.restore();

    // Little orbiting points of light.
    for (var i = 0; i < 4; i++) {
      var oa = time * (reduce ? 0.04 : 0.22 + i * 0.035) + (i * TAU) / 4 + 0.5;
      var od = r * (1.5 + 0.2 * Math.sin(time * 0.9 + i * 1.7));
      var os = r * (0.055 + 0.035 * (0.5 + 0.5 * Math.sin(time * 2.1 + i)));
      ctx.fillStyle = "rgba(255,231,171," + (0.42 + 0.3 * Math.sin(time * 1.8 + i * 2.1)).toFixed(3) + ")";
      sparklePath(ctx, Math.cos(oa) * od, Math.sin(oa) * od, os);
      ctx.fill();
    }

    ctx.globalCompositeOperation = "source-over";
    ctx.rotate(reduce ? -0.06 : Math.sin(time * 0.34) * 0.07 - 0.06);
    var pulse = 1 + 0.022 * Math.sin(time * 1.9);
    ctx.shadowColor = "rgba(255,207,111,0.88)";
    ctx.shadowBlur = r * 0.52;
    var starGrad = ctx.createLinearGradient(0, -r, 0, r);
    starGrad.addColorStop(0, "#fffbe5");
    starGrad.addColorStop(0.42, "#ffe4a0");
    starGrad.addColorStop(1, "#f4b251");
    ctx.fillStyle = starGrad;
    ctx.strokeStyle = "rgba(255,242,198,0.9)";
    ctx.lineWidth = Math.max(1, r * 0.034);
    starPath(ctx, r * 0.96 * pulse, r * 0.41 * pulse, 5, -Math.PI / 2);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Faceted bright centre.
    var coreGrad = ctx.createRadialGradient(-r * 0.08, -r * 0.12, 0, 0, 0, r * 0.5);
    coreGrad.addColorStop(0, "rgba(255,255,242,0.94)");
    coreGrad.addColorStop(0.42, "rgba(255,239,186,0.42)");
    coreGrad.addColorStop(1, "rgba(255,222,147,0)");
    ctx.fillStyle = coreGrad;
    starPath(ctx, r * 0.65, r * 0.27, 5, -Math.PI / 2);
    ctx.fill();

    ctx.restore();
  };

  TreeRenderer.prototype._drawRay = function (ctx, length, width, angle, rgbPrefix) {
    ctx.save();
    ctx.rotate(angle);
    var g = ctx.createLinearGradient(-length, 0, length, 0);
    g.addColorStop(0, rgbPrefix + "0)");
    g.addColorStop(0.36, rgbPrefix + "0.08)");
    g.addColorStop(0.5, rgbPrefix + "0.66)");
    g.addColorStop(0.64, rgbPrefix + "0.08)");
    g.addColorStop(1, rgbPrefix + "0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-length, 0);
    ctx.lineTo(0, -width);
    ctx.lineTo(length, 0);
    ctx.lineTo(0, width);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  TreeRenderer.prototype.getDebugInfo = function () {
    return {
      ok: this.ok,
      renderer: this.renderer,
      reason: this.reason,
      pointCount: this.geometry.count,
      counts: this.geometry.counts,
      width: this.w,
      height: this.h,
      dpr: this.dpr,
      distance: this.distance,
      angle: this.angle,
      tilt: this.tilt,
    };
  };

  C.TreeRenderer = TreeRenderer;
  C.TreeConstants = {
    BASE_Y: TREE_BASE_Y,
    TOP_Y: TREE_TOP_Y,
    STAR_Y: STAR_Y,
  };
})();
