// Hiển thị người chơi: hình tạm (capsule đỏ thẫm) trong lúc model nạp, rồi thay bằng model thật có bộ
// điều khiển animation suy từ trạng thái sim.
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCapsule } from "@babylonjs/core/Meshes/Builders/capsuleBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import type { Entity, PlayerEntity } from "../../sim/core/entity";
import { PoseMixer } from "../anim/poseMixer";
import { HeroGear } from "../hero/gearView";
import { HeroAnimator } from "../hero/heroAnimator";
import type { HeroInstance, HeroTemplate } from "../hero/heroAsset";
import { EntityMarkers, type Markers } from "../markers";
import { createToonMaterial } from "../materials/toon";
import type { OutlineManager } from "../outline/outline";
import type { ShadowManager } from "../shadows";
import { FLASH_SECONDS, type EntityView } from "./types";

const PLACEHOLDER_HEIGHT = 1.8;
const DROP_HEIGHT = 14;
const DROP_SECONDS = 0.42;
const LAND_SECONDS = 0.28;

export interface HeroViewDeps {
  scene: Scene;
  outline: OutlineManager;
  markers: Markers;
  shadows: ShadowManager;
}

export class HeroView implements EntityView {
  readonly root: TransformNode;
  private readonly deps: HeroViewDeps;
  private readonly body: TransformNode;
  private readonly marks: EntityMarkers;
  private placeholder: Mesh[] = [];
  private placeholderMats: StandardMaterial[] = [];
  private model: HeroInstance | null = null;
  private animator: HeroAnimator | null = null;
  /** Ngoại hình theo trang bị (màu lưỡi, ánh sáng, áo, đai, bùa). */
  private gear: HeroGear | null = null;
  private flashLeft = 0;
  /** Màn nhảy xuống lúc vào trận: thời gian đã trôi (giây), âm là không diễn. */
  private dropT = -1;
  private onLand: (() => void) | null = null;

  /** template có sẵn (model đã nạp) thì dựng thẳng model, không qua hình tạm. */
  constructor(deps: HeroViewDeps, e: PlayerEntity, template: HeroTemplate | null = null) {
    this.deps = deps;
    this.root = new TransformNode(`ent_${e.id}`, deps.scene);
    this.body = new TransformNode(`ent_${e.id}_body`, deps.scene);
    this.body.parent = this.root;
    this.marks = new EntityMarkers(deps.markers, this.root, Math.max(0.45, e.radius), PLACEHOLDER_HEIGHT);
    if (template) this.setModel(template);
    else this.buildPlaceholder(e);
  }

  /** Thay hình tạm bằng model thật. */
  setModel(template: HeroTemplate): void {
    if (this.model) return;
    this.disposePlaceholder();
    const inst = template.instantiate();
    inst.root.parent = this.body;
    for (const mesh of inst.meshes) {
      this.deps.outline.addMesh(mesh);
      this.deps.shadows.addCaster(mesh);
      mesh.overlayColor = new Color3(1, 0.86, 0.84);
      mesh.overlayAlpha = 0.85;
    }
    this.model = inst;
    this.animator = new HeroAnimator(new PoseMixer(template.clips.all(), inst.findNode), template.clips);
    this.gear = new HeroGear(this.deps.scene, inst, this.root, this.deps.outline);
    this.gear.onWeaponChange = () => this.animator?.showGuard();
  }

  /** Ngoại hình theo trang bị (null khi còn hình tạm), vfx đọc qua ViewApi.getGear. */
  get gearView(): HeroGear | null {
    return this.gear;
  }

  /** Nhân vật rơi từ trên cao xuống rồi tiếp đất (lúc vào trận). onLand gọi đúng lúc chạm đất. */
  playDrop(onLand?: () => void): void {
    this.dropT = 0;
    this.onLand = onLand ?? null;
    this.body.position.y = DROP_HEIGHT;
  }

  /** Bỏ màn nhảy xuống (nếu đang diễn), đứng ngay trên đất. Không gọi onLand. */
  cancelDrop(): void {
    this.dropT = -1;
    this.onLand = null;
    this.body.position.y = 0;
    this.body.scaling.set(1, 1, 1);
  }

  private updateDrop(dt: number): void {
    if (this.dropT < 0) return;
    this.dropT += dt;
    const t = this.dropT / DROP_SECONDS;
    if (t < 1) {
      // Rơi nhanh dần, hơi thu người lại theo chiều dọc.
      this.body.position.y = DROP_HEIGHT * (1 - t * t);
      this.body.scaling.set(0.94, 1.08, 0.94);
      return;
    }
    const s = (this.dropT - DROP_SECONDS) / LAND_SECONDS;
    if (this.onLand) {
      this.onLand();
      this.onLand = null;
    }
    this.body.position.y = 0;
    if (s >= 1) {
      this.body.scaling.set(1, 1, 1);
      this.dropT = -1;
      return;
    }
    // Nhún xuống lúc chạm đất rồi bật lại.
    const squash = Math.sin(s * Math.PI) * 0.16;
    this.body.scaling.set(1 + squash * 0.6, 1 - squash, 1 + squash * 0.6);
  }

  /** Co-op: hiện vòng ấn màu của người chơi dưới chân (EntityViews bật khi có từ hai người chơi). */
  coopRing = false;

  update(e: Entity, alpha: number, dt: number): void {
    if (e.kind !== "player") return;
    this.updateDrop(dt);
    this.marks.update(dt, false, false);
    this.marks.setSeal(this.coopRing ? e.playerId : -1, e.action === "dead");
    if (this.animator) this.animator.update(e, alpha, dt);
    else this.posePlaceholder(e);
    this.gear?.update(dt, e);
    this.updateFlash(dt);
  }

  flash(): void {
    this.flashLeft = FLASH_SECONDS;
    this.setOverlay(true);
  }

  beginCorpse(): void {}

  updateCorpse(): boolean {
    return false;
  }

  dispose(): void {
    this.marks.dispose();
    this.gear?.dispose();
    this.model?.dispose();
    this.disposePlaceholder();
    this.root.dispose(false, false);
  }

  private disposePlaceholder(): void {
    for (const m of this.placeholder) {
      this.deps.outline.releaseTemplate(m);
      m.dispose();
    }
    for (const m of this.placeholderMats) m.dispose();
    this.placeholder = [];
    this.placeholderMats = [];
  }

  private updateFlash(dt: number): void {
    if (this.flashLeft <= 0) return;
    this.flashLeft -= dt;
    if (this.flashLeft <= 0) this.setOverlay(false);
  }

  private setOverlay(on: boolean): void {
    const meshes = this.model ? this.model.meshes : this.placeholder;
    for (const m of meshes) m.renderOverlay = on;
  }

  private buildPlaceholder(e: PlayerEntity): void {
    const scene = this.deps.scene;
    const r = Math.max(0.3, e.radius);
    const bodyMat = createToonMaterial(scene, `ph_hero_${e.id}`, null, new Color3(0.55, 0.06, 0.1));
    const trimMat = createToonMaterial(scene, `ph_heroTrim_${e.id}`, null, new Color3(0.78, 0.8, 0.86));
    const capsule = CreateCapsule(`ent_${e.id}_ph`, { radius: r * 0.8, height: PLACEHOLDER_HEIGHT, tessellation: 16, subdivisions: 2 }, scene);
    capsule.material = bodyMat;
    capsule.position.y = PLACEHOLDER_HEIGHT / 2;
    capsule.parent = this.body;
    const nose = CreateBox(`ent_${e.id}_phNose`, { width: 0.16, height: 0.16, depth: 0.5 }, scene);
    nose.material = trimMat;
    nose.position.set(0, PLACEHOLDER_HEIGHT * 0.62, r * 0.8);
    nose.parent = this.body;
    this.placeholder = [capsule, nose];
    this.placeholderMats = [bodyMat, trimMat];
    this.deps.outline.addMesh(capsule);
  }

  /** Hình tạm diễn bằng biến đổi đơn giản: chúi về trước khi ra đòn, nghiêng khi chạy. */
  private posePlaceholder(p: PlayerEntity): void {
    const busy = p.action === "attack" || p.action === "skill" || p.action === "dash";
    const lean = busy ? 0.35 : Math.min(0.2, Math.hypot(p.vx, p.vz) * 0.03);
    this.body.rotation.x += (lean - this.body.rotation.x) * 0.3;
    this.body.rotation.z = p.action === "dead" ? Math.PI / 2 : 0;
  }
}
