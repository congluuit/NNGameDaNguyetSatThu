import type { GearView, SimView } from "../game/context";
import type { EnemyEntity, Entity, EntityId, PlayerEntity } from "../sim/core/entity";
import type { SimEventBus } from "../sim/core/events";
import type { EnemyAssets } from "./enemies/enemyAssets";
import type { HeroTemplate } from "./hero/heroAsset";
import type { Markers } from "./markers";
import type { OutlineManager } from "./outline/outline";
import type { PlaceholderKit } from "./placeholders";
import type { ShadowManager } from "./shadows";
import { EnemyModelView } from "./views/enemyModelView";
import { EnemyPlaceholderView } from "./views/enemyPlaceholderView";
import { HeroView } from "./views/heroView";
import type { EntityView } from "./views/types";
import type { Scene } from "@babylonjs/core/scene";

/** Phần trạng thái sim mà render được phép đọc. Giữ tên cũ cho chỗ nào còn dùng. */
export type SimReadView = SimView;

export interface ViewDeps {
  scene: Scene;
  outline: OutlineManager;
  markers: Markers;
  shadows: ShadowManager;
  kit: PlaceholderKit;
  enemies: EnemyAssets;
}

/** Thực thể dời quá chừng này trong một bước là dịch chuyển (sang phòng mới): đặt thẳng, không trượt. */
const TELEPORT_DIST = 8;

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

interface Corpse {
  id: EntityId;
  view: EntityView;
}

/**
 * Ánh xạ id thực thể sang view. Tạo view khi nghe spawn (đạn thì bỏ qua, vfx tự vẽ), giữ xác khi quái
 * bị hủy vì chết, chớp trắng khi nghe hit. Mỗi khung đặt vị trí nội suy giữa bước trước và hiện tại.
 */
export class EntityViews {
  private readonly views = new Map<EntityId, EntityView>();
  private readonly corpses: Corpse[] = [];
  private readonly sim: SimView;
  private readonly deps: ViewDeps;
  private hero: HeroTemplate | null = null;

  constructor(sim: SimView, deps: ViewDeps) {
    this.sim = sim;
    this.deps = deps;
  }

  /** Nghe spawn, despawn, hit từ bus. Trả về hàm hủy nghe. */
  attach(bus: SimEventBus): () => void {
    const offs = [
      bus.on("spawn", (e) => {
        const entity = this.sim.getEntity(e.id);
        // Có thể đã bị hủy ngay trong cùng bước, khi đó bỏ qua.
        if (entity) this.ensureView(entity);
      }),
      bus.on("despawn", (e) => {
        if (e.reason === "killed") this.toCorpse(e.id);
        else this.removeView(e.id);
      }),
      bus.on("hit", (e) => this.views.get(e.targetId)?.flash()),
    ];
    return () => {
      for (const off of offs) off();
    };
  }

  /** Model hero đã nạp: thay hình tạm của mọi người chơi đang có. */
  setHeroTemplate(t: HeroTemplate): void {
    this.hero = t;
    for (const v of this.views.values()) if (v instanceof HeroView) v.setModel(t);
  }

  /** Diễn màn nhảy xuống cho một người chơi. */
  playHeroDrop(id: EntityId, onLand?: () => void): void {
    const v = this.views.get(id);
    if (v instanceof HeroView) v.playDrop(onLand);
    else onLand?.();
  }

  /** Dừng mọi màn nhảy xuống đang diễn, đặt nhân vật đứng trên đất (vào trại lửa). */
  cancelHeroDrops(): void {
    for (const v of this.views.values()) if (v instanceof HeroView) v.cancelDrop();
  }

  /** Model quái đã nạp: thay hình tạm của quái đang sống bằng model (nếu loại đó có model). */
  refreshEnemyModels(): void {
    for (const [id, v] of this.views) {
      if (!(v instanceof EnemyPlaceholderView)) continue;
      const e = this.sim.getEntity(id);
      if (!e || e.kind !== "enemy" || !this.deps.enemies.resolve(e.archetype)) continue;
      const pos = v.root.position.clone();
      const rot = v.root.rotation.y;
      v.dispose();
      const nv = this.createEnemy(e);
      nv.root.position.copyFrom(pos);
      nv.root.rotation.y = rot;
      this.views.set(id, nv);
    }
  }

  get(id: EntityId): EntityView | undefined {
    return this.views.get(id);
  }

  /** Ngoại hình theo trang bị của nhân vật người chơi (null nếu không phải hero hoặc còn hình tạm). */
  gear(id: EntityId): GearView | null {
    const v = this.views.get(id);
    return v instanceof HeroView ? v.gearView : null;
  }

  /** Vị trí hiển thị, kể cả xác đang diễn. */
  displayPosition(id: EntityId): { x: number; z: number } | null {
    const v = this.views.get(id) ?? this.corpses.find((c) => c.id === id)?.view;
    return v ? { x: v.root.position.x, z: v.root.position.z } : null;
  }

  get size(): number {
    return this.views.size;
  }

  get corpseCount(): number {
    return this.corpses.length;
  }

  /** Đặt vị trí, hướng và cập nhật view theo alpha trong [0, 1). dt là giây thật. */
  sync(alpha: number, dt: number): void {
    // Co-op: có từ hai nhân vật người chơi thì mỗi người có vòng ấn màu riêng dưới chân.
    let heroes = 0;
    for (const v of this.views.values()) if (v instanceof HeroView) heroes++;
    for (const [id, view] of this.views) {
      if (view instanceof HeroView) view.coopRing = heroes > 1;
      const e = this.sim.getEntity(id);
      if (!e) {
        this.removeView(id);
        continue;
      }
      const node = view.root;
      // Đang dừng hình thì giữ nguyên ở vị trí hiện tại (sim không di chuyển thực thể đó).
      const jump = Math.abs(e.x - e.prevX) + Math.abs(e.z - e.prevZ) > TELEPORT_DIST;
      node.position.x = jump ? e.x : e.prevX + (e.x - e.prevX) * alpha;
      node.position.z = jump ? e.z : e.prevZ + (e.z - e.prevZ) * alpha;
      const a0 = Math.atan2(e.prevFx, e.prevFz);
      const a1 = Math.atan2(e.fx, e.fz);
      node.rotation.y = a0 + wrapAngle(a1 - a0) * alpha;
      view.update(e, alpha, dt);
    }
    for (let i = this.corpses.length - 1; i >= 0; i--) {
      const c = this.corpses[i]!;
      if (!c.view.updateCorpse(dt)) {
        c.view.dispose();
        this.corpses.splice(i, 1);
      }
    }
  }

  /** Bỏ ngay mọi xác đang diễn (sang phòng mới). */
  clearCorpses(): void {
    for (const c of this.corpses) c.view.dispose();
    this.corpses.length = 0;
  }

  /**
   * Đặt thẳng mọi view về vị trí hiện tại của sim (không nội suy), bỏ view của thực thể đã mất.
   * Gọi khi sang phòng: người chơi vừa bị đưa về mép -Z.
   */
  snapToSim(): void {
    for (const [id, view] of this.views) {
      const e = this.sim.getEntity(id);
      if (!e) {
        this.removeView(id);
        continue;
      }
      view.root.position.x = e.x;
      view.root.position.z = e.z;
    }
  }

  /** Dựng lại toàn bộ từ trạng thái sim (sau khi khôi phục snapshot). */
  rebuild(): void {
    this.clear();
    for (const e of this.sim.entities()) this.ensureView(e);
  }

  clear(): void {
    for (const v of this.views.values()) v.dispose();
    this.views.clear();
    for (const c of this.corpses) c.view.dispose();
    this.corpses.length = 0;
  }

  private ensureView(e: Entity): void {
    if (this.views.has(e.id) || e.kind === "projectile") return;
    const view = e.kind === "player" ? this.createHero(e) : this.createEnemy(e);
    view.root.position.set(e.x, 0, e.z);
    view.root.rotation.y = Math.atan2(e.fx, e.fz);
    this.views.set(e.id, view);
  }

  private createHero(e: PlayerEntity): EntityView {
    return new HeroView(this.deps, e, this.hero);
  }

  private createEnemy(e: EnemyEntity): EntityView {
    const model = this.deps.enemies.resolve(e.archetype);
    if (model) {
      try {
        return new EnemyModelView({ ...this.deps, variants: this.deps.enemies.variants }, model.template, e, model.look);
      } catch (err) {
        console.warn(`[render] Lỗi dựng model quái "${e.archetype}", dùng hình tạm.`, err);
      }
    }
    return new EnemyPlaceholderView(this.deps, e);
  }

  private toCorpse(id: EntityId): void {
    const view = this.views.get(id);
    if (!view) return;
    this.views.delete(id);
    view.beginCorpse();
    this.corpses.push({ id, view });
  }

  private removeView(id: EntityId): void {
    const view = this.views.get(id);
    if (!view) return;
    view.dispose();
    this.views.delete(id);
  }
}
