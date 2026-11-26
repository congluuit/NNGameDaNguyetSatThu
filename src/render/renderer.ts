import { Ray } from "@babylonjs/core/Culling/ray";
import { Engine } from "@babylonjs/core/Engines/engine";
import { SceneInstrumentation } from "@babylonjs/core/Instrumentation/sceneInstrumentation";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scene } from "@babylonjs/core/scene";
import type { ArenaConfig } from "../data/arenas";
import { chapterOfStage, type ChapterTheme } from "../data/chapters";
import { CODEX_ENEMIES } from "../data/codex";
import type { GearView, SimView, ViewApi } from "../game/context";
import type { EntityId } from "../sim/core/entity";
import type { RoomKind } from "../data/stages";
import type { SimEventBus } from "../sim/core/events";
import { ArenaStage, CLEAR_COLOR, type ArenaStats, type RoomLook } from "./arena/arena";
import { CAMP_SHADOW_EXTENT, CampScene } from "./camp/campScene";
import { CAMP_FRAMING, CameraRig } from "./cameraRig";
import { EnemyAssets } from "./enemies/enemyAssets";
import { EntityViews } from "./entityViews";
import { FrozenMaterialRefresher } from "./frozenMaterials";
import { FireKit } from "./fx/fireKit";
import { HeroTemplate } from "./hero/heroAsset";
import { setHeroRestStance } from "./hero/heroAnimator";
import { registerGltfLoader } from "./loaders";
import { Markers } from "./markers";
import { OutlineManager, parseOutlineMode, type OutlineMode } from "./outline/outline";
import { PlaceholderKit } from "./placeholders";
import { QUALITY_PRESETS, hardwareScalingFor, parseQuality, type Quality } from "./quality";
import { DEFAULT_SHADOW, ShadowManager, parseShadowMode, type ShadowMode } from "./shadows";

export type { OutlineMode } from "./outline/outline";
export type { Quality } from "./quality";

/** Nửa cạnh khung chiếu bóng phủ cả sân và phần trang trí sát tường. */
function shadowExtent(halfSize: number): number {
  return halfSize * 1.45;
}

/** Chế độ viền mặc định: lưới lật mặt (một lượt vẽ thêm mỗi lưới, nét đều, không cần hậu xử lý). */
export const DEFAULT_OUTLINE: OutlineMode = "hull";

/**
 * Tầng hiển thị: Engine, Scene, camera, đấu trường và các view thực thể.
 * Chỉ đọc trạng thái sim (qua SimView) và nghe sự kiện, không bao giờ ghi vào sim.
 * Thỏa ViewApi cho vfx, ui và StageControl cho game.
 * Chất lượng đồ họa (setQuality) quyết định bóng, viền, độ phân giải vẽ. Tham số URL ?shadow=high|disc|off,
 * ?outline=off|hull|post ghi đè lên mức chất lượng (để thử); ?quality=low|mid|high đặt mức ban đầu.
 */
export class Renderer implements ViewApi {
  readonly engine: Engine;
  readonly scene: Scene;
  readonly cameraRig: CameraRig;
  readonly views: EntityViews;
  readonly outline: OutlineManager;
  readonly shadows: ShadowManager;
  readonly enemyAssets: EnemyAssets;
  /** Hoàn thành khi model hero đã nạp xong (hoặc nạp lỗi và đã quay về hình tạm). */
  readonly ready: Promise<void>;
  private readonly arena: ArenaStage;
  private readonly markers: Markers;
  private readonly kit: PlaceholderKit;
  private readonly canvas: HTMLCanvasElement;
  private readonly ray = new Ray(Vector3.Zero(), Vector3.Forward(), 1);
  private readonly tmp = new Vector3();
  private followId: EntityId | null = null;
  private instrumentation: SceneInstrumentation | null = null;
  private disposed = false;
  private readonly onResize = (): void => this.engine.resize();
  private camp: CampScene | null = null;
  private quality: Quality | null = null;
  private readonly urlShadow: ShadowMode | null;
  private readonly urlOutline: OutlineMode | null;
  private readonly frozen: FrozenMaterialRefresher;
  /** Texture và vật liệu lửa, khói dùng chung cho sân và trại (sống suốt đời Renderer). */
  private readonly fire: FireKit;
  /** Màn che lúc nạp bộ môi trường của chapter (tạo khi cần). */
  private cover: HTMLDivElement | null = null;
  private coverTimer = 0;

  private readonly sim: SimView;

  constructor(canvas: HTMLCanvasElement, sim: SimView, arena: ArenaConfig) {
    this.sim = sim;
    registerGltfLoader();

    this.canvas = canvas;
    this.engine = new Engine(canvas, true, { stencil: true, preserveDrawingBuffer: false }, true);
    this.scene = new Scene(this.engine);
    this.scene.clearColor = CLEAR_COLOR.clone();
    this.scene.ambientColor.set(0, 0, 0);
    this.scene.skipPointerMovePicking = true;
    this.scene.fogMode = Scene.FOGMODE_EXP2;
    this.scene.fogDensity = 0.024;
    this.scene.fogColor.set(CLEAR_COLOR.r, CLEAR_COLOR.g, CLEAR_COLOR.b);

    this.cameraRig = new CameraRig(this.scene);
    this.fire = new FireKit(this.scene);
    // Sân ban đầu theo ArenaConfig (sân thử dùng mãi; lượt chơi dựng lại ở mỗi roomEnter).
    this.arena = new ArenaStage(this.scene, { halfSize: arena.halfSize, variant: 0, kind: "normal" }, this.fire);

    const params = new URLSearchParams(typeof location === "undefined" ? "" : location.search);
    this.urlShadow = parseShadowMode(params.get("shadow"));
    this.urlOutline = parseOutlineMode(params.get("outline"));
    this.frozen = new FrozenMaterialRefresher(this.scene);
    this.outline = new OutlineManager(this.scene, this.cameraRig.camera, this.urlOutline ?? DEFAULT_OUTLINE);
    this.markers = new Markers(this.scene);
    this.shadows = new ShadowManager(
      this.arena.sun,
      this.arena.shadowReceivers,
      this.markers,
      this.urlShadow ?? DEFAULT_SHADOW,
      shadowExtent(arena.halfSize),
    );
    this.kit = new PlaceholderKit(this.scene, this.outline);
    this.enemyAssets = new EnemyAssets(this.scene, undefined, true);
    this.views = new EntityViews(sim, {
      scene: this.scene,
      outline: this.outline,
      markers: this.markers,
      shadows: this.shadows,
      kit: this.kit,
      enemies: this.enemyAssets,
    });

    this.ready = HeroTemplate.load(this.scene).then(
      (t) => {
        if (!this.disposed) this.views.setHeroTemplate(t);
      },
      (err: unknown) => console.error("[render] Không nạp được model hero, giữ hình tạm.", err),
    );
    // Sân chỉ tự dựng đạo cụ (nạp bộ môi trường) sau khi màn tải đầu đã xong; game mở vào trại thì
    // enterCamp chạy ngay trong cùng lượt nên bộ đạo cụ chưa nạp cho tới khi vào lượt chơi.
    void this.ready.then(() => {
      if (!this.disposed) this.arena.wake();
    });
    this.arena.onLoading((on) => this.setCover(on));

    window.addEventListener("resize", this.onResize);
    const q = parseQuality(params.get("quality"));
    if (q) this.setQuality(q);
  }

  /**
   * Vào trại lửa: ẩn sân và cổng, bỏ xác quái, dựng cảnh trại, camera trại lửa (gần, thấp, nhìn chếch từ
   * trước mặt). Gọi sau khi sim đã có nhân vật đứng ở (0, 0). Gọi lại khi đang ở trại thì chỉ đặt lại camera.
   */
  enterCamp(): void {
    setHeroRestStance(true);
    this.views.clearCorpses();
    this.views.cancelHeroDrops();
    if (!this.camp) {
      this.arena.setHidden(true);
      this.camp = new CampScene(this.scene, this.arena, this.fire, this.decorOn());
      this.shadows.addReceiver(this.camp.ground);
      this.shadows.setExtent(CAMP_SHADOW_EXTENT);
      this.cameraRig.setFraming(CAMP_FRAMING);
      this.frozen.refresh();
    }
    this.views.snapToSim();
    if (this.followId !== null) {
      const p = this.views.displayPosition(this.followId);
      if (p) this.cameraRig.snapTo(p.x, p.z);
    }
  }

  /** Rời trại lửa: hủy cảnh trại, trả sân, ánh sáng, sương, camera về kiểu chiến đấu. roomEnter dựng phòng. */
  leaveCamp(): void {
    setHeroRestStance(false);
    const camp = this.camp;
    if (!camp) return;
    this.camp = null;
    this.shadows.removeReceiver(camp.ground);
    camp.dispose();
    this.arena.setHidden(false);
    this.shadows.setExtent(shadowExtent(this.arena.look?.halfSize ?? 13));
    this.cameraRig.setFraming(null);
    this.frozen.refresh();
  }

  get inCamp(): boolean {
    return this.camp !== null;
  }

  /**
   * Chất lượng đồ họa. low: không bóng, viền lưới, vẽ ở 0,7 lần mật độ điểm ảnh (kẹp 0,75 đến 1,5), tắt
   * tàn lửa bay và sương trôi ở trại. mid: bóng đĩa, viền lưới, mật độ điểm ảnh trần 2. high: bóng theo
   * dáng nhân vật, viền lưới, trần 2,5. Tham số URL ?shadow, ?outline vẫn ghi đè.
   */
  setQuality(q: Quality): void {
    const p = QUALITY_PRESETS[q];
    this.quality = q;
    this.shadows.setMode(this.urlShadow ?? p.shadow, false);
    this.outline.setMode(this.urlOutline ?? p.outline);
    const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
    this.engine.setHardwareScalingLevel(hardwareScalingFor(q, dpr));
    this.camp?.setDecor(p.decor);
    this.fire.setFullLayers(p.decor);
    this.arena.setDetail(p.decor);
  }

  getQuality(): Quality | null {
    return this.quality;
  }

  private decorOn(): boolean {
    return this.quality ? QUALITY_PRESETS[this.quality].decor : true;
  }

  /** Nghe sự kiện sim: thực thể (spawn, despawn, hit), vào phòng (dựng lại sân), mở cửa. */
  attach(bus: SimEventBus): () => void {
    const offs = [
      this.views.attach(bus),
      // runStart tới trước roomEnter trong cùng lượt phát: chọn bộ môi trường của chapter trước khi dựng phòng.
      bus.on("runStart", (e) => void this.prepareStage(e.stageId)),
      // Quái xuất hiện mà model chưa nạp (sân thử, quái boss gọi ra): nạp rồi thay hình tạm.
      bus.on("spawn", (e) => {
        if (e.kind !== "enemy") return;
        const ent = this.sim.getEntity(e.id);
        if (ent && ent.kind === "enemy" && this.enemyAssets.missing(ent.archetype)) this.loadEnemies([ent.archetype]);
      }),
      bus.on("roomEnter", (e) => this.setRoom(e.halfSize, e.variant, e.kind)),
      bus.on("doorOpen", (e) => this.openDoor(e.x, e.z)),
    ];
    return () => {
      for (const off of offs) off();
    };
  }

  /**
   * Sang phòng mới: dựng lại sân theo cỡ và kiểu trang trí, cổng đóng, bỏ xác quái còn đang diễn,
   * đặt thẳng các view về vị trí sim và nhảy camera tới người chơi (không trượt qua cả sân).
   */
  setRoom(halfSize: number, variant: number, kind: RoomKind = "normal"): void {
    // Lỡ có roomEnter khi còn ở trại (game chưa gọi leaveCamp) thì tự rời trại.
    if (this.camp) this.leaveCamp();
    this.arena.build({ halfSize, variant, kind });
    this.shadows.setExtent(shadowExtent(halfSize));
    this.views.clearCorpses();
    this.views.snapToSim();
    if (this.followId !== null) {
      const p = this.views.displayPosition(this.followId);
      if (p) this.cameraRig.snapTo(p.x, p.z);
    }
  }

  /**
   * Chọn bộ môi trường theo chapter (forest, crystal, sunken). Bộ chỉ nạp khi cần, bộ của chủ đề khác được
   * giải phóng. Trong lúc nạp có màn che tối phủ canvas. Game có thể gọi trước (và chờ) khi bấm xuất chinh
   * để nạp xong rồi mới phát runStart; không gọi thì runStart tự gọi.
   */
  setTheme(theme: ChapterTheme): Promise<void> {
    return this.arena.setTheme(theme);
  }

  /** Nạp sẵn bộ môi trường của stage (gọi được từ trại lửa trước khi xuất chinh). */
  prepareStage(stageId: string): Promise<void> {
    const chapter = chapterOfStage(stageId)?.id ?? 1;
    const archetypes = CODEX_ENEMIES.filter((c) => c.chapter === chapter).map((c) => c.id);
    return Promise.all([this.setTheme(themeOfStage(stageId)), this.loadEnemies(archetypes)]).then(() => undefined);
  }

  /** Nạp model của các loại quái này rồi thay hình tạm của những con đang có trên sân. */
  loadEnemies(archetypes: string[]): Promise<void> {
    return this.enemyAssets.ensure(archetypes).then(() => {
      if (!this.disposed) this.views.refreshEnemyModels();
    });
  }

  /** Cảnh trại lửa đang hiện (null khi đang trong lượt chơi). Ui dùng focusNpc, npcScreenPos. */
  get campScene(): CampScene | null {
    return this.camp;
  }

  getTheme(): ChapterTheme {
    return this.arena.currentTheme;
  }

  /** Số liệu sân (bộ đạo cụ, lưới, tam giác) để đo. */
  arenaStats(): ArenaStats {
    return this.arena.stats();
  }

  /** Phòng đang hiển thị (cỡ, variant, loại). */
  getRoom(): RoomLook | null {
    return this.arena.look;
  }

  /** Mở cổng ra ở mép +Z. (x, z) là điểm cửa của sim. */
  openDoor(x: number, z: number): void {
    this.arena.openDoor(x, z);
  }

  /** Màn vào trận: nhân vật rơi từ trên xuống. onLand gọi lúc chạm đất. */
  playHeroDrop(id: EntityId, onLand?: () => void): void {
    // Ở trại lửa không diễn màn nhảy xuống.
    if (this.camp) return;
    this.views.playHeroDrop(id, onLand);
  }

  /** Mức đổ bóng: "high" bóng thật theo dáng nhân vật, "disc" đĩa tròn dưới chân, "off" tắt. Để thử; nguồn chính là setQuality. */
  setShadowMode(mode: ShadowMode): void {
    this.shadows.setMode(mode, false);
  }

  getShadowMode(): ShadowMode {
    return this.shadows.getMode();
  }

  setOutlineMode(mode: OutlineMode): void {
    this.outline.setMode(mode);
  }

  getOutlineMode(): OutlineMode {
    return this.outline.getMode();
  }

  /** Chọn thực thể để camera bám theo. snap = true thì nhảy thẳng tới, không trượt. */
  setFollowTarget(id: EntityId | null, snap = true): void {
    this.followId = id;
    if (snap && id !== null) {
      const p = this.views.displayPosition(id);
      if (p) this.cameraRig.snapTo(p.x, p.z);
    }
  }

  /** Vị trí đã nội suy của một thực thể (theo khung vừa vẽ), kể cả xác quái đang diễn. */
  getDisplayPosition(id: EntityId): { x: number; z: number } | null {
    return this.views.displayPosition(id);
  }

  /** Chiếu điểm thế giới ra tọa độ CSS px trong canvas (theo khung vừa vẽ). False nếu ở sau camera. */
  worldToScreen(x: number, y: number, z: number, out: { x: number; y: number }): boolean {
    const m = this.scene.getTransformMatrix();
    const p = this.tmp;
    p.set(x, y, z);
    const w = x * m.m[3]! + y * m.m[7]! + z * m.m[11]! + m.m[15]!;
    if (w <= 1e-6) return false;
    Vector3.TransformCoordinatesToRef(p, m, p);
    out.x = (p.x * 0.5 + 0.5) * this.canvas.clientWidth;
    out.y = (0.5 - p.y * 0.5) * this.canvas.clientHeight;
    return true;
  }

  addTrauma(amount: number): void {
    this.cameraRig.addTrauma(amount);
  }

  getGear(id: EntityId): GearView | null {
    return this.views.gear(id);
  }

  /** Chiếu điểm màn hình (tọa độ client) xuống mặt sàn y = 0. */
  projectToGround(clientX: number, clientY: number): { x: number; z: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    this.scene.createPickingRayToRef(clientX - rect.left, clientY - rect.top, null, this.ray, this.cameraRig.camera);
    const o = this.ray.origin;
    const d = this.ray.direction;
    if (d.y > -1e-6) return null;
    const t = -o.y / d.y;
    return { x: o.x + d.x * t, z: o.z + d.z * t };
  }

  /** Vẽ một khung: đặt view theo alpha, camera bám và rung, rồi render scene. */
  renderFrame(alpha: number, dtSeconds: number): void {
    const dt = Math.min(0.1, Math.max(0, dtSeconds));
    this.views.sync(alpha, dt);
    if (this.followId !== null) {
      const p = this.views.displayPosition(this.followId);
      if (p) this.cameraRig.follow(p.x, p.z, dt);
    }
    this.cameraRig.update(dt);
    this.fire.update(dt);
    if (this.camp) this.camp.update(dt);
    else this.arena.update(dt, this.followId !== null ? this.views.displayPosition(this.followId) : null);
    this.scene.render();
    this.frozen.tick();
  }

  /** Số liệu để soi hiệu năng (dev handle, bảng chỉnh). */
  stats(): { drawCalls: number; frameMs: number; activeMeshes: number; views: number; corpses: number; fps: number } {
    // Bộ đếm chỉ bật khi có người hỏi lần đầu (có chút chi phí mỗi khung).
    this.instrumentation ??= new SceneInstrumentation(this.scene);
    this.instrumentation.captureFrameTime = true;
    return {
      drawCalls: this.instrumentation.drawCallsCounter.current,
      activeMeshes: this.scene.getActiveMeshes().length,
      views: this.views.size,
      corpses: this.views.corpseCount,
      frameMs: +this.instrumentation.frameTimeCounter.average.toFixed(2),
      fps: Math.round(this.engine.getFps()),
    };
  }

  /** Màn che tối phủ canvas khi đang nạp bộ môi trường; tắt dần sau khi nạp xong vài khung (shader biên dịch). */
  private setCover(on: boolean): void {
    if (typeof document === "undefined" || this.disposed) return;
    window.clearTimeout(this.coverTimer);
    if (on) {
      if (!this.cover) {
        const d = document.createElement("div");
        d.style.cssText = "position:fixed;inset:0;background:#05070a;opacity:0;pointer-events:none;transition:opacity 0.25s ease;z-index:5";
        this.cover = d;
      }
      const host = this.canvas.parentElement ?? document.body;
      if (this.cover.parentElement !== host) this.canvas.insertAdjacentElement("afterend", this.cover);
      this.cover.style.transition = "none";
      this.cover.style.opacity = "1";
      return;
    }
    const c = this.cover;
    if (!c) return;
    this.coverTimer = window.setTimeout(() => {
      c.style.transition = "opacity 0.35s ease";
      c.style.opacity = "0";
    }, 180);
  }

  dispose(): void {
    this.disposed = true;
    window.clearTimeout(this.coverTimer);
    this.cover?.remove();
    this.instrumentation?.dispose();
    window.removeEventListener("resize", this.onResize);
    this.views.clear();
    this.camp?.dispose();
    this.camp = null;
    this.kit.dispose();
    this.markers.dispose();
    this.outline.dispose();
    this.arena.dispose();
    this.fire.dispose();
    this.scene.dispose();
    this.engine.dispose();
  }
}

/** Chủ đề môi trường của stage (theo chapter chứa nó), mặc định forest. */
export function themeOfStage(stageId: string): ChapterTheme {
  return chapterOfStage(stageId)?.theme ?? "forest";
}
