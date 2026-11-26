/**
 * Chế độ tự đánh (nút Auto trên HUD): thay người chơi tại máy ra lệnh khi họ bận. Chỉ đọc World và nghe sự kiện,
 * không ghi gì vào sim, nên dùng được cả khi chơi đơn, làm host hay làm khách co-op (đọc world soi gương).
 *
 * Mỗi lần lấy mẫu input:
 *   1. Né: vùng cảnh báo đòn của quái (sự kiện telegraph), bẫy sắp nổ dưới chân, đạn quái đang lao tới.
 *      Còn ít thời gian thì lướt (hết lượt lướt thì dùng Truy Ảnh vì bất tử), còn nhiều thì đi bộ ra khỏi vùng.
 *   2. Chọn mục tiêu: gần nhất, ưu tiên boss và tinh anh.
 *   3. Chiêu: Huyết Nguyệt khi đông quái hoặc gặp boss, Loạn Vũ khi bị vây, Truy Ảnh khi có từ hai con trong tầm,
 *      Nguyệt Trảm khi mục tiêu ở xa vừa tầm sóng.
 *   4. Áp sát rồi giữ nút đánh, ngắm thẳng vào mục tiêu.
 * Ngoài lúc đánh: chờ một nhịp rồi tự chọn phần thưởng (ưu tiên nâng cấp món đã có), cửa mở thì chạy ra cửa.
 * Học từ bot cân bằng trong src/sim/testkit.ts (runBotCommand), thêm phần né và dùng chiêu có điều kiện.
 */
import { COMBAT, MOVES } from "../data/moves";
import { shapeHitsCircle } from "../sim/combat/shapes";
import { SIM_HZ } from "../sim/core/constants";
import type { EnemyEntity, PlayerEntity } from "../sim/core/entity";
import type { HitShape, SimEventBus } from "../sim/core/events";
import { Button } from "../sim/core/input";
import type { InputCommand, PlayerId } from "../sim/core/input";
import type { World } from "../sim/core/world";
import { maxDashCharges } from "../sim/player/state";

/** Vùng cảnh báo đòn đang treo. */
interface Threat {
  id: number;
  shape: HitShape;
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  endTick: number;
  attached: boolean;
}

/** Còn ít hơn chừng này tick tới lúc đòn trúng thì lướt né, nhiều hơn thì đi bộ ra. */
const DODGE_TICKS = 14;
/** Biên an toàn cộng vào bán kính thân khi xét có nằm trong vùng đòn không, mét. */
const SAFETY = 0.55;
/** Tầm nhìn trước của đạn quái, giây. */
const PROJECTILE_LOOKAHEAD = 0.55;
/** Khoảng mép thân tới mép thân để bắt đầu chém, mét. */
const MELEE_GAP = 1.3;
/** Chờ trước khi tự chọn phần thưởng, tick (để người chơi kịp thấy bảng). */
const REWARD_DELAY_TICKS = Math.round(1.1 * SIM_HZ);

interface Escape {
  x: number;
  z: number;
  ticks: number;
}

export class AutoPilot {
  private threats: Threat[] = [];
  /** Nút đã gửi ở lần lấy mẫu trước: nút bấm (không phải giữ) phải nhả một lần rồi mới bấm lại được. */
  private lastButtons = 0;
  private readonly offs: Array<() => void>;

  constructor(bus: SimEventBus) {
    this.offs = [
      bus.on("telegraph", (e) => {
        this.threats.push({
          id: e.id,
          shape: e.shape,
          x: e.x,
          z: e.z,
          dirX: e.dirX,
          dirZ: e.dirZ,
          endTick: e.tick + e.ticks,
          attached: e.attached,
        });
      }),
      bus.on("roomEnter", () => this.reset()),
      bus.on("runStart", () => this.reset()),
    ];
  }

  reset(): void {
    this.threats.length = 0;
    this.lastButtons = 0;
  }

  dispose(): void {
    for (const off of this.offs) off();
    this.offs.length = 0;
  }

  /** Ghi lệnh tự chơi của người chơi pid vào out (đè move, aim, buttons; choice khi có bảng phần thưởng). */
  command(world: World, pid: PlayerId, out: InputCommand): void {
    out.choice = 0;
    out.moveX = 0;
    out.moveZ = 0;
    out.aimX = 0;
    out.aimZ = 0;
    out.buttons = 0;
    const p = world.getPlayerEntity(pid);
    const s = world.run.state;
    if (p && p.action !== "dead") {
      if (s.phase === "fighting" || s.phase === "idle") this.fight(world, p, out);
      else if (s.phase === "reward") this.pickReward(world, pid, out);
      else if (s.phase === "door") this.moveTo(out, p, s.doorX, s.doorZ);
    }
    this.lastButtons = out.buttons;
  }

  // ------------------------------------------------------------ ngoài lúc đánh

  private pickReward(world: World, pid: PlayerId, out: InputCommand): void {
    const s = world.run.state;
    const offer = s.players[pid]?.offer;
    if (!offer || offer.length === 0 || s.phaseTicks < REWARD_DELAY_TICKS) return;
    // Cấp sau khi nhặt cao nhất là món đang có được nâng tiếp, dồn cấp cho mạnh. Bằng nhau thì lấy lá đầu.
    let best = 0;
    for (let i = 1; i < offer.length; i++) if ((offer[i]?.level ?? 0) > (offer[best]?.level ?? 0)) best = i;
    out.choice = best + 1;
  }

  private moveTo(out: InputCommand, p: PlayerEntity, x: number, z: number): void {
    const dx = x - p.x;
    const dz = z - p.z;
    const l = Math.hypot(dx, dz);
    if (l < 0.2) return;
    out.moveX = dx / l;
    out.moveZ = dz / l;
  }

  // ------------------------------------------------------------ đánh

  private fight(world: World, p: PlayerEntity, out: InputCommand): void {
    const esc = this.escape(world, p);
    if (esc && this.dodge(world, p, out, esc)) return;

    const target = this.pickTarget(world, p);
    if (!target) {
      // Giữa hai đợt quái: về gần giữa sân để đợt sau không sinh ngay sau lưng.
      if (Math.hypot(p.x, p.z) > 3) this.moveTo(out, p, 0, 0);
      return;
    }
    const dx = target.x - p.x;
    const dz = target.z - p.z;
    const dist = Math.hypot(dx, dz) || 1e-6;
    const ux = dx / dist;
    const uz = dz / dist;
    const gap = dist - p.radius - target.radius;
    out.aimX = ux;
    out.aimZ = uz;

    const skill = this.chooseSkill(world, p, target, gap);
    if (skill !== 0) {
      this.press(out, skill);
      return;
    }
    if (gap > MELEE_GAP) {
      out.moveX = ux;
      out.moveZ = uz;
      // Xa quá và đủ lượt lướt thì lướt tới, vẫn chừa lượt để né.
      if (gap > 8 && p.dashCharges >= maxDashCharges(p) && maxDashCharges(p) >= 2) this.press(out, Button.Dash);
      return;
    }
    out.buttons |= Button.Attack;
  }

  /** Bấm nút một lần (lần mẫu trước đang giữ nút này thì nhả trước). */
  private press(out: InputCommand, bit: number): void {
    if ((this.lastButtons & bit) === 0) out.buttons |= bit;
  }

  private dodge(world: World, p: PlayerEntity, out: InputCommand, esc: Escape): boolean {
    out.moveX = esc.x;
    out.moveZ = esc.z;
    if (esc.ticks > DODGE_TICKS) return true;
    if (p.action === "dash") return true;
    if (p.dashCharges > 0 || world.cheats.noCooldown) {
      this.press(out, Button.Dash);
      return true;
    }
    // Hết lượt lướt: Truy Ảnh bất tử suốt các nhát, cần có quái trong tầm.
    if (p.cooldowns[1] <= 0 && this.countNear(world, p, MOVES.pursuit.params?.["range"] ?? 10) > 0) {
      this.press(out, Button.Skill2);
    }
    return true;
  }

  private pickTarget(world: World, p: PlayerEntity): EnemyEntity | undefined {
    const bossId = world.run.state.bossId;
    let best: EnemyEntity | undefined;
    let bestScore = Infinity;
    for (const e of world.entities()) {
      if (e.kind !== "enemy" || e.state === "spawn" || e.hp <= 0) continue;
      let score = Math.hypot(e.x - p.x, e.z - p.z);
      if (e.id === bossId) score -= 4;
      else if (e.armor > 0) score -= 1.5;
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  private countNear(world: World, p: PlayerEntity, range: number): number {
    let n = 0;
    for (const e of world.entities()) {
      if (e.kind !== "enemy" || e.state === "spawn" || e.hp <= 0) continue;
      if (Math.hypot(e.x - p.x, e.z - p.z) - e.radius <= range) n++;
    }
    return n;
  }

  /** Nút chiêu nên bấm lúc này, 0 nếu không. */
  private chooseSkill(world: World, p: PlayerEntity, target: EnemyEntity, gap: number): number {
    if (p.action === "skill") return 0;
    const big = target.id === world.run.state.bossId || target.armor > 0;
    const near3 = this.countNear(world, p, 3);
    if (p.eclipseTicks === 0 && (p.gauge >= COMBAT.gaugeMax || world.cheats.infiniteGauge)) {
      if (this.countNear(world, p, 6) >= 3 || (big && gap < 5)) return Button.Ultimate;
    }
    if (p.cooldowns[2] <= 0 && (near3 >= 3 || (big && gap < 1.5))) return Button.Skill3;
    const pursuitRange = MOVES.pursuit.params?.["range"] ?? 10;
    if (p.cooldowns[1] <= 0 && (this.countNear(world, p, pursuitRange) >= 2 || (big && gap < pursuitRange))) return Button.Skill2;
    const waveRange = (MOVES.crescent.params?.["aimRange"] ?? 10) - 1;
    if (p.cooldowns[0] <= 0 && gap > 1 && gap < waveRange) return Button.Skill1;
    return 0;
  }

  // ------------------------------------------------------------ né

  /** Hướng thoát khỏi mối nguy gần nhất (vector đơn vị) và số tick còn lại, null nếu đang an toàn. */
  private escape(world: World, p: PlayerEntity): Escape | null {
    const tick = world.tick;
    const r = p.radius + SAFETY;
    let best: Escape | null = null;
    const consider = (x: number, z: number, ticks: number): void => {
      const l = Math.hypot(x, z);
      if (l < 1e-6) return;
      if (!best || ticks < best.ticks) best = { x: x / l, z: z / l, ticks };
    };

    // Vùng cảnh báo đòn của quái.
    let w = 0;
    for (const th of this.threats) {
      if (th.endTick <= tick) continue;
      const src = world.getEntity(th.id);
      if (th.attached && (!src || src.kind !== "enemy" || src.hp <= 0)) continue;
      this.threats[w++] = th;
      const ox = th.attached && src ? src.x : th.x;
      const oz = th.attached && src ? src.z : th.z;
      const fx = th.attached && src ? src.fx : th.dirX;
      const fz = th.attached && src ? src.fz : th.dirZ;
      if (!shapeHitsCircle(th.shape, ox, oz, fx, fz, p.x, p.z, r)) continue;
      const left = th.endTick - tick;
      if (th.shape.kind === "rect") {
        // Đòn dạng đường thẳng: bước ngang ra khỏi đường là nhanh nhất.
        const side = (p.x - ox) * -fz + (p.z - oz) * fx >= 0 ? 1 : -1;
        consider(-fz * side, fx * side, left);
      } else if (th.shape.kind === "circle") {
        const cx = ox + fx * th.shape.forward;
        const cz = oz + fz * th.shape.forward;
        consider(p.x - cx, p.z - cz, left);
      } else {
        consider(p.x - ox, p.z - oz, left);
      }
    }
    this.threats.length = w;

    // Bẫy sắp nổ dưới chân.
    for (const h of world.hazards) {
      if (h.hits !== p.team || h.delayTicks > 50) continue;
      if (Math.hypot(p.x - h.x, p.z - h.z) > h.radius + r) continue;
      consider(p.x - h.x, p.z - h.z, h.delayTicks);
    }

    // Đạn quái đang lao tới.
    for (const e of world.entities()) {
      if (e.kind !== "projectile" || e.team === p.team) continue;
      const rx = p.x - e.x;
      const rz = p.z - e.z;
      const v2 = e.vx * e.vx + e.vz * e.vz;
      if (v2 < 1e-6) continue;
      const t = (rx * e.vx + rz * e.vz) / v2;
      if (t <= 0 || t > PROJECTILE_LOOKAHEAD) continue;
      const cx = rx - e.vx * t;
      const cz = rz - e.vz * t;
      if (Math.hypot(cx, cz) > p.radius + e.radius + 0.35) continue;
      // Bước vuông góc với đường đạn, về phía mình đang lệch.
      const side = rx * -e.vz + rz * e.vx >= 0 ? 1 : -1;
      consider(-e.vz * side, e.vx * side, Math.round(t * SIM_HZ));
    }
    return best;
  }
}
