/*
 * Toán vector trên XZ cho sim. Sin, cos tự tính bằng đa thức (chỉ cộng, trừ, nhân, chia, đều làm tròn
 * theo IEEE) nên mọi trình duyệt cho cùng kết quả, khác với Math.sin, Math.cos.
 */

const PI = Math.PI;
const TWO_PI = 2 * Math.PI;
const DEG2RAD = Math.PI / 180;

/** Đưa góc về [-PI, PI]. */
function wrap(x: number): number {
  if (x >= -PI && x <= PI) return x;
  const k = Math.floor((x + PI) / TWO_PI);
  return x - k * TWO_PI;
}

/** Sin bằng chuỗi Taylor tới bậc 19 sau khi đưa về [-PI/2, PI/2]. Sai số dưới 1e-12. */
export function detSin(rad: number): number {
  let x = wrap(rad);
  if (x > PI / 2) x = PI - x;
  else if (x < -PI / 2) x = -PI - x;
  const x2 = x * x;
  // Horner cho x - x^3/3! + x^5/5! - ...
  let r = -1 / 121645100408832000; // -1/19!
  r = r * x2 + 1 / 355687428096000;
  r = r * x2 - 1 / 1307674368000;
  r = r * x2 + 1 / 6227020800;
  r = r * x2 - 1 / 39916800;
  r = r * x2 + 1 / 362880;
  r = r * x2 - 1 / 5040;
  r = r * x2 + 1 / 120;
  r = r * x2 - 1 / 6;
  r = r * x2 + 1;
  return r * x;
}

export function detCos(rad: number): number {
  return detSin(rad + PI / 2);
}

export function cosDeg(deg: number): number {
  return detCos(deg * DEG2RAD);
}

export function sinDeg(deg: number): number {
  return detSin(deg * DEG2RAD);
}

/** Độ dài vector. */
export function len(x: number, z: number): number {
  return Math.sqrt(x * x + z * z);
}

/**
 * Xoay hướng nhìn (fx, fz) của thực thể về phía (tx, tz) (không cần chuẩn hóa) với góc tối đa maxRad.
 * Kết quả là vector đơn vị. Trả về true nếu đã nhìn đúng hướng.
 */
export function turnToward(e: { fx: number; fz: number }, tx: number, tz: number, maxRad: number): boolean {
  const l = Math.sqrt(tx * tx + tz * tz);
  if (l < 1e-9) return true;
  const nx = tx / l;
  const nz = tz / l;
  const dot = e.fx * nx + e.fz * nz;
  if (maxRad >= PI || dot >= detCos(maxRad)) {
    e.fx = nx;
    e.fz = nz;
    return true;
  }
  const cross = e.fx * nz - e.fz * nx;
  const c = detCos(maxRad);
  const s = cross >= 0 ? detSin(maxRad) : -detSin(maxRad);
  const rx = e.fx * c - e.fz * s;
  const rz = e.fx * s + e.fz * c;
  const rl = Math.sqrt(rx * rx + rz * rz);
  e.fx = rx / rl;
  e.fz = rz / rl;
  return false;
}

/** Vector đơn vị ngẫu nhiên đều theo góc, lấy mẫu loại bỏ trong hình tròn (không cần lượng giác). */
export function randomUnit(next: () => number, out: { x: number; z: number }): { x: number; z: number } {
  for (let i = 0; i < 32; i++) {
    const x = next() * 2 - 1;
    const z = next() * 2 - 1;
    const l2 = x * x + z * z;
    if (l2 > 0.0001 && l2 <= 1) {
      const inv = 1 / Math.sqrt(l2);
      out.x = x * inv;
      out.z = z * inv;
      return out;
    }
  }
  out.x = 1;
  out.z = 0;
  return out;
}
