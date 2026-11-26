// Nướng AnimationGroup của Babylon thành mảng số lấy mẫu 60 lần mỗi giây, để bộ trộn tư thế tự đặt
// khung hình theo thời gian sim (không phụ thuộc đồng hồ animation của scene).
import type { AnimationGroup } from "@babylonjs/core/Animations/animationGroup";
import type { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";

export const BAKE_FPS = 60;

/** 0 là xoay (4 số mỗi khung), 1 là vị trí, 2 là co giãn (3 số mỗi khung). */
export type TrackKind = 0 | 1 | 2;

export interface BakedTrack {
  /** Tên node đích (xương). Bộ trộn tự ánh xạ sang node của từng bản sao. */
  target: string;
  kind: TrackKind;
  data: Float32Array;
}

export interface BakedClip {
  name: string;
  /** Số khung đã lấy mẫu (khung cuối ứng với duration). */
  frames: number;
  duration: number;
  tracks: BakedTrack[];
}

const KIND_BY_PROP: Record<string, TrackKind | undefined> = {
  rotationQuaternion: 0,
  position: 1,
  scaling: 2,
};

/** Lấy mẫu mọi track xoay, vị trí, co giãn của group. Track nhắm vào thứ khác bị bỏ qua. */
export function bakeGroup(group: AnimationGroup, name = group.name): BakedClip {
  const first = group.targetedAnimations[0];
  const fps = first ? first.animation.framePerSecond : BAKE_FPS;
  const duration = Math.max(1 / BAKE_FPS, (group.to - group.from) / fps);
  const frames = Math.max(2, Math.round(duration * BAKE_FPS) + 1);
  const tracks: BakedTrack[] = [];
  for (const ta of group.targetedAnimations) {
    const kind = KIND_BY_PROP[ta.animation.targetProperty];
    const target = ta.target as TransformNode | null;
    if (kind === undefined || !target || typeof target.name !== "string") continue;
    const stride = kind === 0 ? 4 : 3;
    const data = new Float32Array(frames * stride);
    for (let k = 0; k < frames; k++) {
      const frame = group.from + Math.min(duration, k / BAKE_FPS) * fps;
      const v = ta.animation.evaluate(frame) as Quaternion | Vector3;
      const o = k * stride;
      data[o] = v.x;
      data[o + 1] = v.y;
      data[o + 2] = v.z;
      if (kind === 0) data[o + 3] = (v as Quaternion).w;
    }
    tracks.push({ target: target.name, kind, data });
  }
  return { name, frames, duration, tracks };
}

/** Thư viện clip đã nướng, tra theo tên. */
export class ClipLibrary {
  private readonly byName = new Map<string, BakedClip>();

  add(clip: BakedClip): void {
    this.byName.set(clip.name, clip);
  }

  get(name: string): BakedClip | undefined {
    return this.byName.get(name);
  }

  all(): Iterable<BakedClip> {
    return this.byName.values();
  }
}
