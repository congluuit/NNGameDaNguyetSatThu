// Quản lý viền mực cho nhân vật và quái, ba chế độ đổi lúc chạy:
//   "off"  không viền.
//   "hull" lưới viền lật mặt (mỗi lưới thêm một lượt vẽ, nét dày đều theo mét).
//   "post" hậu xử lý dò cạnh trên một texture riêng chỉ chứa nhân vật.
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Color4 } from "@babylonjs/core/Maths/math.color";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { InstancedMesh } from "@babylonjs/core/Meshes/instancedMesh";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { buildHullTemplate, createInkHullMaterial } from "./inkHull";
import { InkPost } from "./inkPost";

export type OutlineMode = "off" | "hull" | "post";

export const OUTLINE_MODES: readonly OutlineMode[] = ["off", "hull", "post"];

export function parseOutlineMode(v: string | null | undefined): OutlineMode | null {
  return v === "off" || v === "hull" || v === "post" ? v : null;
}

/** Bộ màu viền dùng chung. "armor" là viền thép sáng của quái còn giáp, "rage" là viền đỏ của boss cuồng nộ. */
export type InkStyle = "ink" | "armor" | "rage";

/** Độ dày viền lưới, mét. Camera đặt cách khoảng 20 m nên tương đương 2 đến 3 điểm ảnh ở 1080p. */
const HULL_WIDTH = 0.028;

export class OutlineManager {
  private readonly scene: Scene;
  private mode: OutlineMode = "off";
  private readonly hulls = new Set<AbstractMesh>();
  private readonly templates = new Map<number, Mesh>();
  private readonly mats: Record<InkStyle, ShaderMaterial>;
  private readonly post: InkPost;

  constructor(scene: Scene, camera: Camera, mode: OutlineMode) {
    this.scene = scene;
    this.mats = {
      ink: createInkHullMaterial(scene, "inkHull", new Color4(0.02, 0.015, 0.02, 1), HULL_WIDTH),
      armor: createInkHullMaterial(scene, "inkHullArmor", new Color4(0.62, 0.86, 0.9, 1), HULL_WIDTH * 1.9),
      rage: createInkHullMaterial(scene, "inkHullRage", new Color4(0.9, 0.06, 0.05, 1), HULL_WIDTH * 2.2),
    };
    this.post = new InkPost(scene, camera);
    this.setMode(mode);
  }

  getMode(): OutlineMode {
    return this.mode;
  }

  setMode(mode: OutlineMode): void {
    this.mode = mode;
    for (const h of this.hulls) h.setEnabled(mode === "hull");
    this.post.setActive(mode === "post");
  }

  material(style: InkStyle): ShaderMaterial {
    return this.mats[style];
  }

  /**
   * Thêm viền cho một lưới có thể có xương. Bản viền là con của lưới gốc nên đi theo và tự hủy cùng.
   * Hình học viền dùng chung giữa các bản sao có cùng hình học gốc.
   */
  addMesh(src: Mesh, style: InkStyle = "ink"): Mesh | null {
    this.post.track(src);
    const geomId = src.geometry ? src.geometry.uniqueId : -1;
    let tpl = this.templates.get(geomId);
    if (!tpl) {
      const built = buildHullTemplate(src, this.scene);
      if (!built) return null;
      tpl = built;
      this.templates.set(geomId, tpl);
    }
    // Cùng cha và cùng biến đổi cục bộ với lưới gốc (không làm con của lưới gốc: lưới da của glTF
    // không dùng ma trận thế giới của chính nó theo cách thông thường).
    const hull = tpl.clone(`${src.name}_ink`, src.parent, true);
    hull.position.copyFrom(src.position);
    hull.rotationQuaternion = src.rotationQuaternion ? src.rotationQuaternion.clone() : null;
    hull.rotation.copyFrom(src.rotation);
    hull.scaling.copyFrom(src.scaling);
    src.onDisposeObservable.addOnce(() => hull.dispose());
    // Lưới glTF có chiều mặt ngược với lưới dựng tay; viền phải theo đúng chiều của lưới gốc.
    hull.sideOrientation = src.sideOrientation;
    hull.skeleton = src.skeleton;
    hull.numBoneInfluencers = src.numBoneInfluencers;
    // Ma trận tư thế gốc của lưới da (model xuất từ FBX có nút cha phóng 100 lần và lưới mang tư thế 0,01):
    // thiếu nó thì xương tính lệch, viền phình to gấp trăm lần.
    hull.updatePoseMatrix(src.getPoseMatrix());
    // ShaderMaterial chỉ nạp ma trận xương khi vật liệu đổi so với lượt vẽ trước. Hai viền da liền nhau
    // dùng chung vật liệu thì viền sau mượn xương của viền trước (viền boss từng phình to cả sân).
    if (src.skeleton) hull.onBeforeRenderObservable.add(() => this.scene.resetCachedMaterial());
    hull.material = this.mats[style];
    hull.alwaysSelectAsActiveMesh = src.alwaysSelectAsActiveMesh;
    hull.isPickable = false;
    this.register(hull);
    return hull;
  }

  /**
   * Bỏ khuôn viền dựng cho hình học của src. Gọi trước khi hủy một lưới có hình học dùng riêng (hình tạm),
   * nếu không khuôn nằm lại trong scene mãi (mỗi lần sinh nhân vật mới thêm một lưới).
   */
  releaseTemplate(src: Mesh): void {
    const id = src.geometry ? src.geometry.uniqueId : -1;
    const tpl = this.templates.get(id);
    if (!tpl) return;
    tpl.dispose();
    this.templates.delete(id);
  }

  /** Lưới viền gốc (tắt) cho một lưới gốc instance: sau đó tạo instance của nó cho từng thực thể. */
  hullSourceFor(src: Mesh): Mesh | null {
    const tpl = buildHullTemplate(src, this.scene);
    if (!tpl) return null;
    tpl.material = this.mats.ink;
    tpl.sideOrientation = src.sideOrientation;
    tpl.setEnabled(true);
    return tpl;
  }

  /** Đăng ký instance viền (để bật tắt theo chế độ) và instance thân (để dò cạnh). */
  addInstance(hull: InstancedMesh | null, body: AbstractMesh): void {
    this.post.track(body);
    if (hull) this.register(hull);
  }

  /** Đưa lưới vào lượt dò cạnh mà không tạo viền lưới (lưới phụ nhỏ như mắt). */
  trackForPost(mesh: AbstractMesh): void {
    this.post.track(mesh);
  }

  private register(hull: AbstractMesh): void {
    this.hulls.add(hull);
    hull.setEnabled(this.mode === "hull");
    hull.onDisposeObservable.addOnce(() => this.hulls.delete(hull));
  }

  dispose(): void {
    this.post.dispose();
    for (const t of this.templates.values()) t.dispose();
    this.templates.clear();
    for (const m of Object.values(this.mats)) m.dispose();
  }
}
