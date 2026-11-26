import type { HitShape } from "../core/events";
import { cosDeg, sinDeg } from "../core/vec";

/**
 * Kiểm tra vùng trúng (tính từ gốc ox, oz và hướng nhìn đơn vị fx, fz) có chạm hình tròn thân
 * (tx, tz, tr) không. Gần đúng ở góc hình chữ nhật, đủ dùng cho cảm giác đánh.
 */
export function shapeHitsCircle(
  shape: HitShape,
  ox: number,
  oz: number,
  fx: number,
  fz: number,
  tx: number,
  tz: number,
  tr: number,
): boolean {
  const dx = tx - ox;
  const dz = tz - oz;
  switch (shape.kind) {
    case "circle": {
      const cx = dx - fx * shape.forward;
      const cz = dz - fz * shape.forward;
      const r = shape.radius + tr;
      return cx * cx + cz * cz <= r * r;
    }
    case "rect": {
      const along = dx * fx + dz * fz;
      if (along < -tr || along > shape.length + tr) return false;
      const side = -dx * fz + dz * fx;
      return Math.abs(side) <= shape.width * 0.5 + tr;
    }
    case "arc":
      return arcHitsCircle(shape.radius, shape.angleDeg, dx, dz, fx, fz, tr);
  }
}

function arcHitsCircle(
  radius: number,
  angleDeg: number,
  dx: number,
  dz: number,
  fx: number,
  fz: number,
  tr: number,
): boolean {
  const d2 = dx * dx + dz * dz;
  if (d2 <= tr * tr) return true;
  const reach = radius + tr;
  if (d2 > reach * reach) return false;
  if (angleDeg >= 360) return true;
  const half = angleDeg * 0.5;
  const dist = Math.sqrt(d2);
  const c = cosDeg(half);
  if (dx * fx + dz * fz >= c * dist) return true;
  // Tâm nằm ngoài góc: vẫn trúng nếu thân chạm một trong hai cạnh của hình quạt.
  const s = sinDeg(half);
  return edgeTouches(fx * c - fz * s, fx * s + fz * c, dx, dz, radius, tr)
    || edgeTouches(fx * c + fz * s, -fx * s + fz * c, dx, dz, radius, tr);
}

/** Đoạn thẳng từ gốc theo hướng (ex, ez) dài len có cách điểm (dx, dz) không quá tr. */
function edgeTouches(ex: number, ez: number, dx: number, dz: number, len: number, tr: number): boolean {
  let t = dx * ex + dz * ez;
  if (t < 0) t = 0;
  else if (t > len) t = len;
  const px = dx - ex * t;
  const pz = dz - ez * t;
  return px * px + pz * pz <= tr * tr;
}

/** Bán kính bao quanh vùng trúng tính từ gốc, để truy vấn lưới. */
export function shapeReach(shape: HitShape): number {
  switch (shape.kind) {
    case "circle":
      return Math.abs(shape.forward) + shape.radius;
    case "rect":
      return Math.sqrt(shape.length * shape.length + shape.width * shape.width * 0.25);
    case "arc":
      return shape.radius;
  }
}
