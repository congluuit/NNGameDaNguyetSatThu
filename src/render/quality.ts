// Ba mức chất lượng đồ họa và việc mỗi mức đổi. Thuần dữ liệu, không Babylon, để test được.
//   low:  không bóng, viền lưới (mức viền rẻ nhất còn giữ nét mực), vẽ ở 0,7 lần mật độ điểm ảnh (có chặn),
//         tắt hạt trang trí nặng ở trại lửa (tàn lửa bay, sương trôi).
//   mid:  bóng đĩa tròn, viền lưới, mật độ điểm ảnh của máy có trần 2.
//   high: bóng theo dáng nhân vật (shadow map), viền lưới, mật độ điểm ảnh của máy có trần 2,5.
import type { Quality } from "../meta/types";
import type { OutlineMode } from "./outline/outline";
import type { ShadowMode } from "./shadows";

export type { Quality } from "../meta/types";

export interface QualityPreset {
  shadow: ShadowMode;
  outline: OutlineMode;
  /** Hệ số nhân với devicePixelRatio, rồi kẹp trong [minRatio, maxRatio]. */
  ratioScale: number;
  minRatio: number;
  maxRatio: number;
  /** Hạt và lớp sương trang trí của cảnh trại lửa. */
  decor: boolean;
}

export const QUALITY_PRESETS: Record<Quality, QualityPreset> = {
  low: { shadow: "off", outline: "hull", ratioScale: 0.7, minRatio: 0.75, maxRatio: 1.5, decor: false },
  mid: { shadow: "disc", outline: "hull", ratioScale: 1, minRatio: 1, maxRatio: 2, decor: true },
  high: { shadow: "high", outline: "hull", ratioScale: 1, minRatio: 1, maxRatio: 2.5, decor: true },
};

export function parseQuality(v: string | null | undefined): Quality | null {
  return v === "low" || v === "mid" || v === "high" ? v : null;
}

/** Số điểm ảnh vẽ trên mỗi điểm ảnh CSS ở mức q. */
export function renderPixelRatio(q: Quality, devicePixelRatio: number): number {
  const p = QUALITY_PRESETS[q];
  const dpr = devicePixelRatio > 0 && Number.isFinite(devicePixelRatio) ? devicePixelRatio : 1;
  return Math.min(p.maxRatio, Math.max(p.minRatio, dpr * p.ratioScale));
}

/** Mức co giãn phần cứng cho Engine.setHardwareScalingLevel (nghịch đảo của số điểm ảnh vẽ). */
export function hardwareScalingFor(q: Quality, devicePixelRatio: number): number {
  return 1 / renderPixelRatio(q, devicePixelRatio);
}
