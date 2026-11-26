// Lấy mẫu một clip tự soạn thành chuỗi tư thế (không phụ thuộc Babylon, chạy được trong test Node).
// Clip có autoEdge thì chạy hai lượt: lượt đầu đo vận tốc điểm giữa dây cung lưỡi kiếm (không phụ thuộc
// roll bàn tay), lượt hai ép cạnh sắc quay theo chiều chuyển động đó.
import { type ClipDef, poseAt } from "./clipKeys";
import { type PoseOverride, type PoseResult, type PoseState, evalPose } from "./pose";
import { type Q, type V3, add, dot, flat, len, lerp3, norm, qdot, qneg, scale, sub } from "./poseMath";
import { type Rig, type Side, SIDES } from "./rig";

export const CLIP_FPS = 60;

/** Dưới tốc độ này (m/s) thì cạnh sắc theo tham số tư thế, trên SPEED_FULL thì theo hẳn chiều chuyển động. */
const SPEED_MIN = 1.5;
const SPEED_FULL = 4;
/** Số mẫu nhìn tới và nhìn lại khi tính hướng cạnh sắc tự động. */
const EDGE_AHEAD = 4;
const EDGE_BACK = 3;
/** Cạnh sắc bắt đầu quay theo chiều chém từ chừng này giây trước khoảng gây sát thương (và nhả sau đó). */
const EDGE_RAMP = 0.08;

export interface ClipFrame {
  t: number;
  local: Q[];
  hipsPos: V3;
  res: PoseResult;
}

/** Chẩn đoán một clip để soi khi chỉnh số. */
export interface ClipDiag {
  name: string;
  maxWristBend: number;
  maxWristTwist: number;
  /** Thời điểm cổ tay xoắn nhiều nhất. */
  maxWristTwistAt: number;
  /** Cổ chân thấp nhất so với mặt đất ở tư thế đứng (mét, âm là lún). */
  ankleMin: number;
  /** Tốc độ mũi kiếm lớn nhất từng bên (m/s) và thời điểm. */
  tipPeak: { l: [number, number]; r: [number, number] };
  /** Mỗi mẫu: thời điểm, tốc độ mũi kiếm trái, phải. */
  tipSpeed: [number, number, number][];
}

export interface SampledClip {
  frames: ClipFrame[];
  diag: ClipDiag;
}

function chordMid(r: PoseResult, rig: Rig, s: Side): V3 {
  const wrist = r.globalPos[s === "l" ? rig.idx.lHand : rig.idx.rHand]!;
  return lerp3(wrist, r.tip[s], 0.5);
}

/** Vận tốc theo sai phân trung tâm của chuỗi điểm (clip lặp thì quấn vòng). */
export function velocities(pts: V3[], dt: number, loop: boolean): V3[] {
  const n = pts.length;
  return pts.map((_, i) => {
    let a = i - 1;
    let b = i + 1;
    if (loop) {
      // Mẫu cuối trùng mẫu đầu nên vòng qua bỏ một mẫu.
      if (a < 0) a = n - 2;
      if (b > n - 1) b = 1;
    } else {
      a = Math.max(0, a);
      b = Math.min(n - 1, b);
    }
    const steps = loop ? 2 : b - a;
    return steps > 0 ? scale(sub(pts[b]!, pts[a]!), 1 / (steps * dt)) : [0, 0, 0];
  });
}

/** Khoảng gây sát thương (giây) dùng để bật cạnh sắc tự động, như trong HERO_CLIP_EVENTS. */
export interface EdgeWindow {
  start: number;
  end: number;
}

/** Mức bật cạnh sắc tự động tại t: 1 trong khoảng gây sát thương, tăng dần EDGE_RAMP giây trước đó. */
function edgeGate(t: number, windows: EdgeWindow[] | undefined): number {
  if (!windows || !windows.length) return 1;
  let g = 0;
  for (const w of windows) {
    if (t >= w.start && t <= w.end) return 1;
    if (t < w.start) g = Math.max(g, 1 - (w.start - t) / EDGE_RAMP);
    else g = Math.max(g, 1 - (t - w.end) / EDGE_RAMP);
  }
  return Math.max(0, g);
}

export function sampleClip(rig: Rig, clip: ClipDef, overrideAt?: (u: number) => PoseOverride, windows?: EdgeWindow[]): SampledClip {
  const n = Math.max(1, Math.round(clip.duration * CLIP_FPS));
  const dt = clip.duration / n;
  const run = (edges?: Partial<Record<Side, V3>>[]): ClipFrame[] => {
    const state: PoseState = { phi: {}, psi: {} };
    const out: ClipFrame[] = [];
    for (let f = 0; f <= n; f++) {
      const t = f * dt;
      const tt = clip.loop && f === n ? 0 : t;
      if (edges) state.edgeWorld = edges[f]!;
      const res = evalPose(rig, poseAt(clip, tt), overrideAt ? overrideAt(tt / clip.duration) : undefined, state);
      out.push({ t, local: res.local, hipsPos: res.hipsPos, res });
    }
    return out;
  };
  let frames = run();
  if (clip.autoEdge) {
    // Hướng cạnh sắc mong muốn ở mỗi mẫu là tổng vận tốc (đã bỏ thành phần dọc lưỡi) của vài mẫu tới và
    // vài mẫu vừa qua, mỗi vận tốc nhân với bình phương độ lớn của nó. Đoạn vung nhanh vì vậy lấn át đoạn lấy đà chậm:
    // lúc lấy đà cạnh sắc đã quay sẵn về phía sắp chém, không phải lật nửa vòng ngay khung ra đòn.
    const edges: Partial<Record<Side, V3>>[] = frames.map(() => ({}));
    const m = frames.length;
    for (const s of SIDES) {
      const hand = s === "l" ? rig.idx.lHand : rig.idx.rHand;
      const vel = velocities(frames.map((fr) => chordMid(fr.res, rig, s)), dt, clip.loop);
      const bls = frames.map((fr) => norm(sub(fr.res.tip[s], fr.res.globalPos[hand]!)));
      frames.forEach((fr, i) => {
        const bl = bls[i]!;
        let acc: V3 = [0, 0, 0];
        let peak = 0;
        for (let k = -EDGE_BACK; k <= EDGE_AHEAD; k++) {
          let j = i + k;
          if (clip.loop) j = ((j % (m - 1)) + (m - 1)) % (m - 1);
          else if (j < 0 || j >= m) continue;
          const v = flat(vel[j]!, bl);
          const sp = len(v);
          peak = Math.max(peak, sp);
          acc = add(acc, scale(v, sp * sp));
        }
        const w = Math.min(1, Math.max(0, (peak - SPEED_MIN) / (SPEED_FULL - SPEED_MIN))) * edgeGate(fr.t, windows);
        if (w <= 0 || len(acc) < 1e-6) return;
        const base = flat(fr.res.edge[s], bl);
        edges[i]![s] = norm(add(scale(norm(base), 1 - w), scale(norm(acc), w)));
      });
    }
    frames = run(edges);
  }
  // Giữ dấu quaternion liền mạch để nội suy không quay đường xa.
  for (let f = 1; f < frames.length; f++) {
    const prev = frames[f - 1]!.local;
    frames[f]!.local = frames[f]!.local.map((q, i) => (qdot(prev[i]!, q) < 0 ? qneg(q) : q));
  }
  return { frames, diag: diagnose(rig, clip, frames) };
}

function diagnose(rig: Rig, clip: ClipDef, frames: ClipFrame[]): ClipDiag {
  const d: ClipDiag = {
    name: clip.name,
    maxWristBend: 0,
    maxWristTwist: 0,
    maxWristTwistAt: 0,
    ankleMin: 9,
    tipPeak: { l: [0, 0], r: [0, 0] },
    tipSpeed: [],
  };
  let prev: PoseResult | null = null;
  for (const { t, res } of frames) {
    d.maxWristBend = Math.max(d.maxWristBend, res.wristBend.l, res.wristBend.r);
    const tw = Math.max(Math.abs(res.wristTwist.l), Math.abs(res.wristTwist.r));
    if (tw > d.maxWristTwist) {
      d.maxWristTwist = tw;
      d.maxWristTwistAt = t;
    }
    const ank = Math.min(dot(res.globalPos[rig.idx.lFoot]!, rig.up), dot(res.globalPos[rig.idx.rFoot]!, rig.up)) - rig.footBase.l[1];
    d.ankleMin = Math.min(d.ankleMin, ank);
    if (prev) {
      const vl = len(sub(res.tip.l, prev.tip.l)) * CLIP_FPS;
      const vr = len(sub(res.tip.r, prev.tip.r)) * CLIP_FPS;
      d.tipSpeed.push([t, vl, vr]);
      if (vl > d.tipPeak.l[0]) d.tipPeak.l = [vl, t];
      if (vr > d.tipPeak.r[0]) d.tipPeak.r = [vr, t];
    }
    prev = res;
  }
  return d;
}

export interface EdgeCheck {
  /** Số mẫu trong khoảng gây sát thương có lưỡi kiếm chuyển động đủ nhanh, và số mẫu cạnh sắc dẫn trước. */
  samples: number;
  good: number;
  /** Góc lệch trung bình (độ) giữa pháp tuyến cạnh sắc và vận tốc điểm giữa lưỡi. */
  meanAngle: number;
}

/**
 * Kiểm cạnh sắc dẫn trước: ở mỗi mẫu trong các khoảng [start, end], với từng kiếm tham gia, so pháp tuyến
 * cạnh sắc với vận tốc điểm giữa lưỡi (bỏ thành phần dọc lưỡi). Mẫu có tốc độ dưới minSpeed thì bỏ qua.
 */
export function checkEdges(
  rig: Rig,
  sc: SampledClip,
  loop: boolean,
  windows: { start: number; end: number; blades: Side[] }[],
  maxAngle = 35,
  minSpeed = 2,
): EdgeCheck {
  const dt = sc.frames.length > 1 ? sc.frames[1]!.t - sc.frames[0]!.t : 1;
  let samples = 0;
  let good = 0;
  let sum = 0;
  for (const s of SIDES) {
    const vel = velocities(sc.frames.map((f) => f.res.mid[s]), dt, loop);
    sc.frames.forEach((f, i) => {
      if (!windows.some((w) => w.blades.includes(s) && f.t >= w.start - 1e-9 && f.t <= w.end + 1e-9)) return;
      const bl = norm(sub(f.res.tip[s], f.res.globalPos[s === "l" ? rig.idx.lHand : rig.idx.rHand]!));
      const v = flat(vel[i]!, bl);
      if (len(v) < minSpeed) return;
      const e = norm(flat(f.res.edge[s], bl));
      const ang = (Math.acos(Math.min(1, Math.max(-1, dot(e, norm(v))))) * 180) / Math.PI;
      samples++;
      sum += ang;
      if (ang < maxAngle) good++;
    });
  }
  return { samples, good, meanAngle: samples ? sum / samples : 0 };
}
