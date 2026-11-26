// Kiểu dữ liệu clip tự soạn và nội suy giữa các tư thế khóa.
import type { V3 } from "./poseMath";
import { type PoseParams, basePose } from "./pose";

/** Cách đi từ khóa trước tới khóa này. Mặc định là Hermite kiểu Catmull-Rom (êm, giữ đà). */
export type Ease = "smooth" | "linear" | "in" | "out" | "inOut" | "snap";

export interface PoseKey {
  t: number;
  pose: PoseParams;
  ease?: Ease;
}

export interface ClipDef {
  name: string;
  /** Thời lượng (giây). */
  duration: number;
  loop: boolean;
  /** Danh sách khóa, khóa đầu ở 0 và khóa cuối ở duration. */
  keys?: PoseKey[];
  /** Hoặc hàm tư thế theo thời gian (dùng cho chạy, xoay lặp). */
  fn?: (t: number) => PoseParams;
  /** Lấy hông và hai chân từ clip có sẵn trong file (tên clip), co giãn theo thời lượng clip này. */
  legsFrom?: string;
  /** Cạnh sắc tự quay theo chiều chuyển động của lưỡi kiếm khi lưỡi đi đủ nhanh (các đòn chém). */
  autoEdge?: boolean;
}

/** Khóa: ghép phần ghi đè lên tư thế gốc. */
export function key(t: number, over: Partial<PoseParams>, base: PoseParams = basePose(), ease?: Ease): PoseKey {
  const k: PoseKey = { t, pose: { ...base, ...over } };
  if (ease) k.ease = ease;
  return k;
}

/** Cùng một bộ số cho hai tay (đối xứng gương). */
export function bothHands(hand: V3, blade: V3, pole?: V3): Partial<PoseParams> {
  const o: Partial<PoseParams> = { lHand: hand, rHand: hand, lBlade: blade, rBlade: blade };
  if (pole) {
    o.lPole = pole;
    o.rPole = pole;
  }
  return o;
}

function easeFn(e: Ease, u: number): number {
  switch (e) {
    case "linear":
      return u;
    case "in":
      return u * u * u;
    case "out":
      return 1 - (1 - u) * (1 - u) * (1 - u);
    case "inOut":
      return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    case "snap":
      // Ra đòn: tăng tốc rất nhanh rồi hãm, gần như tới đích trong 40% đầu.
      return 1 - Math.pow(1 - u, 4);
    default:
      return u * u * (3 - 2 * u);
  }
}

type Num = number | V3;

function mix(a: Num, b: Num, w: number): Num {
  if (typeof a === "number") return a + ((b as number) - a) * w;
  const bb = b as V3;
  return [a[0] + (bb[0] - a[0]) * w, a[1] + (bb[1] - a[1]) * w, a[2] + (bb[2] - a[2]) * w];
}

function hermite(p0: Num, m0: Num, p1: Num, m1: Num, u: number, dt: number): Num {
  const u2 = u * u;
  const u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;
  if (typeof p0 === "number") {
    return p0 * h00 + (m0 as number) * h10 * dt + (p1 as number) * h01 + (m1 as number) * h11 * dt;
  }
  const out: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    out[i] = p0[i]! * h00 + (m0 as V3)[i]! * h10 * dt + (p1 as V3)[i]! * h01 + (m1 as V3)[i]! * h11 * dt;
  }
  return out;
}

/** Tiếp tuyến Catmull-Rom không đều tại khóa i. Hai đầu clip không lặp có tiếp tuyến 0. */
function tangent(keys: PoseKey[], i: number, f: keyof PoseParams, loop: boolean, dur: number): Num {
  const n = keys.length;
  const v = keys[i]!.pose[f] as Num;
  const zero: Num = typeof v === "number" ? 0 : [0, 0, 0];
  let ip = i - 1;
  let inx = i + 1;
  let tp: number;
  let tn: number;
  if (ip < 0 || inx >= n) {
    if (!loop) return zero;
    if (ip < 0) {
      ip = n - 2;
      tp = keys[ip]!.t - dur;
      tn = keys[inx]!.t;
    } else {
      inx = 1;
      tp = keys[ip]!.t;
      tn = keys[inx]!.t + dur;
    }
  } else {
    tp = keys[ip]!.t;
    tn = keys[inx]!.t;
  }
  // Khóa có ease khác smooth thì đoạn kề nó coi như dừng ở khóa (tiếp tuyến 0) để không vọt quá.
  if ((keys[i]!.ease && keys[i]!.ease !== "smooth") || (keys[inx]!.ease && keys[inx]!.ease !== "smooth")) return zero;
  const a = keys[ip]!.pose[f] as Num;
  const b = keys[inx]!.pose[f] as Num;
  const d = Math.max(tn - tp, 1e-5);
  if (typeof a === "number") return ((b as number) - a) / d;
  return [((b as V3)[0] - a[0]) / d, ((b as V3)[1] - a[1]) / d, ((b as V3)[2] - a[2]) / d];
}

const DIR_FIELDS = new Set<keyof PoseParams>(["lBlade", "rBlade", "lPole", "rPole"]);

function slerpDir(a: V3, b: V3, w: number): V3 {
  const la = Math.hypot(a[0], a[1], a[2]) || 1;
  const lb = Math.hypot(b[0], b[1], b[2]) || 1;
  const x: V3 = [a[0] / la, a[1] / la, a[2] / la];
  const y: V3 = [b[0] / lb, b[1] / lb, b[2] / lb];
  const d = Math.min(1, Math.max(-1, x[0] * y[0] + x[1] * y[1] + x[2] * y[2]));
  const th = Math.acos(d);
  if (th < 1e-4) return x;
  const s = Math.sin(th);
  if (s < 1e-3) return w < 0.5 ? x : y;
  const wa = Math.sin((1 - w) * th) / s;
  const wb = Math.sin(w * th) / s;
  return [x[0] * wa + y[0] * wb, x[1] * wa + y[1] * wb, x[2] * wa + y[2] * wb];
}

/** Tư thế tại thời điểm t từ danh sách khóa. */
export function sampleKeys(keys: PoseKey[], t: number, loop: boolean, dur: number): PoseParams {
  const n = keys.length;
  if (n === 1) return keys[0]!.pose;
  let i = 0;
  while (i < n - 2 && t > keys[i + 1]!.t) i++;
  const k0 = keys[i]!;
  const k1 = keys[i + 1]!;
  const dt = Math.max(k1.t - k0.t, 1e-5);
  const u = Math.min(1, Math.max(0, (t - k0.t) / dt));
  const out = { ...k0.pose } as Record<keyof PoseParams, Num>;
  const ease = k1.ease ?? "smooth";
  for (const f of Object.keys(k0.pose) as (keyof PoseParams)[]) {
    const a = k0.pose[f] as Num;
    const b = k1.pose[f] as Num;
    if (DIR_FIELDS.has(f)) {
      // Hướng lưỡi kiếm, hướng khuỷu: quay theo cung tròn lớn để không đi qua gần vector 0 (lật hướng).
      out[f] = slerpDir(a as V3, b as V3, easeFn(ease, u));
    } else if (ease !== "smooth") {
      out[f] = mix(a, b, easeFn(ease, u));
    } else {
      out[f] = hermite(a, tangent(keys, i, f, loop, dur), b, tangent(keys, i + 1, f, loop, dur), u, dt);
    }
  }
  return out as unknown as PoseParams;
}

export function poseAt(clip: ClipDef, t: number): PoseParams {
  if (clip.fn) return clip.fn(t);
  return sampleKeys(clip.keys!, t, clip.loop, clip.duration);
}
