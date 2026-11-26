// Quái hình tạm: diễn bằng biến đổi đơn giản trên một node thân (co giãn khi gồng, chúi khi ra đòn,
// nghiêng khi lao, ngả ra sau khi choáng), trồi lên khi xuất hiện, chìm và thu nhỏ khi chết.
// Trạng thái xấu và cuồng nộ của boss nhuộm bằng màu instance (không thêm vật liệu, không thêm lượt vẽ).
import { Color4 } from "@babylonjs/core/Maths/math.color";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import type { EnemyEntity, Entity } from "../../sim/core/entity";
import { SIM_HZ } from "../../sim/core/constants";
import { attackPhaseSeconds, spawnSeconds } from "../enemies/enemyTiming";
import { EntityMarkers, type Markers } from "../markers";
import { type PlaceholderKit, type PlaceholderParts } from "../placeholders";
import type { StatusTint } from "../enemies/materialVariants";
import { isEnraged, statusOf } from "./enemyModelView";
import { CORPSE_SECONDS, FLASH_SECONDS, type EntityView } from "./types";

const WHITE = new Color4(1, 1, 1, 1);
const FLASH = new Color4(4, 4, 4, 1);
const TINTS: Record<StatusTint, Color4> = {
  none: WHITE,
  ice: new Color4(0.6, 0.9, 1.45, 1),
  poison: new Color4(0.6, 1.25, 0.45, 1),
};
const RAGE = new Color4(1.7, 0.55, 0.5, 1);

export interface EnemyViewDeps {
  scene: Scene;
  markers: Markers;
  kit: PlaceholderKit;
}

function approach(cur: number, target: number, k: number): number {
  return cur + (target - cur) * k;
}

export class EnemyPlaceholderView implements EntityView {
  readonly root: TransformNode;
  readonly isPlaceholder = true;
  readonly archetype: string;
  private readonly body: TransformNode;
  private readonly parts: PlaceholderParts;
  private readonly marks: EntityMarkers;
  private flashLeft = 0;
  private time = 0;
  private corpseTime = -1;
  private armored = false;
  private tint: Color4 = WHITE;

  constructor(deps: EnemyViewDeps, e: EnemyEntity) {
    this.archetype = e.archetype;
    this.root = new TransformNode(`ent_${e.id}`, deps.scene);
    this.body = new TransformNode(`ent_${e.id}_body`, deps.scene);
    this.body.parent = this.root;
    this.parts = deps.kit.create(e.archetype, e.radius, this.body);
    this.marks = new EntityMarkers(deps.markers, this.root, e.radius, this.parts.height);
    this.armored = e.armor > 0;
    this.setArmorVisible(this.armored);
  }

  update(ent: Entity, alpha: number, dt: number): void {
    if (ent.kind !== "enemy") return;
    const e = ent;
    const frozen = e.hitstopTicks > 0;
    const fdt = frozen ? 0 : dt;
    this.time += fdt;
    const armored = e.armor > 0;
    if (armored !== this.armored) {
      this.armored = armored;
      this.setArmorVisible(armored);
    }
    this.marks.update(dt, e.markTicks > 0, armored);
    const rage = isEnraged(e);
    const tint = rage ? RAGE : TINTS[statusOf(e)];
    if (tint !== this.tint) {
      this.tint = tint;
      if (this.flashLeft <= 0) this.setColor(tint);
    }
    const s = rage ? 1.08 : 1;
    if (this.root.scaling.x !== s) this.root.scaling.setAll(s);
    this.pose(e, alpha, fdt, frozen);
    this.updateFlash(dt);
  }

  flash(): void {
    this.flashLeft = FLASH_SECONDS;
    this.setColor(FLASH);
  }

  beginCorpse(): void {
    this.corpseTime = 0;
    this.marks.update(0, false, false);
    this.flash();
  }

  updateCorpse(dt: number): boolean {
    this.corpseTime += dt;
    this.updateFlash(dt);
    const u = Math.min(1, this.corpseTime / CORPSE_SECONDS);
    const b = this.body;
    // Khựng một nhịp, ngả ra sau rồi chìm xuống sàn và thu nhỏ.
    const sink = Math.max(0, (u - 0.25) / 0.75);
    b.rotation.x = approach(b.rotation.x, -0.9, 0.2);
    b.position.y = -sink * sink * this.parts.height * 0.9;
    const s = 1 - 0.6 * sink;
    b.scaling.set(s * (1 + 0.15 * sink), s, s * (1 + 0.15 * sink));
    this.marks.shadow.scaling.setAll(Math.max(0.05, 1 - sink) * this.parts.scale * 0.5);
    return u < 1;
  }

  dispose(): void {
    this.marks.dispose();
    for (const p of this.parts.instances) {
      p.hull?.dispose();
      p.inst.dispose();
    }
    this.root.dispose(false, false);
  }

  private pose(e: EnemyEntity, alpha: number, dt: number, frozen: boolean): void {
    const b = this.body;
    const k = 1 - Math.exp(-14 * dt);
    const stateTime = Math.max(0, e.stateTick - 1 + (frozen ? 1 : alpha)) / SIM_HZ;
    let y = 0, rx = 0, rz = 0, sy = 1, sxz = 1;
    switch (e.state) {
      case "spawn": {
        const p = Math.min(1, stateTime / spawnSeconds());
        y = -(1 - p) * (1 - p) * this.parts.height;
        sxz = sy = 0.5 + 0.5 * p;
        b.position.y = y;
        b.scaling.set(sxz, sy, sxz);
        b.rotation.set(0, 0, 0);
        return;
      }
      case "idle":
        sy = 1 + Math.sin(this.time * 3) * 0.03;
        break;
      case "chase": {
        const speed = Math.hypot(e.vx, e.vz);
        y = Math.abs(Math.sin(this.time * 11)) * 0.08 * Math.min(1, speed);
        rx = Math.min(0.3, 0.06 * speed);
        break;
      }
      case "windup": {
        const p = Math.min(1, stateTime / attackPhaseSeconds(e.archetype, e.attackId, "windup"));
        sy = 1 - 0.2 * p;
        sxz = 1 + 0.14 * p;
        rx = -0.28 * p;
        rz = Math.sin(this.time * 55) * 0.05 * p;
        break;
      }
      case "strike":
        rx = 0.5;
        sy = 1.14;
        sxz = 0.94;
        break;
      case "recover":
        rx = 0.15;
        break;
      case "stagger":
        rx = -0.35;
        rz = Math.sin(this.time * 40) * 0.06;
        sy = 0.94;
        break;
    }
    // Ra đòn và choáng cần bật ngay, các trạng thái khác chuyển mượt.
    const snap = e.state === "strike" || e.state === "stagger" ? Math.max(k, 0.6) : k;
    b.position.y = approach(b.position.y, y, snap);
    b.rotation.x = approach(b.rotation.x, rx, snap);
    b.rotation.z = e.state === "windup" || e.state === "stagger" ? rz : approach(b.rotation.z, 0, k);
    b.scaling.x = approach(b.scaling.x, sxz, snap);
    b.scaling.y = approach(b.scaling.y, sy, snap);
    b.scaling.z = approach(b.scaling.z, sxz, snap);
  }

  private updateFlash(dt: number): void {
    if (this.flashLeft <= 0) return;
    this.flashLeft -= dt;
    if (this.flashLeft <= 0) this.setColor(this.corpseTime >= 0 ? WHITE : this.tint);
  }

  private setColor(c: Color4): void {
    for (const p of this.parts.instances) p.inst.instancedBuffers.color = c;
  }

  private setArmorVisible(on: boolean): void {
    for (const p of this.parts.instances) {
      if (p.role !== "armor") continue;
      p.inst.setEnabled(on);
    }
  }
}
