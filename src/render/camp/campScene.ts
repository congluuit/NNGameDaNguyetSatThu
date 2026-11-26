// Cảnh trại lửa (sảnh chính): khoảnh đất giữa rừng tối, đống lửa, ba góc chức năng có nhân vật phụ (lò rèn
// của Lão Khấu, sạp hàng của Mụ Xích, bệ ấn của Tịch Nguyệt), lều và cờ hội, cây khô, đá, nấm phát sáng, rừng
// thông xa chìm vào sương, vầng trăng khuyết đỏ mờ sau rặng cây. Đạo cụ và nhân vật là model thật CC0
// (campKit.ts, campNpcs.ts); đất, trời, trăng, sương, lửa vẫn dựng tại chỗ.
// Ánh sáng: lửa ấm (PointLight không đổ bóng) làm điểm nhấn, trăng bạc lạnh và trời xanh đen yếu.
// Dựng khi vào trại, hủy sạch khi rời (lưới, vật liệu, texture, đèn) và trả lại tông sáng cũ. Model nạp bất
// đồng bộ: cảnh giữ tối cho tới khi nạp xong (tối đa ASSET_WAIT giây) rồi mới sáng dần, nên không thấy món
// hiện lên giữa chừng.
import type { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Constants } from "@babylonjs/core/Engines/constants";
import type { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import type { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import type { Material } from "@babylonjs/core/Materials/material";
import type { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { BaseTexture } from "@babylonjs/core/Materials/Textures/baseTexture";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import type { NpcId } from "../../data/story";
import { MeshBatch, freezeStatic } from "../arena/meshBatch";
import { createGlowTexture } from "../arena/textures";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { createToonMaterial } from "../materials/toon";
import { buildHullTemplate, createInkHullMaterial } from "../outline/inkHull";
import type { FireKit } from "../fx/fireKit";
import { CampFire, fireFlicker } from "./campFire";
import { MOON, buildBackdrop, buildGround, buildMist, unlit } from "./campEnv";
import { KitBatch, campAtlasUrl, loadCampKit, type CampKit } from "./campKit";
import { CampNpc, loadNpcTemplate } from "./campNpcs";
import { FIRE_POS, FORGE_POS, NPC_SPOTS, buildCampProps, type CampBatches } from "./campProps";
import { createCampGroundTexture, createMoonTexture } from "./campTextures";

/** Tông sáng riêng của trại lửa. */
export const CAMP_MOOD = {
  clear: new Color4(0.03, 0.035, 0.055, 1),
  fogDensity: 0.042,
  hemiDiffuse: new Color3(0.5, 0.6, 0.88),
  hemiGround: new Color3(0.1, 0.06, 0.06),
  hemiIntensity: 0.66,
  /** Trăng bạc lạnh chiếu chéo từ trước bên phải, cùng phía lửa (bóng đổ ra sau bên trái, chỗ đất tối). */
  sunDiffuse: new Color3(0.72, 0.8, 1),
  sunIntensity: 0.95,
  sunDirection: new Vector3(-0.5, -0.8, 0.5),
  /** Mũ nấm, quầng nấm. */
  coldGlow: new Color3(0.36, 0.56, 0.95),
  /** Than hồng, đèn lồng. */
  warmGlow: new Color3(1, 0.5, 0.18),
  /** Thời gian cảnh sáng dần lúc mới vào (giây). Che luôn khung đầu lúc shader nhân vật còn biên dịch. */
  fadeSeconds: 0.9,
};

/** Nửa cạnh khung chiếu bóng của trại. */
export const CAMP_SHADOW_EXTENT = 7;
interface SavedMood {
  clear: Color4;
  fogColor: Color3;
  fogDensity: number;
  fogMode: number;
  hemiDiffuse: Color3;
  hemiGround: Color3;
  hemiIntensity: number;
  sunDiffuse: Color3;
  sunIntensity: number;
  sunDirection: Vector3;
  sunPosition: Vector3;
}

/** Chờ model nạp tối đa bao lâu (giây) trước khi cứ sáng cảnh lên (mạng chậm, file lỗi). */
const ASSET_WAIT = 6;

/** Lia camera về nhân vật phụ: tốc độ (1/giây), phần xoay điểm nhìn về phía nhân vật, phần nâng, phần tiến lại gần. */
export const NPC_FOCUS = { sharpness: 4, pan: 0.42, lift: 0.15, zoom: 0.1 };

/** Đèn lò rèn: chỉ chiếu đất, đạo cụ và thợ rèn (không đổi shader của nhân vật chính), nhịp theo lửa. */
const FORGE_LIGHT = { color: new Color3(1, 0.42, 0.14), intensity: 1.5, range: 3.6 };

/** Màu nhân với texture của món mẫu Meshy (hạ sáng, ngả lạnh nhẹ cho hợp đêm trăng). */
const CAMP_PROP_TINT = new Color3(0.8, 0.78, 0.84);

/** Độ dày viền mực của nhân vật phụ (mét), bằng viền của nhân vật chính. */
const NPC_INK_WIDTH = 0.028;

/** Vị trí màn hình (px CSS trong canvas). */
export interface ScreenPoint {
  x: number;
  y: number;
}

export class CampScene {
  /** Mặt đất nhận bóng (đăng ký vào ShadowManager). */
  readonly ground: Mesh;
  /** Hoàn thành khi đạo cụ và nhân vật phụ đã dựng xong (hoặc nạp lỗi và đã bỏ qua). */
  readonly ready: Promise<void>;
  private readonly scene: Scene;
  private readonly hemi: HemisphericLight;
  private readonly sun: DirectionalLight;
  private readonly saved: SavedMood;
  private readonly fire: CampFire;
  private readonly meshes: Mesh[] = [];
  private readonly materials: Material[] = [];
  private readonly textures: BaseTexture[] = [];
  /** Vật liệu tĩnh: đóng băng sau khi cảnh đã sáng hẳn và shader đã biên dịch. */
  private readonly freezable: Material[] = [];
  private readonly warmMat: StandardMaterial;
  private readonly mist: Mesh;
  private readonly ink: ShaderMaterial;
  private readonly npcs = new Map<NpcId, CampNpc>();
  private readonly hullTemplates: Mesh[] = [];
  /** Viền mực của các lô đạo cụ mẫu Meshy (tắt ở mức chất lượng thấp cùng trang trí nặng). */
  private readonly propInk: Mesh[] = [];
  private decor = true;
  private readonly propMats: { solid: Material; warm: Material; cold: Material; decal: Material; shade: Material };
  private time = 0;
  /** Thời gian tính cho lúc sáng dần (chỉ chạy khi model đã nạp xong hoặc hết hạn chờ). */
  private fadeTime = 0;
  private fade = 0;
  private freezeIn = -1;
  private loaded = false;
  private disposed = false;
  private focusId: NpcId | null = null;
  private focusW = 0;
  private readonly focusPos = new Vector3();
  private readonly tmp = new Vector3();
  private readonly tris = { props: 0, npcs: 0 };
  private readonly forgeLight: PointLight;

  constructor(scene: Scene, lights: { hemi: HemisphericLight; sun: DirectionalLight }, kit: FireKit, decor: boolean) {
    this.scene = scene;
    this.hemi = lights.hemi;
    this.sun = lights.sun;
    this.saved = this.saveMood();
    this.applyMood(0);

    const glowTex = createGlowTexture(scene);
    const groundTex = createCampGroundTexture(scene);
    const moonTex = createMoonTexture(scene);
    this.textures.push(glowTex, groundTex, moonTex);

    // Đèn lửa tạo trước vật liệu để shader biên dịch một lần là đủ đèn.
    this.fire = new CampFire(scene, FIRE_POS.x, FIRE_POS.z, glowTex, kit);
    this.forgeLight = new PointLight("campForgeLight", new Vector3(FORGE_POS.x, FORGE_POS.y, FORGE_POS.z), scene);
    this.forgeLight.diffuse = FORGE_LIGHT.color.clone();
    this.forgeLight.specular = Color3.Black();
    this.forgeLight.range = FORGE_LIGHT.range;
    this.forgeLight.intensity = 0;
    this.forgeLight.shadowEnabled = false;

    const groundMat = new StandardMaterial("campGroundMat", scene);
    groundMat.diffuseTexture = groundTex;
    groundMat.specularColor = Color3.Black();
    this.ground = buildGround(scene);
    this.ground.material = groundMat;
    this.forgeLight.includedOnlyMeshes = [this.ground];

    // Đạo cụ: màu đỉnh của model (đã hạ tông lúc dựng asset), sáng tối chia bậc.
    const propMat = createToonMaterial(scene, "campPropMat", null, new Color3(0.84, 0.82, 0.88));
    const coldMat = unlit(scene, "campColdGlowMat");
    coldMat.emissiveColor = CAMP_MOOD.coldGlow.clone();
    this.warmMat = unlit(scene, "campWarmGlowMat");
    this.warmMat.emissiveColor = CAMP_MOOD.warmGlow.clone();
    // Ngọn nến, than, kính đèn mỏng: vẽ cả hai mặt cho khỏi mất mặt khi nhìn chéo.
    coldMat.backFaceCulling = this.warmMat.backFaceCulling = false;
    const decalMat = unlit(scene, "campDecalMat");
    decalMat.opacityTexture = glowTex;
    decalMat.alphaMode = Constants.ALPHA_ADD;
    decalMat.disableDepthWrite = true;
    decalMat.backFaceCulling = false;
    decalMat.zOffset = -1;
    decalMat.fogEnabled = false;
    // Bóng tiếp đất: đĩa mờ trộn tối thường (màu đen, độ đục theo texture quầng).
    const shadeMat = unlit(scene, "campShadeMat");
    shadeMat.emissiveColor = Color3.Black();
    shadeMat.opacityTexture = glowTex;
    shadeMat.alpha = 0.55;
    shadeMat.disableDepthWrite = true;
    shadeMat.backFaceCulling = false;
    shadeMat.zOffset = -1;
    this.propMats = { solid: propMat, warm: this.warmMat, cold: coldMat, decal: decalMat, shade: shadeMat };
    this.ink = createInkHullMaterial(scene, "campNpcInk", new Color4(0.02, 0.015, 0.02, 1), NPC_INK_WIDTH);

    const skyMat = unlit(scene, "campSkyMat");
    skyMat.fogEnabled = false;
    skyMat.backFaceCulling = false;
    const sky = buildBackdrop(scene, CAMP_MOOD.clear);
    sky.material = skyMat;
    // Trời vẽ trước mọi thứ đục, không ghi độ sâu.
    skyMat.disableDepthWrite = true;

    const moonMat = unlit(scene, "campMoonMat");
    moonMat.emissiveColor = new Color3(0.9, 0.38, 0.36);
    moonMat.emissiveTexture = moonTex;
    moonMat.opacityTexture = moonTex;
    moonMat.alphaMode = Constants.ALPHA_ADD;
    moonMat.disableDepthWrite = true;
    moonMat.fogEnabled = false;
    const moon = CreatePlane("campMoon", { size: MOON.size }, scene);
    moon.position.set(MOON.x, MOON.y, MOON.z);
    moon.material = moonMat;
    freezeStatic(moon);

    this.mist = buildMist(scene, kit);

    this.meshes.push(this.ground, sky, moon, this.mist);
    this.materials.push(groundMat, propMat, coldMat, this.warmMat, decalMat, shadeMat, skyMat, moonMat, this.ink);
    this.freezable.push(groundMat, propMat, coldMat, decalMat, shadeMat, skyMat, moonMat);
    this.setDecor(decor);

    this.ready = this.loadAssets().finally(() => {
      this.loaded = true;
    });
  }

  /** Nạp bộ đạo cụ và ba nhân vật song song; món nào lỗi thì bỏ qua món đó. */
  private async loadAssets(): Promise<void> {
    const scene = this.scene;
    const props = loadCampKit(scene).then(
      (kit) => {
        if (!this.disposed) this.buildProps(kit);
      },
      (err: unknown) => console.warn("[render] Không nạp được đạo cụ trại lửa.", err),
    );
    const npcs = NPC_SPOTS.map(async (spot) => {
      const tpl = await loadNpcTemplate(scene, spot.id);
      if (!tpl || this.disposed) return;
      const npc = new CampNpc(scene, tpl, spot, this.ink, this.hullTemplates);
      this.npcs.set(spot.id, npc);
      if (spot.id === "smith") this.forgeLight.includedOnlyMeshes.push(...npc.root.getChildMeshes(false).filter((m) => m.material !== this.ink));
    });
    await Promise.all([props, ...npcs]);
    for (const n of this.npcs.values()) {
      for (const m of n.root.getChildMeshes(false)) if (m.material !== this.ink) this.tris.npcs += m.getTotalIndices() / 3;
    }
  }

  private buildProps(kit: CampKit): void {
    const tex = Array.from({ length: kit.atlasCount }, () => new KitBatch());
    const bt: CampBatches = { solid: new KitBatch(), tex, warm: new KitBatch(), cold: new KitBatch(), decal: new MeshBatch(), shade: new MeshBatch() };
    buildCampProps(kit, bt);
    const pm = this.propMats;
    const mk = (b: KitBatch | MeshBatch, name: string, mat: Material): Mesh | null => {
      const m = b.build(name, this.scene);
      if (!m) return null;
      m.material = mat;
      this.meshes.push(m);
      this.tris.props += m.getTotalIndices() / 3;
      if (mat === pm.solid) this.forgeLight.includedOnlyMeshes.push(m);
      return m;
    };
    mk(bt.shade, "campShade", pm.shade);
    mk(bt.solid, "campProps", pm.solid);
    // Món mẫu Meshy: mỗi atlas một lô, vật liệu chia bậc giữ texture vẽ, hạ sáng cho hợp đêm, viền mực như
    // nhân vật (một lưới viền tĩnh cho cả lô).
    tex.forEach((b, k) => {
      const t = new Texture(campAtlasUrl(k), this.scene, false, false, Texture.TRILINEAR_SAMPLINGMODE);
      t.anisotropicFilteringLevel = 4;
      const mat = createToonMaterial(this.scene, `campTexProps${k}`, t, CAMP_PROP_TINT.clone());
      mat.specularColor = Color3.Black();
      this.textures.push(t);
      this.materials.push(mat);
      this.freezable.push(mat);
      const m = mk(b, `campTexProps${k}`, mat);
      if (!m) return;
      this.forgeLight.includedOnlyMeshes.push(m);
      const hull = buildHullTemplate(m, this.scene);
      if (!hull) return;
      hull.material = this.ink;
      hull.setEnabled(this.decor);
      freezeStatic(hull);
      this.meshes.push(hull);
      this.propInk.push(hull);
    });
    mk(bt.warm, "campWarmGlow", pm.warm);
    mk(bt.cold, "campColdGlow", pm.cold);
    mk(bt.decal, "campDecals", pm.decal);
  }

  /** Bật, tắt trang trí nặng (tàn lửa bay, khói, sương trôi, viền mực đạo cụ). */
  setDecor(on: boolean): void {
    this.decor = on;
    this.fire.setDecor(on);
    this.mist.setEnabled(on);
    for (const h of this.propInk) h.setEnabled(on);
  }

  /** Đạo cụ và nhân vật phụ đã dựng xong chưa. */
  get isLoaded(): boolean {
    return this.loaded;
  }

  /** Các nhân vật phụ đang đứng trong trại (thiếu model thì không có trong danh sách). */
  npcIds(): NpcId[] {
    return [...this.npcs.keys()];
  }

  /**
   * Lia camera nhẹ về phía một nhân vật phụ (dời điểm nhìn một phần, sáp lại gần), nhân vật diễn động tác
   * chào một lần. null là trả camera về khung trại. Camera trượt mượt, không giật.
   */
  focusNpc(id: NpcId | null): void {
    if (id !== null) {
      const spot = NPC_SPOTS.find((s) => s.id === id);
      if (!spot) return;
      this.focusPos.set(spot.x, spot.height * 0.62, spot.z);
      if (id !== this.focusId) this.npcs.get(id)?.playGesture();
    }
    this.focusId = id;
  }

  get focusedNpc(): NpcId | null {
    return this.focusId;
  }

  /**
   * Vị trí trên màn hình (px CSS trong canvas, theo khung vừa vẽ) của điểm ngay trên đầu nhân vật phụ, để ui
   * đặt dấu báo có thoại mới. Null nếu không có nhân vật đó hoặc điểm nằm sau camera.
   */
  npcScreenPos(id: NpcId, out: ScreenPoint = { x: 0, y: 0 }): ScreenPoint | null {
    const spot = NPC_SPOTS.find((s) => s.id === id);
    if (!spot || !this.npcs.has(id)) return null;
    return this.project(spot.x, spot.height + 0.16, spot.z, out);
  }

  /** Nhân vật phụ ở điểm chạm (px CSS trong canvas), dò theo khung chữ nhật quanh dáng người. */
  npcAtScreen(x: number, y: number): NpcId | null {
    let best: NpcId | null = null;
    let bestD = Infinity;
    const head: ScreenPoint = { x: 0, y: 0 };
    const foot: ScreenPoint = { x: 0, y: 0 };
    for (const id of this.npcs.keys()) {
      const s = NPC_SPOTS.find((p) => p.id === id)!;
      if (!this.project(s.x, s.height + 0.1, s.z, head) || !this.project(s.x, 0, s.z, foot)) continue;
      const halfW = (foot.y - head.y) * 0.26;
      const d = Math.abs(x - foot.x);
      if (y < head.y || y > foot.y || d > halfW) continue;
      if (d < bestD) {
        bestD = d;
        best = id;
      }
    }
    return best;
  }

  /** Số tam giác của đạo cụ và nhân vật phụ (không tính viền), để đo ngân sách. */
  triangleStats(): { props: number; npcs: number } {
    return { ...this.tris };
  }

  private project(x: number, y: number, z: number, out: ScreenPoint): ScreenPoint | null {
    const canvas = this.scene.getEngine().getRenderingCanvas();
    if (!canvas) return null;
    const m = this.scene.getTransformMatrix();
    const w = x * m.m[3]! + y * m.m[7]! + z * m.m[11]! + m.m[15]!;
    if (w <= 1e-6) return null;
    this.tmp.set(x, y, z);
    Vector3.TransformCoordinatesToRef(this.tmp, m, this.tmp);
    out.x = (this.tmp.x * 0.5 + 0.5) * canvas.clientWidth;
    out.y = (0.5 - this.tmp.y * 0.5) * canvas.clientHeight;
    return out;
  }

  update(dt: number): void {
    this.time += dt;
    if (this.loaded || this.time > ASSET_WAIT) this.fadeTime += dt;
    const u = Math.min(1, this.fadeTime / CAMP_MOOD.fadeSeconds);
    this.fade = u * u * (3 - 2 * u);
    this.fire.update(this.time, this.fade);
    for (const n of this.npcs.values()) n.update(dt);
    // Tông sáng chỉ cần đặt lại trong lúc sáng dần; khung cuối đặt đúng giá trị đầy đủ.
    if (this.freezeIn < 0) {
      this.applyMood(this.fade);
      for (const n of this.npcs.values()) n.setGlow(this.fade);
    }
    this.forgeLight.intensity = FORGE_LIGHT.intensity * this.fade * (0.9 + (fireFlicker(this.time * 0.8 + 3.1) - 1) * 1.6);
    this.warmMat.emissiveColor.copyFrom(CAMP_MOOD.warmGlow).scaleInPlace((0.75 + (this.fire.flicker - 1) * 2.2) * Math.min(1, this.fade * 2));
    if (this.fade >= 1 && this.freezeIn < 0) this.freezeIn = 4;
    if (this.freezeIn > 0 && --this.freezeIn === 0) {
      for (const m of this.freezable) m.freeze();
      for (const n of this.npcs.values()) for (const m of n.materials) m.freeze();
    }
    this.applyFocus(dt);
  }

  /**
   * Lia camera về nhân vật phụ trên khung mà CameraRig vừa đặt (rig đặt lại mỗi khung nên không cộng dồn):
   * giữ nguyên chỗ đứng của camera, xoay điểm nhìn một phần về phía nhân vật, rồi tiến lại gần một chút.
   */
  private applyFocus(dt: number): void {
    const want = this.focusId !== null ? 1 : 0;
    this.focusW += (want - this.focusW) * (1 - Math.exp(-NPC_FOCUS.sharpness * dt));
    if (this.focusW < 1e-3) return;
    const cam = this.scene.activeCamera as ArcRotateCamera | null;
    if (!cam || typeof (cam as { radius?: unknown }).radius !== "number") return;
    const w = this.focusW * this.focusW * (3 - 2 * this.focusW);
    const t = cam.target;
    const sb = Math.sin(cam.beta);
    const px = t.x + cam.radius * Math.cos(cam.alpha) * sb;
    const py = t.y + cam.radius * Math.cos(cam.beta);
    const pz = t.z + cam.radius * Math.sin(cam.alpha) * sb;
    t.x += (this.focusPos.x - t.x) * NPC_FOCUS.pan * w;
    t.y += (this.focusPos.y - t.y) * NPC_FOCUS.lift * w;
    t.z += (this.focusPos.z - t.z) * NPC_FOCUS.pan * w;
    const dx = px - t.x, dy = py - t.y, dz = pz - t.z;
    const r = Math.hypot(dx, dy, dz);
    cam.alpha = Math.atan2(dz, dx);
    cam.beta = Math.acos(Math.max(-1, Math.min(1, dy / r)));
    cam.radius = r * (1 - NPC_FOCUS.zoom * w);
  }

  dispose(): void {
    this.disposed = true;
    this.fire.dispose();
    this.forgeLight.dispose();
    for (const n of this.npcs.values()) n.dispose();
    this.npcs.clear();
    for (const t of this.hullTemplates) t.dispose();
    this.hullTemplates.length = 0;
    for (const m of this.meshes) m.dispose();
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
    this.meshes.length = this.materials.length = this.textures.length = 0;
    this.restoreMood();
  }

  private saveMood(): SavedMood {
    const s = this.scene;
    return {
      clear: s.clearColor.clone(),
      fogColor: s.fogColor.clone(),
      fogDensity: s.fogDensity,
      fogMode: s.fogMode,
      hemiDiffuse: this.hemi.diffuse.clone(),
      hemiGround: this.hemi.groundColor.clone(),
      hemiIntensity: this.hemi.intensity,
      sunDiffuse: this.sun.diffuse.clone(),
      sunIntensity: this.sun.intensity,
      sunDirection: this.sun.direction.clone(),
      sunPosition: this.sun.position.clone(),
    };
  }

  /** Đặt tông trại lửa, cường độ đèn nhân fade (0 lúc vừa vào). */
  private applyMood(fade: number): void {
    const s = this.scene;
    const m = CAMP_MOOD;
    s.clearColor.copyFrom(m.clear);
    s.fogColor.set(m.clear.r, m.clear.g, m.clear.b);
    s.fogDensity = m.fogDensity;
    this.hemi.diffuse.copyFrom(m.hemiDiffuse);
    this.hemi.groundColor.copyFrom(m.hemiGround);
    this.hemi.intensity = m.hemiIntensity * fade;
    this.sun.diffuse.copyFrom(m.sunDiffuse);
    this.sun.intensity = m.sunIntensity * fade;
    if (!this.sun.direction.equalsWithEpsilon(m.sunDirection, 1e-4)) {
      this.sun.direction.copyFrom(m.sunDirection);
      this.sun.position.copyFrom(m.sunDirection).normalize().scaleInPlace(-45);
    }
  }

  private restoreMood(): void {
    const s = this.scene;
    const v = this.saved;
    s.clearColor.copyFrom(v.clear);
    s.fogColor.copyFrom(v.fogColor);
    s.fogDensity = v.fogDensity;
    s.fogMode = v.fogMode;
    this.hemi.diffuse.copyFrom(v.hemiDiffuse);
    this.hemi.groundColor.copyFrom(v.hemiGround);
    this.hemi.intensity = v.hemiIntensity;
    this.sun.diffuse.copyFrom(v.sunDiffuse);
    this.sun.intensity = v.sunIntensity;
    this.sun.direction.copyFrom(v.sunDirection);
    this.sun.position.copyFrom(v.sunPosition);
  }
}
