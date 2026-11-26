/*
 * Rương trang bị (src/data/chests.ts): giá, tỉ lệ hiển thị và mở rương.
 * Rút bằng Rng gieo từ data.lootSeed rồi ghi trạng thái lại, nên cùng file lưu và cùng thao tác thì ra y hệt.
 */
import { CHESTS } from "../data/chests";
import type { ChestDef } from "../data/chests";
import { RARITIES } from "../data/equipment";
import type { Rarity } from "../data/equipment";
import { Rng } from "../sim/core/rng";
import { rarityRank, rollRarity } from "./items";
import { grantItem } from "./loot";
import type { ChestResult, SaveData } from "./types";

/** Bậc độ hiếm tính là "Sử thi trở lên" cho bảo hiểm. */
export const EPIC_RANK = RARITIES.indexOf("epic");

/** Số rương mỗi lần mở được phép. */
export const CHEST_COUNTS: readonly number[] = [1, 10];

/** Tinh thể để mở `count` rương: 1 dùng cost, 10 dùng cost10, số khác trả 0 (không mở được). */
export function chestCost(chestId: string, count: number): number {
  const c = CHESTS[chestId];
  if (!c) return 0;
  if (count === 1) return c.cost;
  if (count === 10) return c.cost10;
  return 0;
}

/**
 * Tỉ lệ độ hiếm hiển thị của rương (chưa tính bảo hiểm), cùng thứ tự RARITIES, tổng bằng 1.
 * Trọng số đều 0 thì trả toàn 0.
 */
export function chestRates(chestId: string): { rarity: Rarity; rate: number }[] {
  const w = CHESTS[chestId]?.weights ?? [];
  let total = 0;
  for (let i = 0; i < RARITIES.length; i++) total += Math.max(0, w[i] ?? 0);
  return RARITIES.map((rarity, i) => ({ rarity, rate: total > 0 ? Math.max(0, w[i] ?? 0) / total : 0 }));
}

/** Còn bao nhiêu rương nữa thì bảo hiểm Sử thi kích hoạt (0 là rương kế chắc chắn Sử thi trở lên). */
export function chestPityLeft(d: Readonly<SaveData>, chestId: string): number {
  const c = CHESTS[chestId];
  if (!c) return 0;
  return Math.max(0, c.pityEpic - d.chest.sinceEpic);
}

/** Rút độ hiếm bảo hiểm: chỉ trong các bậc từ Sử thi trở lên theo trọng số gốc, đều 0 thì Sử thi. */
function rollPity(rng: Rng, c: ChestDef): Rarity {
  const w = RARITIES.map((_, i) => (i >= EPIC_RANK ? Math.max(0, c.weights[i] ?? 0) : 0));
  if (w.every((x) => x <= 0)) return "epic";
  return rollRarity(rng, w);
}

/**
 * Mở rương (sửa `d` tại chỗ). Kiểm tinh thể, rút từng món, áp bảo hiểm Sử thi và bảo đảm của lần mở mười.
 * Túi đầy thì món mới tự phân giải như đồ rơi.
 */
export function openChest(d: SaveData, chestId: string, count: number): ChestResult {
  const c = CHESTS[chestId];
  if (!c) return { ok: false, reason: "notFound" };
  const cost = chestCost(chestId, count);
  if (cost <= 0) return { ok: false, reason: "badData" };
  if (d.crystal < cost) return { ok: false, reason: "notEnoughCrystal" };
  d.crystal -= cost;

  const rng = new Rng(d.lootSeed);
  const res: ChestResult & { ok: true } = { ok: true, items: [], salvaged: [] };
  let bestRank = -1;
  const guarantee = Math.max(0, Math.min(RARITIES.length - 1, Math.floor(c.tenGuarantee)));
  for (let i = 0; i < count; i++) {
    let rarity = d.chest.sinceEpic >= c.pityEpic ? rollPity(rng, c) : rollRarity(rng, c.weights);
    // Mở mười: món cuối nâng lên đúng bậc bảo đảm nếu chưa món nào đạt.
    if (count === 10 && i === count - 1 && bestRank < guarantee && rarityRank(rarity) < guarantee) {
      rarity = RARITIES[guarantee] ?? rarity;
    }
    const rank = rarityRank(rarity);
    bestRank = Math.max(bestRank, rank);
    d.chest.opened++;
    d.chest.sinceEpic = rank >= EPIC_RANK ? 0 : d.chest.sinceEpic + 1;
    const got = grantItem(d, rng, rarity, true);
    if (got.salvagedGold === null) res.items.push(got.item);
    else res.salvaged.push({ item: got.item, gold: got.salvagedGold });
  }
  d.lootSeed = rng.getState();
  return res;
}
