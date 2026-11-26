// Sân đấu theo phòng, ba bộ môi trường theo chapter (forest Rừng Rễ Đen, crystal Hang Tinh Thể, sunken
// Thành Chìm). Sàn và đất ngoài vẽ bằng canvas theo chủ đề; tường bao, đuốc, cờ là model CC0 cũ (màu đỉnh);
// cột, cổng, cây, đá, tinh thể, tượng, đồ vụn là mẫu cộng đồng Meshy giữ texture vẽ (atlas webp của chủ đề,
// vật liệu chia bậc cộng ánh lấp và viền sáng màu chủ đề, propLight.ts). Bộ GLB trong public/assets/env/arena nạp khi vào lượt chơi của chapter
// đó, đặt bằng thin instance hoặc gộp lưới; rễ bò là ống trơn sinh bằng code; lửa đuốc của FireKit; phần phát
// sáng và nước dùng shader dải màu (envShaders.ts).
// Vật liệu, texture, lưới sàn và lưới nguồn của bộ dùng chung cho mọi phòng; mỗi lần vào phòng chỉ đặt lại
// buffer thin instance, dựng lại lô rễ và đổi tông ánh sáng theo chủ đề và loại phòng.
import { Constants } from "@babylonjs/core/Engines/constants";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import type { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import type { ChapterTheme } from "../../data/chapters";
import type { RoomKind } from "../../data/stages";
import { TORCH_FIRE_QUADS, type FireKit } from "../fx/fireKit";
import { createToonMaterial } from "../materials/toon";
import { dressRoom, type Dressing } from "./dress";
import { EnvMaterials } from "./envShaders";
import { createDetailTexture, createThemeFloor, createThemeOuter } from "./floorTextures";
import { Gate } from "./gate";
import { MeshBatch, freezeStatic, trs } from "./meshBatch";
import { MOODS, waterLook, type Mood } from "./mood";
import { layoutRoom } from "./roomLayout";
import { createGlowTexture } from "./textures";
import { PropLightPlugin } from "./propLight";
import { PropInstances, ThemeKit, type KitMaterials } from "./themeKit";

/** Màu nền đêm hầm ngục (xanh đen) của phòng thường. Dùng cho clearColor và sương. */
export const CLEAR_COLOR = new Color4(0.035, 0.045, 0.058, 1);

/** Cạnh vùng texture sàn (mét). Phòng nhỏ hơn thì cắt lấy phần giữa, nên mọi phòng tới 18 m dùng chung. */
const FLOOR_TEX_SIZE = 37;
/** Nhân độ sáng chung của đạo cụ (màu đỉnh đã đổi tông tối lúc chuẩn hóa). */
const PROP_BRIGHT = 1.55;
/** Nhân độ sáng của món mẫu Meshy (texture vẽ đã hạ tông lúc dựng asset): tối như đêm, không bệch. */
const TEX_BRIGHT = 2.4;

export interface RoomLook {
  halfSize: number;
  variant: number;
  kind: RoomKind;
}

export function createLights(scene: Scene): { hemi: HemisphericLight; sun: DirectionalLight } {
  const hemi = new HemisphericLight("hemi", new Vector3(0.15, 1, -0.25), scene);
  hemi.intensity = 0.62;
  hemi.diffuse = new Color3(0.62, 0.72, 0.92);
  hemi.groundColor = new Color3(0.1, 0.08, 0.09);
  hemi.specular = Color3.Black();
  const sun = new DirectionalLight("sun", new Vector3(-0.5, -1, 0.42), scene);
  sun.intensity = 1.05;
  sun.diffuse = new Color3(1, 0.93, 0.86);
  sun.specular = new Color3(0.3, 0.3, 0.3);
  return { hemi, sun };
}

function hiddenSource(m: Mesh): Mesh {
  m.position.y = -500;
  m.isVisible = false;
  m.isPickable = false;
  m.alwaysSelectAsActiveMesh = true;
  return m;
}

/** Tô màu đỉnh sàn: tối dần về phía tường để mắt tập trung vào giữa sân. */
function paintFloorVignette(floor: Mesh): void {
  const pos = floor.getVerticesData(VertexBuffer.PositionKind)!;
  const colors = new Float32Array((pos.length / 3) * 4);
  for (let i = 0, j = 0; i < pos.length; i += 3, j += 4) {
    // Lưới gốc cạnh 1: tọa độ trong [-0.5, 0.5].
    const r = Math.max(Math.abs(pos[i]!), Math.abs(pos[i + 2]!)) * 2;
    const c = Math.hypot(pos[i]!, pos[i + 2]!) * 2;
    const k = 1 - 0.5 * Math.min(1, Math.max(0, (Math.max(r, c * 0.85) - 0.55) / 0.45)) ** 1.5;
    colors[j] = colors[j + 1] = colors[j + 2] = k;
    colors[j + 3] = 1;
  }
  floor.setVerticesData(VertexBuffer.ColorKind, colors, false);
}

/** Số liệu đo của sân (trang thử, báo cáo). */
export interface ArenaStats {
  theme: ChapterTheme;
  kitReady: boolean;
  kitLoadMs: number;
  propMeshes: number;
  propInstances: number;
  propTris: number;
  rootTris: number;
}

/**
 * Sân đấu. setTheme() chọn bộ môi trường (nạp bất đồng bộ), build() dựng phòng mới (gọi lại được nhiều lần),
 * openDoor() mở cổng, update() mỗi khung.
 */
export class ArenaStage {
  readonly hemi: HemisphericLight;
  readonly sun: DirectionalLight;
  /** Các mặt sàn nhận bóng đổ (tồn tại suốt đời sân, không đổi giữa các phòng). */
  readonly shadowReceivers: Mesh[];
  private readonly scene: Scene;
  private readonly floor: Mesh;
  private readonly outer: Mesh;
  private readonly water: Mesh;
  private readonly floorMat: StandardMaterial;
  private readonly outerMat: StandardMaterial;
  private readonly propMat: StandardMaterial;
  private readonly rootMat: StandardMaterial;
  private readonly glowMat: StandardMaterial;
  private readonly env: EnvMaterials;
  /** Lưới lửa đuốc gốc (ẩn), mỗi đuốc là một instance. Vật liệu và texture của FireKit. */
  private readonly torchSrc: Mesh;
  private readonly fire: FireKit;
  private readonly glowSrc: Mesh;
  private readonly puddleSrc: Mesh;
  private readonly gate: Gate;
  private readonly textures: { dispose(): void }[];
  private floorTex: DynamicTexture | null = null;
  private outerTex: DynamicTexture | null = null;
  /** Lưới và instance của phòng hiện tại (hủy khi sang phòng). */
  private roomMeshes: Mesh[] = [];
  private roomRoot: TransformNode | null = null;
  private current: RoomLook | null = null;
  private time = 0;
  /** Vật liệu vừa mở băng để đổi giá trị, đóng lại sau refreezeIn khung. */
  private thawed: StandardMaterial[] = [];
  private refreezeIn = 0;
  /** Đang ẩn (trại lửa): sàn, đất ngoài, cổng tắt, trang trí phòng đã hủy. */
  private hidden = false;
  /** Hiện lại mà chưa có roomEnter: dựng lại phòng cũ ở khung kế (roomEnter tới trước thì thôi). */
  private rebuildPending = false;
  /** Chưa được đánh thức thì không tự dựng phòng ở update() (tránh nạp bộ đạo cụ khi game mở vào trại). */
  private awake = false;
  private theme: ChapterTheme = "forest";
  private floorTheme: ChapterTheme | null = null;
  private kit: ThemeKit | null = null;
  private inst: PropInstances | null = null;
  /** Vật liệu theo atlas của bộ hiện tại (món Meshy). */
  private texMats: StandardMaterial[] = [];
  private texGlowMats: ShaderMaterial[] = [];
  /** Ánh sáng lấp, viền sáng của vật liệu đạo cụ, đặt theo tông phòng: món cũ và rễ (sống suốt đời sân), món Meshy (theo bộ). */
  private readonly baseLights: PropLightPlugin[] = [];
  private texLights: PropLightPlugin[] = [];
  private loading: Promise<void> | null = null;
  private detail = true;
  private rootTris = 0;
  /** Điểm cửa đã mở của phòng hiện tại (dựng lại cùng phòng, như lúc bộ đạo cụ nạp xong, thì mở lại). */
  private doorAt: { x: number; z: number } | null = null;
  private readonly listeners = new Set<(loading: boolean) => void>();

  constructor(scene: Scene, first: RoomLook, fire: FireKit) {
    this.scene = scene;
    this.fire = fire;
    const { hemi, sun } = createLights(scene);
    this.hemi = hemi;
    this.sun = sun;

    const detailTex = createDetailTexture(scene);
    detailTex.uScale = detailTex.vScale = 1;
    const glowTex = createGlowTexture(scene);
    this.textures = [detailTex, glowTex];

    this.floorMat = new StandardMaterial("arenaFloorMat", scene);
    this.floorMat.specularColor = Color3.Black();
    // Lưới sàn cạnh 1, co giãn theo cỡ phòng; màu đỉnh làm phần tối dần về tường.
    this.floor = CreateGround("arenaFloor", { width: 1, height: 1, subdivisions: 16 }, scene);
    paintFloorVignette(this.floor);
    this.floor.material = this.floorMat;
    this.floor.isPickable = false;

    this.outerMat = new StandardMaterial("arenaOuterMat", scene);
    this.outerMat.specularColor = Color3.Black();
    this.outer = CreateGround("arenaOuter", { width: 140, height: 140 }, scene);
    this.outer.position.y = -0.03;
    this.outer.material = this.outerMat;
    freezeStatic(this.outer);
    this.shadowReceivers = [this.floor, this.outer];

    this.env = new EnvMaterials(scene);
    // Mặt nước ngoài tường (thành chìm): thấp hơn sàn một chút, sàn che phần trong sân.
    this.water = CreateGround("arenaWater", { width: 140, height: 140 }, scene);
    this.water.position.y = -0.06;
    this.water.material = this.env.water;
    freezeStatic(this.water);
    this.water.setEnabled(false);
    this.puddleSrc = CreateGround("arenaPuddle", { width: 1, height: 1 }, scene);
    this.puddleSrc.material = this.env.puddle;
    this.puddleSrc.isPickable = false;
    this.puddleSrc.alwaysSelectAsActiveMesh = true;
    this.puddleSrc.setEnabled(false);

    // Một vật liệu cho mọi đạo cụ của bộ: màu đỉnh (đã đổi tông lúc chuẩn hóa) nhân vân đá xám, ánh sáng chia bậc.
    this.propMat = createToonMaterial(scene, "arenaPropMat", detailTex, new Color3(1, 1, 1));
    // Chút tự sáng để khối đạo cụ không chìm hẳn vào nền tối ở mặt khuất đèn.
    this.propMat.emissiveColor = new Color3(0.035, 0.04, 0.05);
    this.rootMat = createToonMaterial(scene, "arenaRootMat", null, new Color3(1, 1, 1));
    this.baseLights.push(new PropLightPlugin(this.propMat), new PropLightPlugin(this.rootMat));
    // Tường bao, đuốc (màu đỉnh đã sáng sẵn): chỉ cần lấp nhẹ, không để tường sáng hơn đạo cụ.
    for (const pl of this.baseLights) pl.gain = 0.35;

    // Lửa đuốc: texture flipbook và lưỡi lửa cuộn của FireKit, tô màu theo tông phòng, tự động trong shader.
    this.torchSrc = hiddenSource(fire.createFire("torchFire", scene, TORCH_FIRE_QUADS, "silver", 13));

    this.glowMat = new StandardMaterial("torchGlowMat", scene);
    this.glowMat.disableLighting = true;
    this.glowMat.opacityTexture = glowTex;
    this.glowMat.alphaMode = Constants.ALPHA_ADD;
    this.glowMat.disableDepthWrite = true;
    this.glowMat.zOffset = -1;
    this.glowMat.fogEnabled = false;
    this.glowMat.backFaceCulling = false;
    this.glowSrc = hiddenSource(CreatePlane("torchGlow", { size: 1 }, scene));
    this.glowSrc.material = this.glowMat;

    this.gate = new Gate(scene, glowTex, fire);
    this.current = { ...first };
    this.applyFloorTheme();
    this.applyMood(first);
    this.fitFloor(first.halfSize, first.variant);
    this.rebuildPending = true;
  }

  get look(): RoomLook | null {
    return this.current;
  }

  get currentTheme(): ChapterTheme {
    return this.theme;
  }

  /** Bộ đạo cụ của chủ đề hiện tại đang nạp. */
  get isLoading(): boolean {
    return this.loading !== null;
  }

  /** Nghe trạng thái nạp bộ đạo cụ (true là bắt đầu nạp, false là xong). Trả hàm gỡ. */
  onLoading(fn: (loading: boolean) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Cho phép tự dựng phòng ở update() (sân thử không có roomEnter). */
  wake(): void {
    this.awake = true;
  }

  /**
   * Chọn bộ môi trường. Bộ cũ khác chủ đề được giải phóng; bộ mới nạp bất đồng bộ, xong thì dựng lại phòng
   * hiện tại. Trả promise hoàn thành khi bộ đã sẵn sàng (hoặc nạp lỗi, khi đó phòng chỉ có sàn).
   */
  setTheme(theme: ChapterTheme): Promise<void> {
    if (theme === this.theme && (this.kit || this.loading)) return this.loading ?? Promise.resolve();
    this.theme = theme;
    this.releaseKit();
    this.applyFloorTheme();
    if (this.current) this.applyMood(this.current);
    return this.ensureKit();
  }

  /** Mức chi tiết: false (chất lượng thấp) bỏ đồ vụn, sỏi và một nửa vật trang trí ngoài tường. */
  setDetail(on: boolean): void {
    if (on === this.detail) return;
    this.detail = on;
    if (this.current && !this.hidden && this.kit) this.rebuild(this.current);
  }

  /** Dựng phòng mới (cổng đóng): sinh bố cục theo (halfSize, variant, kind, chủ đề), đặt đạo cụ, đổi tông ánh sáng. */
  build(look: RoomLook): void {
    this.doorAt = null;
    this.rebuild(look);
  }

  /** Dựng lại phòng (cùng phòng thì giữ trạng thái cổng). */
  private rebuild(look: RoomLook): void {
    this.awake = true;
    this.rebuildPending = false;
    this.clearRoom();
    this.current = { ...look };
    const H = look.halfSize;
    const layout = layoutRoom(H, look.variant, look.kind, this.theme);
    this.applyMood(look);
    this.fitFloor(H, look.variant);
    for (const mat of [this.outerMat, this.propMat, this.rootMat, ...this.texMats]) if (!mat.isFrozen) this.thaw(mat);
    const root = new TransformNode("room", this.scene);
    this.roomRoot = root;
    const inst = this.inst;
    if (!inst) {
      // Bộ chưa nạp: chỉ có sàn và ánh sáng; xong nạp sẽ dựng lại.
      void this.ensureKit();
      this.gate.setRoom(layout.wallLine, false, null, this.theme, 0);
      return;
    }
    inst.begin();
    const roots = new MeshBatch();
    const dressing = dressRoom(inst, layout, roots, this.detail);
    this.gate.setRoom(layout.wallLine, layout.hasGate, inst, this.theme, look.variant ^ 0x2b2b);
    if (this.doorAt) this.gate.open(this.doorAt.x, this.doorAt.z);
    inst.commit();
    this.rootTris = 0;
    const rm = roots.build("roomRoots", this.scene);
    if (rm) {
      rm.material = this.rootMat;
      this.roomMeshes.push(rm);
      this.rootTris = rm.getTotalIndices() / 3;
    }
    this.placeLights(dressing, layout.halfSize, look.kind, root);
    this.placePuddles(dressing);
  }

  /**
   * Ẩn sân (vào trại lửa): tắt đạo cụ, đóng và ẩn cổng, tắt sàn, đất ngoài, nước. Bộ đạo cụ của chủ đề hiện
   * tại được giữ (nhẹ, lượt chơi kế thường cùng chapter), bộ khác chủ đề đã giải phóng lúc đổi chủ đề.
   * Hiện lại: bật sàn, cổng, trả tông ánh sáng của phòng; trang trí dựng lại ở khung kế nếu không có
   * roomEnter nào dựng trước.
   */
  setHidden(hidden: boolean): void {
    if (hidden === this.hidden) return;
    this.hidden = hidden;
    this.floor.setEnabled(!hidden);
    this.outer.setEnabled(!hidden && this.theme !== "sunken");
    this.water.setEnabled(!hidden && this.theme === "sunken");
    this.gate.setEnabled(!hidden);
    if (hidden) {
      this.clearRoom();
      this.inst?.hide();
      this.puddleSrc.setEnabled(false);
      this.gate.setRoom(0, false, null, this.theme, 0);
      this.rebuildPending = false;
      return;
    }
    if (this.current) {
      this.applyMood(this.current);
      this.rebuildPending = true;
    }
  }

  get isHidden(): boolean {
    return this.hidden;
  }

  /** Mở cổng ra ở điểm cửa (x, z) của sim. Phòng không có cổng (boss) thì bỏ qua. */
  openDoor(x: number, z: number): void {
    this.doorAt = { x, z };
    this.gate.open(x, z);
  }

  get doorOpen(): boolean {
    return this.gate.isOpen;
  }

  /** focus là vị trí người chơi đang bám (để vẽ vệt dẫn tới cửa), null nếu không có. */
  update(dt: number, focus: { x: number; z: number } | null = null): void {
    if (this.hidden) return;
    if (this.rebuildPending && this.current && this.awake) this.rebuild(this.current);
    this.time += dt;
    if (this.refreezeIn > 0 && --this.refreezeIn === 0) {
      for (const m of this.thawed) m.freeze();
      this.thawed = [];
    }
    this.env.update(dt, this.scene);
    this.gate.update(dt, focus);
  }

  stats(): ArenaStats {
    const s = this.inst?.stats() ?? { meshes: 0, instances: 0, tris: 0 };
    return {
      theme: this.theme,
      kitReady: !!this.kit,
      kitLoadMs: Math.round(this.kit?.loadMs ?? 0),
      propMeshes: s.meshes,
      propInstances: s.instances,
      propTris: Math.round(s.tris),
      rootTris: this.rootTris,
    };
  }

  dispose(): void {
    this.clearRoom();
    this.releaseKit();
    this.gate.dispose();
    for (const m of [this.floor, this.outer, this.water, this.puddleSrc, this.torchSrc, this.glowSrc]) m.dispose();
    for (const m of [this.floorMat, this.outerMat, this.propMat, this.rootMat, this.glowMat]) m.dispose();
    this.env.dispose();
    for (const t of this.textures) t.dispose();
    this.floorTex?.dispose();
    this.outerTex?.dispose();
    this.hemi.dispose();
    this.sun.dispose();
  }

  private ensureKit(): Promise<void> {
    if (this.kit) return Promise.resolve();
    if (this.loading) return this.loading;
    const theme = this.theme;
    for (const fn of this.listeners) fn(true);
    const p = ThemeKit.load(this.scene, theme).then(
      (kit) => {
        if (this.theme !== theme) return;
        this.kit = kit;
        this.texMats = kit.atlases.map((t, k) => {
          const m = createToonMaterial(this.scene, `arenaTexProps_${theme}_${k}`, t, new Color3(1, 1, 1));
          m.specularColor = Color3.Black();
          m.emissiveColor = new Color3(0.045, 0.048, 0.058);
          this.texLights.push(new PropLightPlugin(m));
          return m;
        });
        this.texGlowMats = kit.atlases.map((t, k) => this.env.createAtlasGlow(t, `arenaTexGlow_${theme}_${k}`));
        const mats: KitMaterials = { solid: this.propMat, glow: this.env.glow, tex: this.texMats, texGlow: this.texGlowMats };
        this.inst = new PropInstances(this.scene, kit, mats);
        if (this.current) this.applyMood(this.current);
        if (this.current && !this.hidden && this.awake) this.rebuild(this.current);
      },
      (err: unknown) => console.error(`[arena] Không nạp được bộ đạo cụ ${theme}, phòng chỉ có sàn.`, err),
    );
    const done = p.finally(() => {
      if (this.loading === done) this.loading = null;
      for (const fn of this.listeners) fn(false);
    });
    this.loading = done;
    return done;
  }

  private releaseKit(): void {
    this.clearRoom();
    this.inst?.dispose();
    this.inst = null;
    this.thawed = this.thawed.filter((m) => !this.texMats.includes(m));
    this.texLights = [];
    for (const m of this.texMats) m.dispose(false, false);
    for (const m of this.texGlowMats) this.env.releaseAtlasGlow(m);
    this.texMats = [];
    this.texGlowMats = [];
    this.kit?.dispose();
    this.kit = null;
    this.loading = null;
    this.gate.setRoom(0, false, null, this.theme, 0);
  }

  private clearRoom(): void {
    for (const m of this.roomMeshes) m.dispose();
    this.roomMeshes = [];
    // Instance lửa và quầng là con của roomRoot nên hủy theo.
    this.roomRoot?.dispose(false, false);
    this.roomRoot = null;
    this.puddleSrc.setEnabled(false);
  }

  /** Texture sàn, đất ngoài theo chủ đề; thành chìm thay đất ngoài bằng mặt nước. */
  private applyFloorTheme(): void {
    if (this.floorTheme === this.theme) return;
    this.floorTheme = this.theme;
    this.floorTex?.dispose();
    this.outerTex?.dispose();
    this.floorTex = createThemeFloor(this.scene, FLOOR_TEX_SIZE, this.theme);
    this.outerTex = createThemeOuter(this.scene, this.theme);
    this.outerTex.uScale = this.outerTex.vScale = 18;
    this.thaw(this.floorMat).diffuseTexture = this.floorTex;
    this.thaw(this.outerMat).diffuseTexture = this.outerTex;
    this.thaw(this.propMat);
    const sunken = this.theme === "sunken";
    this.outer.setEnabled(!this.hidden && !sunken);
    this.water.setEnabled(!this.hidden && sunken);
  }

  /** Co giãn lưới sàn theo phòng, cắt phần giữa texture cho đúng tỉ lệ mét, xoay hoa văn theo variant. */
  private fitFloor(H: number, variant: number): void {
    const size = H * 2 + 0.4;
    const f = this.floor;
    f.unfreezeWorldMatrix();
    f.doNotSyncBoundingInfo = false;
    f.scaling.set(size, 1, size);
    f.freezeWorldMatrix();
    f.doNotSyncBoundingInfo = true;
    this.thaw(this.floorMat);
    const tex = this.floorTex;
    if (tex) {
      const k = Math.min(1, size / FLOOR_TEX_SIZE);
      tex.uScale = tex.vScale = k;
      tex.uOffset = tex.vOffset = (1 - k) / 2;
      tex.wAng = ((variant & 3) * Math.PI) / 2;
    }
  }

  private applyMood(look: RoomLook): void {
    const m: Mood = MOODS[this.theme][look.kind] ?? MOODS[this.theme].normal;
    const s = this.scene;
    s.clearColor.copyFrom(m.clear);
    s.fogColor.set(m.clear.r, m.clear.g, m.clear.b);
    s.fogDensity = m.fogDensity;
    this.hemi.diffuse.copyFrom(m.hemiDiffuse);
    this.hemi.groundColor.copyFrom(m.hemiGround);
    this.hemi.intensity = m.hemiIntensity;
    this.sun.diffuse.copyFrom(m.sunDiffuse);
    this.sun.intensity = m.sunIntensity;
    // Vật liệu đóng băng: mở ra đổi màu, vài khung sau (khi giá trị mới đã nạp lên GPU) đóng lại.
    this.fire.setPalette(this.torchSrc, m.firePalette);
    this.thaw(this.glowMat).emissiveColor = m.glow.clone();
    this.thaw(this.propMat).diffuseColor = m.propTint.scale(PROP_BRIGHT);
    for (const t of this.texMats) this.thaw(t).diffuseColor = m.propTint.scale(TEX_BRIGHT);
    for (const pl of this.baseLights) pl.set(m.propFill, m.propRim);
    for (const pl of this.texLights) pl.set(m.propFill, m.propRim);
    this.env.setGlow(m.glowRamp, m.glowIntensity, 1.3, 0.22, 0.35);
    const w = waterLook(this.theme, look.kind);
    this.env.setWater(w.outer, w.puddle);
    this.gate.setColor(m.door);
  }

  private thaw(mat: StandardMaterial): StandardMaterial {
    if (mat.isFrozen) mat.unfreeze();
    if (!this.thawed.includes(mat)) this.thawed.push(mat);
    this.refreezeIn = 3;
    return mat;
  }

  /** Lửa đuốc (tấm quay theo camera) hoặc đèn tinh thể, quầng trên đầu và trên sàn, quầng quanh cụm sáng. */
  private placeLights(d: Dressing, H: number, kind: RoomKind, root: TransformNode): void {
    let n = 0;
    for (const p of d.lights) {
      const id = n++;
      if (p.fire) {
        // Instance quay theo camera trong shader; lệch pha theo chỗ đặt nên các đuốc không cháy y hệt nhau.
        const f = this.torchSrc.createInstance(`torch_${id}`);
        f.parent = root;
        f.position.set(p.x, p.y - 0.15, p.z);
        f.scaling.setAll(0.62);
        f.isPickable = false;
      }
      const halo = this.glowSrc.createInstance(`halo_${id}`);
      halo.parent = root;
      halo.position.set(p.x, p.y + 0.35, p.z);
      halo.billboardMode = TransformNode.BILLBOARDMODE_ALL;
      halo.scaling.setAll(p.fire ? 2.6 : 3.4);
      // Quầng trên sàn, kéo vào trong sân.
      const g = this.glowSrc.createInstance(`floorGlow_${id}`);
      g.parent = root;
      const len = Math.hypot(p.x, p.z) || 1;
      g.position.set(p.x - (p.x / len) * 1.6, 0.03, p.z - (p.z / len) * 1.6);
      g.rotation.x = Math.PI / 2;
      g.scaling.setAll(7.5);
      g.isPickable = false;
    }
    for (const gl of d.floorGlows) {
      const g = this.glowSrc.createInstance(`propGlow_${n++}`);
      g.parent = root;
      g.position.set(gl.x, 0.04, gl.z);
      g.rotation.x = Math.PI / 2;
      g.scaling.setAll(gl.s);
      g.isPickable = false;
    }
    // Phòng boss: quầng lớn phủ vòng trận giữa sân.
    if (kind === "boss") {
      const g = this.glowSrc.createInstance("bossSigilGlow");
      g.parent = root;
      g.position.set(0, 0.03, 0);
      g.rotation.x = Math.PI / 2;
      g.scaling.setAll(Math.min(16, H * 0.9));
    }
  }

  /** Vũng nước trên sàn: một lưới nguồn, thin instance mỗi vũng. */
  private placePuddles(d: Dressing): void {
    const n = d.puddles.length;
    if (!n) {
      this.puddleSrc.setEnabled(false);
      return;
    }
    const buf = new Float32Array(n * 16);
    const m = new Matrix();
    d.puddles.forEach((p, i) => {
      trs(p.x, 0.025, p.z, 0, p.rot, 0, p.w, 1, p.d, m);
      m.copyToArray(buf, i * 16);
    });
    this.puddleSrc.thinInstanceSetBuffer("matrix", buf, 16, true);
    this.puddleSrc.setEnabled(true);
  }
}
