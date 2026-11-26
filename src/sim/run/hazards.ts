import { hitEnemy, hitPlayer, hitSpec } from "../combat/damage";
import type { EntityId, Team } from "../core/entity";
import type { World } from "../core/world";

/*
 * Bẫy: vùng tròn trên mặt đất, báo trước delayTicks rồi gây sát thương một lần lên đội `hits`.
 * Dùng cho bẫy của trait (rễ trồi), đòn tầm xa của boss (đập đất tại chỗ người chơi) và vụ nổ phân thân
 * của người chơi. Bẫy không phải thực thể: lưu trong world.hazards (object thuần, có trong snapshot).
 * Hình ảnh và âm thanh dựa vào sự kiện "hazard" (phase "warn" lúc đặt, "strike" lúc nổ).
 *
 * Thời điểm: bẫy đặt ở tick T (sự kiện warn mang tick T) với delayTicks = D thì nổ đúng tick T + D,
 * bất kể đặt trong pha chiến đấu (trước updateHazards) hay trong run (sau updateHazards).
 */
export interface Hazard {
  id: number;
  /** Khóa hình ảnh: "root" (rễ trồi), "slam" (boss đập đất), "thorn" (gai boss), "afterimage" (phân thân nổ)... */
  kind: string;
  /** Đội bị trúng. */
  hits: Team;
  /** Thực thể gây ra (0 nếu là bẫy của trait). Vụ nổ của người chơi dùng id người chơi để tính combo, chí mạng. */
  sourceId: EntityId;
  x: number;
  z: number;
  radius: number;
  /** Tick còn lại tới lúc nổ. */
  delayTicks: number;
  damage: number;
  knockback: number;
  /** Giây. */
  hitstop: number;
  stagger: number;
  weight: 0 | 1 | 2;
  /** moveId ghi vào sự kiện hit. */
  moveId: string;
  /** Tick lúc đặt (addHazard tự ghi). Bẫy không đếm lùi trong chính tick đặt. */
  bornTick?: number;
}

export type HazardSpawn = Omit<Hazard, "id">;

/** Đặt một bẫy: thêm vào world.hazards, phát sự kiện hazard phase "warn". Trả về id bẫy. */
export function addHazard(world: World, spec: HazardSpawn): number {
  const id = world.nextHazardId++;
  const h: Hazard = { ...spec, id, delayTicks: Math.max(0, Math.floor(spec.delayTicks)), bornTick: world.tick };
  world.hazards.push(h);
  world.emit({
    type: "hazard",
    tick: world.tick,
    hazardId: id,
    phase: "warn",
    kind: h.kind,
    x: h.x,
    z: h.z,
    radius: h.radius,
    ticks: h.delayTicks,
    hits: h.hits,
  });
  return id;
}

/** Mảng dùng lại giữa các tick. */
const due: Hazard[] = [];
const targets: EntityId[] = [];

/** Mỗi tick: giảm delayTicks, tới 0 thì gây sát thương, phát hazard phase "strike", gỡ bẫy. */
export function updateHazards(world: World): void {
  const list = world.hazards;
  if (list.length === 0) return;
  due.length = 0;
  let w = 0;
  for (const h of list) {
    // Bẫy vừa đặt trong chính tick này chưa đếm lùi.
    if (h.bornTick !== world.tick && --h.delayTicks <= 0) due.push(h);
    else list[w++] = h;
  }
  list.length = w;
  if (due.length === 0) return;
  // Chép ra trước khi nổ: sát thương có thể kéo theo bẫy mới (vụ nổ đặt thêm bẫy...).
  const batch = due.slice();
  due.length = 0;
  for (const h of batch) strike(world, h);
}

function strike(world: World, h: Hazard): void {
  world.emit({
    type: "hazard",
    tick: world.tick,
    hazardId: h.id,
    phase: "strike",
    kind: h.kind,
    x: h.x,
    z: h.z,
    radius: h.radius,
    ticks: 0,
    hits: h.hits,
  });

  // Gom mục tiêu trước (theo id tăng dần vì Map giữ thứ tự chèn), rồi mới gây sát thương.
  targets.length = 0;
  for (const e of world.entities()) {
    if (e.kind === "projectile" || e.team !== h.hits) continue;
    const dx = e.x - h.x;
    const dz = e.z - h.z;
    const r = h.radius + e.radius;
    if (dx * dx + dz * dz <= r * r) targets.push(e.id);
  }
  if (targets.length === 0) return;
  const ids = targets.slice();
  targets.length = 0;

  const src = h.sourceId !== 0 ? world.getEntity(h.sourceId) : undefined;
  const attacker = src && src.kind === "player" && src.action !== "dead" ? src : undefined;

  for (const id of ids) {
    const e = world.getEntity(id);
    if (!e || e.kind === "projectile") continue;
    if (e.kind === "player") {
      hitPlayer(world, h.sourceId, h.x, h.z, e, h.damage, h.knockback, h.hitstop, h.weight, h.moveId);
    } else {
      hitSpec.moveId = h.moveId;
      hitSpec.damage = h.damage;
      hitSpec.knockback = h.knockback;
      hitSpec.stagger = h.stagger;
      hitSpec.hitstop = h.hitstop;
      hitSpec.weight = h.weight;
      hitSpec.gauge = 0;
      hitSpec.markBonus = 0;
      hitSpec.dirX = 0;
      hitSpec.dirZ = 0;
      hitEnemy(world, attacker, h.sourceId, h.x, h.z, e, hitSpec);
    }
  }
}

/** Gỡ mọi bẫy (khi qua phòng, dựng lại lượt chơi). Không phát sự kiện. */
export function clearHazards(world: World): void {
  world.hazards.length = 0;
}
