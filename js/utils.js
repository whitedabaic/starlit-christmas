(function () {
  "use strict";

  var C = (window.Christmas = window.Christmas || {});

  C.TAU = Math.PI * 2;
  C.clamp = function (value, min, max) {
    return Math.max(min, Math.min(max, value));
  };
  C.lerp = function (a, b, t) {
    return a + (b - a) * t;
  };
  C.mod = function (value, n) {
    return ((value % n) + n) % n;
  };
  C.prefersReducedMotion = function () {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  };

  // Small deterministic PRNG. Keeping the sky, snow, and tree repeatable makes
  // the composition stable between resizes and easy to verify.
  C.mulberry32 = function (seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  C.rgb = function (hex) {
    var value = hex.replace("#", "");
    if (value.length === 3) {
      value = value
        .split("")
        .map(function (c) {
          return c + c;
        })
        .join("");
    }
    return [
      parseInt(value.slice(0, 2), 16),
      parseInt(value.slice(2, 4), 16),
      parseInt(value.slice(4, 6), 16),
    ];
  };

  C.roundedRect = function (ctx, x, y, width, height, radius) {
    var r = Math.min(radius, width * 0.5, height * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  };
})();
