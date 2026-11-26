import type { GearView } from "../game/context";
import {
  BOOT_STYLE,
  CHARM_STYLE,
  GLOVE_STYLE,
  WEAPON_STYLE,
  hexRgb,
  lookKey,
  pieceGlow,
  type WeaponStyle,
} from "../data/gearLook";
import type { EntityId, PlayerEntity } from "../sim/core/entity";
import type { HitEvent } from "../sim/core/events";
import { CHEST_Y, GROUND_Y, rand } from "./core";
import type { FxCore } from "./core";
import { PALETTES } from "./palettes";
import type { Rgb } from "./palettes";
import { CELL } from "./textures";

/*
 * Hiệu ứng theo trang bị (src/data/gearLook.ts), chạy song song với vệt chém và tia trúng chung:
 *   hạt tỏa từ lưỡi liềm theo bậc ánh sáng của vũ khí (bậc 1-2 lấp lánh ở mũi, bậc 3 trở lên tỏa đều),
 *   hạt quanh bùa treo hông, dấu chân theo giày, dấu ấn của găng và mảnh văng của vũ khí khi trúng,
 *   bùng sáng khi đổi đồ (ở trại lửa). Vị trí lưỡi và bùa lấy từ render (ViewApi.getGear), kiểu dáng đọc
 *   thẳng từ PlayerEntity.look.
 */

/** Tham số trình bày. */
const GEAR_FX = {
  /** Hạt mỗi giây mỗi lưỡi theo bậc 0..5 (lúc đứng), nhân thêm khi ra đòn. */
  moteRate: [0, 0.8, 1.6, 5, 9, 15],
  attackMul: 2.2,
  /** Bước chân (mét) giữa hai dấu chân, độ lệch sang hai bên. */
  stride: 0.9,
  footSide: 0.14,
  /** Số mảnh văng thêm khi trúng ở bậc 0 và mỗi bậc cộng thêm. */
  hitBits: 2,
  hitBitsPerTier: 1,
};

function rgb(hex: string): Rgb {
  return hexRgb(hex);
}

function scaleRgb(c: Rgb, k: number): Rgb {
  return { r: c.r * k, g: c.g * k, b: c.b * k };
}

interface Tracked {
  key: string;
  /** Phần lẻ của số hạt chưa phát (tích lũy giữa các khung). */
  moteAcc: number;
  charmAcc: number;
  /** Vị trí dấu chân trước, bên chân kế tiếp. */
  stepX: number;
  stepZ: number;
  foot: number;
  seen: boolean;
}

export class GearFx {
  private readonly fx: FxCore;
  private readonly tracked = new Map<EntityId, Tracked>();
  private readonly blade = new Float32Array(12);

  constructor(fx: FxCore) {
    this.fx = fx;
  }

  private gearOf(id: EntityId): GearView | null {
    const view = this.fx.ctx.view;
    return view.getGear ? view.getGear(id) : null;
  }

  update(dt: number): void {
    const live = new Set<EntityId>();
    for (const e of this.fx.ctx.sim.entities()) {
      if (e.kind !== "player") continue;
      live.add(e.id);
      let t = this.tracked.get(e.id);
      if (!t) {
        t = { key: lookKey(e.look), moteAcc: 0, charmAcc: 0, stepX: e.x, stepZ: e.z, foot: 0, seen: false };
        this.tracked.set(e.id, t);
      }
      const gear = this.gearOf(e.id);
      const key = lookKey(e.look);
      if (key !== t.key) {
        t.key = key;
        if (t.seen) this.equipBurst(e);
      }
      t.seen = true;
      if (e.action === "dead") continue;
      if (gear) {
        this.bladeMotes(e, gear, t, dt);
        this.charmMotes(e, gear, t, dt);
      }
      this.footprints(e, t);
    }
    for (const id of this.tracked.keys()) if (!live.has(id)) this.tracked.delete(id);
  }

  /** Hạt tỏa dọc lưỡi. */
  private bladeMotes(e: PlayerEntity, gear: GearView, t: Tracked, dt: number): void {
    const ws = gear.weapon;
    if (!ws || gear.weaponTier <= 0) return;
    const busy = e.action === "attack" || e.action === "skill";
    t.moteAcc += GEAR_FX.moteRate[gear.weaponTier]! * (busy ? GEAR_FX.attackMul : 1) * dt * 2;
    if (t.moteAcc < 1) return;
    const b = this.blade;
    b.set(gear.blades);
    while (t.moteAcc >= 1) {
      t.moteAcc -= 1;
      const side = Math.random() < 0.5 ? 0 : 6;
      // Bậc thấp chỉ lấp lánh ở mũi lưỡi, bậc cao rải khắp lưỡi.
      const k = gear.weaponTier <= 2 ? rand(0.8, 1) : rand(0.15, 1);
      const x = b[side]! + (b[side + 3]! - b[side]!) * k;
      const y = b[side + 1]! + (b[side + 4]! - b[side + 1]!) * k;
      const z = b[side + 2]! + (b[side + 5]! - b[side + 2]!) * k;
      this.mote(ws, x, y, z, gear.weaponGlow);
    }
  }

  private mote(ws: WeaponStyle, x: number, y: number, z: number, glow: number): void {
    const g = this.fx.glow;
    const c = rgb(ws.glow);
    const core = rgb(ws.core);
    const s = 0.8 + glow * 0.5;
    switch (ws.motes) {
      case "ember":
        // Tàn máu bốc lên, kéo vệt ngắn.
        g.emit({
          mode: "streak", cell: CELL.ember, x, y, z, vx: rand(-0.4, 0.4), vy: rand(0.6, 1.6), vz: rand(-0.4, 0.4), drag: 1.5, gravity: -0.6,
          life: rand(0.45, 0.8), size0: 0.11 * s, size1: 0.04, stretch: 0.05, color: c, alpha: 0.95, alphaEnd: 0,
        });
        break;
      case "shard":
        // Mảnh tinh thể lấp lánh, xoay, rơi nhẹ.
        g.emit({
          cell: CELL.shard, x, y, z, vx: rand(-0.5, 0.5), vy: rand(-0.2, 0.6), vz: rand(-0.5, 0.5), drag: 2, gravity: 1.2,
          life: rand(0.4, 0.7), size0: 0.13 * s, size1: 0.05, rot: rand(0, 6.28), spin: rand(-8, 8), color: Math.random() < 0.3 ? core : c, alpha: 1, alphaEnd: 0,
        });
        break;
      default:
        // Bụi trăng trôi lơ lửng.
        g.emit({
          cell: CELL.glow, x, y, z, vx: rand(-0.25, 0.25), vy: rand(0.1, 0.5), vz: rand(-0.25, 0.25), drag: 1,
          life: rand(0.7, 1.2), size0: 0.12 * s, size1: 0.02, color: Math.random() < 0.4 ? core : c, alpha: 0.85, alphaEnd: 0, fadeIn: 0.15,
        });
    }
  }

  /** Bùa treo hông tỏa hạt nhỏ khi bậc 2 trở lên. */
  private charmMotes(e: PlayerEntity, gear: GearView, t: Tracked, dt: number): void {
    const c = e.look?.charm;
    const cs = c ? CHARM_STYLE[c.id] : undefined;
    if (!c || !cs) return;
    const { glow, tier } = pieceGlow(c);
    if (tier < 2) return;
    const p = gear.charmPosition();
    if (!p) return;
    t.charmAcc += (tier - 1) * 1.5 * dt;
    while (t.charmAcc >= 1) {
      t.charmAcc -= 1;
      this.fx.glow.emit({
        cell: CELL.glow, x: p.x + rand(-0.05, 0.05), y: p.y - 0.12, z: p.z + rand(-0.05, 0.05), vx: rand(-0.1, 0.1), vy: rand(0.2, 0.5), vz: rand(-0.1, 0.1),
        drag: 1, life: rand(0.6, 1), size0: 0.08 + glow * 0.05, size1: 0.01, color: rgb(cs.glow), alpha: 0.9, alphaEnd: 0, fadeIn: 0.1,
      });
    }
  }

  /** Dấu chân theo giày khi chạy. */
  private footprints(e: PlayerEntity, t: Tracked): void {
    const dx = e.x - t.stepX;
    const dz = e.z - t.stepZ;
    const d = Math.hypot(dx, dz);
    if (d < GEAR_FX.stride) return;
    t.stepX = e.x;
    t.stepZ = e.z;
    // Lướt, dịch chuyển: không in dấu chân.
    if (d > GEAR_FX.stride * 2.5 || e.action === "dash") return;
    const boots = e.look?.boots;
    const bs = boots ? BOOT_STYLE[boots.id] : undefined;
    if (!boots || !bs) return;
    const { glow } = pieceGlow(boots);
    t.foot ^= 1;
    const nx = dx / d;
    const nz = dz / d;
    const side = t.foot ? 1 : -1;
    const x = e.x + nz * GEAR_FX.footSide * side;
    const z = e.z - nx * GEAR_FX.footSide * side;
    const fx = this.fx;
    const col = rgb(bs.color);
    switch (bs.print) {
      case "mud":
        fx.dust.emit({
          mode: "flat", cell: CELL.smoke, x, y: GROUND_Y + 0.015, z, life: 2.6, size0: 0.32, size1: 0.36, rot: Math.atan2(nx, nz),
          color: col, alpha: 0.75, alphaEnd: 0,
        });
        break;
      case "crystal":
        fx.glow.emit({ mode: "flat", cell: CELL.glow, x, y: GROUND_Y + 0.02, z, life: 0.9, size0: 0.34, size1: 0.2, color: scaleRgb(col, 0.7 + glow), alpha: 0.75, alphaEnd: 0 });
        for (let i = 0; i < 2; i++) {
          fx.glow.emit({
            cell: CELL.spark, x: x + rand(-0.08, 0.08), y: 0.06, z: z + rand(-0.08, 0.08), vy: rand(0.6, 1.4), drag: 2, life: rand(0.3, 0.5),
            size0: 0.12, size1: 0.02, rot: rand(0, 6), color: col, alpha: 1, alphaEnd: 0,
          });
        }
        break;
      default:
        // Giày vô thanh: chỉ một gợn mờ, nhạt dần.
        fx.glow.emit({ mode: "flat", cell: CELL.ring, x, y: GROUND_Y + 0.02, z, life: 0.55, size0: 0.12, size1: 0.55, color: scaleRgb(col, 0.6 + glow * 0.6), alpha: 0.45, alphaEnd: 0 });
    }
  }

  /**
   * Đổi đồ: vòng sáng tỏa dưới chân, hạt bốc lên theo màu vũ khí. Đọc look mới từ sim (render áp sau vfx trong
   * cùng khung nên GearView lúc này vẫn còn vũ khí cũ).
   */
  private equipBurst(e: PlayerEntity): void {
    const w = e.look?.weapon;
    const ws = (w && WEAPON_STYLE[w.id]) || WEAPON_STYLE.moonSickles!;
    const tier = pieceGlow(w).tier;
    const c = rgb(ws.glow);
    const p = this.fx.ctx.view.getDisplayPosition(e.id) ?? e;
    const g = this.fx.glow;
    g.emit({ mode: "flat", cell: CELL.shock, x: p.x, y: GROUND_Y + 0.03, z: p.z, life: 0.55, size0: 0.4, size1: 3.2, color: c, alpha: 0.85, alphaEnd: 0 });
    g.emit({ mode: "flat", cell: CELL.sigil, x: p.x, y: GROUND_Y + 0.02, z: p.z, life: 0.9, size0: 1.6, size1: 2.1, spin: 1.2, color: scaleRgb(c, 0.8), alpha: 0.6, alphaEnd: 0, fadeIn: 0.15 });
    const n = 14 + tier * 4;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = rand(0.2, 0.6);
      g.emit({
        cell: CELL.glow, x: p.x + Math.sin(a) * r, y: rand(0.1, 0.6), z: p.z + Math.cos(a) * r, vx: Math.sin(a) * 0.3, vy: rand(1.2, 2.6), vz: Math.cos(a) * 0.3,
        drag: 1.5, life: rand(0.6, 1.1), size0: rand(0.08, 0.16), size1: 0.02, color: Math.random() < 0.3 ? rgb(ws.core) : c, alpha: 1, alphaEnd: 0,
      });
    }
  }

  /** Đòn của người chơi trúng: dấu ấn găng, mảnh văng của vũ khí. */
  onHit(e: HitEvent): void {
    const src = this.fx.entity(e.sourceId);
    if (!src || src.kind !== "player" || e.damage <= 0) return;
    const look = src.look ?? {};
    const p = this.fx.towardCamera(e.x, CHEST_Y - 0.1, e.z, 0.6);
    const x = p.x;
    const y = p.y;
    const z = p.z;
    const busy = this.fx.hitsThisFrame;
    const detail = busy <= 8 ? 1 : busy <= 20 ? 0.4 : 0;
    if (detail <= 0) return;
    let dx = e.dirX;
    let dz = e.dirZ;
    const l = Math.hypot(dx, dz);
    if (l > 1e-3) {
      dx /= l;
      dz /= l;
    } else {
      dx = 0;
      dz = 1;
    }

    const w = look.weapon;
    const ws = w ? WEAPON_STYLE[w.id] : undefined;
    if (w && ws) {
      const { tier } = pieceGlow(w);
      const n = Math.round((GEAR_FX.hitBits + tier * GEAR_FX.hitBitsPerTier) * detail * (e.crit ? 1.6 : 1));
      const c = rgb(ws.glow);
      for (let i = 0; i < n; i++) {
        const a = Math.atan2(dx, dz) + rand(-1, 1);
        const sp = rand(2.5, 6);
        if (ws.motes === "ember") {
          // Huyết Nha: giọt máu văng rồi rơi.
          this.fx.dust.emit({
            cell: CELL.glow, x, y, z, vx: Math.sin(a) * sp, vy: rand(1, 3.5), vz: Math.cos(a) * sp, gravity: 14, drag: 1, life: rand(0.35, 0.6),
            size0: rand(0.08, 0.14), size1: 0.05, color: PALETTES.blood.edge, alpha: 0.95, alphaEnd: 0.2,
          });
        } else if (ws.motes === "shard") {
          this.fx.glow.emit({
            cell: CELL.shard, x, y, z, vx: Math.sin(a) * sp, vy: rand(1, 3), vz: Math.cos(a) * sp, gravity: 10, drag: 1.5, life: rand(0.35, 0.6),
            size0: rand(0.12, 0.2), size1: 0.06, rot: rand(0, 6), spin: rand(-12, 12), color: c, alpha: 1, alphaEnd: 0,
          });
        } else {
          this.fx.glow.emit({
            cell: CELL.glow, x, y, z, vx: Math.sin(a) * sp * 0.6, vy: rand(0.5, 2), vz: Math.cos(a) * sp * 0.6, drag: 3, life: rand(0.35, 0.6),
            size0: rand(0.1, 0.16), size1: 0.02, color: Math.random() < 0.5 ? rgb(ws.core) : c, alpha: 1, alphaEnd: 0,
          });
        }
      }
      if (ws.motes === "moon" && tier >= 3) {
        this.fx.glow.emit({ cell: CELL.crescent, x, y: y + 0.1, z, life: 0.22, size0: 0.5, size1: 0.9, rot: rand(0, 6), color: rgb(ws.core), alpha: 0.9, alphaEnd: 0 });
      }
    }

    const gl = look.gloves;
    const gs = gl ? GLOVE_STYLE[gl.id] : undefined;
    if (!gl || !gs || detail < 1) return;
    const { glow } = pieceGlow(gl);
    const c = rgb(gs.color);
    if (gs.accent === "claw") {
      // Ba vết cào song song cắt ngang điểm trúng.
      const px = dz;
      const pz = -dx;
      for (let i = -1; i <= 1; i++) {
        this.fx.glow.emit({
          mode: "streak", cell: CELL.streak, x: x + px * i * 0.13, y: y + i * 0.04, z: z + pz * i * 0.13, vx: dx * 0.5 - px * 9, vy: -1.5, vz: dz * 0.5 - pz * 9,
          drag: 18, life: 0.16, size0: 0.16, size1: 0.05, stretch: 0.05, color: scaleRgb(c, 0.8 + glow * 0.6), alpha: 1, alphaEnd: 0,
        });
      }
    } else if (gs.accent === "ink") {
      // Mực tàu bắn tóe: đốm mực tối trộn alpha.
      for (let i = 0; i < 4; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = rand(1.5, 4);
        this.fx.dust.emit({
          cell: CELL.smoke, x, y, z, vx: Math.sin(a) * sp, vy: rand(0.5, 2.5), vz: Math.cos(a) * sp, gravity: 9, drag: 2, life: rand(0.35, 0.55),
          size0: rand(0.16, 0.26), size1: 0.1, rot: rand(0, 6), color: c, alpha: 0.9, alphaEnd: 0,
        });
      }
    } else {
      // Ảnh sát: khói tím bốc lên từ vết thương.
      for (let i = 0; i < 3; i++) {
        this.fx.dust.emit({
          cell: CELL.smoke, x: x + rand(-0.15, 0.15), y, z: z + rand(-0.15, 0.15), vy: rand(0.6, 1.2), drag: 1, life: rand(0.5, 0.8),
          size0: 0.25, size1: 0.55, rot: rand(0, 6), spin: rand(-1, 1), color: scaleRgb(c, 0.7 + glow * 0.5), alpha: 0.55, alphaEnd: 0, fadeIn: 0.1,
        });
      }
    }
  }

  clear(): void {
    this.tracked.clear();
  }
}
