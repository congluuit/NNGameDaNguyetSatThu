import type { HazardEvent } from "../sim/core/events";
import { GROUND_Y, rand, smooth } from "./core";
import type { FxCore } from "./core";
import { shockRing } from "./hazardFx";
import { PALETTES } from "./palettes";
import type { Palette, Rgb } from "./palettes";
import { PROP } from "./rampSprites";
import type { RampBatch, RampParticle } from "./rampSprites";
import { CELL } from "./textures";

/*
 * Bẫy Phase 4: spore, crystal, tide, bloat, shadow, quake. Hình tượng (túi bào tử, gai tinh thể, cột nước,
 * vụ nổ, bóng sát thủ, vết nứt, đá văng) đều là ảnh vẽ trong các trang tô dải màu (rampSprites.ts), chỉ vòng
 * báo, vòng chấn và đốm sáng là sinh bằng code. Vòng báo của mỗi loại một màu riêng nhưng cùng họ đỏ cảnh báo.
 */

/** Màu vòng báo theo loại: đều là đỏ, lệch về cam, hồng, san hô để vẫn đọc ra ngay trên nền lục, ngọc, xanh đen. */
export const WARN_COLORS: Record<string, Rgb> = {
  spore: { r: 1.0, g: 0.3, b: 0.05 },
  crystal: { r: 1.0, g: 0.06, b: 0.3 },
  tide: { r: 1.0, g: 0.22, b: 0.14 },
  bloat: { r: 1.0, g: 0.42, b: 0.03 },
  shadow: { r: 0.92, g: 0.03, b: 0.26 },
  quake: { r: 0.95, g: 0.16, b: 0.04 },
};

/** Các loại bẫy file này lo. */
export const NEW_KINDS = new Set(Object.keys(WARN_COLORS));

/** Rung camera khi nổ gần người chơi. */
export const KIND_TRAUMA: Record<string, number> = { spore: 0.3, crystal: 0.3, tide: 0.35, bloat: 0.45, shadow: 0.25, quake: 0.55 };

/** Phần thêm của vòng báo: cập nhật theo tiến độ k (0..1), thời gian t, và dọn khi xong. */
export interface WarnExtra {
  update(k: number, t: number, dt: number): void;
  drop(): void;
}

interface Held {
  b: RampBatch;
  p: RampParticle;
  s: number;
}

function hold(b: RampBatch, p: RampParticle): Held {
  return { b, p, s: p.serial };
}

function live(h: Held): boolean {
  return h.b.alive(h.p, h.s);
}

function release(list: Held[]): void {
  for (const h of list) if (live(h)) h.b.kill(h.p);
  list.length = 0;
}

/** Phần thêm của vòng báo theo loại bẫy, null nếu không có. */
export function warnExtra(fx: FxCore, e: HazardEvent): WarnExtra | null {
  const R = fx.ramp.b;
  const held: Held[] = [];
  const r = e.radius;
  let timer = 0;
  switch (e.kind) {
    case "spore": {
      // Túi bào tử phồng dần, rung mạnh lên khi sắp nổ.
      const pod = hold(R.props, R.props.emit({ x: e.x, y: 0.05, z: e.z, mode: "upright", life: 1e5, size0: 0.4, pal: PALETTES.pod, frame: PROP.pod, alpha: 0, alphaEnd: 0 }));
      const glow = fx.glow.emit({ mode: "flat", cell: CELL.glow, x: e.x, y: GROUND_Y + 0.03, z: e.z, life: 1e5, size0: r * 1.4, color: PALETTES.venom.mid, alpha: 0, alphaEnd: 0 });
      const gs = glow.serial;
      held.push(pod);
      return {
        update(k, t, dt) {
          const throb = 1 + Math.sin(t * (10 + k * 26)) * 0.06 * (0.3 + k);
          if (live(pod)) {
            pod.p.size0 = pod.p.size1 = (0.6 + k * Math.min(0.9, r * 0.4)) * throb;
            pod.p.a0 = pod.p.a1 = smooth(0, 0.12, t);
          }
          if (fx.glow.alive(glow, gs)) glow.a0 = glow.a1 = (0.15 + 0.35 * k) * throb;
          timer -= dt;
          if (timer <= 0) {
            timer = 0.09 - k * 0.05;
            const a = Math.random() * Math.PI * 2;
            const d = rand(0.1, 0.6);
            fx.glow.emit({
              cell: CELL.ember, x: e.x + Math.sin(a) * d, y: rand(0.2, 0.8), z: e.z + Math.cos(a) * d, vy: rand(0.4, 1.0),
              life: rand(0.5, 0.8), size0: rand(0.1, 0.18), size1: 0.03, color: PALETTES.venom.mid, alpha: 0.9, fadeIn: 0.2,
            });
          }
        },
        drop() {
          release(held);
          if (fx.glow.alive(glow, gs)) fx.glow.kill(glow);
        },
      };
    }
    case "crystal": {
      // Ánh xanh ngọc rỉ lên qua vết nứt dưới đất, đốm sáng bốc lên.
      const crack = hold(R.propsAdd, R.propsAdd.emit({ mode: "flat", x: e.x, y: GROUND_Y + 0.02, z: e.z, rot: rand(0, 6), life: 1e5, size0: r * 1.9, pal: PALETTES.crystal, frame: PROP.crack, alpha: 0, alphaEnd: 0, dissolve: 0.9 }));
      held.push(crack);
      return {
        update(k, t, dt) {
          if (live(crack)) {
            crack.p.a0 = crack.p.a1 = (0.5 + 0.5 * k) * (0.85 + Math.sin(t * 18) * 0.15);
            crack.p.dis0 = crack.p.dis1 = 0.75 - 0.7 * k;
          }
          timer -= dt;
          if (timer <= 0) {
            timer = 0.05;
            const a = Math.random() * Math.PI * 2;
            const d = rand(0, 0.8) * r;
            fx.glow.emit({
              cell: CELL.ember, x: e.x + Math.sin(a) * d, y: 0.1, z: e.z + Math.cos(a) * d, vy: rand(1.2, 2.4),
              life: rand(0.35, 0.6), size0: rand(0.12, 0.2), size1: 0.02, color: PALETTES.crystal.mid, alpha: 1,
            });
          }
        },
        drop() {
          release(held);
        },
      };
    }
    case "tide": {
      // Gợn sóng loang dần từ tâm, nước sủi.
      return {
        update(k, _t, dt) {
          timer -= dt;
          if (timer <= 0) {
            timer = 0.28 - k * 0.14;
            fx.glow.emit({ mode: "flat", cell: CELL.ring, x: e.x, y: GROUND_Y + 0.02, z: e.z, life: 0.6, size0: 0.4, size1: r * 2.1, color: PALETTES.tide.mid, alpha: 0.25 + 0.25 * k });
            const a = Math.random() * Math.PI * 2;
            const d = rand(0, 0.7) * r;
            R.props.emit({
              x: e.x + Math.sin(a) * d, y: 0.05, z: e.z + Math.cos(a) * d, vy: rand(1.5, 3), gravity: 9, life: 0.5,
              size0: 0.22, size1: 0.12, pal: PALETTES.tide, frame: PROP.drop, alpha: 0.9,
            });
          }
        },
        drop() {
          release(held);
        },
      };
    }
    case "bloat": {
      // Quầng vàng bệnh dưới thân, nhịp nhanh dần.
      const glow = fx.glow.emit({ mode: "flat", cell: CELL.glow, x: e.x, y: GROUND_Y + 0.03, z: e.z, life: 1e5, size0: r * 1.6, color: PALETTES.sick.mid, alpha: 0, alphaEnd: 0 });
      const gs = glow.serial;
      return {
        update(k, t, dt) {
          const beat = 0.5 + 0.5 * Math.sin(t * (6 + k * 22));
          if (fx.glow.alive(glow, gs)) glow.a0 = glow.a1 = (0.2 + 0.45 * k) * (0.6 + 0.4 * beat);
          timer -= dt;
          if (timer <= 0) {
            timer = 0.12;
            const a = Math.random() * Math.PI * 2;
            R.smoke.emit({
              x: e.x + Math.sin(a) * 0.4, y: 0.4, z: e.z + Math.cos(a) * 0.4, vy: 0.6, life: 0.9, size0: 0.5, size1: 1.2,
              pal: PALETTES.bile, frame: 3, frames: 12, alpha: 0.35, rot: rand(0, 6),
            });
          }
        },
        drop() {
          if (fx.glow.alive(glow, gs)) fx.glow.kill(glow);
        },
      };
    }
    case "shadow": {
      // Bóng sát thủ hiện dần ở mép vòng, khói tím đen dưới chân.
      const side = Math.random() < 0.5 ? -1 : 1;
      const ghost = hold(R.props, R.props.emit({
        mode: "upright", x: e.x + side * r * 0.85, y: 0, z: e.z + r * 0.35, life: 1e5, size0: 2.6, pal: PALETTES.shade, frame: PROP.assassin, alpha: 0, alphaEnd: 0, dissolve: 0.6,
      }));
      const rim = hold(R.propsAdd, R.propsAdd.emit({
        mode: "upright", x: e.x + side * r * 0.85, y: 0, z: e.z + r * 0.35, life: 1e5, size0: 2.6, pal: PALETTES.shadeCut, frame: PROP.assassin, alpha: 0, alphaEnd: 0, dissolve: 0.6,
      }));
      held.push(ghost, rim);
      return {
        update(k, t, dt) {
          const flick = 0.85 + Math.sin(t * 31) * 0.15;
          if (live(ghost)) {
            ghost.p.a0 = ghost.p.a1 = (0.55 + 0.4 * k) * flick;
            ghost.p.dis0 = ghost.p.dis1 = 0.5 * (1 - k);
          }
          if (live(rim)) {
            rim.p.a0 = rim.p.a1 = (0.3 + 0.5 * k) * flick;
            rim.p.dis0 = rim.p.dis1 = 0.5 * (1 - k);
          }
          timer -= dt;
          if (timer <= 0) {
            timer = 0.1;
            R.smoke.emit({
              mode: "flat", x: e.x + rand(-0.7, 0.7) * r, y: GROUND_Y + 0.04, z: e.z + rand(-0.7, 0.7) * r, life: 0.8,
              size0: r * 0.6, size1: r * 0.9, rot: rand(0, 6), pal: PALETTES.shade, frame: 4, frames: 10, alpha: 0.5,
            });
          }
        },
        drop() {
          release(held);
        },
      };
    }
    case "quake": {
      // Vết nứt lan dần từ tâm, bụi rung bốc ở mép.
      const crack = hold(R.props, R.props.emit({ mode: "flat", x: e.x, y: GROUND_Y + 0.02, z: e.z, rot: rand(0, 6), life: 1e5, size0: r * 2.2, pal: PALETTES.crack, frame: PROP.crack, alpha: 0, alphaEnd: 0, dissolve: 0.95 }));
      held.push(crack);
      return {
        update(k, _t, dt) {
          if (live(crack)) {
            crack.p.a0 = crack.p.a1 = 0.85;
            crack.p.dis0 = crack.p.dis1 = 0.9 - 0.75 * k;
          }
          timer -= dt;
          if (timer <= 0) {
            timer = 0.14 - k * 0.07;
            const a = Math.random() * Math.PI * 2;
            const d = rand(0.3, 0.95) * r;
            R.smoke.emit({
              x: e.x + Math.sin(a) * d, y: 0.15, z: e.z + Math.cos(a) * d, vy: 0.5, life: 0.7, size0: 0.4, size1: 0.9,
              pal: PALETTES.dust, frame: 2, frames: 12, alpha: 0.6, rot: rand(0, 6),
            });
          }
        },
        drop() {
          release(held);
        },
      };
    }
    default:
      return null;
  }
}

/** Nổ theo loại bẫy mới. Trả về false nếu không phải loại của file này. */
export function strikeKind(fx: FxCore, e: HazardEvent): boolean {
  switch (e.kind) {
    case "spore":
      spore(fx, e);
      return true;
    case "crystal":
      crystal(fx, e);
      return true;
    case "tide":
      tide(fx, e);
      return true;
    case "bloat":
      bloat(fx, e);
      return true;
    case "shadow":
      shadow(fx, e);
      return true;
    case "quake":
      quake(fx, e);
      return true;
    default:
      return false;
  }
}

/** Vài cụm khói flipbook quanh vòng, bốc lên chậm. */
function puffs(fx: FxCore, x: number, z: number, radius: number, n: number, pal: Palette, life: number, alpha: number, size: number): void {
  const S = fx.ramp.b.smoke;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand(-0.3, 0.3);
    const d = rand(0.15, 0.75) * radius;
    S.emit({
      x: x + Math.sin(a) * d, y: rand(0.3, 0.9), z: z + Math.cos(a) * d, vx: Math.sin(a) * rand(0.4, 1.2), vy: rand(0.3, 0.8), vz: Math.cos(a) * rand(0.4, 1.2),
      drag: 1.2, life: life * rand(0.85, 1.15), delay: rand(0, 0.08), size0: size * 0.6, size1: size * rand(1.1, 1.4), rot: rand(0, 6), spin: rand(-0.6, 0.6),
      pal, frame: 1, frames: 15, fpow: 0.8, alpha, alphaEnd: 0.6 * alpha, dissolve: 0, dissolveEnd: 0.35,
    });
  }
}

function spore(fx: FxCore, e: HazardEvent): void {
  const R = fx.ramp.b;
  const r = e.radius;
  // Lõi nổ sáng lục, khói độc dày lan ra và đọng lại, bào tử sáng bay lơ lửng.
  R.burstAdd.emit({ x: e.x, y: 0.8, z: e.z, life: 0.6, size0: r * 2.2, size1: r * 2.6, rot: rand(0, 6), pal: PALETTES.sporeGlow, frames: 16, fpow: 0.7, alpha: 0.75, alphaEnd: 0.3, dissolveEnd: 0.3 });
  R.smoke.emit({ x: e.x, y: 0.9, z: e.z, vy: 0.3, life: 2.2, size0: r * 1.6, size1: r * 2.4, rot: rand(0, 6), spin: 0.3, pal: PALETTES.toxic, frame: 2, frames: 14, fpow: 0.8, alpha: 0.85, alphaEnd: 0.4, dissolveEnd: 0.4 });
  puffs(fx, e.x, e.z, r, 7, PALETTES.toxic, 2.6, 0.85, r * 1.05);
  R.smoke.emit({ mode: "flat", x: e.x, y: GROUND_Y + 0.03, z: e.z, life: 3.0, size0: r * 1.6, size1: r * 2.3, rot: rand(0, 6), pal: PALETTES.toxic, frame: 5, frames: 10, alpha: 0.7, alphaEnd: 0, dissolveEnd: 0.3 });
  shockRing(fx, e.x, e.z, r * 1.25, "venom", 0.4, 1.0);
  // Chớp sáng lớn nằm trên đất (tấm đứng to sẽ bị mặt đất cắt thành đường thẳng), thêm chớp nhỏ ở tầm ngực.
  fx.glow.emit({ mode: "flat", cell: CELL.glow, x: e.x, y: GROUND_Y + 0.04, z: e.z, life: 0.2, size0: r * 1.2, size1: r * 2.2, color: PALETTES.sporeGlow.core, alpha: 0.8 });
  fx.glow.emit({ cell: CELL.glow, x: e.x, y: 1.2, z: e.z, life: 0.2, size0: 1.2, size1: 2.2, color: PALETTES.sporeGlow.core, alpha: 0.8 });
  for (let i = 0; i < 18; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = rand(1, 4);
    fx.glow.emit({
      cell: CELL.ember, x: e.x, y: 0.7, z: e.z, vx: Math.sin(a) * sp, vy: rand(0.5, 2.5), vz: Math.cos(a) * sp, drag: 2.2,
      life: rand(0.9, 1.6), size0: rand(0.12, 0.2), size1: 0.04, color: PALETTES.venom.mid, alpha: 1, fadeIn: 0.05,
    });
  }
  // Vỏ túi rách văng ra.
  for (let i = 0; i < 5; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = rand(2.5, 5);
    R.props.emit({
      x: e.x, y: 0.6, z: e.z, vx: Math.sin(a) * sp, vy: rand(3, 6), vz: Math.cos(a) * sp, gravity: 14, drag: 0.6, life: rand(0.6, 0.9),
      size0: rand(0.25, 0.4), size1: 0.2, rot: rand(0, 6), spin: rand(-10, 10), pal: PALETTES.toxic, frame: PROP.goo, alpha: 1, alphaEnd: 0.4,
    });
  }
}

function crystal(fx: FxCore, e: HazardEvent): void {
  const R = fx.ramp.b;
  const r = e.radius;
  // Cụm chính ở tâm và vài cụm nhỏ quanh vòng, trồi lệch nhịp. Lô alpha cho thân, lô cộng màu cho ánh sáng.
  const spots: Array<[number, number, number, number]> = [[0, 0, r * 1.7, 0]];
  const n = 5;
  const base = rand(0, Math.PI * 2);
  for (let i = 0; i < n; i++) {
    const a = base + (i / n) * Math.PI * 2 + rand(-0.25, 0.25);
    const d = rand(0.5, 0.78) * r;
    spots.push([Math.sin(a) * d, Math.cos(a) * d, r * rand(0.6, 0.85), rand(0.03, 0.12)]);
  }
  // Vẽ cụm xa camera trước (z lớn) cho đúng thứ tự trong cùng lô.
  spots.sort((p, q) => q[1] - p[1]);
  for (const [dx, dz, w, delay] of spots) {
    const o = { mode: "upright" as const, x: e.x + dx, y: -0.05, z: e.z + dz, life: 1.05, delay, size0: w, frames: 16, pal: PALETTES.crystal };
    R.crystal.emit({ ...o, alpha: 1, alphaEnd: 0.8, dissolveEnd: 0.2 });
    R.crystalAdd.emit({ ...o, alpha: 0.55, alphaEnd: 0.2 });
  }
  shockRing(fx, e.x, e.z, r * 1.2, "crystal", 0.35, 1.2);
  fx.glow.emit({ mode: "flat", cell: CELL.shock, x: e.x, y: GROUND_Y + 0.02, z: e.z, life: 0.35, size0: r, size1: r * 2.4, color: PALETTES.crystal.mid, alpha: 0.8 });
  fx.glow.emit({ mode: "flat", cell: CELL.glow, x: e.x, y: GROUND_Y + 0.04, z: e.z, life: 0.2, size0: r * 1.4, size1: r * 2, color: PALETTES.crystal.core, alpha: 0.6 });
  fx.glow.emit({ cell: CELL.glow, x: e.x, y: 1.2, z: e.z, life: 0.2, size0: 1.2, size1: 2.2, color: PALETTES.crystal.core, alpha: 0.6 });
  // Mảnh tinh thể văng lúc vỡ (sau khi trồi đứng một nhịp).
  for (let i = 0; i < 10; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = rand(2, 6);
    R.props.emit({
      x: e.x + Math.sin(a) * r * 0.3, y: rand(0.6, 1.6), z: e.z + Math.cos(a) * r * 0.3, vx: Math.sin(a) * sp, vy: rand(2, 5), vz: Math.cos(a) * sp,
      gravity: 14, drag: 0.5, delay: rand(0.62, 0.72), life: rand(0.5, 0.8), size0: rand(0.3, 0.5), size1: 0.2, rot: rand(0, 6), spin: rand(-14, 14),
      pal: PALETTES.crystal, frame: PROP.shard, alpha: 1, alphaEnd: 0.3,
    });
  }
  for (let i = 0; i < 12; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = rand(3, 8);
    fx.glow.emit({
      mode: "streak", cell: CELL.streak, x: e.x, y: rand(0.3, 1.4), z: e.z, vx: Math.sin(a) * sp, vy: rand(0.5, 3), vz: Math.cos(a) * sp,
      drag: 4, gravity: 6, life: rand(0.16, 0.3), size0: 0.16, size1: 0.05, stretch: 0.05, color: PALETTES.crystal.mid, alpha: 1,
    });
  }
  puffs(fx, e.x, e.z, r, 4, PALETTES.dust, 1.0, 0.5, r * 0.6);
}

function tide(fx: FxCore, e: HazardEvent): void {
  const R = fx.ramp.b;
  const r = e.radius;
  // Cột nước chính và vài cột phụ, thân trộn alpha xanh đen, bọt cộng màu mỏng.
  const cols: Array<[number, number, number, number]> = [[0, 0, r * 2.6, 0]];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + rand(-0.4, 0.4);
    const d = rand(0.45, 0.75) * r;
    cols.push([Math.sin(a) * d, Math.cos(a) * d, r * rand(1.0, 1.3), rand(0.04, 0.14)]);
  }
  cols.sort((p, q) => q[1] - p[1]);
  for (const [dx, dz, w, delay] of cols) {
    const o = { mode: "upright" as const, x: e.x + dx, y: -0.05, z: e.z + dz, life: 1.15, delay, size0: w, aspect: 1.25, frames: 16, pal: PALETTES.tide };
    R.splash.emit({ ...o, alpha: 0.95, alphaEnd: 0.6, dissolveEnd: 0.25 });
    R.splashAdd.emit({ ...o, alpha: 0.18, alphaEnd: 0 });
  }
  for (let i = 0; i < 3; i++) {
    fx.glow.emit({ mode: "flat", cell: CELL.ring, x: e.x, y: GROUND_Y + 0.02, z: e.z, life: 0.7 + i * 0.25, size0: r * 0.6, size1: r * (2.4 + i * 0.6), color: PALETTES.tide.mid, alpha: 0.45 - i * 0.1 });
  }
  R.smoke.emit({ mode: "flat", x: e.x, y: GROUND_Y + 0.03, z: e.z, life: 1.8, size0: r * 1.8, size1: r * 2.6, rot: rand(0, 6), pal: PALETTES.tide, frame: 4, frames: 10, alpha: 0.6, alphaEnd: 0, dissolveEnd: 0.4 });
  shockRing(fx, e.x, e.z, r * 1.3, "tide", 0.45, 1.3);
  // Giọt nước văng ra rồi rơi.
  for (let i = 0; i < 16; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = rand(1.5, 4.5);
    R.props.emit({
      x: e.x + Math.sin(a) * r * 0.3, y: rand(1.2, 2.6), z: e.z + Math.cos(a) * r * 0.3, vx: Math.sin(a) * sp, vy: rand(1, 4), vz: Math.cos(a) * sp,
      gravity: 12, delay: rand(0.2, 0.6), life: rand(0.5, 0.8), size0: rand(0.18, 0.3), size1: 0.14, pal: PALETTES.tide, frame: PROP.drop, alpha: 1, alphaEnd: 0.5,
    });
  }
}

function bloat(fx: FxCore, e: HazardEvent): void {
  const R = fx.ramp.b;
  const r = e.radius;
  // Nổ xác: chớp vàng bệnh, khói mủ vàng lục, cục nhầy văng xa, vết loang dưới đất.
  R.burstAdd.emit({ x: e.x, y: 0.9, z: e.z, life: 0.55, size0: r * 2.4, size1: r * 2.9, rot: rand(0, 6), pal: PALETTES.sick, frames: 16, fpow: 0.65, alpha: 0.75, alphaEnd: 0.25, dissolveEnd: 0.3 });
  R.smoke.emit({ x: e.x, y: 1.0, z: e.z, vy: 0.5, life: 1.4, size0: r * 1.8, size1: r * 2.6, rot: rand(0, 6), spin: -0.3, pal: PALETTES.bile, frame: 2, frames: 14, fpow: 0.75, alpha: 0.9, alphaEnd: 0.4, dissolveEnd: 0.45 });
  puffs(fx, e.x, e.z, r, 5, PALETTES.bile, 1.5, 0.75, r * 0.9);
  R.props.emit({ mode: "flat", x: e.x, y: GROUND_Y + 0.025, z: e.z, life: 3, size0: r * 1.2, size1: r * 1.6, rot: rand(0, 6), pal: PALETTES.bile, frame: PROP.goo, alpha: 0.7, alphaEnd: 0, dissolveEnd: 0.6 });
  shockRing(fx, e.x, e.z, r * 1.3, "sick", 0.4, 1.3);
  fx.glow.emit({ mode: "flat", cell: CELL.glow, x: e.x, y: GROUND_Y + 0.04, z: e.z, life: 0.18, size0: r * 1.6, size1: r * 2.6, color: PALETTES.sick.core, alpha: 0.9 });
  fx.glow.emit({ cell: CELL.glow, x: e.x, y: 1.2, z: e.z, life: 0.18, size0: 1.2, size1: 2.2, color: PALETTES.sick.core, alpha: 0.9 });
  for (let i = 0; i < 12; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = rand(3, 8);
    R.props.emit({
      x: e.x, y: 0.9, z: e.z, vx: Math.sin(a) * sp, vy: rand(3, 8), vz: Math.cos(a) * sp, gravity: 16, drag: 0.5, life: rand(0.7, 1.1),
      size0: rand(0.3, 0.55), size1: 0.25, rot: rand(0, 6), spin: rand(-8, 8), pal: i % 3 ? PALETTES.bile : PALETTES.toxic, frame: PROP.goo, alpha: 1, alphaEnd: 0.5,
    });
  }
  for (let i = 0; i < 8; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = rand(4, 9);
    fx.dust.emit({
      cell: CELL.ember, x: e.x, y: 0.9, z: e.z, vx: Math.sin(a) * sp, vy: rand(2, 5), vz: Math.cos(a) * sp, gravity: 14, drag: 1.2,
      life: rand(0.4, 0.7), size0: rand(0.2, 0.3), size1: 0.1, color: PALETTES.bile.mid, alpha: 0.95, alphaEnd: 0.5,
    });
  }
}

function shadow(fx: FxCore, e: HazardEvent): void {
  const R = fx.ramp.b;
  const r = e.radius;
  // Bóng sát thủ lao chéo qua tâm để lại dải bóng mờ, rồi hai vệt chém bắt chéo bùng ra.
  const side = Math.random() < 0.5 ? -1 : 1;
  const sx = e.x - side * r * 0.95;
  const sz = e.z + r * 0.4;
  const ex = e.x + side * r * 0.95;
  const ez = e.z - r * 0.4;
  const dur = 0.16;
  const vx = (ex - sx) / dur;
  const vz = (ez - sz) / dur;
  for (let i = 0; i < 4; i++) {
    const k = i / 3;
    const o = { mode: "upright" as const, x: sx + (ex - sx) * k, y: 0, z: sz + (ez - sz) * k, life: 0.4 - k * 0.1, delay: k * dur, size0: 2.6, frame: PROP.assassin, alphaEnd: 0, dissolve: 0.05, dissolveEnd: 0.7 };
    R.props.emit({ ...o, pal: PALETTES.shade, alpha: i === 3 ? 1 : 0.5 });
    R.propsAdd.emit({ ...o, pal: PALETTES.shadeCut, alpha: i === 3 ? 0.9 : 0.4 });
  }
  R.props.emit({ mode: "upright", x: sx, y: 0, z: sz, vx, vz, life: dur, size0: 2.6, pal: PALETTES.shade, frame: PROP.assassin, alpha: 1, alphaEnd: 1 });
  R.propsAdd.emit({ mode: "upright", x: sx, y: 0, z: sz, vx, vz, life: dur, size0: 2.6, pal: PALETTES.shadeCut, frame: PROP.assassin, alpha: 0.8, alphaEnd: 0.8 });
  for (let i = 0; i < 2; i++) {
    R.propsAdd.emit({
      x: e.x, y: 1.0, z: e.z, life: 0.38, delay: dur + i * 0.06, size0: r * 1.9, size1: r * 2.3, rot: (i ? 1 : -1) * 0.5 + (i ? Math.PI * 0.5 : 0),
      pal: PALETTES.shadeCut, frame: PROP.cut, alpha: 1.3, alphaEnd: 0, dissolve: 0, dissolveEnd: 0.7,
    });
  }
  R.smoke.emit({ x: e.x, y: 0.7, z: e.z, life: 1.0, delay: dur, size0: r * 1.4, size1: r * 2.2, rot: rand(0, 6), pal: PALETTES.shade, frame: 3, frames: 13, alpha: 0.8, alphaEnd: 0.3, dissolveEnd: 0.4 });
  puffs(fx, e.x, e.z, r, 4, PALETTES.shade, 0.9, 0.6, r * 0.8);
  const ring = (): void => shockRing(fx, e.x, e.z, r * 1.2, "shadeCut", 0.35, 1.2);
  let t = 0;
  let fired = false;
  fx.add((dt) => {
    t += dt;
    if (!fired && t >= dur) {
      fired = true;
      ring();
      fx.glow.emit({ mode: "flat", cell: CELL.glow, x: e.x, y: GROUND_Y + 0.04, z: e.z, life: 0.16, size0: r, size1: r * 2, color: PALETTES.shadeCut.mid, alpha: 0.9 });
      fx.glow.emit({ cell: CELL.glow, x: e.x, y: 1.2, z: e.z, life: 0.16, size0: 1.2, size1: 2.2, color: PALETTES.shadeCut.mid, alpha: 0.9 });
      for (let i = 0; i < 12; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = rand(5, 10);
        fx.glow.emit({
          mode: "streak", cell: CELL.streak, x: e.x, y: 1.0, z: e.z, vx: Math.sin(a) * sp, vy: rand(-1, 2), vz: Math.cos(a) * sp,
          drag: 5, gravity: 3, life: rand(0.15, 0.28), size0: 0.18, size1: 0.06, stretch: 0.05, color: i % 2 ? PALETTES.shadeCut.mid : PALETTES.blood.mid, alpha: 1,
        });
      }
    }
    return !fired;
  });
}

function quake(fx: FxCore, e: HazardEvent): void {
  const R = fx.ramp.b;
  const r = e.radius;
  // Đất nứt toác (vết nứt tối ở lại một lúc), đá văng lên rơi xuống, bụi xám nâu cuộn ra.
  R.props.emit({ mode: "flat", x: e.x, y: GROUND_Y + 0.02, z: e.z, rot: rand(0, 6), life: 2.4, size0: r * 2.3, size1: r * 2.45, pal: PALETTES.crack, frame: PROP.crack, alpha: 1, alphaEnd: 0, dissolve: 0.1, dissolveEnd: 0.6 });
  shockRing(fx, e.x, e.z, r * 1.4, "bone", 0.45, 1.1);
  R.smoke.emit({ mode: "flat", x: e.x, y: GROUND_Y + 0.04, z: e.z, life: 1.4, size0: r * 1.4, size1: r * 2.8, rot: rand(0, 6), pal: PALETTES.dust, frame: 2, frames: 14, alpha: 0.4, alphaEnd: 0, dissolveEnd: 0.4 });
  puffs(fx, e.x, e.z, r, 8, PALETTES.dust, 1.5, 0.85, r * 0.95);
  R.smoke.emit({ x: e.x, y: 0.7, z: e.z, vy: 0.6, life: 1.3, size0: r * 1.2, size1: r * 2, rot: rand(0, 6), pal: PALETTES.dust, frame: 1, frames: 15, fpow: 0.8, alpha: 0.85, alphaEnd: 0.4, dissolveEnd: 0.4 });
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2;
    const d = rand(0, 0.6) * r;
    const sp = rand(1.5, 5);
    R.props.emit({
      x: e.x + Math.sin(a) * d, y: 0.2, z: e.z + Math.cos(a) * d, vx: Math.sin(a) * sp, vy: rand(4, 9), vz: Math.cos(a) * sp, gravity: 20, drag: 0.3,
      life: rand(0.8, 1.2), size0: rand(0.35, 0.75), size1: 0.3, rot: rand(0, 6), spin: rand(-9, 9),
      pal: PALETTES.stone, frame: i % 3 ? PROP.rock : PROP.pebbles, alpha: 1, alphaEnd: 0.6,
    });
  }
}

/** Độ đậm vòng báo nhấp nháy nhanh dần trong 25% cuối (đọc ra "sắp nổ"). */
export function warnPulse(k: number, t: number): number {
  const late = smooth(0.7, 1, k);
  return 1 - late * 0.35 * (0.5 + 0.5 * Math.sin(t * 40));
}

