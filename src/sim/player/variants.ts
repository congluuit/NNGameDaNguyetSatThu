import { getHeroStats } from "../../data/heroes";
import { REWARD_TUNING } from "../../data/rewards";
import { spawnTypedProjectile } from "../combat/projectiles";
import { secondsToTicks } from "../core/constants";
import type { PlayerEntity } from "../core/entity";
import type { HitShape } from "../core/events";
import { cosDeg, sinDeg } from "../core/vec";
import type { World } from "../core/world";
import { addHazard } from "../run/hazards";

/*
 * Hiệu ứng của phần thưởng (PlayerEntity.mods) lên chỉ số và chiêu của người chơi.
 * Mặc định (defaultMods) mọi hàm ở đây cho kết quả y hệt khi chưa có phần thưởng.
 */

/**
 * Đồng bộ chỉ số suy ra từ hero và mods, gọi đầu mỗi tick: tốc chạy, máu tối đa.
 * Máu tối đa tăng thì máu hiện tại tăng theo cùng lượng, giảm thì kẹp lại. Không đổi gì nếu đã khớp,
 * nên nhánh nào gán maxHp lúc nhặt phần thưởng cũng không bị cộng hai lần.
 */
export function syncPlayerStats(p: PlayerEntity): void {
  const hero = getHeroStats(p.heroId);
  p.moveSpeed = hero.moveSpeed * p.mods.moveSpeedMul;
  const maxHp = Math.max(1, Math.round(hero.maxHp + p.mods.maxHpAdd));
  if (maxHp !== p.maxHp) {
    const delta = maxHp - p.maxHp;
    p.maxHp = maxHp;
    if (p.action !== "dead") {
      if (delta > 0) p.hp += delta;
      if (p.hp > maxHp) p.hp = maxHp;
    }
  }
}

/**
 * Phóng đạn của chiêu theo hướng nhìn. Nguyệt Trảm có mods.crescentCount > 1 thì tỏa quạt: sóng giữa là
 * "crescent" đủ sát thương, các sóng bên là "crescentSide" (sát thương nhân mods.crescentSideDamage lúc trúng),
 * lệch nhau REWARD_TUNING.crescentSpreadDeg độ. Số sóng chẵn thì làm như số lẻ liền dưới.
 */
export function fireMoveProjectile(world: World, p: PlayerEntity, projType: string): void {
  const x = p.x + p.fx * 0.6;
  const z = p.z + p.fz * 0.6;
  spawnTypedProjectile(world, p.id, p.team, projType, x, z, p.fx, p.fz);
  if (projType !== "crescent") return;
  const pairs = Math.floor((Math.max(1, Math.floor(p.mods.crescentCount)) - 1) / 2);
  const spread = REWARD_TUNING.crescentSpreadDeg;
  for (let k = 1; k <= pairs; k++) {
    const c = cosDeg(spread * k);
    const s = sinDeg(spread * k);
    // Xoay (fx, fz) sang hai bên một góc spread * k.
    for (let side = -1; side <= 1; side += 2) {
      const dx = p.fx * c + p.fz * s * side;
      const dz = -p.fx * s * side + p.fz * c;
      spawnTypedProjectile(world, p.id, p.team, "crescentSide", p.x + dx * 0.6, p.z + dz * 0.6, dx, dz);
    }
  }
}

/** Ảnh Phân Thân: lúc bắt đầu lướt, đặt vụ nổ phân thân ở điểm xuất phát (mods.dashBlastDamage > 0). */
export function placeDashBlast(world: World, p: PlayerEntity): void {
  const damage = p.mods.dashBlastDamage;
  if (damage <= 0) return;
  addHazard(world, {
    kind: "afterimage",
    hits: "monsters",
    sourceId: p.id,
    x: p.x,
    z: p.z,
    radius: REWARD_TUNING.dashBlastRadius,
    delayTicks: Math.max(1, secondsToTicks(REWARD_TUNING.dashBlastDelaySec)),
    damage,
    knockback: 4,
    hitstop: 0.05,
    stagger: 0.3,
    weight: 1,
    moveId: "afterimage",
  });
}

/** Hệ số bán kính vùng chém theo chiêu (Loạn Vũ: mods.whirlRadiusMul). */
export function moveRadiusMul(p: PlayerEntity): number {
  return p.moveId === "whirl" ? p.mods.whirlRadiusMul : 1;
}

/** Hệ số sát thương theo chiêu (Truy Ảnh, Loạn Vũ). */
export function moveDamageMul(p: PlayerEntity): number {
  if (p.moveId === "pursuit") return p.mods.pursuitDamageMul;
  if (p.moveId === "whirl") return p.mods.whirlDamageMul;
  return 1;
}

/** Bản sao vùng trúng đã nhân bán kính, object mới (dùng cho sự kiện swing, chỉ tạo lúc mở cửa sổ). */
export function scaledShapeCopy(shape: HitShape, mul: number): HitShape {
  switch (shape.kind) {
    case "arc":
      return { kind: "arc", radius: shape.radius * mul, angleDeg: shape.angleDeg };
    case "circle":
      return { kind: "circle", radius: shape.radius * mul, forward: shape.forward };
    case "rect":
      return { kind: "rect", length: shape.length * mul, width: shape.width * mul };
  }
}

const scratchArc = { kind: "arc" as const, radius: 0, angleDeg: 0 };
const scratchCircle = { kind: "circle" as const, radius: 0, forward: 0 };
const scratchRect = { kind: "rect" as const, length: 0, width: 0 };

/**
 * Vùng trúng đã nhân bán kính để kiểm tra va chạm mỗi tick. mul = 1 thì trả lại chính shape.
 * Ngược lại ghi vào object nháp dùng chung: chỉ dùng ngay, không giữ lại, không đưa vào sự kiện.
 */
export function scaledShapeScratch(shape: HitShape, mul: number): HitShape {
  if (mul === 1) return shape;
  switch (shape.kind) {
    case "arc":
      scratchArc.radius = shape.radius * mul;
      scratchArc.angleDeg = shape.angleDeg;
      return scratchArc;
    case "circle":
      scratchCircle.radius = shape.radius * mul;
      scratchCircle.forward = shape.forward;
      return scratchCircle;
    case "rect":
      scratchRect.length = shape.length * mul;
      scratchRect.width = shape.width * mul;
      return scratchRect;
  }
}
