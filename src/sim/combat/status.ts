import type { EnemyEntity } from "../core/entity";
import type { World } from "../core/world";
import { SIM_HZ } from "../core/constants";
import { killEnemy } from "./damage";

/*
 * Trạng thái xấu trên quái (chậm, trúng độc) do vòng nguyên tố gây ra.
 *
 * Độc: mỗi tick cộng dps / SIM_HZ vào poisonAcc. poisonAcc là tổng sát thương độc (số thực) chưa báo cho ui:
 * phần nguyên tăng bao nhiêu thì trừ bấy nhiêu máu. Cứ POISON_REPORT_TICKS tick (tính theo poisonTicks còn lại),
 * lúc hết độc, hoặc lúc quái chết thì phát một sự kiện hit moveId "poison" mang phần nguyên đó rồi giữ lại phần lẻ.
 * Độc trừ thẳng vào máu, không qua giáp cứng, không dừng hình, không đẩy lùi, không cộng combo.
 */

/** Khoảng phát số sát thương độc cho ui, tick. */
export const POISON_REPORT_TICKS = 30;

/** Làm chậm quái: slow là tỉ lệ (0.3 là chậm 30%). Lấy mức mạnh hơn, thời gian dài hơn. Phát sự kiện status. */
export function applySlow(world: World, e: EnemyEntity, slow: number, ticks: number): void {
  if (ticks <= 0 || slow <= 0) return;
  e.slowAmount = e.slowTicks > 0 ? Math.max(e.slowAmount, slow) : slow;
  if (e.slowAmount > 1) e.slowAmount = 1;
  if (ticks > e.slowTicks) e.slowTicks = ticks;
  world.emit({ type: "status", tick: world.tick, targetId: e.id, kind: "slow", ticks: e.slowTicks });
}

/**
 * Cho quái trúng độc: dps máu mỗi giây trong ticks tick, sourceId là người chơi gây ra (nhận công giết).
 * Đang trúng độc thì giữ dps cao hơn, thời gian dài hơn, người gây ra đổi thành người mới nhất. Phát sự kiện status.
 */
export function applyPoison(world: World, e: EnemyEntity, dps: number, ticks: number, sourceId: number): void {
  if (ticks <= 0 || dps <= 0) return;
  if (e.poisonTicks > 0) {
    if (dps > e.poisonDps) e.poisonDps = dps;
    if (ticks > e.poisonTicks) e.poisonTicks = ticks;
  } else {
    e.poisonDps = dps;
    e.poisonTicks = ticks;
    e.poisonAcc = 0;
  }
  e.poisonSourceId = sourceId;
  world.emit({ type: "status", tick: world.tick, targetId: e.id, kind: "poison", ticks: e.poisonTicks });
}

/** Gọi mỗi tick cho từng quái (trước AI): giảm đồng hồ chậm, hồi chạm cầu, trừ máu do độc (có thể giết quái). */
export function updateEnemyStatus(world: World, e: EnemyEntity): void {
  if (e.slowTicks > 0) {
    e.slowTicks--;
    if (e.slowTicks === 0) e.slowAmount = 0;
  }
  if (e.orbCdTicks > 0) e.orbCdTicks--;
  if (e.poisonTicks > 0) tickPoison(world, e);
}

/** Phần nguyên, nới một chút để 0.2 cộng 30 lần (5.9999...) vẫn ra 6. */
function whole(x: number): number {
  return Math.floor(x + 1e-6);
}

function tickPoison(world: World, e: EnemyEntity): void {
  e.poisonTicks--;
  const before = whole(e.poisonAcc);
  e.poisonAcc += e.poisonDps / SIM_HZ;
  const loss = whole(e.poisonAcc) - before;
  let killed = false;
  if (loss > 0) {
    const hpBefore = e.hp;
    e.hp -= loss;
    if (e.hp <= 0) {
      e.hp = 0;
      killed = true;
    }
    world.run.state.stats.damageDealt += hpBefore - e.hp;
  }
  const report = whole(e.poisonAcc);
  const due = killed || e.poisonTicks % POISON_REPORT_TICKS === 0;
  if (due && (report > 0 || killed)) {
    e.poisonAcc -= report;
    world.emit({
      type: "hit",
      tick: world.tick,
      sourceId: e.poisonSourceId,
      targetId: e.id,
      damage: report,
      crit: false,
      x: e.x,
      z: e.z,
      dirX: 0,
      dirZ: 0,
      moveId: "poison",
      weight: 0,
      backstab: false,
      marked: e.markTicks > 0,
      armored: false,
      killed,
    });
  }
  if (e.poisonTicks === 0) {
    e.poisonDps = 0;
    e.poisonAcc = 0;
  }
  if (killed) {
    const src = world.getEntity(e.poisonSourceId);
    const killer = src && src.kind === "player" ? src : undefined;
    killEnemy(world, e, killer, e.poisonSourceId, e.markTicks > 0);
  }
}

/**
 * Hệ số tốc độ di chuyển hiện tại của quái: hệ số phòng (world.run.state.enemySpeedMul) nhân với
 * phần làm chậm. Hệ quái nhân số này vào moveSpeed mỗi tick.
 */
export function enemySpeedMul(world: World, e: EnemyEntity): number {
  const slow = e.slowTicks > 0 ? 1 - e.slowAmount : 1;
  return world.run.state.enemySpeedMul * slow;
}
