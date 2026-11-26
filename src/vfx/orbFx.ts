import { REWARD_TUNING } from "../data/rewards";
import type { OrbElement } from "../data/rewards";
import type { EntityId, PlayerEntity } from "../sim/core/entity";
import type { ChainEvent, HitEvent, StatusEvent } from "../sim/core/events";
import { SIM_DT } from "../sim/core/constants";
import { CHEST_Y, GROUND_Y, rand } from "./core";
import type { FxCore } from "./core";
import { PALETTES } from "./palettes";
import type { PaletteName, Rgb } from "./palettes";
import type { Particle, SpriteBatch } from "./sprites";
import { CELL } from "./textures";

/*
 * Vòng nguyên tố quanh người chơi (đọc p.mods.orbs, p.orbAngle), tia trúng của cầu, tia sét nhảy (chain),
 * dấu hiệu dính trạng thái (status) và bọt độc rút máu. Chỉ đọc sim.
 */

const ORB_Y = 1.0;
const HALO_SIZE = 1.9;
const DARK_CORE: Rgb = { r: 0.09, g: 0.0, b: 0.12 };
const SHADOW_RIM: Rgb = { r: 1.1, g: 0.06, b: 0.1 };
const BUBBLE: Rgb = { r: 0.45, g: 1.2, b: 0.3 };

interface ElementLook {
  pal: PaletteName;
  /** Lõi tối trộn alpha thay cho lõi sáng (bóng tối). */
  dark: boolean;
}

const LOOK: Record<OrbElement, ElementLook> = {
  fire: { pal: "fire", dark: false },
  ice: { pal: "frost", dark: false },
  lightning: { pal: "volt", dark: false },
  poison: { pal: "venom", dark: false },
  shadow: { pal: "shadow", dark: true },
};

function lookOf(element: string): ElementLook {
  return (LOOK as Record<string, ElementLook | undefined>)[element] ?? LOOK.fire;
}

/** Một hạt giữ lâu dài kèm serial và lô chứa nó. */
interface Held {
  p: Particle;
  s: number;
  b: SpriteBatch;
}

interface OrbVisual {
  element: OrbElement;
  core: Held;
  halo: Held;
  rim: Held | null;
  lastX: number;
  lastZ: number;
  has: boolean;
}

interface OrbRing {
  key: string;
  orbs: OrbVisual[];
  trail: number;
}

const tmp = { x: 0, z: 0 };
const STEP = ((REWARD_TUNING.orbSpeedDeg * Math.PI) / 180) * SIM_DT;

function hold(b: SpriteBatch, p: Particle): Held {
  return { p, s: p.serial, b };
}

function drop(h: Held | null): void {
  if (h && h.b.alive(h.p, h.s)) h.b.kill(h.p);
}

export class OrbFx {
  private readonly fx: FxCore;
  private readonly rings = new Map<EntityId, OrbRing>();
  private time = 0;

  constructor(fx: FxCore) {
    this.fx = fx;
  }

  update(dt: number): void {
    this.time += dt;
    const seen = new Set<EntityId>();
    for (const e of this.fx.ctx.sim.entities()) {
      if (e.kind !== "player") continue;
      const orbs = e.mods?.orbs;
      if (!orbs || orbs.length === 0 || e.action === "dead") continue;
      seen.add(e.id);
      this.updateRing(e, dt);
    }
    for (const id of [...this.rings.keys()]) if (!seen.has(id)) this.removeRing(id);
  }

  private updateRing(p: PlayerEntity, dt: number): void {
    const orbs = p.mods.orbs;
    const key = orbs.map((o) => o.element).join(",");
    let ring = this.rings.get(p.id);
    if (ring && ring.key !== key) {
      this.removeRing(p.id);
      ring = undefined;
    }
    if (!ring) {
      ring = { key, orbs: orbs.map((o) => this.makeOrb(o.element)), trail: 0 };
      this.rings.set(p.id, ring);
    }
    if (!this.fx.posOf(p.id, tmp)) return;
    const cx = tmp.x;
    const cz = tmp.z;
    const n = ring.orbs.length;
    const r = REWARD_TUNING.orbOrbitRadius;
    // Góc trong sim tăng theo tick: lùi lại phần chưa trôi để quay mượt giữa hai tick.
    const base = p.orbAngle - STEP * (1 - this.fx.alpha);
    ring.trail -= dt;
    const emitTrail = ring.trail <= 0;
    if (emitTrail) ring.trail = 0.024;
    for (let i = 0; i < n; i++) {
      const v = ring.orbs[i] as OrbVisual;
      this.revive(v);
      const a = base + (i * Math.PI * 2) / n;
      const x = cx + Math.sin(a) * r;
      const z = cz + Math.cos(a) * r;
      const y = ORB_Y + Math.sin(this.time * 3.2 + i * 1.7) * 0.07;
      const pulse = 1 + Math.sin(this.time * 9 + i) * 0.08;
      for (const h of [v.core, v.halo, v.rim]) {
        if (!h || !h.b.alive(h.p, h.s)) continue;
        h.p.x = x;
        h.p.y = y;
        h.p.z = z;
      }
      v.halo.p.size0 = v.halo.p.size1 = HALO_SIZE * pulse;
      if (emitTrail && v.has) this.trail(v, x, y, z);
      v.lastX = x;
      v.lastZ = z;
      v.has = true;
    }
  }

  private makeOrb(element: OrbElement): OrbVisual {
    const look = lookOf(element);
    const pal = PALETTES[look.pal];
    const glow = this.fx.glow;
    const dust = this.fx.dust;
    let core: Held;
    let rim: Held | null = null;
    const halo = hold(glow, glow.emit({ cell: CELL.glow, x: 0, y: ORB_Y, z: 0, life: 1e6, size0: HALO_SIZE, color: pal.mid, alpha: look.dark ? 0.35 : 0.9, alphaEnd: look.dark ? 0.35 : 0.9 }));
    if (look.dark) {
      core = hold(dust, dust.emit({ cell: CELL.ember, x: 0, y: ORB_Y, z: 0, life: 1e6, size0: 0.95, color: DARK_CORE, alpha: 1, alphaEnd: 1 }));
      rim = hold(glow, glow.emit({ cell: CELL.ring, x: 0, y: ORB_Y, z: 0, life: 1e6, size0: 0.95, color: SHADOW_RIM, alpha: 1, alphaEnd: 1 }));
    } else {
      core = hold(glow, glow.emit({ cell: CELL.ember, x: 0, y: ORB_Y, z: 0, life: 1e6, size0: 0.8, color: pal.core, alpha: 1, alphaEnd: 1 }));
    }
    return { element, core, halo, rim, lastX: 0, lastZ: 0, has: false };
  }

  /** Lô hạt đầy có thể ghi đè hạt của cầu (hiếm): phát lại hạt đã mất. */
  private revive(v: OrbVisual): void {
    if (v.core.b.alive(v.core.p, v.core.s) && v.halo.b.alive(v.halo.p, v.halo.s)) return;
    drop(v.core);
    drop(v.halo);
    drop(v.rim);
    const fresh = this.makeOrb(v.element);
    v.core = fresh.core;
    v.halo = fresh.halo;
    v.rim = fresh.rim;
  }

  private trail(v: OrbVisual, x: number, y: number, z: number): void {
    const look = lookOf(v.element);
    const pal = PALETTES[look.pal];
    const mx = (x + v.lastX) * 0.5;
    const mz = (z + v.lastZ) * 0.5;
    if (look.dark) {
      this.fx.dust.emit({ cell: CELL.smoke, x: mx, y, z: mz, life: 0.3, size0: 0.85, size1: 0.3, rot: rand(0, 6), color: DARK_CORE, alpha: 0.75 });
      this.fx.glow.emit({ cell: CELL.glow, x: mx, y, z: mz, life: 0.2, size0: 0.6, size1: 0.12, color: SHADOW_RIM, alpha: 0.45 });
      return;
    }
    this.fx.glow.emit({ cell: CELL.glow, x: mx, y, z: mz, life: 0.22, size0: 0.95, size1: 0.15, color: pal.mid, alpha: 0.6 });
    if (v.element === "fire" && Math.random() < 0.35) {
      this.fx.glow.emit({ cell: CELL.ember, x, y, z, vy: rand(0.6, 1.4), life: rand(0.25, 0.4), size0: 0.16, size1: 0.03, color: pal.mid, alpha: 1 });
    } else if (v.element === "lightning" && Math.random() < 0.18) {
      this.fx.glow.emit({ cell: CELL.spark, x, y, z, life: 0.07, size0: 0.5, size1: 0.8, rot: rand(0, 6), color: pal.core, alpha: 1 });
    }
  }

  private removeRing(id: EntityId): void {
    const ring = this.rings.get(id);
    if (!ring) return;
    this.rings.delete(id);
    for (const v of ring.orbs) {
      drop(v.core);
      drop(v.halo);
      drop(v.rim);
    }
  }

  clear(): void {
    for (const id of [...this.rings.keys()]) this.removeRing(id);
  }
}

/** Cầu nguyên tố trúng quái: tia trúng nhỏ đúng màu hệ, không rung camera. */
export function onOrbHit(fx: FxCore, e: HitEvent, element: string): void {
  fx.hitsThisFrame++;
  const look = lookOf(element);
  const pal = PALETTES[look.pal];
  const hp = fx.towardCamera(e.x, CHEST_Y, e.z, 0.6);
  const x = hp.x, y = hp.y, z = hp.z;
  const few = fx.hitsThisFrame > 8;
  if (look.dark) {
    fx.dust.emit({ cell: CELL.smoke, x, y, z, life: 0.3, size0: 0.6, size1: 1.2, rot: rand(0, 6), color: DARK_CORE, alpha: 0.8 });
    fx.glow.emit({ cell: CELL.spark, x, y, z, life: 0.12, size0: 0.7, size1: 1.2, rot: rand(0, 6), color: SHADOW_RIM, alpha: 1 });
  } else {
    fx.glow.emit({ cell: CELL.glow, x, y, z, life: 0.1, size0: 0.7, size1: 1.1, color: pal.core, alpha: 0.85 });
    fx.glow.emit({ cell: CELL.spark, x, y, z, life: 0.11, size0: 0.6, size1: 1.15, rot: rand(0, 6), color: pal.mid, alpha: 1 });
  }
  if (few) return;
  const n = 4;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = rand(3, 7);
    fx.glow.emit({
      mode: "streak", cell: CELL.streak, x, y, z, vx: Math.sin(a) * sp, vy: rand(0.5, 2.5), vz: Math.cos(a) * sp,
      drag: 6, gravity: 6, life: rand(0.12, 0.22), size0: 0.12, size1: 0.05, stretch: 0.045, color: look.dark ? SHADOW_RIM : pal.mid, alpha: 1,
    });
  }
  if (element === "ice") {
    for (let i = 0; i < 3; i++) {
      const a = Math.random() * Math.PI * 2;
      fx.dust.emit({
        cell: CELL.shard, x, y, z, vx: Math.sin(a) * 3, vy: rand(1.5, 3.5), vz: Math.cos(a) * 3, gravity: 14, drag: 1,
        life: rand(0.35, 0.5), size0: 0.4, size1: 0.25, rot: rand(0, 6), spin: rand(-10, 10), color: pal.mid, alpha: 1, alphaEnd: 0.3,
      });
    }
  } else if (element === "fire") {
    for (let i = 0; i < 3; i++) {
      fx.glow.emit({ cell: CELL.ember, x: x + rand(-0.2, 0.2), y, z: z + rand(-0.2, 0.2), vy: rand(1, 2.4), life: rand(0.3, 0.5), size0: 0.2, size1: 0.04, color: pal.mid, alpha: 1 });
    }
  } else if (element === "poison") {
    bubbles(fx, e.x, e.z, 3, 0.9);
  }
}

/** Độc rút máu: vài bọt lục nhỏ, không chớp. */
export function onPoisonTick(fx: FxCore, e: HitEvent): void {
  if (fx.hitsThisFrame++ > 12) return;
  bubbles(fx, e.x, e.z, 2, 0.5);
}

function bubbles(fx: FxCore, x: number, z: number, n: number, alpha: number): void {
  for (let i = 0; i < n; i++) {
    fx.glow.emit({
      cell: CELL.ring, x: x + rand(-0.35, 0.35), y: rand(0.4, 1.3), z: z + rand(-0.35, 0.35), vy: rand(0.5, 1.2),
      life: rand(0.45, 0.7), size0: rand(0.2, 0.3), size1: rand(0.35, 0.5), color: BUBBLE, alpha, fadeIn: 0.15,
    });
  }
}

/** Tia sét zigzag ngắn từ điểm này sang điểm kia, sống khoảng 0.12 giây. */
export function onChain(fx: FxCore, e: ChainEvent): void {
  const pal = PALETTES.volt;
  const dx = e.toX - e.fromX;
  const dz = e.toZ - e.fromZ;
  const len = Math.hypot(dx, dz);
  if (len < 0.05) return;
  const px = -dz / len;
  const pz = dx / len;
  const segs = Math.max(3, Math.min(9, Math.round(len / 0.7)));
  let ax = e.fromX, ay = CHEST_Y, az = e.fromZ;
  for (let i = 1; i <= segs; i++) {
    const t = i / segs;
    const off = i === segs ? 0 : rand(-0.45, 0.45) * Math.min(1, len / 3);
    const bx = e.fromX + dx * t + px * off;
    const bz = e.fromZ + dz * t + pz * off;
    const by = CHEST_Y + (i === segs ? 0 : rand(-0.2, 0.2));
    const sx = bx - ax, sy = by - ay, sz = bz - az;
    const sl = Math.hypot(sx, sy, sz) || 1;
    const k = 0.01 / sl;
    const mx = (ax + bx) * 0.5, my = (ay + by) * 0.5, mz = (az + bz) * 0.5;
    // Vận tốc rất nhỏ chỉ để định hướng vệt, độ dài nằm ở stretch.
    fx.glow.emit({
      mode: "streak", cell: CELL.glow, x: mx, y: my, z: mz, vx: sx * k, vy: sy * k, vz: sz * k,
      life: 0.12, size0: 0.75, size1: 0.5, stretch: sl * 1.15 / 0.01, color: pal.mid, alpha: 1,
    });
    fx.glow.emit({
      mode: "streak", cell: CELL.glow, x: mx, y: my, z: mz, vx: sx * k, vy: sy * k, vz: sz * k,
      life: 0.1, size0: 0.3, size1: 0.18, stretch: sl * 1.05 / 0.01, color: pal.core, alpha: 1,
    });
    ax = bx; ay = by; az = bz;
  }
  fx.glow.emit({ cell: CELL.glow, x: e.toX, y: CHEST_Y, z: e.toZ, life: 0.12, size0: 0.9, size1: 1.3, color: pal.core, alpha: 0.9 });
  fx.glow.emit({ cell: CELL.spark, x: e.toX, y: CHEST_Y, z: e.toZ, life: 0.1, size0: 0.8, size1: 1.3, rot: rand(0, 6), color: pal.mid, alpha: 1 });
}

/** Quái vừa dính trạng thái: tinh thể băng dưới chân (slow) hoặc bọt lục (poison). Nhuộm thân do render lo. */
export function onStatus(fx: FxCore, e: StatusEvent): void {
  if (!fx.posOf(e.targetId, tmp)) return;
  const x = tmp.x, z = tmp.z;
  if (e.kind === "slow") {
    const pal = PALETTES.frost;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + rand(-0.3, 0.3);
      const r = rand(0.35, 0.6);
      fx.dust.emit({
        mode: "flat", cell: CELL.shard, x: x + Math.sin(a) * r, y: GROUND_Y + 0.02, z: z + Math.cos(a) * r, rot: a,
        life: 0.7, size0: 0.25, size1: 0.6, color: pal.mid, alpha: 0.95, alphaEnd: 0, fadeIn: 0.1,
      });
    }
    fx.glow.emit({ mode: "flat", cell: CELL.ring, x, y: GROUND_Y + 0.03, z, life: 0.45, size0: 0.6, size1: 1.8, color: pal.mid, alpha: 0.7 });
  } else {
    bubbles(fx, x, z, 5, 0.9);
  }
}
