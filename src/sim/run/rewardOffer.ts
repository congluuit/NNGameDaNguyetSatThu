import { getHeroStats } from "../../data/heroes";
import { computeMods, getReward, MEND_HEAL_PCT, REWARD_LIST } from "../../data/rewards";
import type { RewardDef } from "../../data/rewards";
import type { PlayerEntity } from "../core/entity";
import type { HealSource } from "../core/events";
import type { Rng } from "../core/rng";
import type { World } from "../core/world";
import type { RewardChoice, RunPlayerState } from "./runState";

/*
 * Rút ba lựa chọn phần thưởng và áp phần thưởng đã nhặt lên người chơi.
 */

/** Phần thưởng dùng ngay để bù khi thiếu lựa chọn. */
export const MEND_ID = "mend";

/** Số lựa chọn mỗi bảng. */
export const OFFER_SIZE = 3;

/**
 * Rút count lựa chọn khác nhau theo RewardDef.weight, chỉ từ các phần thưởng chưa đạt maxLevel và không instant.
 * rare (phòng tinh anh): lựa chọn lên 2 cấp, phòng thường 1 cấp. Thiếu ứng viên thì bù bằng "mend".
 */
export function rollRewardChoices(
  rng: Rng,
  rp: RunPlayerState,
  rare: boolean,
  count = OFFER_SIZE,
): RewardChoice[] {
  const pool: RewardDef[] = [];
  for (const r of REWARD_LIST) {
    if (!r.instant && r.weight > 0 && (rp.rewards[r.id] ?? 0) < r.maxLevel) pool.push(r);
  }
  const step = rare ? 2 : 1;
  const out: RewardChoice[] = [];
  while (out.length < count && pool.length > 0) {
    let total = 0;
    for (const r of pool) total += r.weight;
    let x = rng.next() * total;
    let idx = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      x -= pool[i]!.weight;
      if (x < 0) {
        idx = i;
        break;
      }
    }
    const r = pool.splice(idx, 1)[0]!;
    const cur = rp.rewards[r.id] ?? 0;
    out.push({ rewardId: r.id, level: Math.min(cur + step, r.maxLevel) });
  }
  while (out.length < count) out.push({ rewardId: MEND_ID, level: 1 });
  return out;
}

/**
 * Hồi máu cho người chơi còn sống, không vượt maxHp. Phát "heal" nếu lượng thực hồi > 0.
 * Vệt Huyết Ảnh bị kẹp lại để hp + rallyHp không vượt maxHp. Trả về lượng thực hồi.
 */
export function healPlayer(world: World, p: PlayerEntity, amount: number, source: HealSource): number {
  if (p.action === "dead" || !world.isLive(p)) return 0;
  const actual = Math.min(Math.max(0, amount), p.maxHp - p.hp);
  if (!(actual > 0)) return 0;
  p.hp += actual;
  if (p.hp + p.rallyHp > p.maxHp) p.rallyHp = p.maxHp - p.hp;
  world.emit({ type: "heal", tick: world.tick, id: p.id, amount: actual, source });
  return actual;
}

/**
 * Tính lại mods từ bảng cấp (gán object mới) và máu tối đa. Máu tối đa tăng thêm bao nhiêu thì máu hiện tại
 * cộng bấy nhiêu (người chơi đã chết thì không).
 */
export function refreshPlayerMods(p: PlayerEntity, rp: RunPlayerState): void {
  const mods = computeMods(rp.rewards, rp.bonus);
  p.mods = mods;
  const newMax = getHeroStats(p.heroId).maxHp + mods.maxHpAdd;
  const gain = newMax - p.maxHp;
  p.maxHp = newMax;
  if (gain > 0 && p.action !== "dead") p.hp += gain;
  if (p.hp > p.maxHp) p.hp = p.maxHp;
}

/**
 * Áp phần thưởng rewardId ở cấp level lên người chơi rồi phát "rewardPicked".
 * Phần thưởng instant ("mend") không ghi vào bảng cấp. Trả về false nếu không có phần thưởng này.
 */
export function applyReward(
  world: World,
  p: PlayerEntity,
  rp: RunPlayerState,
  rewardId: string,
  level: number,
): boolean {
  const def = getReward(rewardId);
  if (!def) return false;
  let lv = 1;
  if (def.instant) {
    if (def.id === MEND_ID) healPlayer(world, p, Math.round(MEND_HEAL_PCT * p.maxHp), "reward");
  } else {
    lv = Math.max(1, Math.min(Math.floor(level), def.maxLevel));
    rp.rewards[def.id] = lv;
    if (!rp.order.includes(def.id)) rp.order.push(def.id);
    refreshPlayerMods(p, rp);
  }
  world.emit({
    type: "rewardPicked",
    tick: world.tick,
    playerId: p.playerId,
    entityId: p.id,
    rewardId: def.id,
    level: lv,
  });
  return true;
}
