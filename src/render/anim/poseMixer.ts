// Bộ trộn tư thế cho một bản sao model: lấy mẫu clip đã nướng tại thời điểm bất kỳ, trộn từ tư thế
// chụp lại lúc chuyển clip sang clip mới, rồi ghi thẳng vào node xương. Xương không có track trong clip
// đang phát thì trở về thế nghỉ, để clip Meshy (có track cho xương phụ) không để lại dấu.
import { Quaternion } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { BAKE_FPS, type BakedClip, type TrackKind } from "./bakedClip";

interface Slot {
  node: TransformNode;
  kind: TrackKind;
  offset: number;
}

const STRIDE = [4, 3, 3] as const;

export class PoseMixer {
  private readonly slots: Slot[] = [];
  private readonly rest: Float32Array;
  private readonly target: Float32Array;
  private readonly snap: Float32Array;
  private readonly out: Float32Array;
  /** Với mỗi clip: chỉ số slot của từng track (-1 nếu bản sao này không có node đó). */
  private readonly clipSlots = new Map<BakedClip, Int32Array>();
  private fadeTime = 0;
  private fadeDur = 0;
  private hasOutput = false;

  constructor(clips: Iterable<BakedClip>, findNode: (name: string) => TransformNode | undefined) {
    const index = new Map<string, number>();
    let size = 0;
    const list = [...clips];
    for (const clip of list) {
      for (const t of clip.tracks) {
        const key = `${t.kind}:${t.target}`;
        if (index.has(key)) continue;
        const node = findNode(t.target);
        if (!node) continue;
        index.set(key, this.slots.length);
        this.slots.push({ node, kind: t.kind, offset: size });
        size += STRIDE[t.kind];
      }
    }
    this.rest = new Float32Array(size);
    this.target = new Float32Array(size);
    this.snap = new Float32Array(size);
    this.out = new Float32Array(size);
    for (const s of this.slots) {
      const o = s.offset;
      const n = s.node;
      if (s.kind === 0) {
        const q = n.rotationQuaternion ?? Quaternion.FromEulerVector(n.rotation);
        this.rest.set([q.x, q.y, q.z, q.w], o);
      } else {
        const v = s.kind === 1 ? n.position : n.scaling;
        this.rest.set([v.x, v.y, v.z], o);
      }
      if (s.kind === 0 && !n.rotationQuaternion) n.rotationQuaternion = new Quaternion();
    }
    for (const clip of list) {
      const map = new Int32Array(clip.tracks.length);
      clip.tracks.forEach((t, i) => {
        map[i] = index.get(`${t.kind}:${t.target}`) ?? -1;
      });
      this.clipSlots.set(clip, map);
    }
  }

  /** Bắt đầu chuyển sang clip khác: chụp tư thế đang hiện để trộn dần trong fadeSec giây. */
  transition(fadeSec: number): void {
    if (!this.hasOutput || fadeSec <= 0) {
      this.fadeDur = 0;
      return;
    }
    this.snap.set(this.out);
    this.fadeTime = 0;
    this.fadeDur = fadeSec;
  }

  /**
   * Đặt tư thế theo clip tại thời điểm time (giây, ở tốc độ gốc của clip). dt là thời gian thật của khung,
   * dùng để tiến phần trộn chuyển tiếp (truyền 0 khi đang dừng hình).
   */
  evaluate(clip: BakedClip, time: number, loop: boolean, dt: number): void {
    const map = this.clipSlots.get(clip);
    if (!map) return;
    this.sample(clip, map, time, loop);
    let w = 1;
    if (this.fadeDur > 0) {
      this.fadeTime += Math.max(0, dt);
      const u = Math.min(1, this.fadeTime / this.fadeDur);
      w = u * u * (3 - 2 * u);
      if (u >= 1) this.fadeDur = 0;
    }
    if (w >= 1) this.out.set(this.target);
    else this.mix(w);
    this.hasOutput = true;
    this.apply();
  }

  private sample(clip: BakedClip, map: Int32Array, time: number, loop: boolean): void {
    this.target.set(this.rest);
    const last = clip.frames - 1;
    let t = loop ? time % clip.duration : Math.min(time, clip.duration);
    if (t < 0) t = loop ? t + clip.duration : 0;
    const f = Math.min(last, t * BAKE_FPS);
    const i0 = Math.floor(f);
    const i1 = Math.min(last, i0 + 1);
    const u = f - i0;
    const tgt = this.target;
    for (let k = 0; k < clip.tracks.length; k++) {
      const slot = map[k]!;
      if (slot < 0) continue;
      const track = clip.tracks[k]!;
      const o = this.slots[slot]!.offset;
      const d = track.data;
      if (track.kind === 0) {
        const a = i0 * 4;
        const b = i1 * 4;
        lerpQuat(d, a, d, b, u, tgt, o);
      } else {
        const a = i0 * 3;
        const b = i1 * 3;
        tgt[o] = d[a]! + (d[b]! - d[a]!) * u;
        tgt[o + 1] = d[a + 1]! + (d[b + 1]! - d[a + 1]!) * u;
        tgt[o + 2] = d[a + 2]! + (d[b + 2]! - d[a + 2]!) * u;
      }
    }
  }

  private mix(w: number): void {
    const { snap, target, out } = this;
    for (const s of this.slots) {
      const o = s.offset;
      if (s.kind === 0) lerpQuat(snap, o, target, o, w, out, o);
      else
        for (let i = 0; i < 3; i++) out[o + i] = snap[o + i]! + (target[o + i]! - snap[o + i]!) * w;
    }
  }

  private apply(): void {
    const out = this.out;
    for (const s of this.slots) {
      const o = s.offset;
      const n = s.node;
      if (s.kind === 0) n.rotationQuaternion!.set(out[o]!, out[o + 1]!, out[o + 2]!, out[o + 3]!);
      else if (s.kind === 1) n.position.set(out[o]!, out[o + 1]!, out[o + 2]!);
      else n.scaling.set(out[o]!, out[o + 1]!, out[o + 2]!);
    }
  }
}

/** Nội suy quaternion kiểu nlerp, tự đổi dấu để đi đường ngắn. */
function lerpQuat(a: ArrayLike<number>, ia: number, b: ArrayLike<number>, ib: number, u: number, out: Float32Array, io: number): void {
  const ax = a[ia]!, ay = a[ia + 1]!, az = a[ia + 2]!, aw = a[ia + 3]!;
  let bx = b[ib]!, by = b[ib + 1]!, bz = b[ib + 2]!, bw = b[ib + 3]!;
  if (ax * bx + ay * by + az * bz + aw * bw < 0) {
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }
  const x = ax + (bx - ax) * u;
  const y = ay + (by - ay) * u;
  const z = az + (bz - az) * u;
  const w = aw + (bw - aw) * u;
  const len = Math.hypot(x, y, z, w) || 1;
  out[io] = x / len;
  out[io + 1] = y / len;
  out[io + 2] = z / len;
  out[io + 3] = w / len;
}
