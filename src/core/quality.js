import { clamp } from "./utils.js";

/**
 * Art direction budgets. Counts are ceilings: geometry is built once at the
 * highest quality, then every lower tier draws a deterministic interleaved
 * subset. Changing tier therefore never rebuilds or pops the tree.
 */
export const QUALITY = {
  high: {
    key: "high",
    label: "高",
    needles: 118000,
    needleCard: false,
    ornaments: 1,
    bells: 1,
    bows: 1,
    shadow: 2048,
    shadowCasters: true,
    ao: true,
    aoHalf: false,
    bloom: true,
    bloomScale: 1,
    dof: false,
    transmission: true,
    pointLights: 4,
    forest: 112,
    dprDesktop: 2,
    dprMobile: 1.5,
    pixelsDesktop: 6_000_000,
    pixelsMobile: 3_000_000,
    particles: { snow: 3800, dust: 560, magic: 20000, fall: 160, fireworks: 3600 },
  },
  medium: {
    key: "medium",
    label: "中",
    needles: 56000,
    needleCard: false,
    ornaments: 0.78,
    bells: 0.7,
    bows: 0.7,
    shadow: 1024,
    shadowCasters: true,
    ao: true,
    aoHalf: true,
    bloom: true,
    bloomScale: 0.65,
    dof: false,
    transmission: false,
    pointLights: 2,
    forest: 86,
    dprDesktop: 1.5,
    dprMobile: 1.25,
    pixelsDesktop: 2_500_000,
    pixelsMobile: 1_800_000,
    particles: { snow: 2300, dust: 330, magic: 11500, fall: 90, fireworks: 2300 },
  },
  low: {
    key: "low",
    label: "低",
    needles: 48000,
    needleCard: true,
    ornaments: 0.7,
    bells: 0.55,
    bows: 0.4,
    shadow: 512,
    shadowCasters: false,
    ao: false,
    aoHalf: true,
    bloom: true,
    bloomScale: 0.45,
    dof: false,
    transmission: false,
    pointLights: 1,
    forest: 58,
    dprDesktop: 1.25,
    dprMobile: 1,
    pixelsDesktop: 1_200_000,
    pixelsMobile: 800_000,
    particles: { snow: 850, dust: 180, magic: 6200, fall: 50, fireworks: 1200 },
  },
};

export const TIER_ORDER = ["low", "medium", "high"];

export function effectiveDpr(tier, deviceDpr, width, height, isMobile) {
  const cfg = QUALITY[tier];
  const cap = isMobile ? cfg.dprMobile : cfg.dprDesktop;
  const budget = isMobile ? cfg.pixelsMobile : cfg.pixelsDesktop;
  return clamp(Math.min(deviceDpr || 1, cap, Math.sqrt(budget / Math.max(1, width * height))), 0.7, cap);
}

export function pickStartingTier({ isMobile, hardware }) {
  const renderer = String(hardware?.renderer || "").toLowerCase();
  const software = /swiftshader|llvmpipe|software|basic render/.test(renderer);
  const lowPower = hardware?.deviceMemory && hardware.deviceMemory <= 2;
  if (software || lowPower) return "low";
  return isMobile ? "low" : "high";
}

/**
 * Pure adaptive policy. The browser feeds it measured fps windows only after
 * warm-up; Node tests feed it synthetic windows. No timers or DOM in here.
 */
export class QualityPolicy {
  constructor(startTier = "high", { auto = true, onTier = null, allowUpgrade = true } = {}) {
    this.tier = startTier;
    this.auto = auto;
    this.onTier = onTier;
    this.allowUpgrade = allowUpgrade;
    this.slowWindows = 0;
    this.goodWindows = 0;
    this.cooldown = 0;
    this.downgradedAt = -1e9;
  }

  setAuto(auto) {
    this.auto = !!auto;
    this.slowWindows = 0;
    this.goodWindows = 0;
    this.cooldown = 0;
  }

  setManual(tier) {
    if (!QUALITY[tier] || tier === this.tier) return;
    this.tier = tier;
    this.slowWindows = 0;
    this.goodWindows = 0;
    this.cooldown = 0;
    this.onTier?.(tier, { reason: "manual" });
  }

  /** Call once per completed measurement window (2 seconds is ideal). */
  pushWindow(fps, nowMs, { playing = false } = {}) {
    if (!this.auto || !Number.isFinite(fps) || playing) return this.tier;
    if (this.cooldown > 0) {
      this.cooldown--;
      return this.tier;
    }
    if (fps < 32) {
      this.slowWindows++;
      this.goodWindows = 0;
    } else if (fps >= 55) {
      this.goodWindows++;
      this.slowWindows = 0;
    } else {
      this.slowWindows = 0;
      this.goodWindows = 0;
    }

    const idx = TIER_ORDER.indexOf(this.tier);
    if (this.slowWindows >= 2 && idx > 0) {
      const next = TIER_ORDER[idx - 1];
      this.tier = next;
      this.slowWindows = 0;
      this.cooldown = 3; // 6 seconds before another automatic decision
      this.downgradedAt = nowMs;
      this.onTier?.(next, { reason: "slow", fps });
    } else if (this.allowUpgrade && this.goodWindows >= 6 && idx < TIER_ORDER.length - 1 && nowMs - this.downgradedAt > 45000) {
      const next = TIER_ORDER[idx + 1];
      this.tier = next;
      this.goodWindows = 0;
      this.cooldown = 8;
      this.onTier?.(next, { reason: "fast", fps });
    }
    return this.tier;
  }
}
