// Bảng mốc sự kiện của các clip tự soạn, để phần luật chơi dùng (dữ liệu thuần, không import gì).
// Thời gian tính bằng giây từ đầu clip, ở tốc độ phát gốc.

export type BladeSide = "l" | "r";

export interface HitWindow {
  /** Lưỡi kiếm bắt đầu và thôi gây sát thương. */
  start: number;
  end: number;
  /** Kiếm nào tham gia nhát này. */
  blades: BladeSide[];
}

export interface ClipEvents {
  duration: number;
  loop: boolean;
  /** Kết thúc pha lấy đà (bắt đầu ra đòn). */
  windupEnd: number;
  /** Kết thúc pha ra đòn (bắt đầu thu đòn). */
  strikeEnd: number;
  hits: HitWindow[];
  /** Từ thời điểm này cho phép hủy đòn sang lướt, skill hoặc đòn kế tiếp. */
  cancelFrom: number;
  /** Thời điểm phóng sóng kiếm (chỉ skill_crescent). */
  release?: number;
}

export const HERO_CLIP_EVENTS: Record<string, ClipEvents> = {
  idle_combat: { duration: 2.0, loop: true, windupEnd: 0, strikeEnd: 0, hits: [], cancelFrom: 0 },
  idle_rest: { duration: 3.2, loop: true, windupEnd: 0, strikeEnd: 0, hits: [], cancelFrom: 0 },
  run: { duration: 0.633, loop: true, windupEnd: 0, strikeEnd: 0, hits: [], cancelFrom: 0 },
  attack_1: { duration: 0.4, loop: false, windupEnd: 0.11, strikeEnd: 0.22, hits: [{ start: 0.12, end: 0.22, blades: ["l", "r"] }], cancelFrom: 0.26 },
  attack_2: { duration: 0.4, loop: false, windupEnd: 0.13, strikeEnd: 0.25, hits: [{ start: 0.14, end: 0.25, blades: ["l", "r"] }], cancelFrom: 0.29 },
  attack_3: { duration: 0.55, loop: false, windupEnd: 0.12, strikeEnd: 0.42, hits: [{ start: 0.14, end: 0.42, blades: ["l", "r"] }], cancelFrom: 0.45 },
  attack_4: { duration: 0.65, loop: false, windupEnd: 0.27, strikeEnd: 0.38, hits: [{ start: 0.29, end: 0.38, blades: ["l", "r"] }], cancelFrom: 0.48 },
  dash: { duration: 0.28, loop: false, windupEnd: 0, strikeEnd: 0.2, hits: [], cancelFrom: 0.2 },
  skill_whirl: { duration: 0.375, loop: true, windupEnd: 0, strikeEnd: 0.375, hits: [{ start: 0, end: 0.375, blades: ["l", "r"] }], cancelFrom: 0 },
  skill_crescent: { duration: 0.5, loop: false, windupEnd: 0.16, strikeEnd: 0.24, hits: [{ start: 0.16, end: 0.24, blades: ["l", "r"] }], cancelFrom: 0.34, release: 0.18 },
};
