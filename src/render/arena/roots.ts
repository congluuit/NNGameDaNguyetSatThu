// Rễ cây đen dạng ống trơn (đường cong Catmull-Rom qua các điểm, mặt cắt nhiều cạnh, thon dần), gộp vào
// MeshBatch của phòng. Không có bộ model miễn phí nào có rễ bò như vậy nên rễ vẫn sinh bằng code, nhưng
// đủ mịn để không lộ các đoạn hình nón ghép.
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { MeshBatch, Rgb } from "./meshBatch";
import type { Prop } from "./roomLayout";
import { seeded } from "./textures";

const ID = Matrix.Identity();
const SIDES = 7;

function catmull(p0: Vector3, p1: Vector3, p2: Vector3, p3: Vector3, t: number): Vector3 {
  const t2 = t * t, t3 = t2 * t;
  const f = (a: number, b: number, c: number, d: number): number =>
    0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return new Vector3(f(p0.x, p1.x, p2.x, p3.x), f(p0.y, p1.y, p2.y, p3.y), f(p0.z, p1.z, p2.z, p3.z));
}

/** Ống trơn qua các điểm, đường kính từ w0 tới w1, mỗi đoạn chia sub phần. */
export function tube(b: MeshBatch, pts: readonly Vector3[], w0: number, w1: number, c: Rgb, sub = 4): void {
  const path: Vector3[] = [];
  const n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!, p1 = pts[i]!, p2 = pts[i + 1]!, p3 = pts[Math.min(n - 1, i + 2)]!;
    for (let k = 0; k < sub; k++) path.push(catmull(p0, p1, p2, p3, k / sub));
  }
  path.push(pts[n - 1]!.clone());
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
  const up = new Vector3(0, 1, 0);
  let prevSide = new Vector3(1, 0, 0);
  for (let i = 0; i < path.length; i++) {
    const a = path[Math.max(0, i - 1)]!, bb = path[Math.min(path.length - 1, i + 1)]!;
    const t = bb.subtract(a).normalize();
    let side = Vector3.Cross(t, up);
    if (side.lengthSquared() < 1e-4) side = prevSide.clone();
    side.normalize();
    prevSide = side;
    const nrmv = Vector3.Cross(side, t).normalize();
    const u = i / (path.length - 1);
    // Thon dần, đầu cuối nhọn hẳn.
    const r = ((w0 + (w1 - w0) * u) / 2) * (i === path.length - 1 ? 0.25 : 1);
    for (let s = 0; s <= SIDES; s++) {
      const ang = (s / SIDES) * Math.PI * 2;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const dx = side.x * ca + nrmv.x * sa, dy = side.y * ca + nrmv.y * sa, dz = side.z * ca + nrmv.z * sa;
      const p = path[i]!;
      pos.push(p.x + dx * r, p.y + dy * r, p.z + dz * r);
      nrm.push(dx, dy, dz);
      uv.push(s / SIDES, u * 3);
    }
  }
  const row = SIDES + 1;
  for (let i = 0; i < path.length - 1; i++) {
    for (let s = 0; s < SIDES; s++) {
      const a = i * row + s, b2 = a + 1, c2 = a + row, d = c2 + 1;
      idx.push(a, b2, c2, b2, d, c2);
    }
  }
  const vd = new VertexData();
  vd.positions = pos;
  vd.normals = nrm;
  vd.uvs = uv;
  vd.indices = idx;
  b.add(vd, ID, c);
}

/** Màu rễ: nâu đen, vài sợi ngả đỏ sẫm (rừng đã hút máu). */
export function rootColor(rnd: () => number): Rgb {
  const v = 0.1 + rnd() * 0.05;
  const red = rnd() < 0.25 ? 0.025 : 0;
  return { r: v + 0.01 + red, g: v - 0.005, b: v - 0.008 };
}

/** Vòm rễ bò từ ngoài tường vào, đầu trong bẹp trên sàn, có nhánh con. */
export function rootArcTube(b: MeshBatch, p: Prop): void {
  const rnd = seeded(p.seed);
  const a = new Vector3(p.x, -0.15, p.z);
  const e = new Vector3(p.x2 ?? p.x, -0.04, p.z2 ?? p.z);
  const n = 6;
  const side = new Vector3(-(e.z - a.z), 0, e.x - a.x).normalize();
  const wig = (rnd() - 0.5) * 0.8;
  const pts: Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const y = Math.sin(Math.PI * Math.pow(t, 0.8)) * p.h * (1 - t * 0.35);
    const q = Vector3.Lerp(a, e, t);
    q.addInPlace(side.scale(Math.sin(t * Math.PI * 2) * wig));
    q.y = Math.max(q.y, y - 0.08);
    pts.push(q);
  }
  const c = rootColor(rnd);
  tube(b, pts, p.w, p.w * 0.3, c);
  if (rnd() < 0.65) {
    const k = 2 + Math.floor(rnd() * 3);
    const o = pts[k]!;
    const ang = rnd() * Math.PI * 2;
    const len = 0.8 + rnd() * 1.2;
    const tip = new Vector3(o.x + Math.cos(ang) * len, -0.06, o.z + Math.sin(ang) * len);
    tube(b, [o, Vector3.Lerp(o, tip, 0.5).addInPlaceFromFloats(0, 0.12, 0), tip], p.w * 0.5, 0.03, c, 3);
  }
}

/** Rễ quấn quanh một gốc (thân cây lớn, cột) rồi cắm xuống đất. */
export function rootsAround(b: MeshBatch, x: number, z: number, r: number, h: number, w: number, seed: number): void {
  const rnd = seeded(seed);
  const n = 3 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    const top = new Vector3(x + ca * r * 0.8, h * (0.55 + rnd() * 0.45), z + sa * r * 0.8);
    const mid = new Vector3(x + ca * r * 1.05, h * 0.3, z + sa * r * 1.05);
    const foot = new Vector3(x + ca * (r + 0.7 + rnd() * 0.8), -0.08, z + sa * (r + 0.7 + rnd() * 0.8));
    tube(b, [top, mid, foot], w * 0.5, w, rootColor(rnd), 3);
  }
}
