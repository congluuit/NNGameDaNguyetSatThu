// Dựng AnimationGroup của Babylon từ dữ liệu clip tự soạn. Lấy mẫu tư thế 60 lần mỗi giây (sampleClip),
// mỗi xương một track quaternion (giá trị cục bộ glTF, gắn vào TransformNode mà loader glTF tạo cho
// xương), thêm một track vị trí cho Hips.
import { Animation } from "@babylonjs/core/Animations/animation";
import { AnimationGroup } from "@babylonjs/core/Animations/animationGroup";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Skeleton } from "@babylonjs/core/Bones/skeleton";
import type { Scene } from "@babylonjs/core/scene";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { ClipDef } from "./clipKeys";
import type { PoseOverride } from "./pose";
import type { Q } from "./poseMath";
import { type RestBone, type Rig, buildRig } from "./rig";
import { CLIP_FPS, type ClipDiag, sampleClip } from "./sampleClip";
import { HERO_CLIP_EVENTS } from "./clipEvents";

export { CLIP_FPS, type ClipDiag } from "./sampleClip";

/** Đọc thế nghỉ của bộ xương (ma trận rest của Bone là TRS gốc của node glTF). */
export function restBonesFromSkeleton(skeleton: Skeleton): RestBone[] {
  const bones = skeleton.bones;
  return bones.map((b) => {
    const s = new Vector3();
    const r = new Quaternion();
    const t = new Vector3();
    b.getRestMatrix().decompose(s, r, t);
    const parent = b.getParent();
    return { name: b.name, parent: parent ? bones.indexOf(parent) : -1, t: [t.x, t.y, t.z], q: [r.x, r.y, r.z, r.w] };
  });
}

interface LegSource {
  rot: Map<number, Animation>;
  hipsPos: Animation | undefined;
  from: number;
  to: number;
}

const LEG_BONES = /(Hips|UpLeg|Leg|Foot|ToeBase|Toe_End)$/;

function legSource(rig: Rig, nodes: (TransformNode | null)[], group: AnimationGroup): LegSource {
  const rot = new Map<number, Animation>();
  let hipsPos: Animation | undefined;
  for (const ta of group.targetedAnimations) {
    const i = nodes.indexOf(ta.target as TransformNode);
    if (i < 0 || !LEG_BONES.test(rig.bones[i]!.name)) continue;
    if (ta.animation.targetProperty === "rotationQuaternion") rot.set(i, ta.animation);
    if (ta.animation.targetProperty === "position" && i === rig.idx.hips) hipsPos = ta.animation;
  }
  return { rot, hipsPos, from: group.from, to: group.to };
}

function overrideAt(src: LegSource, u: number): PoseOverride {
  const frame = src.from + (src.to - src.from) * u;
  const local = new Map<number, Q>();
  for (const [i, a] of src.rot) {
    const q = a.evaluate(frame) as Quaternion;
    local.set(i, [q.x, q.y, q.z, q.w]);
  }
  const hp = src.hipsPos ? (src.hipsPos.evaluate(frame) as Vector3) : new Vector3(0, 1, 0);
  return { hipsPos: [hp.x, hp.y, hp.z], local };
}

export interface HeroClipSet {
  rig: Rig;
  groups: AnimationGroup[];
  diag: ClipDiag[];
}

/**
 * Dựng các clip tự soạn thành AnimationGroup. existing là các group đã nạp sẵn từ file (để mượn chân
 * của clip Meshy khi clip có legsFrom).
 */
export function buildHeroClips(scene: Scene, skeleton: Skeleton, clips: ClipDef[], existing: AnimationGroup[]): HeroClipSet {
  const rig = buildRig(restBonesFromSkeleton(skeleton));
  const nodes = skeleton.bones.map((b) => b.getTransformNode());
  // Chỉ ghi track cho xương có tên Mixamo (xương phụ Bone_xxx đứng yên theo cha như các clip Meshy).
  const animated = rig.bones.map((b, i) => (b.name.startsWith("mixamorig:") && nodes[i] ? i : -1)).filter((i) => i >= 0);
  const groups: AnimationGroup[] = [];
  const diag: ClipDiag[] = [];
  for (const clip of clips) {
    const src = clip.legsFrom ? existing.find((g) => g.name === clip.legsFrom) : undefined;
    const legs = src ? legSource(rig, nodes, src) : undefined;
    const sc = sampleClip(rig, clip, legs ? (u) => overrideAt(legs, u) : undefined, HERO_CLIP_EVENTS[clip.name]?.hits);
    const group = new AnimationGroup(clip.name, scene);
    const loopMode = Animation.ANIMATIONLOOPMODE_CYCLE;
    for (const i of animated) {
      const a = new Animation(`${clip.name}:${rig.bones[i]!.name}`, "rotationQuaternion", CLIP_FPS, Animation.ANIMATIONTYPE_QUATERNION, loopMode);
      a.setKeys(sc.frames.map((f, k) => ({ frame: k, value: new Quaternion(f.local[i]![0], f.local[i]![1], f.local[i]![2], f.local[i]![3]) })));
      group.addTargetedAnimation(a, nodes[i]);
    }
    const hp = new Animation(`${clip.name}:hipsPos`, "position", CLIP_FPS, Animation.ANIMATIONTYPE_VECTOR3, loopMode);
    hp.setKeys(sc.frames.map((f, k) => ({ frame: k, value: new Vector3(f.hipsPos[0], f.hipsPos[1], f.hipsPos[2]) })));
    group.addTargetedAnimation(hp, nodes[rig.idx.hips]);
    group.normalize(0, sc.frames.length - 1);
    groups.push(group);
    diag.push(sc.diag);
  }
  return { rig, groups, diag };
}
