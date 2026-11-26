/*
 * Ghi kết quả một lượt chơi vào file lưu: sao, số lần qua, vàng, mảnh ấn, tinh thể, rơi đồ, codex, mảnh ký ức.
 * Mọi lần rút ngẫu nhiên dùng Rng gieo từ data.lootSeed rồi ghi trạng thái lại, nên cùng file lưu
 * và cùng kết quả lượt chơi thì rơi y hệt.
 */
import { ECONOMY } from "../data/chapters";
import { DROP_TABLE } from "../data/equipment";
import type { ItemInstance, Rarity } from "../data/equipment";
import { STAGES } from "../data/stages";
import { Rng } from "../sim/core/rng";
import type { RunStats } from "../sim/run/runState";
import { rarityRank, rollItem, rollRarity, salvageGold } from "./items";
import { bagFull, elitesCleared, nextEliteMemory, bossMemoryOf } from "./progress";
import { noteItem } from "./save";
import type { RunLoot, SaveData, StageRecord } from "./types";

export function emptyLoot(): RunLoot {
  return { gold: 0, shard: 0, crystal: 0, items: [], salvaged: [], newStars: [], firstClear: false, memories: [] };
}

export function clampIndex(i: number, len: number): number {
  return Math.max(0, Math.min(len - 1, Math.floor(i)));
}

/** Hệ số thưởng theo bậc rơi của stage. */
export function tierMul(dropTier: number): number {
  return 1 + dropTier * ECONOMY.tierBonus;
}

/**
 * Thêm một món mới vào file lưu và ghi vào codex. Túi đầy và `autoSalvage` thì phân giải ngay thành vàng.
 * Trả về món và số vàng nếu đã phân giải.
 */
export function grantItem(
  d: SaveData,
  rng: Rng,
  rarity: Rarity,
  autoSalvage: boolean,
): { item: ItemInstance; salvagedGold: number | null } {
  const item = rollItem(rng, d.nextUid++, rarity);
  noteItem(d.codex, item);
  if (autoSalvage && bagFull(d)) {
    const g = salvageGold(item);
    d.gold += g;
    return { item, salvagedGold: g };
  }
  d.items.push(item);
  return { item, salvagedGold: null };
}

/** Rút một món theo bậc rơi (có độ hiếm tối thiểu nếu cho). Bậc vượt bảng thì kẹp về dòng cuối. */
function rollDropRarity(rng: Rng, dropTier: number, minRarity: Rarity | null): Rarity {
  const row = DROP_TABLE[clampIndex(dropTier, DROP_TABLE.length)] ?? [1];
  const r = rollRarity(rng, row);
  return minRarity !== null && rarityRank(r) < rarityRank(minRarity) ? minRarity : r;
}

/** Cộng số quái hạ theo loại vào codex. Thiếu killsBy (bản sim cũ) thì coi như rỗng. */
function addKills(d: SaveData, killsBy: Record<string, number> | undefined): void {
  if (!killsBy || typeof killsBy !== "object") return;
  for (const [k, v] of Object.entries(killsBy)) {
    if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) continue;
    d.codex.kills[k] = (d.codex.kills[k] ?? 0) + Math.floor(v);
  }
}

/**
 * Ghi kết quả lượt chơi (sửa `d` tại chỗ). `goldMul` là bonus().goldMul tính trước lượt ghi này.
 * Stage lạ thì chỉ tăng runs và trả loot rỗng.
 */
export function applyRun(
  d: SaveData,
  stageId: string,
  victory: boolean,
  stars: readonly boolean[],
  stats: RunStats,
  goldMul: number,
): RunLoot {
  const loot = emptyLoot();
  d.runs++;
  const stage = STAGES[stageId];
  if (!stage) return loot;

  const n = stage.stars.length;
  const prev = d.stages[stageId];
  const rec: StageRecord = prev
    ? { stars: [...prev.stars], clears: prev.clears, bestTicks: prev.bestTicks }
    : { stars: new Array<boolean>(n).fill(false), clears: 0, bestTicks: 0 };
  while (rec.stars.length < n) rec.stars.push(false);

  loot.firstClear = victory && rec.clears === 0;
  // Mọi điều kiện sao đều cần qua ải, nên thua thì bỏ qua mảng sao.
  if (victory) {
    for (let i = 0; i < n; i++) {
      if (stars[i] === true && !rec.stars[i]) {
        rec.stars[i] = true;
        loot.newStars.push(i);
      }
    }
    rec.clears++;
    const t = Math.max(0, Math.floor(stats.ticks));
    if (t > 0 && (rec.bestTicks === 0 || t < rec.bestTicks)) rec.bestTicks = t;
  }
  d.stages[stageId] = rec;

  addKills(d, stats.killsBy);

  const kills = Math.max(0, stats.kills);
  const rooms = Math.max(0, Math.min(stage.rooms.length, stats.roomsCleared));
  const elites = elitesCleared(stage, rooms);
  const tm = tierMul(stage.dropTier);
  const goldRaw = kills * ECONOMY.goldPerKill + rooms * ECONOMY.goldPerRoom + (victory ? ECONOMY.goldVictory : 0);
  loot.gold = Math.max(0, Math.round(goldRaw * tm * goldMul));
  const shardRaw = elites * ECONOMY.shardPerElite + (victory ? ECONOMY.shardVictory : 0);
  loot.shard = Math.round(shardRaw * tm) + loot.newStars.length * ECONOMY.shardPerNewStar;
  const crystalRaw = elites * ECONOMY.crystalPerElite + (victory ? ECONOMY.crystalVictory : 0);
  loot.crystal = Math.round(crystalRaw * tm) + loot.newStars.length * ECONOMY.crystalPerNewStar;
  d.gold += loot.gold;
  d.shard += loot.shard;
  d.crystal += loot.crystal;

  // Mảnh ký ức: phòng tinh anh đến trước phòng boss nên mảnh tinh anh xếp trước.
  for (let i = 0; i < elites; i++) {
    const m = nextEliteMemory(d, stage.chapter);
    if (!m) break;
    d.codex.memories[m.id] = true;
    loot.memories.push(m.id);
  }
  if (victory) {
    const m = bossMemoryOf(stageId);
    if (m && d.codex.memories[m.id] !== true) {
      d.codex.memories[m.id] = true;
      loot.memories.push(m.id);
    }
  }

  const count = victory ? ECONOMY.itemsOnVictory : rooms >= ECONOMY.itemRoomsOnDefeat ? 1 : 0;
  if (count > 0) {
    const rng = new Rng(d.lootSeed);
    const fr = ECONOMY.firstClearRarity;
    const minFirst = loot.firstClear ? (fr[clampIndex(stage.dropTier, fr.length)] ?? null) : null;
    for (let i = 0; i < count; i++) {
      const rarity = rollDropRarity(rng, stage.dropTier, i === 0 ? minFirst : null);
      const got = grantItem(d, rng, rarity, true);
      if (got.salvagedGold === null) loot.items.push(got.item);
      else loot.salvaged.push({ item: got.item, gold: got.salvagedGold });
    }
    d.lootSeed = rng.getState();
  }
  return loot;
}
