/**
 * Dữ liệu đòn đánh, lướt, skill của người chơi và đạn. Sim đọc trực tiếp MỖI TICK (không chép ra
 * biến riêng), nên bảng chỉnh trực tiếp (src/debug) sửa số ở đây là có hiệu lực ngay.
 * Thời gian tính bằng giây, sim tự đổi sang tick.
 */
import type { HitShape, SkillSlot } from "../sim/core/events";

export interface MoveHit {
  /** Cửa sổ gây sát thương, giây từ đầu đòn. Mỗi mục tiêu chỉ trúng một lần trong một cửa sổ. */
  start: number;
  end: number;
  shape: HitShape;
  damage: number;
  /** Vận tốc đẩy lùi ban đầu, mét mỗi giây. */
  knockback: number;
  /** Thời gian choáng của quái không còn giáp, giây. */
  stagger: number;
  /** Dừng hình cho cả người đánh và mục tiêu, giây. */
  hitstop: number;
  weight: 0 | 1 | 2;
  /** Lượng nạp thanh Huyết Nguyệt cho mỗi mục tiêu trúng. */
  gauge: number;
}

export interface MoveDef {
  slot: SkillSlot;
  /** Tên clip animation của hero (src/render/hero) và tốc độ phát. Sim không dùng. */
  clip: string;
  clipSpeed: number;
  /** Clip lặp (Loạn Vũ). */
  clipLoop?: boolean;
  /** Tổng thời gian đòn, giây. */
  duration: number;
  /**
   * Từ thời điểm này được hủy sang đòn kế, skill, và đẩy cần di chuyển là bỏ phần thu đòn để chạy ngay.
   * Lướt hủy được mọi đòn bất kỳ lúc nào, skill hủy được đánh thường bất kỳ lúc nào (xem canInterrupt).
   */
  cancelFrom: number;
  /** Nút đánh thường chỉ hủy được đòn này từ thời điểm này (mặc định bằng cancelFrom). Loạn Vũ giữ trọn vòng. */
  attackCancelFrom?: number;
  /** Đòn kênh hoặc chuỗi tự nối (Loạn Vũ, Truy Ảnh, Huyết Nguyệt): đẩy cần không bỏ đòn. */
  noMoveCancel?: boolean;
  hits: MoveHit[];
  /** Lao tới: quãng đường (mét) trong khoảng [from, to] giây. */
  lunge?: { distance: number; from: number; to: number };
  /** Tốc độ di chuyển cho phép trong lúc ra đòn, tỉ lệ với moveSpeed (0 là đứng yên). */
  moveScale: number;
  /** Hồi chiêu, giây (skill). */
  cooldown?: number;
  /** Bất tử trong khoảng này (lướt). */
  invuln?: { from: number; to: number };
  /** Phóng đạn ở thời điểm at. */
  projectile?: { type: string; at: number };
  /** Đòn kế trong chuỗi đánh thường. */
  next?: string;
  /** Tham số riêng của từng chiêu (bán kính hút, số mục tiêu nối...). */
  params?: Record<string, number>;
}

export interface ProjectileDef {
  speed: number;
  radius: number;
  /** Thời gian sống, giây. */
  life: number;
  damage: number;
  pierce: boolean;
  knockback: number;
  stagger: number;
  hitstop: number;
  weight: 0 | 1 | 2;
  gauge: number;
}

/** Khóa cố định mà render, vfx, audio, ui dựa vào. */
export type MoveId =
  | "atk1"
  | "atk2"
  | "atk3"
  | "atk4"
  | "dash"
  | "crescent"
  | "pursuit"
  | "whirl"
  | "eclipse"
  | "eclipseFinisher";

/*
 * Thời gian đòn lấy theo bảng mốc clip của hero (src/render/hero/clipEvents.ts, HERO_CLIP_EVENTS)
 * chia cho clipSpeed, để hình và luật khớp nhau. Sim không import render nên số được chép sang đây.
 * Đổi clipSpeed thì nhớ chia lại các mốc thời gian.
 */

const ATK_ARC = (radius: number, angleDeg: number): HitShape => ({ kind: "arc", radius, angleDeg });

/**
 * Tám nhịp chém của Loạn Vũ, mỗi nhịp là một cửa sổ riêng nên quái trúng được nhiều lần.
 * Nhịp 0,1875 giây bằng nửa vòng xoay của clip (0,375 giây một vòng, hai kiếm đối nhau).
 */
function whirlHits(): MoveHit[] {
  const out: MoveHit[] = [];
  for (let i = 0; i < 8; i++) {
    out.push({
      start: 0.02 + i * 0.1875,
      end: 0.1 + i * 0.1875,
      shape: { kind: "circle", radius: 2.6, forward: 0 },
      damage: 6,
      knockback: 0.5,
      stagger: 0.15,
      hitstop: 0.03,
      weight: 0,
      gauge: 1,
    });
  }
  return out;
}

export const MOVES: Record<MoveId, MoveDef> = {
  // attack_1: dài 0.4, trúng 0.12 đến 0.22, hủy từ 0.26.
  atk1: {
    slot: "attack",
    clip: "attack_1",
    clipSpeed: 1,
    duration: 0.4,
    cancelFrom: 0.26,
    hits: [
      { start: 0.12, end: 0.22, shape: ATK_ARC(2.2, 130), damage: 12, knockback: 3, stagger: 0.25, hitstop: 0.05, weight: 0, gauge: 2 },
    ],
    lunge: { distance: 0.6, from: 0.04, to: 0.14 },
    moveScale: 0.4,
    next: "atk2",
  },
  // attack_2: dài 0.4, trúng 0.14 đến 0.25, hủy từ 0.29.
  atk2: {
    slot: "attack",
    clip: "attack_2",
    clipSpeed: 1,
    duration: 0.4,
    cancelFrom: 0.29,
    hits: [
      { start: 0.14, end: 0.25, shape: ATK_ARC(2.2, 140), damage: 14, knockback: 3, stagger: 0.25, hitstop: 0.05, weight: 0, gauge: 2 },
    ],
    lunge: { distance: 0.6, from: 0.06, to: 0.16 },
    moveScale: 0.4,
    next: "atk3",
  },
  // attack_3: dài 0.55, trúng 0.14 đến 0.42 (tách hai nhịp), hủy từ 0.45.
  atk3: {
    slot: "attack",
    clip: "attack_3",
    clipSpeed: 1,
    duration: 0.55,
    cancelFrom: 0.45,
    hits: [
      { start: 0.14, end: 0.27, shape: ATK_ARC(2.4, 220), damage: 9, knockback: 2, stagger: 0.2, hitstop: 0.04, weight: 0, gauge: 2 },
      { start: 0.28, end: 0.42, shape: ATK_ARC(2.4, 220), damage: 10, knockback: 4, stagger: 0.3, hitstop: 0.05, weight: 1, gauge: 2 },
    ],
    lunge: { distance: 0.5, from: 0.08, to: 0.2 },
    moveScale: 0.3,
    next: "atk4",
  },
  // attack_4: dài 0.65, trúng 0.29 đến 0.38, hủy từ 0.48. Đòn quét rộng kết chuỗi.
  atk4: {
    slot: "attack",
    clip: "attack_4",
    clipSpeed: 1,
    duration: 0.65,
    cancelFrom: 0.48,
    hits: [
      { start: 0.29, end: 0.38, shape: ATK_ARC(2.8, 220), damage: 22, knockback: 7, stagger: 0.5, hitstop: 0.09, weight: 2, gauge: 4 },
    ],
    lunge: { distance: 1.0, from: 0.2, to: 0.3 },
    moveScale: 0.15,
    next: "atk1",
  },
  // dash: dài 0.28, hết lực 0.2, hủy từ 0.2. Lướt 5 m, bất tử, xuyên quái.
  dash: {
    slot: "dash",
    clip: "dash",
    clipSpeed: 1,
    duration: 0.28,
    cancelFrom: 0.2,
    hits: [],
    lunge: { distance: 5, from: 0, to: 0.2 },
    moveScale: 0,
    invuln: { from: 0, to: 0.26 },
  },
  // skill_crescent: dài 0.5, phóng sóng ở 0.18, hủy từ 0.34.
  crescent: {
    slot: "skill1",
    clip: "skill_crescent",
    clipSpeed: 1,
    duration: 0.5,
    cancelFrom: 0.34,
    hits: [],
    moveScale: 0.2,
    cooldown: 5,
    projectile: { type: "crescent", at: 0.18 },
    params: { aimRange: 10 },
  },
  // Mượn attack_2 phát nhanh 1.25 lần: dài 0.32, trúng 0.112 đến 0.2. Một nhát cho mỗi mục tiêu.
  // Chỉ lướt mới hủy được (cancelFrom bằng duration) để chuỗi nối mục tiêu không bị đánh thường cắt ngang.
  pursuit: {
    slot: "skill2",
    clip: "attack_2",
    clipSpeed: 1.25,
    duration: 0.32,
    cancelFrom: 0.32,
    hits: [
      { start: 0.112, end: 0.2, shape: ATK_ARC(2.4, 120), damage: 26, knockback: 4, stagger: 0.4, hitstop: 0.07, weight: 1, gauge: 3 },
    ],
    moveScale: 0,
    noMoveCancel: true,
    cooldown: 8,
    invuln: { from: 0, to: 0.32 },
    params: { range: 10, maxTargets: 3, markBonus: 0.6, behindGap: 0.15 },
  },
  // skill_whirl lặp (0.375 một vòng), giữ 1.5 giây. Lướt hủy bất kỳ lúc nào, skill khác hủy từ vòng thứ hai,
  // đánh thường thì đợi hết vòng (giữ nút đánh không cắt ngang Loạn Vũ).
  whirl: {
    slot: "skill3",
    clip: "skill_whirl",
    clipSpeed: 1,
    clipLoop: true,
    duration: 1.5,
    cancelFrom: 0.375,
    attackCancelFrom: 1.5,
    noMoveCancel: true,
    hits: whirlHits(),
    moveScale: 0.55,
    cooldown: 12,
    params: { pullRadius: 5, pullSpeed: 3.5 },
  },
  // Bật Huyết Nguyệt Thực: mượn attack_4 phát nhanh 1.3 lần (0.5 giây), không gây sát thương, bất tử.
  eclipse: {
    slot: "ultimate",
    clip: "attack_4",
    clipSpeed: 1.3,
    duration: 0.5,
    cancelFrom: 0.5,
    hits: [],
    moveScale: 0,
    noMoveCancel: true,
    invuln: { from: 0, to: 0.5 },
  },
  // Nhát kết khi hết Huyết Nguyệt: mượn attack_3 phát chậm 0.8 lần, dài 0.6875, trúng 0.175 đến 0.525.
  eclipseFinisher: {
    slot: "ultimate",
    clip: "attack_3",
    clipSpeed: 0.8,
    duration: 0.6875,
    cancelFrom: 0.6875,
    hits: [
      { start: 0.175, end: 0.525, shape: { kind: "circle", radius: 7, forward: 0 }, damage: 70, knockback: 10, stagger: 1.2, hitstop: 0.12, weight: 2, gauge: 0 },
    ],
    moveScale: 0,
    noMoveCancel: true,
    invuln: { from: 0, to: 0.6875 },
  },
};

const CRESCENT: ProjectileDef = { speed: 16, radius: 0.9, life: 0.7, damage: 30, pierce: true, knockback: 4, stagger: 0.3, hitstop: 0.05, weight: 1, gauge: 3 };

/** "crescent" sóng kiếm Nguyệt Trảm, "eclipseWave" sóng phụ khi bật Huyết Nguyệt, "bolt" đạn quái bắn xa. */
export const PROJECTILES: Record<string, ProjectileDef> = {
  crescent: CRESCENT,
  // Phase 2: sóng bên của Nguyệt Trảm khi tách (phần thưởng Tam Nguyệt Trảm). Dùng chung số với crescent
  // (cùng một object), sát thương nhân mods.crescentSideDamage lúc trúng. Hình ảnh coi như crescent.
  crescentSide: CRESCENT,
  eclipseWave: { speed: 18, radius: 0.7, life: 0.45, damage: 12, pierce: true, knockback: 2, stagger: 0.15, hitstop: 0.03, weight: 0, gauge: 0 },
  bolt: { speed: 7, radius: 0.3, life: 2.5, damage: 10, pierce: false, knockback: 4, stagger: 0, hitstop: 0.05, weight: 1, gauge: 0 },
  // Phase 2: sóng kiếm của đòn thứ tư (phần thưởng Liêm Phong, sát thương nhân mods.finisherWaveMul).
  finisherWave: { speed: 17, radius: 0.85, life: 0.55, damage: 20, pierce: true, knockback: 3, stagger: 0.25, hitstop: 0.04, weight: 1, gauge: 1 },
  // Phase 2: gai của boss Mộc Ma, bắn tỏa vòng.
  thorn: { speed: 8, radius: 0.35, life: 2.6, damage: 12, pierce: false, knockback: 3, stagger: 0, hitstop: 0.05, weight: 1, gauge: 0 },
  // Phase 4: mảnh tinh thể (Tinh Linh Vỡ, Tinh Vệ), bắn xòe.
  shard: { speed: 9, radius: 0.28, life: 1.6, damage: 9, pierce: false, knockback: 3, stagger: 0, hitstop: 0.04, weight: 1, gauge: 0 },
  // Phase 4: lao của Lính Lao, nhanh và xa.
  harpoon: { speed: 13, radius: 0.3, life: 1.3, damage: 16, pierce: false, knockback: 6, stagger: 0, hitstop: 0.06, weight: 1, gauge: 0 },
  // Phase 4: dao phi của boss Ảnh Sát.
  knife: { speed: 12, radius: 0.3, life: 1.4, damage: 12, pierce: false, knockback: 3, stagger: 0, hitstop: 0.04, weight: 1, gauge: 0 },
  // Phase 4: cầu nước của boss Người Canh Thành, chậm, bắn vòng.
  tideOrb: { speed: 6.5, radius: 0.4, life: 3, damage: 14, pierce: false, knockback: 4, stagger: 0, hitstop: 0.05, weight: 1, gauge: 0 },
};

/** Hằng số chung của hệ chiến đấu, cũng sửa trực tiếp được. */
export const COMBAT = {
  gaugeMax: 100,
  /** Bấm nút khi chưa tới lúc hủy đòn thì giữ trong bộ đệm chừng này giây. */
  inputBufferSec: 0.25,
  comboDropSec: 2.5,
  /** Mốc combo, ví dụ [10, 25, 50]. */
  comboTiers: [10, 25, 50],
  /** Hệ số sát thương và hệ số nạp thanh Huyết Nguyệt theo mốc combo (phần tử 0 là chưa tới mốc nào). */
  comboDamageMult: [1, 1.1, 1.2, 1.35],
  comboGaugeMult: [1, 1.25, 1.5, 2],
  backstabBonus: 0.3,
  /** Đâm lưng khi tích vô hướng giữa hướng nhìn của quái và hướng đòn lớn hơn mức này (0.5 là trong 60 độ). */
  backstabDot: 0.5,
  markDurationSec: 6,
  dashCharges: 2,
  dashRechargeSec: 2.5,
  eclipseDurationSec: 8,
  /** Hệ số tốc đánh khi bật Huyết Nguyệt (thời gian đòn đánh thường chia cho số này). */
  eclipseAttackSpeed: 1.35,
  autoAimAngleDeg: 120,
  autoAimRange: 4.5,
  /**
   * Khi người chơi không tự ngắm (cảm ứng, bàn phím không chuột) mà trong hình quạt không có quái:
   * quay về quái gần nhất ở bất kỳ hướng nào trong tầm này.
   */
  autoAimAnyRange: 7,
  /** Ngừng đánh quá lâu (tính từ lúc đòn kết thúc) thì chuỗi đánh thường quay về atk1. */
  chainResetSec: 0.6,
  /** Người chơi trúng đòn: thời gian khựng, bất tử sau đó, hệ số đẩy lùi. */
  hurtSec: 0.35,
  hurtInvulnSec: 0.8,
  /** Đang khựng vì trúng đòn: sau chừng này giây được lướt thoát ra (đỡ bị dồn đòn). */
  hurtDashCancelSec: 0.1,
  playerKnockbackScale: 0.6,
  /** Quái còn giáp chỉ mất phần này của sát thương vào máu, phần đầy đủ trừ vào giáp. */
  armorHpRatio: 0.25,
  /** Ma sát làm tắt vận tốc đẩy lùi, mét mỗi giây bình phương. */
  knockbackFriction: 40,
  /** Quái mới sinh đứng yên, không đánh, không nhận sát thương trong thời gian này. */
  enemySpawnSec: 0.6,
  /**
   * Boss đứng yên (bất tử, không đánh) lâu hơn để camera lướt tới giới thiệu rồi quay về nhân vật
   * (src/game/bossIntro.ts, BOSS_INTRO). Đổi số này thì xem lại nhịp camera ở đó.
   */
  bossSpawnSec: 2.6,
  /** Số quái được ra đòn cùng lúc. */
  attackTokens: 3,
  /** Quái giữ token quá lâu mà chưa ra đòn thì trả lại. */
  tokenHoldSec: 3,
};
