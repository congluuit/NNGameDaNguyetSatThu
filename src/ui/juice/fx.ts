/**
 * Công thức hiệu ứng đặt sẵn cho từng khoảnh khắc của game, ghép từ motion.ts và particles.ts.
 * Màn nào cần "bùng" thì gọi ở đây thay vì tự chỉnh số hạt, để cả game cùng một nhịp và một bảng màu.
 *
 * Bảng màu: đỏ máu (#e0384a) là màu của game, vàng (#f0c060) là phần thưởng và thăng cấp,
 * trắng giấy (#ece4d4) là điểm sáng, màu độ hiếm lấy từ RARITY.
 */
import { RARITY, type Rarity } from "../../data/equipment";
import { flashScreen, floatText, punch as punchEl, shake } from "./motion";
import { burstAt, ringAt } from "./particles";

export const JUICE_COLORS = {
  crimson: "#e0384a",
  gold: "#f0c060",
  paper: "#ece4d4",
  ink: "#0b0d14",
  blood: "#7a0b18",
} as const;

export type UpgradeTier = "tick" | "milestone" | "max";

/**
 * Nâng cấp thành công tại một ô. tick là mỗi lần bấm (nhỏ, nhanh, giữ nút cũng không rối mắt),
 * milestone là mốc chẵn (mỗi 5 cấp), max là chạm cấp tối đa.
 */
export function fxUpgrade(el: Element, color: string, tier: UpgradeTier = "tick", withPunch = true): void {
  const { gold, paper } = JUICE_COLORS;
  // Màn đã tự có hoạt ảnh phồng ô (withPunch = false) thì chỉ thêm hạt, vòng sóng, chớp.
  const punch = withPunch ? punchEl : (): null => null;
  if (tier === "tick") {
    punch(el, { scale: 1.18, ms: 260 });
    ringAt(el, { color, from: 14, to: 46, ms: 380, width: 2.5 });
    burstAt(el, { colors: [color, gold, paper], count: 12, speed: [110, 300], life: [0.28, 0.55], size: [1.6, 3.4], kinds: ["spark", "dot"], radius: 14 });
    return;
  }
  if (tier === "milestone") {
    punch(el, { scale: 1.32, ms: 420, rot: -6 });
    ringAt(el, { color: gold, from: 12, to: 78, ms: 560, width: 3.5 });
    ringAt(el, { color, from: 8, to: 54, ms: 420, width: 2 });
    burstAt(el, { colors: [color, gold, paper], count: 30, speed: [140, 420], life: [0.45, 0.9], size: [2, 4.5], kinds: ["spark", "dot", "star"], radius: 16 });
    return;
  }
  punch(el, { scale: 1.45, ms: 560, rot: -10 });
  ringAt(el, { color: gold, from: 10, to: 120, ms: 720, width: 4 });
  ringAt(el, { color: paper, from: 6, to: 70, ms: 480, width: 2 });
  burstAt(el, { colors: [gold, paper, color], count: 54, speed: [160, 520], life: [0.6, 1.2], size: [2, 5.5], kinds: ["spark", "star", "dot", "shard"], radius: 18, gravity: 120 });
  flashScreen(gold, 0.18, 420);
}

/** Chữ bay khi nâng cấp ("+1,2%"). */
export function fxGain(el: Element, text: string, color = "#7be08f"): void {
  floatText(el, text, { color, rise: 34, ms: 820 });
}

/** Thẻ đồ vừa lật ở màn rương (hoặc món rơi ở màn kết quả). Càng hiếm càng nhiều lớp. */
export function fxReveal(el: Element, rarity: Rarity, shakeEl?: Element): void {
  const c = RARITY[rarity].color;
  const { gold, paper } = JUICE_COLORS;
  switch (rarity) {
    case "common":
    case "fine":
      burstAt(el, { colors: [c, paper], count: 8, speed: [60, 180], life: [0.3, 0.6], size: [1.5, 3], kinds: ["dot"], radius: 20 });
      return;
    case "rare":
      ringAt(el, { color: c, from: 20, to: 70, ms: 420, width: 2.5 });
      burstAt(el, { colors: [c, paper], count: 16, speed: [100, 300], life: [0.35, 0.7], size: [1.8, 3.6], kinds: ["spark", "dot"], radius: 22 });
      return;
    case "epic":
      ringAt(el, { color: c, from: 18, to: 110, ms: 560, width: 3.5 });
      burstAt(el, { colors: [c, "#e3c6ff", paper], count: 34, speed: [160, 460], life: [0.45, 0.95], size: [2, 4.5], kinds: ["spark", "shard", "star"], radius: 24 });
      if (shakeEl) shake(shakeEl, { amp: 4, ms: 320 });
      return;
    case "legend":
      ringAt(el, { color: gold, from: 16, to: 170, ms: 760, width: 4.5 });
      ringAt(el, { color: paper, from: 10, to: 90, ms: 480, width: 2 });
      burstAt(el, { colors: [c, gold, paper], count: 60, speed: [180, 560], life: [0.6, 1.3], size: [2, 5.5], kinds: ["spark", "star", "dot", "shard"], radius: 26, gravity: 90 });
      flashScreen(gold, 0.3, 520);
      if (shakeEl) shake(shakeEl, { amp: 7, ms: 420 });
      return;
  }
}

/** Đóng dấu (chữ "Qua Ải", tên boss): giọt mực văng tỏa ra, tia lửa màu nhấn, vòng sóng. */
export function fxStamp(el: Element, accent: string, ink = JUICE_COLORS.blood): void {
  ringAt(el, { color: accent, from: 30, to: 220, ms: 620, width: 4 });
  burstAt(el, { colors: [ink, "#3a0710"], count: 22, speed: [260, 620], life: [0.35, 0.7], size: [2.5, 6], kinds: ["ink"], radius: 30, drag: 4.5, gravity: 260 });
  burstAt(el, { colors: [accent, JUICE_COLORS.gold, JUICE_COLORS.paper], count: 26, speed: [200, 560], life: [0.35, 0.8], size: [1.8, 4], kinds: ["spark", "dot"], radius: 30 });
}

/** Mở khóa nút mới trên cây ấn: chấm sáng nhỏ màu nhánh. */
export function fxUnlock(el: Element, color: string): void {
  ringAt(el, { color, from: 10, to: 44, ms: 520, width: 2 });
  burstAt(el, { colors: [color, JUICE_COLORS.paper], count: 10, speed: [60, 160], life: [0.4, 0.8], size: [1.6, 3], kinds: ["dot", "star"], radius: 12 });
}
