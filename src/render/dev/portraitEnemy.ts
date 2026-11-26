// Chế độ quái của trang chụp chân dung (portraitShot.html?who=enemy&arch=<loại>): nạp model quái đúng đường
// game nạp (manifest, gộp lưới da, vật liệu chia bậc, tông theo chapter), đặt tư thế ở một khung của clip
// rồi tính tâm khung và độ rộng khung theo bảng ENEMY_FRAMING. Ảnh ra dùng cho Codex và cut-in boss
// (public/assets/codex/<loại>.webp), chụp hàng loạt bằng tools/ui/capture_codex.py.
import type { AnimationGroup } from "@babylonjs/core/Animations/animationGroup";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { EnemyAssets } from "../enemies/enemyAssets";

/**
 * Cách khung một loại quái.
 *   clip: khóa clip trong manifest (idle, windup, strike...), at: vị trí trong clip (0 đầu, 1 cuối).
 *   anchor: "head" lấy tâm theo xương đầu (cận mặt và ngực), "box" lấy theo khung bao (thấy cả thân).
 *   cy: độ cao tâm khung, tỉ lệ chiều cao khung bao (anchor box) hoặc dời thêm so với đầu (anchor head).
 *   span: bề cao nhìn thấy, tỉ lệ chiều cao khung bao. yaw, pitch: độ, như tham số chung của trang.
 *   dx: dời tâm khung sang phải màn hình, tỉ lệ chiều cao (bù vũ khí, khiên chìa một bên).
 */
export interface EnemyFraming {
  clip: string;
  at: number;
  anchor: "head" | "box";
  cy: number;
  span: number;
  yaw: number;
  pitch: number;
  dx?: number;
  /** Cường độ đèn chính, đèn trời riêng (model tối như Mộc Ma cần sáng hơn). */
  key?: number;
  amb?: number;
}

const HEAD = (span: number, cy = 0.06, yaw = 22, pitch = 4): EnemyFraming => ({ clip: "idle", at: 0.3, anchor: "head", cy, span, yaw, pitch });
const BODY = (span: number, cy = 0.5, yaw = 28, pitch = 10): EnemyFraming => ({ clip: "idle", at: 0.3, anchor: "box", cy, span, yaw, pitch });

/**
 * Bảng khung từng loại quái. Thiếu loại thì dùng BODY(1.1). Model chibi đầu to, xương đầu đặt ở cổ, nên cy
 * dương (tâm khung cao hơn xương đầu) và span chừng 0,7 là thấy trọn đầu và ngực.
 */
export const ENEMY_FRAMING: Record<string, EnemyFraming> = {
  // Chương 1: Rừng Rễ Đen.
  swarm: { ...BODY(0.78, 0.6), clip: "windup", at: 0.32 },
  shooter: { ...HEAD(0.72), clip: "windup", at: 0.45 },
  charger: { ...HEAD(0.72, 0.09), clip: "windup", at: 0.3 },
  elite: { ...HEAD(0.68, 0.09, 18), clip: "windup", at: 0.35 },
  boss: { ...BODY(0.6, 0.7, 18, 4), key: 6, amb: 2.2 },
  // Chương 2: Hang Tinh Thể.
  spore: BODY(1.15, 0.5, 20, 12),
  crawler: { ...BODY(1.6, 0.5, 34, 22), clip: "windup", at: 0.3 },
  shardling: BODY(0.95, 0.52, 22, 8),
  leaper: { ...BODY(1.0, 0.6, 12, 10), key: 2.6, amb: 1.1 },
  golem: HEAD(0.66, 0.08, 20, 0),
  geomancer: { ...HEAD(0.8, 0.1), clip: "windup", at: 0.5 },
  elite2: { ...HEAD(0.66, 0.05, 18), clip: "windup", at: 0.3 },
  boss2: { ...HEAD(0.64, 0.09, 18, 2), clip: "windup", at: 0.3 },
  // Chương 3: Thành Chìm.
  drowned: HEAD(0.72),
  harpooner: { ...HEAD(0.72), clip: "windup", at: 0.3 },
  shieldGuard: HEAD(0.76, 0.09, 36),
  bloater: BODY(1.0, 0.55, 22, 8),
  tidecaller: BODY(1.0, 0.5, 22, 8),
  elite3: { ...HEAD(0.64, 0.05, 18), clip: "windup", at: 0.3 },
  boss3: HEAD(0.52, 0.08, 16, 0),
};

export interface EnemySubject {
  root: TransformNode;
  meshes: Mesh[];
  /** Gọi trước mỗi khung (giữ tư thế). */
  pose(): void;
  framing: EnemyFraming;
}

/** Lấy số từ URL, ghi đè giá trị trong bảng (để thử khung nhanh). */
function override(f: EnemyFraming, params: URLSearchParams): EnemyFraming {
  const out = { ...f };
  const n = (k: keyof EnemyFraming): void => {
    const v = Number(params.get(k));
    if (params.has(k) && Number.isFinite(v)) (out as unknown as Record<string, number>)[k] = v;
  };
  n("at");
  n("cy");
  n("span");
  n("yaw");
  n("pitch");
  n("dx");
  const clip = params.get("eclip");
  if (clip) out.clip = clip;
  const anchor = params.get("anchor");
  if (anchor === "head" || anchor === "box") out.anchor = anchor;
  return out;
}

/** Nạp một loại quái như game và đặt nó vào cảnh ở gốc tọa độ, mặt nhìn +Z. */
export async function loadEnemySubject(scene: Scene, arch: string, params: URLSearchParams): Promise<EnemySubject> {
  const assets = new EnemyAssets(scene, "assets/enemies/", true);
  await assets.ensure([arch]);
  const resolved = assets.resolve(arch);
  if (!resolved) throw new Error(`Không có model cho quái "${arch}"`);
  const inst = resolved.template.instantiate();
  if (resolved.look.scale !== 1) inst.root.scaling.scaleInPlace(resolved.look.scale);
  const framing = override(ENEMY_FRAMING[arch] ?? BODY(1.1), params);
  const group: AnimationGroup | undefined = inst.clips.get(framing.clip) ?? inst.clips.get("idle");
  let frame = 0;
  if (group) {
    frame = group.from + (group.to - group.from) * Math.min(1, Math.max(0, framing.at));
    group.start(false, 1, group.from, group.to, false);
    group.goToFrame(frame);
    group.pause();
  }
  return {
    root: inst.root,
    meshes: inst.meshes,
    framing,
    pose: () => group?.goToFrame(frame),
  };
}

/** Khung bao thế giới của các lưới (đã tính xương). */
export function worldBox(meshes: readonly AbstractMesh[]): { min: Vector3; max: Vector3 } {
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const m of meshes) {
    m.computeWorldMatrix(true);
    m.refreshBoundingInfo({ applySkeleton: true });
    const b = m.getBoundingInfo().boundingBox;
    min.minimizeInPlace(b.minimumWorld);
    max.maximizeInPlace(b.maximumWorld);
  }
  return { min, max };
}

/**
 * Vị trí xương đầu (thế giới) của model quái: tìm trong bộ xương của các lưới da (tên chứa head, bỏ xương
 * đuôi như head_end). Nút thường có chữ head trong tên lại là lưới đầu đặt gốc ở chân nên không dùng.
 */
export function findHead(meshes: readonly Mesh[]): { pos: Vector3; name: string } | undefined {
  for (const m of meshes) {
    const sk = m.skeleton;
    if (!sk) continue;
    sk.prepare(true);
    const bone = sk.bones.find((b) => /head/i.test(b.name) && !/(end|top|nub)/i.test(b.name));
    if (!bone) continue;
    const node = bone.getTransformNode();
    const pos = node ? node.getAbsolutePosition().clone() : bone.getAbsolutePosition(m);
    return { pos, name: bone.name };
  }
  return undefined;
}

/**
 * Tâm khung và bề cao nhìn thấy (mét) theo bảng khung. anchor head mà không thấy xương đầu thì
 * lấy điểm 85% chiều cao khung bao.
 */
export function enemyFrame(subj: EnemySubject): { target: Vector3; span: number; headName: string } {
  const { min, max } = worldBox(subj.meshes);
  const h = Math.max(0.2, max.y - min.y);
  const f = subj.framing;
  const cx = (min.x + max.x) / 2;
  const cz = (min.z + max.z) / 2;
  let target: Vector3;
  let headName = "(khung bao)";
  if (f.anchor === "head") {
    const head = findHead(subj.meshes);
    // Xương đầu nằm ngoài khung bao (lỗi dữ liệu) thì lấy điểm 85% chiều cao.
    const ok = head && head.pos.y > min.y + h * 0.3 && head.pos.y <= max.y + 0.05 * h;
    const p = ok ? head.pos : new Vector3(cx, min.y + h * 0.85, cz);
    if (ok) headName = head.name;
    target = new Vector3(p.x, p.y + f.cy * h, p.z);
  } else {
    target = new Vector3(cx, min.y + f.cy * h, cz);
  }
  target.x += (f.dx ?? 0) * h;
  return { target, span: f.span * h, headName };
}
