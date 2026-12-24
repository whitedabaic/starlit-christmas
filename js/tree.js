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
    var trunkValues = [];
    var ornamentValues = [];
    var trinketValues = [];
    var glowValues = [];
    var counts = { needles: 0, trunk: 0, lights: 0, frost: 0, ornaments: 0, snowcaps: 0, bells: 0, snowflakes: 0, bows: 0 };

    function add(x, y, z, color, size, phase, kind) {
      var target;
      if (kind === 0) target = trunkValues;
      else if (kind === 3) target = ornamentValues;
      else if (kind >= 5) target = trinketValues;
      else target = glowValues;
      target.push(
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
      if (kind === 0) counts.trunk++;
      else if (kind === 1) counts.lights++;
      else if (kind === 2) counts.frost++;
      else if (kind === 3) counts.ornaments++;
      else if (kind === 4) counts.snowcaps++;
      else if (kind === 5) counts.bells++;
      else if (kind === 6) counts.snowflakes++;
      else counts.bows++;
    }

    var SNOW_A = [205, 231, 232];
    var SNOW_B = [151, 203, 211];

    // A warm trunk peeks out below the lowest boughs. It is the only kind-0
    // point sprite left; all green comes from the solid foliage mesh.
    for (var tr = 0; tr < 130; tr++) {
      var ty = -0.16 + rng() * 0.9;
      var trr = Math.sqrt(rng()) * 0.22 * (0.84 + 0.16 * (1 - clamp(ty, 0, 1)));
      var ta = rng() * TAU;
      var tcol = mixColor([51, 30, 21], [100, 61, 36], rng());
      add(Math.cos(ta) * trr, ty, Math.sin(ta) * trr, tcol, 0.05 + rng() * 0.045, rng() * TAU, 0);
    }

    // 36 tiers of tiny ice glints follow the bough layout. There are no green
    // leaves or snow here: the solid foliage and its snow caps carry both.
    var levels = 36;
    for (var level = 0; level < levels; level++) {
      var lt = (level + 0.55) / levels;
      var tierY = TREE_BASE_Y + 0.18 + lt * (TREE_TOP_Y - TREE_BASE_Y - 0.58);
      var coneR = radiusAt(tierY);
      var branchCount = Math.round(10 + 16 * Math.pow(1 - lt, 0.72));
      var tierStart = level * 2.39996323 + rng() * 0.3;

      for (var b = 0; b < branchCount; b++) {
        var theta = tierStart + (b / branchCount) * TAU + (rng() - 0.5) * 0.34;
        var endRadius = coneR * (0.76 + 0.24 * rng()) + 0.015;
        var startRadius = coneR * (0.07 + 0.13 * rng());
        var droop = (0.27 + 0.34 * (1 - lt)) * (0.72 + 0.34 * rng());
        var fan = (rng() - 0.5) * 0.28;

        // Little ice crystals glinting at the outer tips.
        if (rng() < 0.04) {
          for (var q = 0; q < 3; q++) {
            var su = 0.74 + q * 0.095 + (rng() - 0.5) * 0.05;
            var sr = startRadius + (endRadius - startRadius) * su;
            var sangle = theta + fan * su + (rng() - 0.5) * 0.07;
            var sy = tierY - droop * Math.pow(su, 1.48) + 0.038 + rng() * 0.06;
            var scol = mixColor(SNOW_B, SNOW_A, rng());
            add(Math.cos(sangle) * sr, sy, Math.sin(sangle) * sr, scol, 0.042 + rng() * 0.027, rng() * TAU, 2);
          }
        }
      }
    }

    // Resume the saved random stream at the old light boundary. Removing the
    // particle snow and building the caps in a separate stream must not shift
    // the unchanged bulbs even a fraction of a unit.
    rng = mulberry32(0x6b6180da);
    // Three golden light helices wind up the full height of the tree.
    var strands = 3;
    var perStrand = 126;
    var lightYStart = 0.62;
    var lightYSpan = TREE_TOP_Y - TREE_BASE_Y - 1.12;

    // Drop bulbs at equal distances along each unchanged helix. Sampling by
    // height alone crowded them near the narrow crown and left gaps near the
    // wide skirt; arc-length sampling keeps the same spiral, but gives every
    // bulb the same breathing room from bottom to top.
    var HELIX_STEPS = 512;
    var helixArc = new Float32Array(HELIX_STEPS + 1);
    for (var ha = 1; ha <= HELIX_STEPS; ha++) {
      var hm = (ha - 0.5) / HELIX_STEPS;
      var hy = lightYStart + hm * lightYSpan;
      var hr = radiusAt(hy) + 0.085;
      var hpitch = hr * TAU * 2.92;
      helixArc[ha] = helixArc[ha - 1] + Math.sqrt(hpitch * hpitch + lightYSpan * lightYSpan) / HELIX_STEPS;
    }
    function helixParamAt(u) {
      var target = clamp(u, 0, 1) * helixArc[HELIX_STEPS];
      var lo = 0;
      var hi = HELIX_STEPS;
      while (lo + 1 < hi) {
        var mid = (lo + hi) >> 1;
        if (helixArc[mid] <= target) lo = mid;
        else hi = mid;
      }
      var part = (target - helixArc[lo]) / (helixArc[hi] - helixArc[lo] || 1);
      return (lo + part) / HELIX_STEPS;
    }

    var helixPoints = [];
    for (var s = 0; s < strands; s++) {
      for (var li = 0; li < perStrand; li++) {
        var ltt = helixParamAt(li / (perStrand - 1));
        var ly = lightYStart + ltt * lightYSpan;
        var la = s * (TAU / strands) + ltt * TAU * 2.92 + 0.36;
        var lr = radiusAt(ly) + 0.085 + (rng() - 0.5) * 0.035;
        var lx = Math.cos(la) * lr;
        var lz = Math.sin(la) * lr;
        var ly2 = ly - 0.07 + Math.sin(la * 3.0 + s) * 0.025 + (rng() - 0.5) * 0.03;

        var lcolor;
        var pick = rng();
        if (pick < 0.74) lcolor = [255, 190, 86];
        else if (pick < 0.9) lcolor = [255, 229, 165];
        else lcolor = [255, 118, 104];

        var big = li % 4 === 0;
        // Large soft sprites around a tiny bright core: the overlapping halos
        // join into one continuous ribbon of warm light along each helix.
        var lsize = big ? 0.31 + rng() * 0.05 : 0.25 + rng() * 0.045;
        add(lx, ly2, lz, lcolor, lsize, rng() * TAU, 1);
        helixPoints.push([lx, ly2, lz, lsize]);
      }
    }

    var lightSpacingMin = Infinity;
    var lightSpacingMax = 0;
    var lightSpacingSum = 0;
    var lightZones = [0, 0, 0, 0, 0, 0];
    var lightMinSize = Infinity;
    var lightMaxSize = 0;
    for (var lpi = 0; lpi < helixPoints.length; lpi++) {
      var lp = helixPoints[lpi];
      var nearestLight = Infinity;
      for (var lpj = 0; lpj < helixPoints.length; lpj++) {
        if (lpj === lpi) continue;
        var lq = helixPoints[lpj];
        var ld = Math.hypot(lp[0] - lq[0], lp[1] - lq[1], lp[2] - lq[2]);
        if (ld < nearestLight) nearestLight = ld;
      }
      lightSpacingMin = Math.min(lightSpacingMin, nearestLight);
      lightSpacingMax = Math.max(lightSpacingMax, nearestLight);
      lightSpacingSum += nearestLight;
      lightMinSize = Math.min(lightMinSize, lp[3]);
      lightMaxSize = Math.max(lightMaxSize, lp[3]);
      var lzone = Math.min(5, Math.max(0, Math.floor(((lp[1] - lightYStart) / lightYSpan) * 6)));
      lightZones[lzone]++;
    }
    var lightStats = {
      helixCount: helixPoints.length,
      minSize: lightMinSize,
      maxSize: lightMaxSize,
      spacingMin: lightSpacingMin,
      spacingMean: lightSpacingSum / helixPoints.length,
      spacingMax: lightSpacingMax,
      zonesLowToHigh: lightZones,
    };

    // Quiet, coordinated ornaments: champagne gold, pearl white, wine red and
    // a little deep pine green. The fragment shader also gives them glass,
    // frosted or metallic finishes from their phase.
    var ornamentPalette = [
      { color: [232, 192, 125], weight: 0.3 },
      { color: [240, 233, 215], weight: 0.25 },
      { color: [151, 44, 58], weight: 0.24 },
      { color: [39, 94, 70], weight: 0.1 },
      { color: [194, 148, 88], weight: 0.11 },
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

    // A few small keepsake ornaments tucked between the baubles: ice-white
    // snowflakes, tiny gold bells and little ribbon bows. They share the same
    // depth-tested point pass but use their own procedural silhouettes.
    var decorRng = mulberry32(0x51c0ffee);
    for (var sfi = 0; sfi < 16; sfi++) {
      var sft = (sfi + 0.3 + decorRng() * 0.4) / 16;
      var sfy = 2.1 + sft * 6.85;
      var sfa = sfi * 2.39996323 + 0.32 + (decorRng() - 0.5) * 0.28;
      var sfr = radiusAt(sfy) * foliageScaleAt(sfy) * 1.03 + 0.045;
      add(
        Math.cos(sfa) * sfr,
        sfy,
        Math.sin(sfa) * sfr,
        mixColor([204, 225, 244], [243, 249, 252], decorRng()),
        0.25 + decorRng() * 0.11,
        decorRng() * TAU,
        6
      );
    }
    for (var bti = 0; bti < 10; bti++) {
      var btt = (bti + 0.25 + decorRng() * 0.45) / 10;
      var bty = 1.65 + btt * 6.6;
      var bta = bti * 2.39996323 + 1.35 + (decorRng() - 0.5) * 0.35;
      var btr = radiusAt(bty) * foliageScaleAt(bty) * 1.035 + 0.036;
      add(
        Math.cos(bta) * btr,
        bty,
        Math.sin(bta) * btr,
        mixColor([220, 171, 91], [255, 222, 151], decorRng()),
        0.3 + decorRng() * 0.095,
        decorRng() * TAU,
        5
      );
    }
    var bowColors = [
      [194, 58, 72],
      [248, 218, 157],
      [231, 221, 202],
      [42, 108, 82],
      [198, 137, 117],
    ];
    for (var rbi = 0; rbi < 11; rbi++) {
      var rbt = (rbi + 0.3 + decorRng() * 0.35) / 11;
      var rby = 1.25 + rbt * 7.35;
      var rba = rbi * 2.39996323 + 2.25 + (decorRng() - 0.5) * 0.38;
      var rbr = radiusAt(rby) * foliageScaleAt(rby) * 1.035 + 0.04;
      add(
        Math.cos(rba) * rbr,
        rby,
        Math.sin(rba) * rbr,
        bowColors[rbi % bowColors.length],
        0.29 + decorRng() * 0.13,
        decorRng() * TAU,
        7
      );
    }

    // Keep the existing ground glints in their original positions too.
    rng = mulberry32(0x668eb691);
    // Fine ice crystals scattered over the snowfield. They ride the same
    // depth-tested additive pass as the tree's frost, so the drifts sparkle
    // as the camera moves without needing another texture or shader.
    for (var glint = 0; glint < 520; glint++) {
      var glintR = 2.6 + Math.pow(rng(), 0.85) * 24;
      var glintA = rng() * TAU;
      var glintX = Math.cos(glintA) * glintR;
      var glintZ = Math.sin(glintA) * glintR;
      var glintY = terrainHeight(glintX, glintZ) + 0.032;
      add(
        glintX,
        glintY,
        glintZ,
        mixColor([152, 190, 214], [205, 228, 240], rng()),
        0.03 + rng() * 0.034,
        rng() * TAU,
        2
      );
    }

    return {
      trunkData: new Float32Array(trunkValues),
      trunkCount: trunkValues.length / 9,
      ornamentData: new Float32Array(ornamentValues),
      ornamentCount: ornamentValues.length / 9,
      trinketData: new Float32Array(trinketValues),
      trinketCount: trinketValues.length / 9,
      glowData: new Float32Array(glowValues),
      glowCount: glowValues.length / 9,
      lightStats: lightStats,
      counts: counts,
    };
  }

  // ---------------------------------------------------------------------------
  // Snow terrain
  // ---------------------------------------------------------------------------

  function smoothStep(edge0, edge1, value) {
    var t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function terrainHash(ix, iz) {
    var n = Math.sin(ix * 127.1 + iz * 311.7 + 17.0) * 43758.5453;
    return n - Math.floor(n);
  }

  function terrainNoise(x, z) {
    var ix = Math.floor(x);
    var iz = Math.floor(z);
    var fx = x - ix;
    var fz = z - iz;
    var ux = fx * fx * (3 - 2 * fx);
    var uz = fz * fz * (3 - 2 * fz);
    var a = terrainHash(ix, iz);
    var b = terrainHash(ix + 1, iz);
    var c = terrainHash(ix, iz + 1);
    var d = terrainHash(ix + 1, iz + 1);
    return lerp(lerp(a, b, ux), lerp(c, d, ux), uz);
  }

  function terrainDrift(x, z) {
    return (
      terrainNoise(x, z) * 0.6 +
      terrainNoise(x * 2.07 + 5.2, z * 2.07 - 1.7) * 0.3 +
      terrainNoise(x * 4.3 - 2.1, z * 4.3 + 7.7) * 0.1
    );
  }

  // A continuous 3D snowfield. The central drift is built from the same
  // conical, tiered silhouette as the tree: its scalloped rim repeats the
  // bough outline, and soft terraces follow the spacing of the branch tiers.
  // Beyond it, broad wind drifts roll out to a foggy horizon.
  function terrainHeight(x, z) {
    var r = Math.hypot(x, z);
    var th = Math.atan2(z, x);
    var rim =
      5.55 +
      0.26 * Math.sin(th * 9 + 0.4) +
      0.15 * Math.sin(th * 17 - 1.1) +
      0.1 * Math.sin(th * 5 + 2.0) +
      0.32 * (terrainNoise(Math.cos(th) * 1.8 + 3.1, Math.sin(th) * 1.8 - 0.7) - 0.5);
    var q = clamp(r / rim, 0, 1);
    var fall = 1 - q * q * (3 - 2 * q);
    var h = 0.68 * fall;

    // Tree-shaped snow terraces; warped phases keep the rings organic.
    var ringPhase = r + 0.16 * Math.sin(th * 7 + 0.5) + 0.065 * Math.sin(th * 13 + r * 0.9);
    var ringWindow = smoothStep(0.8, 1.5, r) * (1 - smoothStep(3.55, 4.95, r));
    h += 0.075 * Math.sin((ringPhase - 0.72) * 4.4) * ringWindow;

    // A low apron of snow that has slipped off the lowest boughs.
    var apronR =
      6.55 +
      0.42 * Math.sin(th * 3 + 0.6) +
      0.22 * Math.sin(th * 8 - 1.5) +
      0.55 * (terrainNoise(Math.cos(th) * 1.5 - 4.2, Math.sin(th) * 1.5 + 2.6) - 0.5);
    var apron = Math.exp(-Math.pow((r - (apronR - 1.35)) / 1.3, 2));
    h += 0.26 * apron * (0.82 + 0.18 * Math.sin(th * 4 + 1.3));

    // Wind-sculpted mid-ground drifts.
    var driftZone = smoothStep(4.8, 12, r);
    h += driftZone * (terrainDrift(x * 0.22 + 7.1, z * 0.22 - 2.4) - 0.5) * 0.17;

    // Pillowy, freshly fallen snow gathering thickly around the base.
    var pillowZone = smoothStep(3.0, 5.2, r) * (1 - smoothStep(8.5, 13.5, r));
    h += pillowZone * (terrainDrift(x * 0.72 + 3.4, z * 0.72 - 1.1) - 0.5) * 0.21;

    // Wide, low dunes far away.
    var farZone = smoothStep(10, 44, r);
    h += farZone * (terrainDrift(x * 0.07 + 1.6, z * 0.07 + 4.2) - 0.5) * 0.42;
    return h + 0.045;
  }

  function terrainNormal(x, z, out) {
    var e = 0.075;
    var hl = terrainHeight(x - e, z);
    var hr = terrainHeight(x + e, z);
    var hd = terrainHeight(x, z - e);
    var hu = terrainHeight(x, z + e);
    var nx = hl - hr;
    var ny = 2 * e;
    var nz = hd - hu;
    var len = Math.hypot(nx, ny, nz) || 1;
    out[0] = nx / len;
    out[1] = ny / len;
    out[2] = nz / len;
  }

  function buildTerrain() {
    var SEGMENTS = 160;
    var radii = [
      0, 0.45, 0.9, 1.35, 1.8, 2.25, 2.7, 3.1, 3.45, 3.8, 4.15, 4.5, 4.85, 5.2,
      5.6, 6.05, 6.55, 7.15, 7.9, 8.8, 9.9, 11.2, 12.8, 14.8, 17.4, 20.7, 24.7,
      29.5, 35.3, 42.2, 50.5, 60.4, 72, 85, 100, 120, 145, 175, 215, 265, 325, 395, 470,
    ];
    var ringCount = radii.length;
    var positions = new Float32Array(ringCount * SEGMENTS * 6);
    var indices = new Uint16Array((ringCount - 1) * SEGMENTS * 6);
    var normal = [0, 1, 0];
    var v = 0;
    for (var j = 0; j < ringCount; j++) {
      var r = radii[j];
      for (var i = 0; i < SEGMENTS; i++) {
        var theta = (i / SEGMENTS) * TAU;
        var x = Math.cos(theta) * r;
        var z = Math.sin(theta) * r;
        var y = terrainHeight(x, z);
        terrainNormal(x, z, normal);
        positions[v++] = x;
        positions[v++] = y;
        positions[v++] = z;
        positions[v++] = normal[0];
        positions[v++] = normal[1];
        positions[v++] = normal[2];
      }
    }

    var k = 0;
    for (var ring = 0; ring < ringCount - 1; ring++) {
      for (var seg = 0; seg < SEGMENTS; seg++) {
        var next = (seg + 1) % SEGMENTS;
        var a = ring * SEGMENTS + seg;
        var b = ring * SEGMENTS + next;
        var c = (ring + 1) * SEGMENTS + seg;
        var d = (ring + 1) * SEGMENTS + next;
        indices[k++] = a;
        indices[k++] = c;
        indices[k++] = b;
        indices[k++] = b;
        indices[k++] = c;
        indices[k++] = d;
      }
    }

    return {
      positions: positions,
      indices: indices,
      vertexCount: ringCount * SEGMENTS,
      triangleCount: (ringCount - 1) * SEGMENTS * 2,
      maxRadius: radii[radii.length - 1],
      ringCount: ringCount,
      segments: SEGMENTS,
    };
  }

  // ---------------------------------------------------------------------------
  // Solid tiered evergreen foliage
  // ---------------------------------------------------------------------------

  var LIGHT_Y_START = 0.62;
  var LIGHT_Y_SPAN = TREE_TOP_Y - TREE_BASE_Y - 1.12;
  var FOLIAGE_Y_START = 0.68;
  var FOLIAGE_Y_END = 9.48;
  // The foliage reaches the three unchanged light helices instead of leaving
  // the bulbs hovering outside the silhouette. The boughs flare a little at
  // the foot and again around the crown, while the middle stays lean.
  var FOLIAGE_SCALE = 1.0;
  var FOLIAGE_LOWER_REACH = 0.05;
  var FOLIAGE_LOWER_SPAN = 0.42;
  var FOLIAGE_LOWER_CURVE = 1.35;
  var FOLIAGE_LOWER_LOBES = 7;
  var FOLIAGE_TOP_REACH = 0.28;
  var FOLIAGE_TOP_START = 0.68;
  var FOLIAGE_TOP_CURVE = 1.4;

  function foliageScaleAt(y) {
    var t = clamp((y - FOLIAGE_Y_START) / (FOLIAGE_Y_END - FOLIAGE_Y_START), 0, 1);
    var skirt = Math.pow(Math.max(0, 1 - t / FOLIAGE_LOWER_SPAN), FOLIAGE_LOWER_CURVE);
    var crown = Math.pow(clamp((t - FOLIAGE_TOP_START) / (1 - FOLIAGE_TOP_START), 0, 1), FOLIAGE_TOP_CURVE);
    return FOLIAGE_SCALE + FOLIAGE_LOWER_REACH * skirt + FOLIAGE_TOP_REACH * crown;
  }

  // The spiral lights illuminate nearby foliage too. This cheap analytic
  // proximity field lets every bough shade itself from the same helix that
  // places the visible bulbs.
  function lightProximityAt(x, y, z) {
    var r = Math.hypot(x, z);
    if (r < 0.001) return 0;
    var theta = Math.atan2(z, x);
    var t = clamp((y - LIGHT_Y_START) / LIGHT_Y_SPAN, 0, 1);
    var lightR = radiusAt(y) + 0.085;
    var best = 0;
    for (var s = 0; s < 3; s++) {
      var la = s * (TAU / 3) + t * TAU * 2.92 + 0.36;
      var da = Math.atan2(Math.sin(theta - la), Math.cos(theta - la));
      var dr = r - lightR;
      var dth = r * da;
      var prox = Math.exp(-(dr * dr + dth * dth) / 0.58);
      if (prox > best) best = prox;
    }
    return best * clamp(lightR / 1.15, 0.35, 1.0);
  }

  // A solid stylised pine: 30 overlapping, scalloped bough tiers with jagged
  // tips and notched inner edges. It is the only part drawing green leaves.
  // The lower tiers fan out further and carry extra lobes for a fuller skirt.
  function buildFoliage() {
    var rng = mulberry32(0x5eedf011);
    var snowRng = mulberry32(0x5eed5a0);
    var needleRng = mulberry32(0x5eedf0a7);
    var vertices = [];
    var snowVertices = [];
    var snowClusters = 0;
    var needleBlades = 0;
    var TIER_COUNT = 30;
    var yStart = FOLIAGE_Y_START;
    var yEnd = FOLIAGE_Y_END;
    var spacing = (yEnd - yStart) / (TIER_COUNT - 1);
    var deep = [4, 28, 17];
    var mid = [12, 66, 31];
    var light = [33, 100, 48];
    var tip = [76, 138, 76];
    var snowBlue = [162, 197, 220];
    var snowWhite = [234, 244, 248];
    var SNOW_LIFT = 0.042;

    function pushVertex(x, y, z, color, tint, warmBoost) {
      var r = Math.hypot(x, z) || 0.0001;
      var nx = (x / r) * 0.84;
      var ny = 0.54;
      var nz = (z / r) * 0.84;
      var nl = Math.hypot(nx, ny, nz) || 1;
      var shade = tint === undefined ? 1 : tint;
      vertices.push(
        x,
        y,
        z,
        nx / nl,
        ny / nl,
        nz / nl,
        clamp((color[0] * shade) / 255, 0, 1),
        clamp((color[1] * shade) / 255, 0, 1),
        clamp((color[2] * shade) / 255, 0, 1),
        clamp(lightProximityAt(x, y, z) + (warmBoost || 0), 0, 1)
      );
    }

    function addTri(a, b, c) {
      pushVertex(a[0], a[1], a[2], a[3], a[4], a[5]);
      pushVertex(b[0], b[1], b[2], b[3], b[4], b[5]);
      pushVertex(c[0], c[1], c[2], c[3], c[4], c[5]);
    }

    // A snow cap is a thin shell lifted just off the sloping upper side of a
    // bough. It uses the same normal/lighting layout as the leaves, so it wraps
    // the same zigzag folds instead of hovering as sprites in front of them.
    function pushSnowVertex(b, t, f, coverage) {
      var x = lerp(b[0], t[0], f);
      var y = lerp(b[1], t[1], f);
      var z = lerp(b[2], t[2], f);
      var r = Math.hypot(x, z) || 0.0001;
      var nx = (x / r) * 0.84;
      var ny = 0.54;
      var nz = (z / r) * 0.84;
      var nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl;
      ny /= nl;
      nz /= nl;
      x += nx * SNOW_LIFT;
      y += ny * SNOW_LIFT;
      z += nz * SNOW_LIFT;
      var tone = clamp(0.96 - f * 0.5 + (snowRng() - 0.5) * 0.14, 0.25, 1);
      var snowCol = mixColor(snowBlue, snowWhite, tone);
      var shade = 0.9 + snowRng() * 0.13;
      // Fade the cap's rim from the leaf colour into snow. At coverage 0 this
      // vertex matches the foliage underneath, so the white patch has a soft
      // frosted edge instead of looking like a cut-out paper zigzag.
      var leafCol = mixColor(b[3], t[3], f);
      var leafShade = lerp(b[4], t[4], f);
      var warmFade = 1 - coverage * 0.68;
      snowVertices.push(
        x,
        y,
        z,
        nx,
        ny,
        nz,
        clamp(lerp((leafCol[0] * leafShade) / 255, (snowCol[0] * shade) / 255, coverage), 0, 1),
        clamp(lerp((leafCol[1] * leafShade) / 255, (snowCol[1] * shade) / 255, coverage), 0, 1),
        clamp(lerp((leafCol[2] * leafShade) / 255, (snowCol[2] * shade) / 255, coverage), 0, 1),
        clamp(lightProximityAt(x, y, z) * warmFade, 0, 1)
      );
    }

    function addSnowTri(b0, t0, f0, c0, b1, t1, f1, c1, b2, t2, f2, c2) {
      pushSnowVertex(b0, t0, f0, c0);
      pushSnowVertex(b1, t1, f1, c1);
      pushSnowVertex(b2, t2, f2, c2);
    }

    for (var i = 0; i < TIER_COUNT; i++) {
      var tt = i / (TIER_COUNT - 1);
      var bottomY = yStart + tt * (yEnd - yStart);
      var topY = Math.min(9.93, bottomY + spacing * 1.72 + 0.04);
      var lowerLeaves = Math.pow(Math.max(0, 1 - tt / 0.56), 1.25);
      var lobes = Math.max(9, Math.round(10 + 9 * (1 - tt) + FOLIAGE_LOWER_LOBES * lowerLeaves));
      var offset = i * 2.03 + 0.3 * Math.sin(i * 1.7);
      var tierTint = 0.9 + 0.19 * rng();
      var bottom = [];
      var top = [];

      for (var k = 0; k < 2 * lobes; k++) {
        var angle = offset + (k * Math.PI) / lobes;
        var irregularity = 1 + 0.032 * Math.sin(angle * 2 + i * 0.73) + 0.018 * Math.sin(angle * 3 - i * 0.41);
        var isTip = k % 2 === 0;
        var rise = isTip ? (rng() - 0.5) * 0.045 : spacing * (0.58 + 0.16 * rng());
        var by = bottomY + rise;
        var br = isTip
          ? radiusAt(bottomY) * foliageScaleAt(bottomY) * (0.985 + 0.06 * rng())
          : radiusAt(by) * foliageScaleAt(by) * (0.76 + 0.035 * rng());
        br *= irregularity;
        var bx = Math.cos(angle) * br;
        var bz = Math.sin(angle) * br;
        var tipMix = isTip
          ? clamp(0.26 + 0.27 * (1 - tt) + rng() * 0.2, 0, 1)
          : clamp(0.14 + rng() * 0.17, 0, 1);
        var bcol = mixColor(mid, light, tipMix);
        if (isTip) bcol = mixColor(bcol, tip, rng() * 0.12);
        bottom.push([
          bx,
          by,
          bz,
          bcol,
          isTip ? tierTint * (1.0 + rng() * 0.05) : tierTint * (0.95 + rng() * 0.04),
          0,
        ]);

        var topR = radiusAt(topY) * foliageScaleAt(topY) * (0.6 + 0.06 * rng());
        topR *= 1 + (irregularity - 1) * 0.8;
        var topColor = mixColor(deep, mid, clamp(0.22 + 0.28 * rng() + 0.12 * (1 - tt), 0, 1));
        top.push([
          Math.cos(angle) * topR,
          topY + 0.006 * Math.sin(k * 1.9 + i),
          Math.sin(angle) * topR,
          topColor,
          tierTint * (0.9 + rng() * 0.1),
          0,
        ]);
      }

      for (var q = 0; q < 2 * lobes; q++) {
        var next = (q + 1) % (2 * lobes);
        addTri(top[q], bottom[q], bottom[next]);
        addTri(top[q], bottom[next], top[next]);
      }

      // At most tips, add two fine outward pine-needle blades. They are real
      // mesh slivers (not green particle sprites) and soften the stepped
      // triangle silhouette with an irregular, feathery fringe.
      for (var nt = 0; nt < 2 * lobes; nt += 2) {
        if (needleRng() < 0.22) continue;
        var nb = bottom[nt];
        var nr = Math.hypot(nb[0], nb[2]) || 1;
        var nox = nb[0] / nr;
        var noz = nb[2] / nr;
        var ntx = -noz;
        var ntz = nox;
        var bladeLen = (0.14 + needleRng() * 0.14) * (0.82 + 0.3 * (1 - tt));
        var bladeW = 0.024 + needleRng() * 0.025;
        var needleColor = mixColor(nb[3], tip, 0.16 + needleRng() * 0.24);
        var needleShade = nb[4] * (0.9 + needleRng() * 0.12);
        var nA = [
          nb[0] + nox * bladeLen + ntx * bladeLen * 0.24,
          nb[1] - 0.06 - needleRng() * 0.06,
          nb[2] + noz * bladeLen + ntz * bladeLen * 0.24,
          needleColor, needleShade, 0,
        ];
        var nB = [
          nb[0] + nox * bladeLen * 0.82 - ntx * bladeLen * 0.26,
          nb[1] - 0.03 - needleRng() * 0.04,
          nb[2] + noz * bladeLen * 0.82 - ntz * bladeLen * 0.26,
          needleColor, needleShade * 0.94, 0,
        ];
        addTri(
          [nb[0] - ntx * bladeW, nb[1] + 0.028, nb[2] - ntz * bladeW, needleColor, needleShade, 0],
          [nb[0] + ntx * bladeW, nb[1] + 0.022, nb[2] + ntz * bladeW, needleColor, needleShade, 0],
          nA
        );
        addTri(
          [nb[0] - ntx * bladeW * 0.8, nb[1] + 0.018, nb[2] - ntz * bladeW * 0.8, needleColor, needleShade * 0.95, 0],
          [nb[0] + ntx * bladeW * 0.72, nb[1] + 0.014, nb[2] + ntz * bladeW * 0.72, needleColor, needleShade * 0.95, 0],
          nB
        );
        needleBlades += 2;
      }

      // Separate soft, tapered snow patches from the green boughs. Each
      // patch spans a short run of sectors, bulges out in the middle and
      // feathers to nothing at both ends, so it reads as snow lying on a
      // fold rather than as a continuous zigzag stripe or a point sprite.
      var snowF = new Float32Array(2 * lobes);
      var snowCov = new Float32Array(2 * lobes);
      var snowSectors = new Uint8Array(2 * lobes);
      var snowChance = 0.08 + 0.06 * (0.5 + 0.5 * Math.sin(i * 1.31 + 0.6));
      for (var sq = 0; sq < 2 * lobes; ) {
        if (snowRng() >= snowChance) {
          sq++;
          continue;
        }
        var run = 2 + Math.floor(snowRng() * 4);
        var len = Math.min(run, 2 * lobes - sq);
        if (len < 2) break;
        var maxF = 0.48 + snowRng() * 0.25;
        for (var sj = 0; sj <= len; sj++) {
          var u = sj / len;
          var bulge = Math.pow(Math.sin(Math.PI * u), 0.8);
          snowF[sq + sj] = maxF * bulge * (sj > 0 && sj < len ? 0.86 + snowRng() * 0.28 : 1);
          snowCov[sq + sj] = sj > 0 && sj < len
            ? Math.min(1, Math.pow(bulge, 0.28) * (0.96 + snowRng() * 0.08))
            : 0;
        }
        for (var ss = 0; ss < len; ss++) snowSectors[sq + ss] = 1;
        snowClusters++;
        sq += len + 1;
      }

      for (var sq = 0; sq < 2 * lobes; sq++) {
        if (!snowSectors[sq]) continue;
        var sn = (sq + 1) % (2 * lobes);
        addSnowTri(
          bottom[sq], top[sq], 0, snowCov[sq],
          bottom[sq], top[sq], snowF[sq], snowCov[sq],
          bottom[sn], top[sn], snowF[sn], snowCov[sn]
        );
        addSnowTri(
          bottom[sq], top[sq], 0, snowCov[sq],
          bottom[sn], top[sn], snowF[sn], snowCov[sn],
          bottom[sn], top[sn], 0, snowCov[sn]
        );
      }
    }

    // Small cap closes the tip under the snow and star.
    var capBaseY = 9.56;
    var capR = Math.max(0.065, radiusAt(capBaseY) * foliageScaleAt(capBaseY) * 0.42);
    var capSegments = 12;
    var apex = [0, TREE_TOP_Y - 0.02, 0, deep, 1.02, 0];
    for (var c = 0; c < capSegments; c++) {
      var a0 = (c / capSegments) * TAU;
      var a1 = ((c + 1) / capSegments) * TAU;
      var capColor = mixColor(deep, mid, 0.22 + 0.22 * rng());
      addTri(
        apex,
        [Math.cos(a0) * capR, capBaseY, Math.sin(a0) * capR, capColor, 0.96, 0],
        [Math.cos(a1) * capR, capBaseY, Math.sin(a1) * capR, capColor, 0.96, 0]
      );
    }

    var maxRadius = 0;
    for (var vi = 0; vi < vertices.length; vi += 10) {
      maxRadius = Math.max(maxRadius, Math.hypot(vertices[vi], vertices[vi + 2]));
    }

    return {
      data: new Float32Array(vertices),
      vertexCount: vertices.length / 10,
      triangleCount: vertices.length / 30,
      snowData: new Float32Array(snowVertices),
      snowVertexCount: snowVertices.length / 10,
      snowTriangleCount: snowVertices.length / 30,
      snowClusters: snowClusters,
      needleBlades: needleBlades,
      tiers: TIER_COUNT,
      scale: FOLIAGE_SCALE,
      bottomScale: foliageScaleAt(FOLIAGE_Y_START),
      topScale: foliageScaleAt(FOLIAGE_Y_END),
      bottomLobes: Math.round(19 + FOLIAGE_LOWER_LOBES),
      maxRadius: maxRadius,
    };
  }

  // ---------------------------------------------------------------------------
  // Wrapped presents around the foot of the tree
  // ---------------------------------------------------------------------------

  var GIFT_HEIGHT_LIMIT = (TREE_TOP_Y - TREE_BASE_Y) * 0.5;
  var GIFT_HEIGHT_LIMIT_Y = TREE_BASE_Y + GIFT_HEIGHT_LIMIT;

  function buildGifts() {
    var rng = mulberry32(0x61f75a3e);
    var vertices = [];
    var boxCount = 0;
    var stackCount = 0;
    var bowCount = 0;
    var maxStackDepth = 0;
    var tiltedBoxes = 0;
    var maxTilt = 0;
    var maxTopY = 0;
    var maxStackHeight = 0;
    var maxExtent = 0;
    var minWidth = Infinity;
    var maxWidth = 0;
    var minHeight = Infinity;
    var maxHeight = 0;
    var hitTargets = [];

    var palettes = [
      { paper: [191, 57, 67], ribbon: [252, 222, 164], edge: [226, 172, 95] },
      { paper: [35, 117, 84], ribbon: [252, 228, 171], edge: [208, 162, 90] },
      { paper: [51, 100, 148], ribbon: [246, 205, 135], edge: [206, 158, 89] },
      { paper: [218, 137, 151], ribbon: [252, 240, 222], edge: [164, 93, 110] },
      { paper: [232, 214, 185], ribbon: [180, 54, 66], edge: [120, 48, 44] },
      { paper: [210, 158, 83], ribbon: [153, 48, 56], edge: [238, 196, 124] },
      { paper: [154, 188, 208], ribbon: [252, 240, 217], edge: [108, 144, 166] },
    ];

    function pushVertex(x, y, z, nx, ny, nz, color, shade, warmScale) {
      vertices.push(
        x,
        y,
        z,
        nx,
        ny,
        nz,
        clamp((color[0] * shade) / 255, 0, 1),
        clamp((color[1] * shade) / 255, 0, 1),
        clamp((color[2] * shade) / 255, 0, 1),
        clamp(lightProximityAt(x, y, z) * warmScale, 0, 1)
      );
    }

    function addQuad(points, normal, color, shade, warmScale) {
      var order = [0, 1, 2, 0, 2, 3];
      for (var i = 0; i < order.length; i++) {
        var p = points[order[i]];
        pushVertex(p[0], p[1], p[2], normal[0], normal[1], normal[2], color, shade, warmScale);
      }
    }

    function makeFrame(box) {
      var cy = Math.cos(box.yaw || 0);
      var sy = Math.sin(box.yaw || 0);
      var cx = Math.cos(box.tiltX || 0);
      var sx = Math.sin(box.tiltX || 0);
      var cz = Math.cos(box.tiltZ || 0);
      var sz = Math.sin(box.tiltZ || 0);
      return {
        P: function (lx, ly, lz) {
          var x1 = lx * cz - ly * sz;
          var y1 = lx * sz + ly * cz;
          var y2 = y1 * cx - lz * sx;
          var z2 = y1 * sx + lz * cx;
          return [box.x + x1 * cy - z2 * sy, box.y + y2, box.z + x1 * sy + z2 * cy];
        },
        N: function (nx, ny, nz) {
          var x1 = nx * cz - ny * sz;
          var y1 = nx * sz + ny * cz;
          var y2 = y1 * cx - nz * sx;
          var z2 = y1 * sx + nz * cx;
          return [x1 * cy - z2 * sy, y2, x1 * sy + z2 * cy];
        },
      };
    }

    function addBlock(frame, w, d, h, color, shade, baseY) {
      baseY = baseY || 0;
      var hw = w * 0.5;
      var hd = d * 0.5;
      var P = frame.P;
      var N = frame.N;
      addQuad([P(-hw, baseY + h, -hd), P(-hw, baseY + h, hd), P(hw, baseY + h, hd), P(hw, baseY + h, -hd)], N(0, 1, 0), color, shade, 0.55);
      addQuad([P(-hw, baseY, hd), P(hw, baseY, hd), P(hw, baseY + h, hd), P(-hw, baseY + h, hd)], N(0, 0, 1), color, shade, 0.55);
      addQuad([P(hw, baseY, -hd), P(-hw, baseY, -hd), P(-hw, baseY + h, -hd), P(hw, baseY + h, -hd)], N(0, 0, -1), color, shade, 0.55);
      addQuad([P(hw, baseY, hd), P(hw, baseY, -hd), P(hw, baseY + h, -hd), P(hw, baseY + h, hd)], N(1, 0, 0), color, shade, 0.55);
      addQuad([P(-hw, baseY, -hd), P(-hw, baseY, hd), P(-hw, baseY + h, hd), P(-hw, baseY + h, -hd)], N(-1, 0, 0), color, shade, 0.55);
      // The underside is normally buried in snow, but becomes visible on a
      // tipped-over present, so it gets a proper face too.
      addQuad([P(-hw, baseY, -hd), P(hw, baseY, -hd), P(hw, baseY, hd), P(-hw, baseY, hd)], N(0, -1, 0), color, shade * 0.9, 0.45);
    }

    function addGiftBox(box, palette) {
      var frame = makeFrame(box);
      var P = frame.P;
      var N = frame.N;
      var hw = box.w * 0.5;
      var hd = box.d * 0.5;
      var h = box.h;
      var e = 0.01;

      addBlock(frame, box.w, box.d, box.h, palette.paper, box.tone, 0);

      var rw = Math.max(0.06, Math.min(box.w, box.d) * 0.155);
      var rt = 0.95 + (box.tone - 0.99) * 0.5;
      // Crossed satin ribbons: over the lid, down all four sides, and under
      // the base so an overturned box still shows the same wrapped pattern.
      addQuad(
        [P(-hw, h + e, -rw * 0.5), P(-hw, h + e, rw * 0.5), P(hw, h + e, rw * 0.5), P(hw, h + e, -rw * 0.5)],
        N(0, 1, 0), palette.ribbon, rt, 0.5
      );
      addQuad(
        [P(-rw * 0.5, h + e * 1.6, -hd), P(-rw * 0.5, h + e * 1.6, hd), P(rw * 0.5, h + e * 1.6, hd), P(rw * 0.5, h + e * 1.6, -hd)],
        N(0, 1, 0), palette.ribbon, rt * 0.96, 0.5
      );
      addQuad(
        [P(-hw, -e, -rw * 0.5), P(-hw, -e, rw * 0.5), P(hw, -e, rw * 0.5), P(hw, -e, -rw * 0.5)],
        N(0, -1, 0), palette.ribbon, rt * 0.94, 0.45
      );
      addQuad(
        [P(-rw * 0.5, -e * 1.6, -hd), P(-rw * 0.5, -e * 1.6, hd), P(rw * 0.5, -e * 1.6, hd), P(rw * 0.5, -e * 1.6, -hd)],
        N(0, -1, 0), palette.ribbon, rt * 0.9, 0.45
      );
      addQuad(
        [P(-rw * 0.5, 0, hd + e), P(rw * 0.5, 0, hd + e), P(rw * 0.5, h, hd + e), P(-rw * 0.5, h, hd + e)],
        N(0, 0, 1), palette.ribbon, rt, 0.5
      );
      addQuad(
        [P(rw * 0.5, 0, -hd - e), P(-rw * 0.5, 0, -hd - e), P(-rw * 0.5, h, -hd - e), P(rw * 0.5, h, -hd - e)],
        N(0, 0, -1), palette.ribbon, rt, 0.5
      );
      addQuad(
        [P(hw + e, 0, rw * 0.5), P(hw + e, 0, -rw * 0.5), P(hw + e, h, -rw * 0.5), P(hw + e, h, rw * 0.5)],
        N(1, 0, 0), palette.ribbon, rt, 0.5
      );
      addQuad(
        [P(-hw - e, 0, -rw * 0.5), P(-hw - e, 0, rw * 0.5), P(-hw - e, h, rw * 0.5), P(-hw - e, h, -rw * 0.5)],
        N(-1, 0, 0), palette.ribbon, rt, 0.5
      );
    }

    function addBow(box, size, palette) {
      var frame = makeFrame(box);
      var P = frame.P;
      var N = frame.N;
      var top = box.h;
      var bowTop = -Infinity;
      var segments = 18;
      var halfThickness = 0.022 * size;
      for (var side = -1; side <= 1; side += 2) {
        var normal = N(0, 0, side);
        for (var loop = -1; loop <= 1; loop += 2) {
          var lx0 = loop * 0.46 * size;
          var ly0 = 0.3 * size;
          var rx = 0.5 * size;
          var ry = 0.3 * size;
          for (var j = 0; j < segments; j++) {
            var a0 = (j / segments) * TAU;
            var a1 = ((j + 1) / segments) * TAU;
            var o0 = P(lx0 + Math.cos(a0) * rx, top + ly0 + Math.sin(a0) * ry, side * halfThickness);
            var o1 = P(lx0 + Math.cos(a1) * rx, top + ly0 + Math.sin(a1) * ry, side * halfThickness);
            var i0 = P(lx0 + Math.cos(a0) * rx * 0.43, top + ly0 + Math.sin(a0) * ry * 0.43, side * halfThickness);
            var i1 = P(lx0 + Math.cos(a1) * rx * 0.43, top + ly0 + Math.sin(a1) * ry * 0.43, side * halfThickness);
            bowTop = Math.max(bowTop, o0[1], o1[1], i0[1], i1[1]);
            addQuad([o0, o1, i1, i0], normal, palette.ribbon, side > 0 ? 1.0 : 0.88, 0.5);
          }
        }
      }
      // Small satin knot closing the two loops.
      var kw = 0.42 * size;
      var kd = 0.2 * size;
      var kh = 0.3 * size;
      var kn = top + 0.1 * size;
      addBlock(frame, kw, kd, kh, palette.edge, 0.98, kn);
      for (var kk = 0; kk < 8; kk++) {
        var kp = P(kk & 1 ? kw * 0.5 : -kw * 0.5, kn + (kk & 2 ? kh : 0), kk & 4 ? kd * 0.5 : -kd * 0.5);
        bowTop = Math.max(bowTop, kp[1]);
      }
      bowCount++;
      return bowTop;
    }

    function lowestBoxY(box) {
      var frame = makeFrame(box);
      var low = Infinity;
      var hw = box.w * 0.5;
      var hd = box.d * 0.5;
      for (var ci = 0; ci < 8; ci++) {
        var p = frame.P(ci & 1 ? hw : -hw, ci & 2 ? box.h : 0, ci & 4 ? hd : -hd);
        low = Math.min(low, p[1]);
      }
      return low - box.y;
    }

    function seatOnPlane(box, planeY) {
      box.y = planeY - lowestBoxY(box);
      return box;
    }

    // Four dense corner piles rather than a continuous ring. Each has two big
    // presents touching side by side, but the number of boxes, their heights,
    // stack counts and poses deliberately differ from corner to corner. A few
    // top boxes are left askew, and a small end present in each pile leans on
    // the snow, so the four piles no longer share one fixed staircase shape.
    var clusters = [
      {
        angle: 0.75,
        widths: [0.64, 1.24, 1.18, 0.54, 0.62],
        depths: [0.62, 0.94, 0.9, 0.56, 0.61],
        heights: [0.52, 0.85, 0.78, 0.54, 0.62],
        tops: [0, 2, 2, 1, 1],
        topTips: { 1: [0, Math.PI * 0.5] },
        baseTips: { 0: [Math.PI * 0.5, 0] },
      },
      {
        angle: 2.38,
        widths: [0.68, 1.34, 1.14, 0.6],
        depths: [0.62, 0.95, 0.88, 0.6],
        heights: [0.56, 0.88, 0.78, 0.62],
        tops: [2, 1, 2, 0],
        topTips: { 1: [Math.PI * 0.5, 0] },
        baseTips: { 3: [0, Math.PI * 0.5] },
      },
      {
        angle: 3.96,
        widths: [1.2, 1.3, 0.58, 0.64],
        depths: [0.92, 0.95, 0.58, 0.64],
        heights: [0.82, 0.88, 0.56, 0.64],
        tops: [0, 2, 3, 1],
        topTips: { 2: [0, -Math.PI * 0.5] },
        baseTips: { 0: [Math.PI * 0.5, 0] },
      },
      {
        angle: 5.49,
        widths: [0.58, 1.26, 1.18, 0.62, 0.54],
        depths: [0.6, 0.94, 0.9, 0.62, 0.58],
        heights: [0.56, 0.86, 0.78, 0.62, 0.58],
        tops: [1, 2, 0, 2, 1],
        topTips: { 3: [Math.PI * 0.5, 0] },
        baseTips: { 2: [0, -Math.PI * 0.5] },
      },
    ];

    for (var ci = 0; ci < clusters.length; ci++) {
      var cluster = clusters[ci];
      var slotGap = 0.055;
      var clusterArc = slotGap * (cluster.widths.length - 1);
      for (var sw = 0; sw < cluster.widths.length; sw++) clusterArc += cluster.widths[sw];
      var cursor = -clusterArc * 0.5;

      for (var slot = 0; slot < cluster.widths.length; slot++) {
        var w = cluster.widths[slot];
        var d = cluster.depths[slot];
        var h = cluster.heights[slot];
        var radius = 4.04 + (rng() - 0.5) * 0.06;
        var angle = cluster.angle + (cursor + w * 0.5) / radius;
        var x = Math.cos(angle) * radius;
        var z = Math.sin(angle) * radius;
        var baseY = terrainHeight(x, z) - 0.04 - rng() * 0.02;
        var paletteIndex = (ci * 2 + slot * 3 + Math.floor(rng() * 2)) % palettes.length;
        var base = {
          x: x,
          z: z,
          y: baseY,
          w: w,
          d: d,
          h: h,
          yaw: angle - Math.PI * 0.5 + (rng() - 0.5) * 0.2,
          tone: 0.93 + rng() * 0.12,
          palette: paletteIndex,
        };
        if (cluster.baseTips && cluster.baseTips[slot]) {
          base.tiltX = cluster.baseTips[slot][0];
          base.tiltZ = cluster.baseTips[slot][1];
          seatOnPlane(base, baseY);
        }
        cursor += w + slotGap;
        stackCount++;

        var stackHeight = 0;
        var stackVertexStart = vertices.length;
        var previous = base;
        var countInStack = 1 + cluster.tops[slot];
        for (var level = 0; level < countInStack; level++) {
          var current = level === 0 ? base : null;
          if (level > 0) {
            var bw = previous.w * (0.6 + rng() * 0.18);
            var bd = previous.d * (0.58 + rng() * 0.2);
            var bh = previous.h * (0.5 + rng() * 0.28);
            var dropX = (rng() - 0.5) * previous.w * 0.13;
            var dropZ = (rng() - 0.5) * previous.d * 0.1;
            var pc = Math.cos(previous.yaw);
            var ps = Math.sin(previous.yaw);
            current = {
              x: previous.x + dropX * pc - dropZ * ps,
              z: previous.z + dropX * ps + dropZ * pc,
              y: previous.y + previous.h,
              w: bw,
              d: bd,
              h: bh,
              yaw: previous.yaw + (rng() - 0.5) * 0.6,
              tone: 0.93 + rng() * 0.12,
              palette: (previous.palette + 2 + Math.floor(rng() * 5)) % palettes.length,
            };
            if (level === countInStack - 1 && cluster.topTips && cluster.topTips[slot]) {
              current.tiltX = cluster.topTips[slot][0];
              current.tiltZ = cluster.topTips[slot][1];
              seatOnPlane(current, previous.y + previous.h);
            }
          }
          if (current.y + current.h > GIFT_HEIGHT_LIMIT_Y) break;
          if (current.tiltX || current.tiltZ) {
            tiltedBoxes++;
            maxTilt = Math.max(maxTilt, Math.hypot(current.tiltX || 0, current.tiltZ || 0));
          }
          addGiftBox(current, palettes[current.palette]);
          if (level === countInStack - 1) {
            var bowSize = Math.max(0.12, Math.min(current.w, current.d) * 0.28 + 0.01);
            var withBowTop = addBow(current, bowSize, palettes[current.palette]);
            maxTopY = Math.max(maxTopY, withBowTop);
            stackHeight = withBowTop - base.y;
          } else {
            maxTopY = Math.max(maxTopY, current.y + current.h);
            stackHeight = current.y + current.h - base.y;
          }
          boxCount++;
          maxStackDepth = Math.max(maxStackDepth, level + 1);
          minWidth = Math.min(minWidth, current.w);
          maxWidth = Math.max(maxWidth, current.w);
          minHeight = Math.min(minHeight, current.h);
          maxHeight = Math.max(maxHeight, current.h);
          previous = current;
        }
        maxStackHeight = Math.max(maxStackHeight, stackHeight);
        var stackLow = Infinity;
        var stackHigh = -Infinity;
        for (var sv = stackVertexStart; sv < vertices.length; sv += 10) {
          stackLow = Math.min(stackLow, vertices[sv + 1]);
          stackHigh = Math.max(stackHigh, vertices[sv + 1]);
        }
        hitTargets.push({
          x: base.x,
          z: base.z,
          bottom: stackLow,
          top: stackHigh,
          width: base.w,
          depth: base.d,
          cluster: ci,
          slot: slot,
        });
      }
    }

    maxExtent = 0;
    for (var ge = 0; ge < vertices.length; ge += 10) {
      maxExtent = Math.max(maxExtent, Math.hypot(vertices[ge], vertices[ge + 2]));
    }

    return {
      data: new Float32Array(vertices),
      vertexCount: vertices.length / 10,
      triangleCount: vertices.length / 30,
      boxCount: boxCount,
      stackCount: stackCount,
      clusterCount: clusters.length,
      bowCount: bowCount,
      maxStackDepth: maxStackDepth,
      tiltedBoxes: tiltedBoxes,
      maxTilt: maxTilt,
      maxTopY: maxTopY,
      maxStackHeight: maxStackHeight,
      heightLimit: GIFT_HEIGHT_LIMIT,
      topLimitY: GIFT_HEIGHT_LIMIT_Y,
      maxExtent: maxExtent,
      minWidth: minWidth,
      maxWidth: maxWidth,
      minHeight: minHeight,
      maxHeight: maxHeight,
      targets: hitTargets,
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
    "out float vHeight;",
    "void main() {",
    "  vec4 clip = uViewProj * vec4(aPos, 1.0);",
    "  gl_Position = clip;",
    "  gl_PointSize = max(1.0, aSize * uSizeScale / max(clip.w, 0.15));",
    "  vColor = aColor;",
    "  vPhase = aPhase;",
    "  vKind = aKind;",
    "  vHeight = aPos.y;",
    "}",
  ].join("\n");

  var FRAGMENT_SHADER = [
    "#version 300 es",
    "precision highp float;",
    "in vec3 vColor;",
    "in float vPhase;",
    "in float vKind;",
    "in float vHeight;",
    "uniform float uTime;",
    "uniform float uReveal;",
    "out vec4 outColor;",
    "void main() {",
    "  vec2 p = gl_PointCoord - 0.5;",
    "  float d = length(p) * 2.2;",
    "  float disk = max(0.0, 1.0 - d);",
    "  float core = exp(-d * d * 15.0);",
    "  vec3 col;",
    "  if (vKind < 0.5) {",
    "    float shimmer = 0.86 + 0.14 * sin(uTime * 0.8 + vPhase * 2.0);",
    "    float alphaMask = smoothstep(0.97, 0.58, d);",
    "    if (alphaMask < 0.004) discard;",
    "    float leaf = 0.68 + 0.32 * core;",
    "    col = vColor * leaf * shimmer + vColor * 0.08 * core * core;",
    "    outColor = vec4(col * alphaMask, alphaMask);",
    "    return;",
    "  } else if (vKind < 1.5) {",
    "    float rate = 1.08 + fract(vPhase * 0.6180339) * 1.48;",
    "    float pulse = 0.82 + 0.18 * sin(uTime * rate + vPhase);",
    "    float spark = 0.88 + 0.12 * sin(uTime * (3.8 + rate) + vPhase * 1.9);",
    "    float revealT = clamp((vHeight - 0.62) / 8.6, 0.0, 1.0);",
    "    float lit = 1.0 - smoothstep(uReveal - 0.035, uReveal + 0.015, revealT);",
    "    float bulbCore = exp(-d * d * 30.0);",
    "    float halo = pow(disk, 2.25) * 0.94 + pow(disk, 1.15) * 0.28;",
    "    col = vColor * (bulbCore * 2.25 + halo) * pulse * spark * lit;",
    "    col += vec3(1.0, 0.86, 0.6) * bulbCore * bulbCore * 0.78 * lit;",
    "  } else if (vKind < 2.5) {",
    "    float twinkle = 0.56 + 0.44 * sin(uTime * 1.6 + vPhase);",
    "    float frostCore = exp(-d * d * 18.0);",
    "    col = vColor * (frostCore * 1.12 + pow(disk, 2.1) * 0.55) * twinkle;",
    "  } else if (vKind < 3.5) {",
    "    float z = sqrt(max(0.0001, 1.0 - min(d, 1.0) * min(d, 1.0)));",
    "    vec3 normal = vec3(p.x * 2.2, -p.y * 2.2, z);",
    "    vec3 light = normalize(vec3(-0.42, 0.58, 0.70));",
    "    float diffuse = max(dot(normal, light), 0.0);",
    "    float material = fract(vPhase * 0.6180339);",
    "    float gloss = material < 0.34 ? 1.35 : (material < 0.66 ? 0.32 : 1.0);",
    "    float shininess = material < 0.34 ? 52.0 : (material < 0.66 ? 9.0 : 28.0);",
    "    float spec = pow(max(dot(reflect(-light, normal), vec3(0.0, 0.0, 1.0)), 0.0), shininess);",
    "    float inside = smoothstep(0.99, 0.84, d);",
    "    if (inside < 0.004) discard;",
    "    vec3 body = vColor * (0.4 + 0.76 * diffuse);",
    "    body += vec3(1.0, 0.96, 0.86) * spec * 0.85 * gloss;",
    "    body += vColor * pow(1.0 - z, 2.2) * (material < 0.66 && material >= 0.34 ? 0.26 : 0.19);",
    "    body *= 0.94 + 0.06 * sin(uTime * 1.1 + vPhase);",
    "    float halo = 0.16 * pow(disk, 3.0);",
    "    outColor = vec4(body * inside + vColor * halo, clamp(inside + halo, 0.0, 1.0));",
    "    return;",
    "  } else if (vKind < 4.5) {",
    "    float angle = atan(p.y, p.x);",
    "    float shapeD = d + 0.055 * sin(angle * 3.0 + vPhase * 2.7) + 0.03 * sin(angle * 5.0 + vPhase * 1.4);",
    "    if (shapeD > 0.985) discard;",
    "    float z = sqrt(max(0.0001, 1.0 - min(d, 1.0) * min(d, 1.0)));",
    "    vec3 normal = vec3(p.x * 2.2, -p.y * 2.2, z);",
    "    vec3 light = normalize(vec3(-0.40, 0.62, 0.68));",
    "    float diffuse = max(dot(normal, light), 0.0);",
    "    vec3 shade = mix(vec3(0.39, 0.5, 0.62), vColor, 0.45 + 0.55 * diffuse);",
    "    shade += vec3(1.0, 0.99, 0.96) * pow(diffuse, 3.0) * 0.09;",
    "    shade += vec3(0.03, 0.05, 0.07) * pow(1.0 - z, 2.0);",
    "    float mask = smoothstep(0.985, 0.84, shapeD);",
    "    outColor = vec4(shade * mask, mask);",
    "    return;",
    "  } else if (vKind < 5.5) {",
    "    vec2 q = p * 2.0;",
    "    float yUp = -q.y;",
    "    float bx = abs(q.x);",
    "    float bw = 0.25 + 0.37 * smoothstep(0.55, -0.48, yUp);",
    "    float body = (1.0 - smoothstep(bw - 0.075, bw + 0.015, bx)) * step(yUp, 0.6) * step(-0.6, yUp);",
    "    float knob = 1.0 - smoothstep(0.105, 0.18, length(vec2(q.x, yUp - 0.68)));",
    "    float rim = (1.0 - smoothstep(0.06, 0.12, abs(yUp + 0.6))) * (1.0 - smoothstep(0.58, 0.68, bx));",
    "    float clapper = 1.0 - smoothstep(0.085, 0.16, length(vec2(q.x, yUp + 0.77)));",
    "    float bellMask = clamp(body + knob + rim + clapper, 0.0, 1.0);",
    "    if (bellMask < 0.004) discard;",
    "    float shine = exp(-dot(q - vec2(-0.2, 0.24), q - vec2(-0.2, 0.24)) * 13.0);",
    "    vec3 bellShade = vColor * (0.49 + 0.43 * (1.0 - min(bx, 1.0))) + vec3(1.0, 0.93, 0.76) * shine * 0.46;",
    "    outColor = vec4(bellShade * bellMask, bellMask);",
    "    return;",
    "  } else if (vKind < 6.5) {",
    "    vec2 q = p * 2.0;",
    "    float radius = length(q);",
    "    float spoke = pow(abs(cos(atan(q.y, q.x) * 3.0)), 15.0);",
    "    float edge = 0.22 + 0.66 * spoke;",
    "    float flake = 1.0 - smoothstep(edge - 0.07, edge + 0.02, radius);",
    "    if (flake < 0.004) discard;",
    "    float shimmer = 0.78 + 0.22 * sin(uTime * 1.7 + vPhase);",
    "    vec3 iceShade = vColor * (0.72 + 0.34 * exp(-radius * radius * 2.8)) * shimmer;",
    "    iceShade += vec3(0.78, 0.92, 1.0) * pow(max(0.0, 1.0 - radius), 2.0) * 0.2;",
    "    outColor = vec4(iceShade * flake, flake);",
    "    return;",
    "  } else {",
    "    vec2 q = p * 2.0;",
    "    float qx = abs(q.x);",
    "    float loopD = length(vec2((qx - 0.34) / 0.43, q.y / 0.31));",
    "    float loopOuter = 1.0 - smoothstep(0.84, 0.98, loopD);",
    "    float holeD = length(vec2((qx - 0.34) / 0.18, q.y / 0.105));",
    "    float loopHole = 1.0 - smoothstep(0.25, 0.5, holeD);",
    "    float ribbonLoops = loopOuter * (1.0 - loopHole);",
    "    float knot = 1.0 - smoothstep(0.14, 0.23, length(q));",
    "    float tailX = 0.15 + 0.25 * (-q.y);",
    "    float tails = (1.0 - smoothstep(0.075, 0.155, abs(qx - tailX))) * smoothstep(-0.95, -0.62, q.y) * (1.0 - smoothstep(-0.3, 0.0, q.y));",
    "    float bowMask = clamp(ribbonLoops + knot + tails, 0.0, 1.0);",
    "    if (bowMask < 0.004) discard;",
    "    float bowFold = 0.53 + 0.38 * (1.0 - clamp(abs(q.y), 0.0, 1.0));",
    "    vec3 bowShade = vColor * bowFold;",
    "    bowShade += vec3(1.0, 0.93, 0.78) * exp(-dot(q - vec2(-0.18, 0.18), q - vec2(-0.18, 0.18)) * 16.0) * 0.28;",
    "    outColor = vec4(bowShade * bowMask, bowMask);",
    "    return;",
    "  }",
    "  outColor = vec4(col, 1.0);",
    "}",
  ].join("\n");

  var FOLIAGE_VERTEX_SHADER = [
    "#version 300 es",
    "precision highp float;",
    "layout(location=0) in vec3 aPos;",
    "layout(location=1) in vec3 aNormal;",
    "layout(location=2) in vec3 aColor;",
    "layout(location=3) in float aWarm;",
    "uniform mat4 uViewProj;",
    "out vec3 vColor;",
    "out vec3 vNormal;",
    "out float vWarm;",
    "out vec3 vWorld;",
    "void main() {",
    "  vColor = aColor;",
    "  vNormal = aNormal;",
    "  vWarm = aWarm;",
    "  vWorld = aPos;",
    "  gl_Position = uViewProj * vec4(aPos, 1.0);",
    "}",
  ].join("\n");

  var FOLIAGE_FRAGMENT_SHADER = [
    "#version 300 es",
    "precision highp float;",
    "in vec3 vColor;",
    "in vec3 vNormal;",
    "in float vWarm;",
    "in vec3 vWorld;",
    "uniform vec3 uKeyDir;",
    "uniform float uTime;",
    "out vec4 outColor;",
    "void main() {",
    "  vec3 N = normalize(vNormal);",
    "  vec3 L = normalize(uKeyDir);",
    "  float ndl = max(dot(N, L), 0.0);",
    "  float sky = 0.30 + 0.26 * max(N.y, 0.0);",
    "  vec3 col = vColor * (sky + 0.82 * ndl * (0.83 + 0.17 * max(N.y, 0.0)));",
    "  // A cool edge rim keeps the scalloped tiers readable when orbiting.",
    "  col += vColor * vec3(0.08, 0.14, 0.10) * pow(max(1.0 - abs(N.y), 0.0), 1.6);",
    "  // Fine, irregular pigment grain keeps broad triangles from looking like",
    "  // flat plastic. It is deliberately low contrast.",
    "  float grain = 0.94 + 0.06 * sin(vWorld.y * 11.0 + vWorld.x * 7.0) * sin(vWorld.z * 9.0 - vWorld.y * 5.0 + 1.7);",
    "  col *= grain;",
    "  // Warm spill from the spiral light ribbon crossing these boughs.",
    "  float pulse = 0.84 + 0.16 * sin(uTime * 1.6 + vWorld.y * 4.2 + vWorld.x * 1.8);",
    "  col += vec3(1.0, 0.46, 0.1) * vWarm * 0.78 * pulse;",
    "  outColor = vec4(col, 1.0);",
    "}",
  ].join("\n");

  var TERRAIN_VERTEX_SHADER = [
    "#version 300 es",
    "precision highp float;",
    "layout(location=0) in vec3 aPos;",
    "layout(location=1) in vec3 aNormal;",
    "uniform mat4 uViewProj;",
    "out vec3 vWorldPos;",
    "out vec3 vNormal;",
    "void main() {",
    "  vWorldPos = aPos;",
    "  vNormal = aNormal;",
    "  gl_Position = uViewProj * vec4(aPos, 1.0);",
    "}",
  ].join("\n");

  var TERRAIN_FRAGMENT_SHADER = [
    "#version 300 es",
    "precision highp float;",
    "in vec3 vWorldPos;",
    "in vec3 vNormal;",
    "uniform vec3 uEye;",
    "uniform vec3 uKeyDir;",
    "uniform float uTime;",
    "out vec4 outColor;",
    "void main() {",
    "  float r = length(vWorldPos.xz);",
    "  vec3 N = normalize(vNormal);",
    "  vec3 L = normalize(uKeyDir);",
    "  float ndl = max(dot(N, L), 0.0);",
    "  float snowTone = 0.5",
    "    + 0.26 * sin(vWorldPos.x * 0.55 + sin(vWorldPos.z * 0.41) * 1.25)",
    "    + 0.17 * sin(vWorldPos.z * 0.77 - vWorldPos.x * 0.22 + 1.1)",
    "    + 0.1 * sin((vWorldPos.x + vWorldPos.z) * 0.29 + 0.4);",
    "  vec3 albedo = mix(vec3(0.45, 0.52, 0.58), vec3(0.86, 0.90, 0.92), clamp(snowTone, 0.0, 1.0));",
    "  float wrap = 0.32 + 0.68 * ndl;",
    "  vec3 lit = albedo * (vec3(0.28, 0.30, 0.33) + wrap * vec3(0.62, 0.65, 0.68));",
    "  lit += vec3(0.025, 0.035, 0.045) * (1.0 - ndl);",
    "  // Clean, cool rims on the sculpted snow crests.",
    "  lit += vec3(0.56, 0.60, 0.63) * pow(max(1.0 - N.y, 0.0), 0.65) * 0.30;",
    "  // Warm spill from the lights on the tree.",
    "  float warm = exp(-r * r / 24.0);",
    "  lit += vec3(1.0, 0.56, 0.24) * warm * (0.225 + 0.035 * sin(uTime * 1.35 + r * 0.85));",
    "  // A soft, cold shadow in the wind-sheltered hollow under the canopy.",
    "  float canopy = 1.0 - smoothstep(1.4, 4.4, r);",
    "  lit *= 1.0 - canopy * 0.25;",
    "  float dist = distance(vWorldPos, uEye);",
    "  float fog = smoothstep(32.0, 105.0, dist);",
    "  vec3 fogCol = vec3(0.06, 0.155, 0.225);",
    "  vec3 col = mix(lit, fogCol, fog);",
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

  function createProgram(gl, vertexSource, fragmentSource) {
    var vs = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
    var fs = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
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
  // 2D gilding layer: the star at the top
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

  // ---------------------------------------------------------------------------
  // TreeRenderer
  // ---------------------------------------------------------------------------

  function TreeRenderer(canvas, overlayCanvas, layerMode) {
    this.canvas = canvas;
    this.overlay = overlayCanvas;
    this.overlayCtx = overlayCanvas ? overlayCanvas.getContext("2d") : null;
    this.layerMode = layerMode || "full";
    this.gl = null;
    this.ok = false;
    this.renderer = "";
    this.reason = "";
    this.w = 0;
    this.h = 0;
    this.dpr = 1;
    this.angle = 0;
    this.tilt = 0.11;
    this.reveal = 1.1;
    this.distance = 20.8;
    this.fovY = (40 * Math.PI) / 180;
    this.tanHalf = Math.tan(this.fovY / 2);
    this.targetY = 4.9;
    this.eye = [0, 6.2, 20.8];
    this.projection = null;
    this.view = null;
    this.viewProj = null;
    this.geometry = buildGeometry();
    this.terrain = buildTerrain();
    this.foliage = buildFoliage();
    this.gifts = buildGifts();
    this.keyLightDir = [-0.5, 0.68, 0.53];
    this.contextLost = false;
    this.program = null;
    this.foliageProgram = null;
    this.terrainProgram = null;
    this.trunkVao = null;
    this.ornamentVao = null;
    this.trinketVao = null;
    this.glowVao = null;
    this.snowVao = null;
    this.terrainVao = null;
    this.foliageVao = null;
    this.giftVao = null;
    this.uniforms = {};
    this.foliageUniforms = {};
    this.terrainUniforms = {};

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

  TreeRenderer.prototype._createPointVao = function (gl, data) {
    var vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    var vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);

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
    return { vao: vao, vbo: vbo };
  };

  TreeRenderer.prototype._createFoliageVao = function (gl, data) {
    var vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    var vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    var stride = 10 * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 3 * 4);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 6 * 4);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 9 * 4);
    gl.bindVertexArray(null);
    return { vao: vao, vbo: vbo };
  };

  TreeRenderer.prototype._initGL = function () {
    try {
      var gl = this.gl;
      if (!gl) {
        gl = this.canvas.getContext("webgl2", {
          alpha: true,
          antialias: false,
          depth: true,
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
      this.program = createProgram(gl, VERTEX_SHADER, FRAGMENT_SHADER);
      this.foliageProgram = createProgram(gl, FOLIAGE_VERTEX_SHADER, FOLIAGE_FRAGMENT_SHADER);
      this.terrainProgram = createProgram(gl, TERRAIN_VERTEX_SHADER, TERRAIN_FRAGMENT_SHADER);
      var trunkBuffers = this._createPointVao(gl, this.geometry.trunkData);
      var ornamentBuffers = this._createPointVao(gl, this.geometry.ornamentData);
      var trinketBuffers = this._createPointVao(gl, this.geometry.trinketData);
      var glowBuffers = this._createPointVao(gl, this.geometry.glowData);
      this.trunkVao = trunkBuffers.vao;
      this.trunkVbo = trunkBuffers.vbo;
      this.ornamentVao = ornamentBuffers.vao;
      this.ornamentVbo = ornamentBuffers.vbo;
      this.trinketVao = trinketBuffers.vao;
      this.trinketVbo = trinketBuffers.vbo;
      this.glowVao = glowBuffers.vao;
      this.glowVbo = glowBuffers.vbo;

      var tvao = gl.createVertexArray();
      gl.bindVertexArray(tvao);
      var tvbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, tvbo);
      gl.bufferData(gl.ARRAY_BUFFER, this.terrain.positions, gl.STATIC_DRAW);
      var terrainStride = 6 * 4;
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, terrainStride, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, terrainStride, 3 * 4);
      var tibo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.terrain.indices, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      this.terrainVao = tvao;
      this.terrainVbo = tvbo;
      this.terrainIbo = tibo;

      var foliageBuffers = this._createFoliageVao(gl, this.foliage.data);
      var snowBuffers = this._createFoliageVao(gl, this.foliage.snowData);
      var giftBuffers = this._createFoliageVao(gl, this.gifts.data);
      this.foliageVao = foliageBuffers.vao;
      this.foliageVbo = foliageBuffers.vbo;
      this.snowVao = snowBuffers.vao;
      this.snowVbo = snowBuffers.vbo;
      this.giftVao = giftBuffers.vao;
      this.giftVbo = giftBuffers.vbo;

      // Point-cloud uniforms
      this.uniforms.viewProj = gl.getUniformLocation(this.program, "uViewProj");
      this.uniforms.sizeScale = gl.getUniformLocation(this.program, "uSizeScale");
      this.uniforms.time = gl.getUniformLocation(this.program, "uTime");
      this.uniforms.reveal = gl.getUniformLocation(this.program, "uReveal");

      // Foliage mesh uniforms
      this.foliageUniforms.viewProj = gl.getUniformLocation(this.foliageProgram, "uViewProj");
      this.foliageUniforms.keyLightDir = gl.getUniformLocation(this.foliageProgram, "uKeyDir");
      this.foliageUniforms.time = gl.getUniformLocation(this.foliageProgram, "uTime");

      // Terrain uniforms
      this.terrainUniforms.viewProj = gl.getUniformLocation(this.terrainProgram, "uViewProj");
      this.terrainUniforms.eye = gl.getUniformLocation(this.terrainProgram, "uEye");
      this.terrainUniforms.keyLightDir = gl.getUniformLocation(this.terrainProgram, "uKeyDir");
      this.terrainUniforms.time = gl.getUniformLocation(this.terrainProgram, "uTime");

      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.depthFunc(gl.LEQUAL);
      gl.clearColor(0, 0, 0, 0);
      gl.clearDepth(1.0);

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
    if (this.overlay) {
      this.overlay.width = pixelW;
      this.overlay.height = pixelH;
    }

    var aspect = w / h;
    var dist = Math.max(20.8, 3.5 / (0.78 * this.tanHalf * aspect) + 2.4);
    if (h < 560 && aspect > 1) dist *= 1.12;
    if (w < 360 && aspect < 0.75) dist *= 1.1;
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
    this.projection = perspective(this.fovY, aspect, 0.1, 900);
    this.view = lookAt(this.eye, [0, this.targetY, 0], [0, 1, 0]);
    this.viewProj = multiply(this.projection, this.view);

    // The snow's key light stays fixed relative to the screen (upper-left), so
    // the snowfield remains evenly lit as the camera circles the tree.
    var fx = -this.eye[0];
    var fy = this.targetY - this.eye[1];
    var fz = -this.eye[2];
    var fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl;
    fy /= fl;
    fz /= fl;
    var rx = -fz;
    var rz = fx;
    var rl = Math.hypot(rx, rz) || 1;
    rx /= rl;
    rz /= rl;
    var ux = -rz * fy;
    var uy = rz * fx - rx * fz;
    var uz = rx * fy;
    var mx = rx * -0.5 + ux * 0.64 + -fx * 0.58;
    var my = uy * 0.64 + -fy * 0.58;
    var mz = rz * -0.5 + uz * 0.64 + -fz * 0.58;
    var ml = Math.hypot(mx, my, mz) || 1;
    this.keyLightDir = [mx / ml, my / ml, mz / ml];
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

  TreeRenderer.prototype.getStarScreen = function () {
    return this.project(0, STAR_Y, 0);
  };

  TreeRenderer.prototype.hitStar = function (px, py) {
    if (!this.viewProj) return false;
    var p = this.getStarScreen();
    var r = clamp(Math.min(this.w, this.h) * 0.059, 29, 55);
    return Math.hypot(px - p.x, py - p.y) <= r * 1.32;
  };

  TreeRenderer.prototype.pickGift = function (px, py) {
    if (!this.viewProj || !this.gifts.targets) return -1;
    var best = -1;
    var bestScore = Infinity;
    for (var i = 0; i < this.gifts.targets.length; i++) {
      var t = this.gifts.targets[i];
      // Gifts on the far side are hidden by the trunk and canopy. Do not let
      // a tap on a branch open one of them by accident.
      var facing = t.x * Math.sin(this.angle) + t.z * Math.cos(this.angle);
      if (facing <= 0) continue;
      var c = this.project(t.x, (t.bottom + t.top) * 0.5, t.z);
      if (c.depth <= 0.1) continue;
      var rx = Math.max(t.width, t.depth, (t.top - t.bottom) * 0.55) * 0.6 * c.pixelsPerUnit;
      var ry = Math.max((t.top - t.bottom) * 0.54, Math.min(t.width, t.depth) * 0.35) * c.pixelsPerUnit;
      var dx = (px - c.x) / rx;
      var dy = (py - c.y) / ry;
      var score = dx * dx + dy * dy;
      if (score <= 1 && score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    return best;
  };

  TreeRenderer.prototype._drawTerrain = function (gl, time, depthOnly) {
    gl.useProgram(this.terrainProgram);
    gl.bindVertexArray(this.terrainVao);
    gl.uniformMatrix4fv(this.terrainUniforms.viewProj, false, this.viewProj);
    gl.uniform3fv(this.terrainUniforms.eye, this.eye);
    gl.uniform3fv(this.terrainUniforms.keyLightDir, this.keyLightDir);
    gl.uniform1f(this.terrainUniforms.time, time);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(true);
    if (depthOnly) gl.colorMask(false, false, false, false);
    gl.drawElements(gl.TRIANGLES, this.terrain.triangleCount * 3, gl.UNSIGNED_SHORT, 0);
    if (depthOnly) gl.colorMask(true, true, true, true);
  };

  TreeRenderer.prototype._drawTree = function (gl, time) {
    // Solid tiered evergreen foliage. Opaque geometry gives the tree a real
    // pine silhouette and catches the warm light ribbon on its boughs.
    gl.useProgram(this.foliageProgram);
    gl.bindVertexArray(this.foliageVao);
    gl.uniformMatrix4fv(this.foliageUniforms.viewProj, false, this.viewProj);
    gl.uniform3fv(this.foliageUniforms.keyLightDir, this.keyLightDir);
    gl.uniform1f(this.foliageUniforms.time, time);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(true);
    gl.drawArrays(gl.TRIANGLES, 0, this.foliage.vertexCount);

    // Snow caps are opaque mesh shells draped over the same bough folds.
    // They share the foliage lighting and write depth, so there is no
    // particle snow left to float in front of the canopy.
    gl.bindVertexArray(this.snowVao);
    gl.drawArrays(gl.TRIANGLES, 0, this.foliage.snowVertexCount);

    // Wrapped gifts ring the snow around the foot of the tree. They use the
    // same lighting and depth buffer as the foliage, so the lowest boughs can
    // rest naturally behind them.
    gl.bindVertexArray(this.giftVao);
    gl.drawArrays(gl.TRIANGLES, 0, this.gifts.vertexCount);

    // Point passes use the shared tree shader.
    gl.useProgram(this.program);
    gl.uniformMatrix4fv(this.uniforms.viewProj, false, this.viewProj);
    gl.uniform1f(this.uniforms.sizeScale, this.dpr * (this.h * 0.5) / this.tanHalf);
    gl.uniform1f(this.uniforms.time, time);
    gl.uniform1f(this.uniforms.reveal, this.reveal);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // The brown trunk is the only kind-0 sprite left. The canopy itself has
    // no green needle particle pass.
    gl.depthMask(false);
    gl.bindVertexArray(this.trunkVao);
    gl.drawArrays(gl.POINTS, 0, this.geometry.trunkCount);

    // Glossy baubles.
    gl.depthMask(false);
    gl.bindVertexArray(this.ornamentVao);
    gl.drawArrays(gl.POINTS, 0, this.geometry.ornamentCount);

    // Tiny bells, snowflake jewels and ribbon bows share the ornament pass's
    // soft depth-tested blending.
    gl.bindVertexArray(this.trinketVao);
    gl.drawArrays(gl.POINTS, 0, this.geometry.trinketCount);

    // Bulbs, frost sparkles and ground glints are additive light. Depth is
    // still tested against foliage, snow and ground, but never written.
    gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
    gl.bindVertexArray(this.glowVao);
    gl.drawArrays(gl.POINTS, 0, this.geometry.glowCount);
    gl.bindVertexArray(null);
    gl.depthMask(true);
    gl.disable(gl.DEPTH_TEST);
  };

  TreeRenderer.prototype.render = function (time) {
    if (!this.ok || this.contextLost) return;
    var gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.colorMask(true, true, true, true);
    gl.depthMask(true);
    gl.clearColor(0, 0, 0, 0);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);

    // Ground layer: the opaque snowfield below the fireworks.
    if (this.layerMode !== "canopy") this._drawTerrain(gl, time, false);

    // Canopy layer: depth-test against the snowfield without repainting it,
    // then draw the opaque tree above the firework canvas.
    if (this.layerMode === "canopy") this._drawTerrain(gl, time, true);
    if (this.layerMode !== "ground") this._drawTree(gl, time);

    if (this.overlayCtx && this.layerMode !== "canopy") this._renderOverlay(time);
  };

  TreeRenderer.prototype._renderOverlay = function (time) {
    var ctx = this.overlayCtx;
    if (!ctx) return;
    var w = this.w;
    var h = this.h;
    var dpr = this.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.overlay.width, this.overlay.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!this.viewProj) return;

    var top = this.project(0, STAR_Y, 0);
    var reduce = C.prefersReducedMotion();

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
      layerMode: this.layerMode,
      reveal: this.reveal,
      renderer: this.renderer,
      reason: this.reason,
      pointCount:
        this.geometry.trunkCount +
        this.geometry.ornamentCount +
        this.geometry.trinketCount +
        this.geometry.glowCount,
      foliagePointCount:
        this.geometry.ornamentCount + this.geometry.glowCount,
      trunkPointCount: this.geometry.trunkCount,
      needlePointCount: 0,
      snowPointCount: 0,
      lightStats: this.geometry.lightStats,
      counts: this.geometry.counts,
      terrain: {
        vertices: this.terrain.vertexCount,
        triangles: this.terrain.triangleCount,
        maxRadius: this.terrain.maxRadius,
      },
      foliage: {
        vertices: this.foliage.vertexCount,
        triangles: this.foliage.triangleCount,
        tiers: this.foliage.tiers,
        scale: this.foliage.scale,
        bottomScale: this.foliage.bottomScale,
        topScale: this.foliage.topScale,
        bottomLobes: this.foliage.bottomLobes,
        maxRadius: this.foliage.maxRadius,
        snowCaps: {
          vertices: this.foliage.snowVertexCount,
          triangles: this.foliage.snowTriangleCount,
          clusters: this.foliage.snowClusters,
        },
        needleBlades: this.foliage.needleBlades,
      },
      gifts: {
        vertices: this.gifts.vertexCount,
        triangles: this.gifts.triangleCount,
        boxes: this.gifts.boxCount,
        stacks: this.gifts.stackCount,
        clusters: this.gifts.clusterCount,
        bows: this.gifts.bowCount,
        maxStackDepth: this.gifts.maxStackDepth,
        tiltedBoxes: this.gifts.tiltedBoxes,
        maxTilt: this.gifts.maxTilt,
        maxTopY: this.gifts.maxTopY,
        maxStackHeight: this.gifts.maxStackHeight,
        heightLimit: this.gifts.heightLimit,
        topLimitY: this.gifts.topLimitY,
        maxExtent: this.gifts.maxExtent,
        minWidth: this.gifts.minWidth,
        maxWidth: this.gifts.maxWidth,
        minHeight: this.gifts.minHeight,
        maxHeight: this.gifts.maxHeight,
      },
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
