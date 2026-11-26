// Quái có model: ánh xạ trạng thái sim sang clip (spawn, idle, move, windup, strike, recover, stagger,
// death, và clip riêng từng đòn nếu manifest có attackClips), trộn bằng blending sẵn có của Babylon, dừng
// animation khi dừng hình, hiện dần khi xuất hiện, diễn clip chết rồi chìm và mờ dần.
// Nhuộm trạng thái xấu (băng, độc) và cuồng nộ của boss bằng cách đổi sang bản vật liệu dùng chung.
import type { AnimationGroup } from "@babylonjs/core/Animations/animationGroup";
import type { Material } from "@babylonjs/core/Materials/material";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { SIM_HZ } from "../../sim/core/constants";
import type { EnemyEntity, Entity } from "../../sim/core/entity";
import type { EnemyInstance, EnemyTemplate, ModelLook } from "../enemies/enemyAssets";
import { ATTACK_PHASES, attackPlayback, clamp, isAttackPhase, pickClipKey } from "../enemies/enemyClips";
import { attackPhaseSeconds, spawnSeconds } from "../enemies/enemyTiming";
import type { MaterialVariants, StatusTint, VariantSpec } from "../enemies/materialVariants";
import { EntityMarkers, type Markers } from "../markers";
import type { InkStyle, OutlineManager } from "../outline/outline";
import type { ShadowManager } from "../shadows";
import { CORPSE_SECONDS, FLASH_SECONDS, type EntityView } from "./types";

export interface EnemyModelDeps {
  scene: Scene;
  markers: Markers;
  shadows: ShadowManager;
  outline: OutlineManager;
  variants: MaterialVariants;
}

const LOOPING = new Set<string>(["idle", "move"]);
const BLEND_SPEED = 0.18;
/** Boss giai đoạn 2 to thêm chừng này. */
const RAGE_SCALE = 1.08;

/** Trạng thái xấu đang hiện trên quái (độc ưu tiên hơn băng khi dính cả hai). */
export function statusOf(e: EnemyEntity): StatusTint {
  if ((e.poisonTicks ?? 0) > 0) return "poison";
  if ((e.slowTicks ?? 0) > 0) return "ice";
  return "none";
}

export function isEnraged(e: EnemyEntity): boolean {
  return (e.bossPhase ?? 0) >= 2;
}

export class EnemyModelView implements EntityView {
  readonly root: TransformNode;
  readonly isPlaceholder = false;
  readonly archetype: string;
  private readonly deps: EnemyModelDeps;
  private readonly template: EnemyTemplate;
  private readonly look: ModelLook;
  private readonly body: TransformNode;
  private readonly model: EnemyInstance;
  private readonly marks: EntityMarkers;
  private readonly hulls: Mesh[] = [];
  private readonly baseMats: (Material | null)[];
  private current: AnimationGroup | null = null;
  private stateSeq = -1;
  private baseSpeed = 1;
  private frozen = false;
  private flashLeft = 0;
  private corpseTime = -1;
  private ink: InkStyle = "ink";
  private visibility = 1;
  private variant: VariantSpec;
  private rageScale = 1;
  private ragePulse = 0;

  constructor(deps: EnemyModelDeps, template: EnemyTemplate, e: EnemyEntity, look: ModelLook) {
    this.deps = deps;
    this.template = template;
    this.look = look;
    this.archetype = e.archetype;
    this.root = new TransformNode(`ent_${e.id}`, deps.scene);
    this.body = new TransformNode(`ent_${e.id}_body`, deps.scene);
    this.body.parent = this.root;
    this.model = template.instantiate();
    this.model.root.parent = this.body;
    if (look.scale !== 1) this.model.root.scaling.scaleInPlace(look.scale);
    this.baseMats = this.model.meshes.map((m) => m.material);
    this.ink = inkFor(e);
    for (const m of this.model.meshes) {
      m.overlayColor = Color3.White();
      m.overlayAlpha = 0.9;
      const hull = deps.outline.addMesh(m, this.ink);
      if (hull) this.hulls.push(hull);
      deps.shadows.addCaster(m);
    }
    this.variant = { tint: look.tint, status: "none", rage: false };
    this.applyVariant({ tint: look.tint, status: statusOf(e), rage: isEnraged(e) }, true);
    this.marks = new EntityMarkers(deps.markers, this.root, e.radius, look.height);
    for (const g of this.model.clips.values()) {
      g.enableBlending = true;
      g.blendingSpeed = BLEND_SPEED;
    }
  }

  update(ent: Entity, alpha: number, dt: number): void {
    if (ent.kind !== "enemy") return;
    const e = ent;
    const armored = e.armor > 0;
    const ink = inkFor(e);
    if (ink !== this.ink) {
      this.ink = ink;
      const mat = this.deps.outline.material(ink);
      for (const h of this.hulls) h.material = mat;
    }
    const rage = isEnraged(e);
    if (rage && !this.variant.rage) this.ragePulse = 1;
    this.applyVariant({ tint: this.look.tint, status: statusOf(e), rage });
    this.updateRageScale(rage, dt);
    this.marks.update(dt, e.markTicks > 0, armored);
    this.animate(e, alpha);
    this.setFrozen(e.hitstopTicks > 0);
    this.updateFlash(dt);
  }

  flash(): void {
    this.flashLeft = FLASH_SECONDS;
    for (const m of this.model.meshes) m.renderOverlay = true;
  }

  beginCorpse(): void {
    this.corpseTime = 0;
    this.setFrozen(false);
    this.marks.update(0, false, false);
    this.applyVariant({ tint: this.look.tint, status: "none", rage: this.variant.rage });
    if (!this.play("death", false, 1)) this.current?.pause();
  }

  updateCorpse(dt: number): boolean {
    this.corpseTime += dt;
    this.updateFlash(dt);
    const u = Math.min(1, this.corpseTime / CORPSE_SECONDS);
    const fade = Math.max(0, (u - 0.5) / 0.5);
    this.body.position.y = -fade * fade * 0.8;
    this.setVisibility(1 - fade);
    this.marks.shadow.scaling.setAll(Math.max(0.05, 1 - fade));
    return u < 1;
  }

  dispose(): void {
    this.marks.dispose();
    for (const g of this.model.clips.values()) g.stop();
    this.model.dispose();
    this.root.dispose(false, false);
  }

  /** Đổi sang bản vật liệu ứng với trạng thái (chỉ khi đổi). */
  private applyVariant(v: VariantSpec, force = false): void {
    const cur = this.variant;
    if (!force && cur.status === v.status && cur.rage === v.rage && cur.tint === v.tint) return;
    this.variant = v;
    this.model.meshes.forEach((m, i) => {
      m.material = this.deps.variants.get(this.baseMats[i] ?? null, v);
    });
  }

  /** Cuồng nộ: to thêm 8%, lúc chuyển giai đoạn phồng lên một nhịp. */
  private updateRageScale(rage: boolean, dt: number): void {
    const target = rage ? RAGE_SCALE : 1;
    this.ragePulse = Math.max(0, this.ragePulse - dt * 1.6);
    if (Math.abs(this.rageScale - target) < 1e-3 && this.ragePulse <= 0) return;
    this.rageScale += (target - this.rageScale) * (1 - Math.exp(-6 * dt));
    const pulse = Math.sin((1 - this.ragePulse) * Math.PI) * this.ragePulse * 0.12;
    this.body.scaling.setAll(this.rageScale + pulse);
  }

  private animate(e: EnemyEntity, alpha: number): void {
    const frozen = e.hitstopTicks > 0;
    const stateTime = Math.max(0, e.stateTick - 1 + (frozen ? 1 : alpha)) / SIM_HZ;
    if (e.state === "spawn") {
      const p = Math.min(1, stateTime / spawnSeconds());
      this.setVisibility(p);
      this.body.position.y = -(1 - p) * (1 - p) * 0.6;
    } else if (this.visibility < 1) {
      this.setVisibility(1);
      this.body.position.y = 0;
    }
    const changed = e.stateSeq !== this.stateSeq;
    this.stateSeq = e.stateSeq;
    const clips = this.model.clips;
    const has = (k: string): boolean => clips.has(k);
    const key = pickClipKey(has, e.state, e.attackId);
    if (!key) return;
    const group = clips.get(key)!;
    const fps = group.targetedAnimations[0]?.animation.framePerSecond ?? 60;
    const clipSec = (group.to - group.from) / fps;

    if (isAttackPhase(e.state)) {
      // Các pha của đòn dùng chung clip này (để biết clip phủ những pha nào).
      const covers: number[] = [];
      ATTACK_PHASES.forEach((p, i) => {
        const k = pickClipKey(has, p, e.attackId);
        if (k && clips.get(k) === group) covers.push(i);
      });
      const phase = ATTACK_PHASES.indexOf(e.state);
      const dur: [number, number, number] = [
        attackPhaseSeconds(e.archetype, e.attackId, "windup"),
        attackPhaseSeconds(e.archetype, e.attackId, "strike"),
        attackPhaseSeconds(e.archetype, e.attackId, "recover"),
      ];
      const strikeAt = this.template.strikeAtFor(e.attackId) ?? clipSec * 0.5;
      const pb = attackPlayback(phase, covers, clipSec, strikeAt, dur);
      // Đòn mượn clip chạy hoặc đứng (ví dụ boss lao tới bằng clip Run): lặp ở tốc độ gốc.
      const loops = group === clips.get("move") || group === clips.get("idle");
      if (loops) {
        pb.speed = 1;
        pb.startSec = 0;
      }
      if (phase > 0 && this.current === group) {
        // Đang phát đúng clip này từ pha trước: chạy tiếp, chỉ đổi tốc độ.
        this.baseSpeed = pb.speed;
        if (!this.frozen) group.speedRatio = pb.speed;
        return;
      }
      if (changed || this.current !== group) this.play(key, loops, pb.speed, true, pb.startSec * fps);
      return;
    }

    let speed = 1;
    if (e.state === "chase") speed = clamp(Math.hypot(e.vx, e.vz) / Math.max(0.5, e.moveSpeed), 0.5, 1.6);
    else if (e.state === "spawn") speed = clamp(clipSec / spawnSeconds(), 0.5, 4);
    if (changed || this.current !== group) {
      this.play(key, LOOPING.has(key), speed, true);
    } else if (e.state === "chase") {
      this.baseSpeed = speed;
      if (!this.frozen) group.speedRatio = speed;
    }
  }

  private play(key: string, loop: boolean, speed: number, restart = true, fromFrame?: number): boolean {
    const g = this.model.clips.get(key);
    if (!g) return false;
    if (this.current === g && !restart) return true;
    if (this.current && this.current !== g) this.current.stop();
    this.current = g;
    this.baseSpeed = speed;
    g.start(loop, this.frozen ? 0 : speed, g.from, g.to);
    if (fromFrame !== undefined && fromFrame > 0) g.goToFrame(g.from + fromFrame);
    return true;
  }

  private setFrozen(on: boolean): void {
    if (on === this.frozen) return;
    this.frozen = on;
    if (this.current) this.current.speedRatio = on ? 0 : this.baseSpeed;
  }

  private updateFlash(dt: number): void {
    if (this.flashLeft <= 0) return;
    this.flashLeft -= dt;
    if (this.flashLeft <= 0) for (const m of this.model.meshes) m.renderOverlay = false;
  }

  private setVisibility(v: number): void {
    if (Math.abs(v - this.visibility) < 1e-3) return;
    this.visibility = v;
    for (const m of this.model.meshes) m.visibility = v;
    // Vật liệu viền không có độ trong: ẩn hẳn khi thân đã mờ quá nửa.
    for (const h of this.hulls) h.isVisible = v > 0.55;
  }
}

/** Màu viền: boss cuồng nộ viền đỏ, còn giáp viền thép, còn lại mực đen. */
function inkFor(e: EnemyEntity): InkStyle {
  if (isEnraged(e)) return "rage";
  return e.armor > 0 ? "armor" : "ink";
}
