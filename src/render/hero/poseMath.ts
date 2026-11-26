// Toán vector và quaternion tối giản cho phần dựng tư thế nhân vật. Không phụ thuộc Babylon để chạy
// được trong test Node. Quaternion theo quy ước Hamilton như glTF: [x, y, z, w], q * v * q^-1.
// Phép nhân a * b nghĩa là xoay b trước rồi tới a (giống ma trận cột).

export type V3 = readonly [number, number, number];
export type Q = readonly [number, number, number, number];

export const ZERO: V3 = [0, 0, 0];
export const QID: Q = [0, 0, 0, 1];
export const DEG = Math.PI / 180;

export function add(a: V3, b: V3): V3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
export function sub(a: V3, b: V3): V3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
export function scale(a: V3, s: number): V3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}
/** a + b * s */
export function madd(a: V3, b: V3, s: number): V3 {
  return [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
}
export function dot(a: V3, b: V3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
export function cross(a: V3, b: V3): V3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
export function len(a: V3): number {
  return Math.hypot(a[0], a[1], a[2]);
}
export function norm(a: V3): V3 {
  const l = len(a);
  return l > 1e-9 ? scale(a, 1 / l) : [0, 0, 0];
}
export function lerp3(a: V3, b: V3, t: number): V3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
/** Bỏ thành phần dọc theo n (n đơn vị). */
export function flat(v: V3, n: V3): V3 {
  return madd(v, n, -dot(v, n));
}
/** Góc (độ) giữa hai hướng. */
export function angleDeg(a: V3, b: V3): number {
  const d = dot(norm(a), norm(b));
  return Math.acos(Math.min(1, Math.max(-1, d))) / DEG;
}

export function qmul(a: Q, b: Q): Q {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}
export function qconj(q: Q): Q {
  return [-q[0], -q[1], -q[2], q[3]];
}
export function qnorm(q: Q): Q {
  const l = Math.hypot(q[0], q[1], q[2], q[3]);
  return l > 1e-12 ? [q[0] / l, q[1] / l, q[2] / l, q[3] / l] : QID;
}
export function qdot(a: Q, b: Q): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
}
export function qneg(q: Q): Q {
  return [-q[0], -q[1], -q[2], -q[3]];
}
export function qrot(q: Q, v: V3): V3 {
  // v + 2 u x (u x v + w v)
  const u: V3 = [q[0], q[1], q[2]];
  const t = madd(cross(u, v), v, q[3]);
  return madd(v, cross(u, t), 2);
}
export function qaxis(axis: V3, rad: number): Q {
  const a = norm(axis);
  const s = Math.sin(rad / 2);
  return [a[0] * s, a[1] * s, a[2] * s, Math.cos(rad / 2)];
}
export function qslerp(a: Q, b: Q, t: number): Q {
  let d = qdot(a, b);
  let bb = b;
  if (d < 0) {
    d = -d;
    bb = qneg(b);
  }
  if (d > 0.9995) {
    return qnorm([a[0] + (bb[0] - a[0]) * t, a[1] + (bb[1] - a[1]) * t, a[2] + (bb[2] - a[2]) * t, a[3] + (bb[3] - a[3]) * t]);
  }
  const th = Math.acos(d);
  const s = Math.sin(th);
  const wa = Math.sin((1 - t) * th) / s;
  const wb = Math.sin(t * th) / s;
  return [a[0] * wa + bb[0] * wb, a[1] * wa + bb[1] * wb, a[2] * wa + bb[2] * wb, a[3] * wa + bb[3] * wb];
}
/** Phép xoay ngắn nhất đưa hướng a về hướng b. */
export function qarc(a: V3, b: V3): Q {
  const x = norm(a);
  const y = norm(b);
  const d = dot(x, y);
  if (d > 0.999999) return QID;
  if (d < -0.999999) {
    let ax = cross(x, [1, 0, 0]);
    if (len(ax) < 0.1) ax = cross(x, [0, 1, 0]);
    return qaxis(ax, Math.PI);
  }
  const c = cross(x, y);
  return qnorm([c[0], c[1], c[2], 1 + d]);
}

/** Quaternion từ ba cột trục (đã trực chuẩn, thuận tay phải). */
export function qfromCols(x: V3, y: V3, z: V3): Q {
  const m00 = x[0], m10 = x[1], m20 = x[2];
  const m01 = y[0], m11 = y[1], m21 = y[2];
  const m02 = z[0], m12 = z[1], m22 = z[2];
  const tr = m00 + m11 + m22;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    return qnorm([(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, 0.25 * s]);
  }
  if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    return qnorm([0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]);
  }
  if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    return qnorm([(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s]);
  }
  const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
  return qnorm([(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s]);
}

/** Khung trực chuẩn: trục chính a, trục phụ b (trực giao hóa theo a). */
function frame(a: V3, b: V3): Q {
  const x = norm(a);
  let y = flat(b, x);
  if (len(y) < 1e-5) y = cross(x, Math.abs(x[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
  y = norm(y);
  return qfromCols(x, y, cross(x, y));
}

/** Phép xoay đưa cặp hướng (a0, b0) về (a1, b1): a0 khớp đúng a1, b0 gần b1 nhất. */
export function qmap(a0: V3, b0: V3, a1: V3, b1: V3): Q {
  return qnorm(qmul(frame(a1, b1), qconj(frame(a0, b0))));
}

/** Tách q thành phần xoắn quanh trục n (đơn vị) và phần lắc: q = swing * twist. Trả góc xoắn (rad). */
export function twistAngle(q: Q, n: V3): number {
  const p = dot([q[0], q[1], q[2]], n);
  let a = 2 * Math.atan2(p, q[3]);
  if (a > Math.PI) a -= 2 * Math.PI;
  if (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

/** Góc (độ, -180..180). */
export function wrapDeg(a: number): number {
  let x = ((((a + 180) % 360) + 360) % 360) - 180;
  if (x === -180 && a > 0) x = 180;
  return x;
}

export interface Ik2 {
  /** Hướng đoạn trên (vai tới khuỷu). */
  du: V3;
  /** Hướng đoạn dưới (khuỷu tới cổ tay). */
  dl: V3;
  /** Trục bản lề, du x dl đã chuẩn hóa. */
  h: V3;
  /** Vị trí khớp giữa. */
  mid: V3;
  /** Vị trí đầu mút thực tế (bị kẹp nếu đích ngoài tầm với). */
  end: V3;
}

/** IK hai đoạn: gốc s, đích t, độ dài a, b, khớp giữa lệch về phía pole. */
export function ik2(s: V3, t: V3, a: number, b: number, pole: V3): Ik2 {
  const v = sub(t, s);
  const tl = len(v);
  const dir = tl > 1e-6 ? scale(v, 1 / tl) : norm(scale(pole, -1));
  const d = Math.min(Math.max(tl, Math.abs(a - b) + (a + b) * 0.01), (a + b) * 0.999);
  let p = flat(pole, dir);
  if (len(p) < 1e-5) p = cross(dir, Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
  p = norm(p);
  const ca = Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d)));
  const du = madd(scale(dir, ca), p, Math.sqrt(1 - ca * ca));
  const mid = madd(s, du, a);
  const end = madd(s, dir, d);
  const dl = norm(sub(end, mid));
  let h = cross(du, dl);
  if (len(h) < 1e-4) h = cross(p, du);
  return { du, dl, h: norm(h), mid, end };
}
