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
    var needleValues = [];
    var ornamentValues = [];
    var glowValues = [];
    var snowValues = [];
    var counts = { needles: 0, lights: 0, frost: 0, ornaments: 0, snowcaps: 0 };

    function add(x, y, z, color, size, phase, kind) {
      var target;
      if (kind === 0) target = needleValues;
      else if (kind === 3) target = ornamentValues;
      else if (kind === 4) target = snowValues;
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
      if (kind === 0) counts.needles++;
      else if (kind === 1) counts.lights++;
      else if (kind === 2) counts.frost++;
      else if (kind === 3) counts.ornaments++;
      else counts.snowcaps++;
    }

    var NEEDLE_LOW = [4, 42, 15];
    var NEEDLE_MID = [10, 88, 28];
    var NEEDLE_TIP = [34, 148, 51];
    var NEEDLE_BRIGHT = [84, 207, 87];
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

    // 36 bough tiers. Each tier has radial branches, side twigs, needle fans,
    // and thick pillows of snow resting on the upper side of many boughs.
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
        // The opaque tiered foliage mesh carries the main silhouette; these
        // brighter particles are only a fine needle fringe around its edge.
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
          if (u > 0.66) {
            add(
              Math.cos(angle) * rr,
              yy,
              Math.sin(angle) * rr,
              col,
              0.052 + u * 0.033 + rng() * 0.024,
              rng() * TAU,
              0
            );
          }
        }

        // A feathery fan at the outer end of every bough. These brighter
        // clusters give the silhouette its scalloped pine-branch edge.
        var fanCount = 4 + Math.floor(rng() * 2);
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
        if (rng() < 0.32) {
          var dir = rng() < 0.5 ? -1 : 1;
          var forkU = 0.45 + 0.27 * rng();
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

        // Just enough snow along the outer boughs to read as clumps resting on
        // green branches. Green stays the dominant colour; white is the accent.
        // These depth-tested sprites really sit over the needles and lights.
        var snowChance = 0.13 + 0.3 * lt;
        if (rng() < snowChance) {
          var puffCount = 4 + Math.floor(rng() * 3);
          var puffStart = 0.58 + rng() * 0.08;
          for (var pi = 0; pi < puffCount; pi++) {
            var pu = puffStart + (1.035 - puffStart) * (pi / (puffCount - 1));
            var pr = startRadius + (endRadius - startRadius) * pu;
            var pa = theta + fan * pu + (rng() - 0.5) * 0.075;
            var py = tierY - droop * Math.pow(pu, 1.48) + 0.062 + (rng() - 0.5) * 0.032;
            var prr = pr + (rng() - 0.5) * 0.09;
            var pcol = mixColor([200, 224, 238], [247, 251, 253], 0.3 + rng() * 0.7);
            add(
              Math.cos(pa) * prr,
              py,
              Math.sin(pa) * prr,
              pcol,
              0.097 + rng() * 0.06,
              rng() * TAU,
              4
            );
          }

          // One fuller clump near the tip reads as freshly gathered snow.
          if (rng() < 0.32) {
            var clumpR = endRadius - 0.06 + (rng() - 0.5) * 0.16;
            var clumpA = theta + fan + (rng() - 0.5) * 0.1;
            add(
              Math.cos(clumpA) * clumpR,
              tierY - droop + 0.095 + rng() * 0.035,
              Math.sin(clumpA) * clumpR,
              mixColor([214, 233, 244], [251, 253, 254], 0.5 + rng() * 0.4),
              0.14 + rng() * 0.06,
              rng() * TAU,
              4
            );
          }
        }
      }

      // A little loose snow dusting in the gaps between tiers.
      for (var sf = 0; sf < 2; sf++) {
        if (rng() < 0.16) {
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
              0.038 + rng() * 0.028,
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
      if (rng() < 0.25) {
        add(
          Math.cos(tipA) * (tipR + 0.02),
          tipY + 0.045,
          Math.sin(tipA) * (tipR + 0.02),
          mixColor([207, 228, 241], [245, 250, 253], rng()),
          0.065 + rng() * 0.045,
          rng() * TAU,
          4
        );
      }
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
        if (pick < 0.74) lcolor = [255, 190, 86];
        else if (pick < 0.9) lcolor = [255, 229, 165];
        else lcolor = [255, 118, 104];

        var big = li % 4 === 0;
        // Large soft sprites around a tiny bright core: the overlapping halos
        // join into one continuous ribbon of warm light along each helix.
        var lsize = big ? 0.3 + rng() * 0.075 : 0.19 + rng() * 0.055;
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

      // A few baubles wear a little snow cap, like tiny snowmen hats.
      if (rng() < 0.3) {
        add(
          Math.cos(oa) * (or - 0.012),
          oy + osize * 0.58,
          Math.sin(oa) * (or - 0.012),
          mixColor([196, 220, 237], [244, 250, 253], 0.3 + rng() * 0.6),
          osize * (0.4 + rng() * 0.16),
          rng() * TAU,
          4
        );
      }
    }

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
      needleData: new Float32Array(needleValues),
      needleCount: needleValues.length / 9,
      ornamentData: new Float32Array(ornamentValues),
      ornamentCount: ornamentValues.length / 9,
      glowData: new Float32Array(glowValues),
      glowCount: glowValues.length / 9,
      snowData: new Float32Array(snowValues),
      snowCount: snowValues.length / 9,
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
  var FOLIAGE_SCALE = 0.82;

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

  // Instead of drawing the tree out of thousands of green dots, build an
  // opaque stylised pine: 24 overlapping, scalloped bough tiers with jagged
  // tips and notched inner edges. Snow, needles, baubles and light halos all
  // sit outside this solid silhouette, so it reads as a tree first and a
  // particle effect second.
  function buildFoliage() {
    var rng = mulberry32(0x5eedf011);
    var vertices = [];
    var TIER_COUNT = 30;
    var yStart = 0.68;
    var yEnd = 9.48;
    var spacing = (yEnd - yStart) / (TIER_COUNT - 1);
    var deep = [7, 42, 19];
    var mid = [20, 94, 36];
    var light = [53, 145, 55];
    var tip = [92, 186, 72];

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

    for (var i = 0; i < TIER_COUNT; i++) {
      var tt = i / (TIER_COUNT - 1);
      var bottomY = yStart + tt * (yEnd - yStart);
      var topY = Math.min(9.93, bottomY + spacing * 1.72 + 0.04);
      var lobes = Math.max(9, Math.round(10 + 9 * (1 - tt)));
      var offset = i * 2.03 + 0.3 * Math.sin(i * 1.7);
      var tierTint = 0.9 + 0.19 * rng();
      var bottom = [];
      var top = [];

      for (var k = 0; k < 2 * lobes; k++) {
        var angle = offset + (k * Math.PI) / lobes;
        var isTip = k % 2 === 0;
        var rise = isTip ? (rng() - 0.5) * 0.045 : spacing * (0.58 + 0.16 * rng());
        var by = bottomY + rise;
        var br = isTip
          ? radiusAt(bottomY) * FOLIAGE_SCALE * (0.985 + 0.06 * rng())
          : radiusAt(by) * FOLIAGE_SCALE * (0.76 + 0.035 * rng());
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

        var topR = radiusAt(topY) * FOLIAGE_SCALE * (0.6 + 0.06 * rng());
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
    }

    // Small cap closes the tip under the snow and star.
    var capBaseY = 9.56;
    var capR = Math.max(0.065, radiusAt(capBaseY) * FOLIAGE_SCALE * 0.42);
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

    return {
      data: new Float32Array(vertices),
      vertexCount: vertices.length / 10,
      triangleCount: vertices.length / 30,
      tiers: TIER_COUNT,
      scale: FOLIAGE_SCALE,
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
    "    float pulse = 0.8 + 0.2 * sin(uTime * 1.65 + vPhase);",
    "    float spark = 0.86 + 0.14 * sin(uTime * 4.7 + vPhase * 1.9);",
    "    float bulbCore = exp(-d * d * 30.0);",
    "    float halo = pow(disk, 2.25) * 0.94 + pow(disk, 1.15) * 0.28;",
    "    col = vColor * (bulbCore * 2.25 + halo) * pulse * spark;",
    "    col += vec3(1.0, 0.86, 0.6) * bulbCore * bulbCore * 0.78;",
    "  } else if (vKind < 2.5) {",
    "    float twinkle = 0.56 + 0.44 * sin(uTime * 1.6 + vPhase);",
    "    float frostCore = exp(-d * d * 18.0);",
    "    col = vColor * (frostCore * 1.12 + pow(disk, 2.1) * 0.55) * twinkle;",
    "  } else if (vKind < 3.5) {",
    "    float z = sqrt(max(0.0001, 1.0 - min(d, 1.0) * min(d, 1.0)));",
    "    vec3 normal = vec3(p.x * 2.2, -p.y * 2.2, z);",
    "    vec3 light = normalize(vec3(-0.42, 0.58, 0.70));",
    "    float diffuse = max(dot(normal, light), 0.0);",
    "    float spec = pow(max(dot(reflect(-light, normal), vec3(0.0, 0.0, 1.0)), 0.0), 26.0);",
    "    float inside = smoothstep(0.99, 0.84, d);",
    "    if (inside < 0.004) discard;",
    "    vec3 body = vColor * (0.4 + 0.76 * diffuse);",
    "    body += vec3(1.0, 0.96, 0.86) * spec * 0.85;",
    "    body += vColor * pow(1.0 - z, 2.2) * 0.19;",
    "    body *= 0.94 + 0.06 * sin(uTime * 1.1 + vPhase);",
    "    float halo = 0.16 * pow(disk, 3.0);",
    "    outColor = vec4(body * inside + vColor * halo, clamp(inside + halo, 0.0, 1.0));",
    "    return;",
    "  } else {",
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
    this.terrain = buildTerrain();
    this.foliage = buildFoliage();
    this.keyLightDir = [-0.5, 0.68, 0.53];
    this.contextLost = false;
    this.program = null;
    this.foliageProgram = null;
    this.terrainProgram = null;
    this.needleVao = null;
    this.ornamentVao = null;
    this.glowVao = null;
    this.snowVao = null;
    this.terrainVao = null;
    this.foliageVao = null;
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
      var needleBuffers = this._createPointVao(gl, this.geometry.needleData);
      var ornamentBuffers = this._createPointVao(gl, this.geometry.ornamentData);
      var glowBuffers = this._createPointVao(gl, this.geometry.glowData);
      var snowBuffers = this._createPointVao(gl, this.geometry.snowData);
      this.needleVao = needleBuffers.vao;
      this.needleVbo = needleBuffers.vbo;
      this.ornamentVao = ornamentBuffers.vao;
      this.ornamentVbo = ornamentBuffers.vbo;
      this.glowVao = glowBuffers.vao;
      this.glowVbo = glowBuffers.vbo;
      this.snowVao = snowBuffers.vao;
      this.snowVbo = snowBuffers.vbo;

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

      var fvao = gl.createVertexArray();
      gl.bindVertexArray(fvao);
      var fvbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, fvbo);
      gl.bufferData(gl.ARRAY_BUFFER, this.foliage.data, gl.STATIC_DRAW);
      var foliageStride = 10 * 4;
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, foliageStride, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, foliageStride, 3 * 4);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 3, gl.FLOAT, false, foliageStride, 6 * 4);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 1, gl.FLOAT, false, foliageStride, 9 * 4);
      gl.bindVertexArray(null);
      this.foliageVao = fvao;
      this.foliageVbo = fvbo;

      // Point-cloud uniforms
      this.uniforms.viewProj = gl.getUniformLocation(this.program, "uViewProj");
      this.uniforms.sizeScale = gl.getUniformLocation(this.program, "uSizeScale");
      this.uniforms.time = gl.getUniformLocation(this.program, "uTime");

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

  TreeRenderer.prototype.render = function (time) {
    if (!this.ok || this.contextLost) return;
    var gl = this.gl;
    var pixelW = this.canvas.width;
    var pixelH = this.canvas.height;
    gl.viewport(0, 0, pixelW, pixelH);
    gl.depthMask(true);
    gl.clearColor(0, 0, 0, 0);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);

    // 1. Solid 3D snowfield (premultiplied alpha, fades into the sky at the
    //    horizon, leaves depth for snow caps and low boughs).
    gl.useProgram(this.terrainProgram);
    gl.bindVertexArray(this.terrainVao);
    gl.uniformMatrix4fv(this.terrainUniforms.viewProj, false, this.viewProj);
    gl.uniform3fv(this.terrainUniforms.eye, this.eye);
    gl.uniform3fv(this.terrainUniforms.keyLightDir, this.keyLightDir);
    gl.uniform1f(this.terrainUniforms.time, time);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(true);
    gl.drawElements(gl.TRIANGLES, this.terrain.triangleCount * 3, gl.UNSIGNED_SHORT, 0);

    // 2. Solid tiered evergreen foliage. Opaque geometry gives the tree a
    //    real pine silhouette and catches the warm light ribbon on its boughs.
    gl.useProgram(this.foliageProgram);
    gl.bindVertexArray(this.foliageVao);
    gl.uniformMatrix4fv(this.foliageUniforms.viewProj, false, this.viewProj);
    gl.uniform3fv(this.foliageUniforms.keyLightDir, this.keyLightDir);
    gl.uniform1f(this.foliageUniforms.time, time);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(true);
    gl.drawArrays(gl.TRIANGLES, 0, this.foliage.vertexCount);

    // 3. Point passes use the shared tree shader.
    gl.useProgram(this.program);
    gl.uniformMatrix4fv(this.uniforms.viewProj, false, this.viewProj);
    gl.uniform1f(this.uniforms.sizeScale, this.dpr * (this.h * 0.5) / this.tanHalf);
    gl.uniform1f(this.uniforms.time, time);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // 3a. Only the outer needle fringe remains as particles; it softens the
    //     solid mesh edge without rebuilding the whole canopy from dots.
    gl.depthMask(false);
    gl.bindVertexArray(this.needleVao);
    gl.drawArrays(gl.POINTS, 0, this.geometry.needleCount);

    // 4. Snow pillows sit on top of needles and write depth, so lights and
    //    baubles behind a snow clump are properly buried.
    gl.depthMask(true);
    gl.bindVertexArray(this.snowVao);
    gl.drawArrays(gl.POINTS, 0, this.geometry.snowCount);

    // 5. Glossy baubles in front of the snow.
    gl.depthMask(false);
    gl.bindVertexArray(this.ornamentVao);
    gl.drawArrays(gl.POINTS, 0, this.geometry.ornamentCount);

    // 6. Bulbs, frost sparkles and ground glints are additive light. Depth is
    //    still tested against foliage, snow and ground, but never written.
    gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
    gl.bindVertexArray(this.glowVao);
    gl.drawArrays(gl.POINTS, 0, this.geometry.glowCount);
    gl.bindVertexArray(null);
    gl.depthMask(true);
    gl.disable(gl.DEPTH_TEST);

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
      renderer: this.renderer,
      reason: this.reason,
      pointCount:
        this.geometry.needleCount +
        this.geometry.ornamentCount +
        this.geometry.glowCount +
        this.geometry.snowCount,
      foliagePointCount:
        this.geometry.needleCount + this.geometry.ornamentCount + this.geometry.glowCount,
      snowPointCount: this.geometry.snowCount,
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
