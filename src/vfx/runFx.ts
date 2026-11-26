import { REWARDS } from "../data/rewards";
import type { BossPhaseEvent, DoorOpenEvent, HealEvent, RewardPickedEvent, RoomClearEvent } from "../sim/core/events";
import { CHEST_Y, GROUND_Y, rand } from "./core";
import type { FxCore } from "./core";
import { dirt, shockRing } from "./hazardFx";
import { PALETTES } from "./palettes";
import type { PaletteName, Rgb } from "./palettes";
import { CELL } from "./textures";

/*
 * Hiệu ứng nhịp lượt chơi: hồi máu, nhặt phần thưởng, cửa mở, dọn phòng, sang phòng, boss chuyển giai đoạn.
 */

const HEAL: Rgb = { r: 0.55, g: 1.3, b: 0.55 };
/** Huyết Ảnh: máu giành lại khi đánh trúng, đỏ tươi để khác màu xanh của hồi máu thường. */
const RALLY: Rgb = { r: 1.45, g: 0.22, b: 0.28 };
const ORB_BLUE: Rgb = { r: 0.3, g: 0.6, b: 1.35 };
const ASH: Rgb = { r: 0.1, g: 0.08, b: 0.08 };
const DOOR_RED: Rgb = { r: 1.2, g: 0.12, b: 0.1 };

/** Màu cột sáng theo nhóm phần thưởng: biến thể cam, cầu xanh, chỉ số lục. */
function rewardColor(rewardId: string): { color: Rgb; pal: PaletteName } {
  switch (REWARDS[rewardId]?.category) {
    case "variant":
      return { color: PALETTES.fire.mid, pal: "fire" };
    case "orb":
      return { color: ORB_BLUE, pal: "frost" };
    default:
      return { color: PALETTES.venom.mid, pal: "venom" };
  }
}

const tmp = { x: 0, z: 0 };

export class RunFx {
  private readonly fx: FxCore;
  /** Tăng mỗi lần sang phòng, hiệu ứng treo của phòng cũ tự dừng khi thấy số khác. */
  private room = 0;

  constructor(fx: FxCore) {
    this.fx = fx;
  }

  /** Sang phòng mới: dừng bụi cửa, tắt hạt ngắn đời còn bay. Vòng báo, nón do HazardFx dọn. */
  onRoomEnter(): void {
    this.room++;
    this.fx.glow.clearTransient(30);
    this.fx.dust.clearTransient(30);
    this.fx.ramp.clearTransient(30);
  }

  onHeal(e: HealEvent): void {
    const fx = this.fx;
    if (!fx.posOf(e.id, tmp)) return;
    // Hồi lẻ phát dày (vài lần mỗi giây): chỉ vài hạt nhỏ, không nháy, không vòng sóng.
    if (e.source === "regen" || e.source === "rally") {
      this.trickle(e.source === "rally");
      return;
    }
    const id = e.id;
    const n = e.amount >= 20 ? 10 : 6;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = rand(0.25, 0.7);
      fx.glow.emit({
        cell: CELL.ember, x: tmp.x + Math.sin(a) * r, y: rand(0.2, 1.2), z: tmp.z + Math.cos(a) * r, vy: rand(0.9, 1.8),
        life: rand(0.6, 0.95), size0: rand(0.3, 0.42), size1: 0.08, color: HEAL, alpha: 1, fadeIn: 0.1,
      });
    }
    // Nháy nhẹ quanh thân, bám theo người.
    const flash = fx.glow.emit({ cell: CELL.glow, x: tmp.x, y: CHEST_Y, z: tmp.z, life: 0.35, size0: 1.8, size1: 2.4, color: HEAL, alpha: 0.45 });
    const fs = flash.serial;
    fx.glow.emit({ mode: "flat", cell: CELL.ring, x: tmp.x, y: GROUND_Y + 0.02, z: tmp.z, life: 0.5, size0: 0.8, size1: 2.2, color: HEAL, alpha: 0.6 });
    fx.add(() => {
      if (!fx.glow.alive(flash, fs)) return false;
      if (fx.posOf(id, tmp)) {
        flash.x = tmp.x;
        flash.z = tmp.z;
      }
      return true;
    });
  }

  /** Hồi lẻ tại tmp: hồi dần là một hai đốm xanh bay lên, Huyết Ảnh là vài tia đỏ tụ về ngực. */
  private trickle(rally: boolean): void {
    const fx = this.fx;
    const n = rally ? 3 : 1 + (Math.random() < 0.5 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = rally ? rand(0.6, 1) : rand(0.2, 0.5);
      const x = tmp.x + Math.sin(a) * r;
      const z = tmp.z + Math.cos(a) * r;
      if (rally) {
        // Bay từ ngoài vào thân, như máu bị hút về.
        fx.glow.emit({
          cell: CELL.ember, x, y: rand(0.5, 1.3), z, vx: (tmp.x - x) * 2.4, vy: rand(0.2, 0.6), vz: (tmp.z - z) * 2.4,
          life: rand(0.3, 0.42), size0: rand(0.26, 0.34), size1: 0.06, color: RALLY, alpha: 1, fadeIn: 0.05,
        });
      } else {
        fx.glow.emit({
          cell: CELL.ember, x, y: rand(0.2, 0.9), z, vy: rand(0.7, 1.2),
          life: rand(0.55, 0.8), size0: rand(0.18, 0.26), size1: 0.05, color: HEAL, alpha: 0.85, fadeIn: 0.1,
        });
      }
    }
  }

  onRewardPicked(e: RewardPickedEvent): void {
    const fx = this.fx;
    if (!fx.posOf(e.entityId, tmp)) return;
    const x = tmp.x, z = tmp.z;
    const { color, pal } = rewardColor(e.rewardId);
    // Cột sáng: vài vệt dọc chồng nhau, vận tốc rất nhỏ chỉ để giữ hướng thẳng đứng.
    fx.glow.emit({ mode: "streak", cell: CELL.glow, x, y: 2.2, z, vy: 0.01, stretch: 420, life: 0.55, size0: 2.4, size1: 1.2, color, alpha: 0.9 });
    fx.glow.emit({ mode: "streak", cell: CELL.glow, x, y: 2.2, z, vy: 0.01, stretch: 400, life: 0.4, size0: 0.9, size1: 0.4, color: PALETTES[pal].core, alpha: 1 });
    fx.glow.emit({ cell: CELL.glow, x, y: CHEST_Y, z, life: 0.3, size0: 2.2, size1: 3.2, color, alpha: 0.8 });
    fx.glow.emit({ mode: "flat", cell: CELL.shock, x, y: GROUND_Y + 0.02, z, life: 0.5, size0: 0.8, size1: 5.5, color, alpha: 0.9 });
    shockRing(fx, x, z, 3.2, pal, 0.5, 1.1);
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = rand(0.2, 0.9);
      fx.glow.emit({
        cell: CELL.ember, x: x + Math.sin(a) * r, y: rand(0.1, 0.8), z: z + Math.cos(a) * r, vx: Math.sin(a) * 0.8, vy: rand(2, 4.5),
        vz: Math.cos(a) * 0.8, drag: 1.5, life: rand(0.5, 0.9), size0: rand(0.16, 0.26), size1: 0.04, color, alpha: 1,
      });
    }
  }

  /** Cửa mở: chớp đỏ, rồi bụi sáng đỏ bay lên tại cửa cho tới khi sang phòng. */
  onDoorOpen(e: DoorOpenEvent): void {
    const fx = this.fx;
    const room = this.room;
    fx.glow.emit({ cell: CELL.glow, x: e.x, y: 1.2, z: e.z, life: 0.5, size0: 2, size1: 4.5, color: DOOR_RED, alpha: 0.8 });
    fx.glow.emit({ mode: "flat", cell: CELL.shock, x: e.x, y: GROUND_Y + 0.02, z: e.z, life: 0.6, size0: 0.8, size1: 5, color: DOOR_RED, alpha: 0.8 });
    let timer = 0;
    let t = 0;
    fx.add((dt) => {
      if (room !== this.room) return false;
      t += dt;
      timer -= dt;
      while (timer <= 0) {
        timer += 0.045;
        const sx = rand(-1.3, 1.3);
        fx.glow.emit({
          cell: CELL.ember, x: e.x + sx, y: rand(0, 0.4), z: e.z + rand(-0.4, 0.4), vx: -sx * 0.15, vy: rand(1.2, 2.6),
          drag: 0.6, life: rand(0.8, 1.4), size0: rand(0.14, 0.26), size1: 0.03, color: DOOR_RED, alpha: 1, fadeIn: 0.2,
        });
      }
      return true;
    });
    // Quầng nền ở chân cửa, nhịp chậm.
    const base = fx.glow.emit({ mode: "flat", cell: CELL.glow, x: e.x, y: GROUND_Y + 0.03, z: e.z, life: 1e5, size0: 3.4, color: DOOR_RED, alpha: 0, alphaEnd: 0 });
    const bs = base.serial;
    fx.add(() => {
      if (!fx.glow.alive(base, bs)) return false;
      if (room !== this.room) {
        fx.glow.kill(base);
        return false;
      }
      const a = 0.35 + Math.sin(t * 3) * 0.12;
      base.a0 = base.a1 = Math.min(a, t * 2);
      return true;
    });
  }

  /** Dọn phòng: vòng sáng bạc tỏa từ người chơi tại máy. */
  onRoomClear(_e: RoomClearEvent): void {
    const fx = this.fx;
    const me = fx.ctx.sim.getPlayerEntity(fx.ctx.localPlayer);
    if (!me || !fx.posOf(me.id, tmp)) return;
    const reach = Math.max(8, fx.ctx.sim.arenaHalfSize * 1.6);
    shockRing(fx, tmp.x, tmp.z, reach, "moon", 1.0, 0.9);
    fx.glow.emit({ mode: "flat", cell: CELL.shock, x: tmp.x, y: GROUND_Y + 0.02, z: tmp.z, life: 0.8, size0: 1, size1: reach * 1.2, color: PALETTES.moon.mid, alpha: 0.5 });
    fx.glow.emit({ cell: CELL.glow, x: tmp.x, y: CHEST_Y, z: tmp.z, life: 0.4, size0: 2, size1: 3.5, color: PALETTES.moon.core, alpha: 0.5 });
  }

  /** Boss chuyển giai đoạn: sóng chấn đỏ lớn, rung mạnh, tro bay. */
  onBossPhase(e: BossPhaseEvent): void {
    const fx = this.fx;
    if (!fx.posOf(e.id, tmp)) return;
    const x = tmp.x, z = tmp.z;
    // Màu theo boss: Mộc Ma đỏ máu, Ảnh Sát tím đỏ, Người Canh Thành xanh nước. Dáng hiệu ứng giữ nguyên.
    const ent = fx.entity(e.id);
    const arch = ent && ent.kind === "enemy" ? ent.archetype : "";
    const outer: PaletteName = arch === "boss2" ? "shadeCut" : arch === "boss3" ? "tide" : "bloodMoon";
    const inner: PaletteName = arch === "boss2" ? "shade" : arch === "boss3" ? "frost" : "blood";
    shockRing(fx, x, z, 11, outer, 0.7, 1.6);
    shockRing(fx, x, z, 6, inner, 0.45, 1.3);
    fx.glow.emit({ cell: CELL.glow, x, y: 1.5, z, life: 0.4, size0: 3, size1: 6, color: PALETTES[outer].mid, alpha: 0.9 });
    fx.glow.emit({ cell: CELL.rays, x, y: 1.6, z, life: 0.7, size0: 4, size1: 9, spin: 0.8, color: PALETTES[inner].mid, alpha: 0.8 });
    fx.dust.emit({ mode: "flat", cell: CELL.shock, x, y: GROUND_Y + 0.01, z, life: 1.4, size0: 4, size1: 7, color: ASH, alpha: 0.85, alphaEnd: 0 });
    dirt(fx, x, z, 3, 14);
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = rand(0.5, 4);
      const ember = i % 3 === 0;
      const opts = {
        cell: ember ? CELL.ember : CELL.shard, x: x + Math.sin(a) * r, y: rand(0.2, 1.5), z: z + Math.cos(a) * r,
        vx: Math.sin(a) * rand(0.5, 2), vy: rand(1.5, 3.5), vz: Math.cos(a) * rand(0.5, 2), drag: 0.8,
        life: rand(1.2, 2.0), size0: ember ? 0.22 : rand(0.18, 0.3), size1: 0.06, rot: rand(0, 6), spin: rand(-3, 3),
        color: ember ? PALETTES[outer].mid : ASH, alpha: 1, fadeIn: 0.1,
      };
      if (ember) fx.glow.emit(opts);
      else fx.dust.emit(opts);
    }
    fx.ctx.view.addTrauma(0.85);
  }
}
