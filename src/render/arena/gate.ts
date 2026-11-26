// Cổng sang phòng kế ở giữa tường +Z, dựng từ model của bộ đạo cụ chủ đề:
//   forest, sunken: vòm đá và hai cánh cổng gỗ (mẫu Meshy, cánh là hai nửa của một mẫu cổng gỗ, gốc ở bản
//          lề). Mở: hai cánh xoay ra sau quanh bản lề.
//   crystal: vòm đá (mẫu Meshy), song chắn là phần sáng của cụm tinh thể. Mở: mũi tinh thể lún xuống.
// Khung vòm là thin instance chung lô với đạo cụ phòng; cánh và song là lưới riêng để diễn khi mở.
// doorOpen: lòng cổng cháy lửa theo màu cổng của chủ đề (texture lưỡi lửa cuộn của FireKit), quầng trên
// vòm, vũng sáng trên sàn trước cửa và vệt sáng chảy từ người chơi tới cửa. Sang phòng mới thì dựng lại, đóng.
import { Constants } from "@babylonjs/core/Engines/constants";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { BaseTexture } from "@babylonjs/core/Materials/Textures/baseTexture";
import type { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import type { InstancedMesh } from "@babylonjs/core/Meshes/instancedMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import type { ChapterTheme } from "../../data/chapters";
import { FIRE_LAYER } from "../fx/fireShaders";
import type { FireKit, FirePalette } from "../fx/fireKit";
import { MeshBatch, trs } from "./meshBatch";
import { DOOR_COLOR } from "./mood";
import { createPathFlowTexture, createPathMaskTexture, drawPathFlow, seeded } from "./textures";
import type { PropInstances } from "./themeKit";

/** Thời gian song chắn lún hoặc cánh cổng mở, giây. */
const OPEN_SECONDS = 0.9;
/** Chiều cao lòng cổng. */
const GATE_H = 3.3;
/** Nửa bề rộng lòng cổng. */
const GATE_HW = 1.45;
/** Tỉ lệ khung vòm (vòm gốc rộng 4.2 m, lòng khoảng 3 m). */
const FRAME_SCALE = 1.06;

const M = new Matrix();

export class Gate {
  private readonly scene: Scene;
  private readonly root: TransformNode;
  private readonly doorMat: StandardMaterial;
  private readonly pathMat: StandardMaterial;
  private readonly glowSrc: Mesh;
  private readonly path: Mesh;
  private readonly flowTex: DynamicTexture;
  private readonly maskTex: DynamicTexture;
  /** Cánh cổng (xoay) hoặc song tinh thể (lún). */
  private leaves: { mesh: Mesh; dir: number }[] = [];
  private bars: Mesh[] = [];
  private readonly fire: FireKit;
  private portalPalette: FirePalette;
  /** Lửa trong lòng cổng (chỉ có khi cổng mở). */
  private portal: Mesh | null = null;
  private glows: InstancedMesh[] = [];
  private present = false;
  private wallLine = 0;
  /** -1 là đóng, từ 0 trở lên là số giây từ lúc mở. */
  private openT = -1;
  private readonly door = new Vector3();
  private time = 0;

  constructor(scene: Scene, glowTex: BaseTexture, fire: FireKit) {
    this.scene = scene;
    this.fire = fire;
    this.root = new TransformNode("gate", scene);
    this.portalPalette = paletteOf(DOOR_COLOR);

    const dm = new StandardMaterial("doorGlowMat", scene);
    dm.disableLighting = true;
    dm.diffuseColor = Color3.Black();
    dm.specularColor = Color3.Black();
    dm.emissiveColor = DOOR_COLOR.scale(0.85);
    dm.opacityTexture = glowTex;
    dm.alphaMode = Constants.ALPHA_ADD;
    dm.disableDepthWrite = true;
    dm.backFaceCulling = false;
    dm.fogEnabled = false;
    dm.zOffset = -1;
    this.doorMat = dm;
    this.glowSrc = CreatePlane("doorGlow", { size: 1 }, scene);
    this.glowSrc.material = dm;
    this.glowSrc.position.y = -500;
    this.glowSrc.isVisible = false;
    this.glowSrc.isPickable = false;
    this.glowSrc.alwaysSelectAsActiveMesh = true;

    this.maskTex = createPathMaskTexture(scene);
    this.flowTex = createPathFlowTexture(scene);
    const pm = new StandardMaterial("doorPathMat", scene);
    pm.disableLighting = true;
    pm.diffuseColor = Color3.Black();
    pm.specularColor = Color3.Black();
    // Texture phát sáng được cộng vào emissiveColor: để màu gốc đen, độ sáng chỉnh bằng level.
    pm.emissiveColor = Color3.Black();
    this.flowTex.level = 0.75;
    pm.emissiveTexture = this.flowTex;
    pm.opacityTexture = this.maskTex;
    pm.alphaMode = Constants.ALPHA_ADD;
    pm.disableDepthWrite = true;
    pm.backFaceCulling = false;
    pm.fogEnabled = false;
    pm.zOffset = -2;
    this.pathMat = pm;
    // Dải phẳng gốc ở đầu gần (z = 0), kéo dài theo +Z cục bộ; co giãn scaling.z theo quãng đường.
    this.path = CreateGround("doorPath", { width: 1, height: 1 }, scene);
    this.path.position.z = 0.5;
    this.path.bakeCurrentTransformIntoVertices();
    this.path.material = pm;
    this.path.isPickable = false;
    this.path.parent = this.root;
    this.path.setEnabled(false);
  }

  /** Màu cổng mở (quầng, vũng sáng, vệt dẫn, lửa lòng cổng) theo chủ đề. */
  setColor(c: Color3): void {
    if (this.doorMat.isFrozen) this.doorMat.unfreeze();
    this.doorMat.emissiveColor = c.scale(0.85);
    drawPathFlow(this.flowTex, [c.r, c.g, c.b]);
    this.portalPalette = paletteOf(c);
  }

  /**
   * Dựng lại cho phòng mới: cổng đóng. present = false (phòng boss) hoặc chưa có bộ đạo cụ thì không có cổng.
   * Khung vòm được thêm vào inst (người gọi commit sau).
   */
  setRoom(wallLine: number, present: boolean, inst: PropInstances | null, theme: ChapterTheme, seed: number): void {
    this.clearRoom();
    this.present = present;
    this.wallLine = wallLine;
    this.openT = -1;
    if (!present || !inst) return;
    const z = wallLine;
    const k = FRAME_SCALE;
    inst.add("gate_frame", trs(0, 0, z, 0, Math.PI, 0, k, k * 0.95, k, M));
    // Ngưỡng tối sau cổng không cần: sau vòm là đá, cây, nước của chủ đề.
    if (theme === "crystal") {
      // Song chắn: các mũi tinh thể phát sáng (phần sáng của khóa shard), mỗi vật liệu một lưới gộp.
      const pieces = inst.pieces("shard").filter((p) => p.kind === "glow" || p.kind === "texGlow");
      if (!pieces.length) return;
      const shard = inst.part("shard")!;
      const sh = Math.max(0.01, shard.max.y - shard.min.y);
      const sw = Math.max(0.01, shard.max.x - shard.min.x, shard.max.z - shard.min.z);
      const rnd = seeded(seed);
      const mats: Matrix[] = [];
      for (let i = 0; i < 6; i++) {
        const x = -GATE_HW + 0.25 + (i / 5) * (GATE_HW * 2 - 0.5) + (rnd() - 0.5) * 0.15;
        const h = 2.2 + rnd() * 1.2 - Math.abs(x) * 0.4;
        const w = 0.45 + rnd() * 0.15;
        mats.push(trs(x, -0.1, (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.25, rnd() * 6, (rnd() - 0.5) * 0.25, w / sw, h / sh, w / sw, new Matrix()));
      }
      for (const p of pieces) {
        const b = new MeshBatch();
        for (const m of mats) b.add(p.vd, m, { r: 1, g: 1, b: 1 });
        const bars = b.build(`gateBars_${p.kind}`, this.scene);
        if (!bars) continue;
        bars.material = p.material;
        bars.unfreezeWorldMatrix();
        bars.parent = this.root;
        bars.position.set(0, 0, z);
        this.bars.push(bars);
      }
      return;
    }
    // Chiều xoay để đầu cánh đi về phía sau cổng (+Z), xa khỏi sân.
    for (const [key, dir] of [["gate_left", 1], ["gate_right", -1]] as const) {
      const part = inst.part(key);
      if (!part) continue;
      for (const p of inst.pieces(key)) {
        const m = new Mesh(`${key}_${p.kind}`, this.scene);
        p.vd.applyToMesh(m, false);
        m.material = p.material;
        m.isPickable = false;
        m.parent = this.root;
        // Khung xoay 180 độ quanh Y (mặt trước nhìn về phía camera) nên bản lề đổi bên.
        m.position.set(-part.pivot.x * k, part.pivot.y * k * 0.95, z - part.pivot.z * k);
        m.rotation.y = Math.PI;
        m.scaling.set(k, k * 0.95, k);
        this.leaves.push({ mesh: m, dir });
      }
    }
  }

  /** Ẩn hoặc hiện cả cổng (lúc ở trại lửa). */
  setEnabled(on: boolean): void {
    this.root.setEnabled(on);
  }

  get isOpen(): boolean {
    return this.openT >= 0;
  }

  /** Mở cổng. (x, z) là điểm cửa của sim, nơi người chơi bước vào. */
  open(x: number, z: number): void {
    if (!this.present || this.openT >= 0) return;
    this.openT = 0;
    this.door.set(x, 0, z);
    const L = this.wallLine;
    const portal = this.fire.createFire("doorPortal", this.scene, [{ x: 0, w: GATE_HW * 2.4, y: 0, h: GATE_H * 1.15, layer: FIRE_LAYER.portal, seed: 0.37 }], this.portalPalette);
    portal.parent = this.root;
    portal.position.set(0, 0.05, L + 0.35);
    this.fire.setIntensity(portal, 0);
    this.portal = portal;
    const halo = this.glowInst("doorHalo", 0, GATE_H * 0.6, L - 0.4, 5.5, 5);
    halo.billboardMode = TransformNode.BILLBOARDMODE_ALL;
    const pool = this.glowInst("doorPool", x, 0.05, Math.min(z, L - 0.6), 6.5, 5);
    pool.rotation.x = Math.PI / 2;
    this.glows.push(halo, pool);
    this.glowSrc.visibility = 0;
  }

  /** Mỗi khung: diễn cánh cổng mở hoặc song tinh thể lún, ánh cổng nhịp đập, vệt sáng tới cửa. */
  update(dt: number, focus: { x: number; z: number } | null): void {
    this.time += dt;
    if (this.openT < 0) return;
    this.openT += dt;
    const t = this.openT;
    const u = Math.min(1, t / OPEN_SECONDS);
    // Rung nhẹ rồi chuyển động nhanh dần, chậm lại cuối.
    const e = u < 1 ? u * u * (3 - 2 * u) : 1;
    for (const l of this.leaves) l.mesh.rotation.y = Math.PI + l.dir * e * 1.75 + Math.sin(t * 60) * 0.02 * (1 - u);
    for (const bar of this.bars) {
      if (!bar.isEnabled()) continue;
      bar.position.y = -u * u * (GATE_H + 0.6);
      bar.position.x = Math.sin(t * 70) * 0.05 * (1 - u);
      if (u >= 1) bar.setEnabled(false);
    }
    const fade = Math.min(1, t / 0.7);
    const pulse = 0.85 + 0.15 * Math.sin(this.time * 3.2);
    this.glowSrc.visibility = fade * pulse;
    if (this.portal) this.fire.setIntensity(this.portal, fade * (0.9 + 0.1 * Math.sin(this.time * 2.3)));
    this.updatePath(dt, focus, Math.min(1, Math.max(0, (t - 0.35) / 0.6)));
  }

  private updatePath(dt: number, focus: { x: number; z: number } | null, fade: number): void {
    const p = this.path;
    if (!focus || fade <= 0) {
      p.setEnabled(false);
      return;
    }
    const tx = this.door.x;
    const tz = this.door.z + 0.4;
    let dx = tx - focus.x;
    let dz = tz - focus.z;
    const dist = Math.hypot(dx, dz);
    const lead = 0.9;
    const len = dist - lead;
    if (len < 1.2) {
      p.setEnabled(false);
      return;
    }
    dx /= dist;
    dz /= dist;
    p.setEnabled(true);
    p.position.set(focus.x + dx * lead, 0.045, focus.z + dz * lead);
    p.rotation.y = Math.atan2(dx, dz);
    p.scaling.set(1.5, 1, len);
    p.visibility = fade;
    // Mũi nhọn giữ cỡ cố định theo mét và chảy về phía cửa.
    this.flowTex.vScale = len / 1.6;
    this.flowTex.vOffset -= dt * 0.9;
  }

  private glowInst(name: string, x: number, y: number, z: number, sx: number, sy: number): InstancedMesh {
    const g = this.glowSrc.createInstance(name);
    g.parent = this.root;
    g.position.set(x, y, z);
    g.scaling.set(sx, sy, 1);
    g.isPickable = false;
    return g;
  }

  private clearRoom(): void {
    for (const b of this.bars) b.dispose();
    this.bars = [];
    for (const l of this.leaves) l.mesh.dispose();
    this.leaves = [];
    for (const g of this.glows) g.dispose();
    this.glows = [];
    this.portal?.dispose();
    this.portal = null;
    this.path.setEnabled(false);
    this.flowTex.vOffset = 0;
  }

  dispose(): void {
    this.clearRoom();
    this.path.dispose();
    this.glowSrc.dispose();
    this.doorMat.dispose();
    this.pathMat.dispose();
    this.flowTex.dispose();
    this.maskTex.dispose();
    this.root.dispose();
  }
}

/** Dải màu lửa lòng cổng từ màu cổng. */
function paletteOf(c: Color3): FirePalette {
  return {
    edge: [c.r * 0.3, c.g * 0.3, c.b * 0.3],
    mid: [c.r * 1.15, c.g * 1.15, c.b * 1.15],
    core: [0.6 + c.r * 0.75, 0.6 + c.g * 0.75, 0.6 + c.b * 0.75],
  };
}
