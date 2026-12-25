export const DEFAULT_NAME = "高咏琪";
export const MAX_NAME_LENGTH = 12;

export const GIFT_WISHES = [
  "{name}，愿你今年的每一次期待，都有温柔的回音。",
  "愿冬夜有灯，身边有人，心里有光。",
  "愿你所念皆如愿，所行化坦途。",
  "愿平安喜乐，常伴你左右。",
  "愿日子清透，世事温柔，抬头总有星光。",
  "愿你不慌不忙，一程有一程的欢喜。",
  "愿所有奔忙都有归处，所有热爱都有回声。",
  "愿你在新的一年里，被偏爱，也自在。",
  "愿你眼里有光，心里有海，身边有爱你的人。",
  "愿小小的惊喜，常常落在你的日常里。",
  "愿这个冬天不太冷，想见的人都在身旁。",
  "愿每一片落雪，都替你捎去一个好消息。",
  "愿你的心愿像这棵树上的灯，一盏一盏亮起来。",
  "愿你往后的每一天，都有值得微笑的小事。",
  "愿好运像今晚的星光，悄悄地围着你转。",
  "愿新的一年，所求皆所愿，所遇皆良善。",
];

export function normalizeName(raw) {
  const clean = String(raw ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim();
  return Array.from(clean).slice(0, MAX_NAME_LENGTH).join("");
}

export function readRequestedName(search = window.location.search) {
  try {
    const query = new URLSearchParams(search).get("name");
    const normalized = normalizeName(query);
    if (normalized) return normalized;
  } catch {
    // file:// and older engines can restrict URLSearchParams.
  }
  return DEFAULT_NAME;
}

export function wishFor(index, name) {
  return GIFT_WISHES[Math.abs(index) % GIFT_WISHES.length].replace("{name}", name);
}
