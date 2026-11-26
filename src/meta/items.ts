/*
 * Phép tính thuần trên món đồ: chỉ số theo cấp, giá nâng cấp, giá phân giải, rút món mới, so sánh và sắp xếp.
 * Không chạm file lưu, chỉ nhận dữ liệu và trả kết quả, nên ui gọi thẳng được để xem trước.
 */
import { EQUIPS, EQUIP_LIST, EQUIP_SLOTS, EQUIP_TUNING, RARITIES, RARITY, SUB_STATS } from "../data/equipment";
import type { EquipDef, EquipSlot, ItemInstance, Rarity } from "../data/equipment";
import { STAT_INFO, addSheet, sheetPower } from "../data/metaStats";
import type { StatKey, StatSheet } from "../data/metaStats";
import type { Rng } from "../sim/core/rng";

/** Làm tròn 2 chữ số thập phân (chỉ số phụ lưu theo cách này). */
export function round2(x: number): number {
  return Math.round(x * 100) / 100;
}

export function itemDef(item: ItemInstance): EquipDef | undefined {
  return EQUIPS[item.defId];
}

export function itemSlot(item: ItemInstance): EquipSlot | undefined {
  return EQUIPS[item.defId]?.slot;
}

export function maxLevelOf(rarity: Rarity): number {
  return RARITY[rarity].maxLevel;
}

/** Bậc của độ hiếm: common 0, legend 4. */
export function rarityRank(rarity: Rarity): number {
  return RARITIES.indexOf(rarity);
}

/** Bảng chỉ số của một món ở cấp cho trước (mặc định cấp hiện tại). Cấp được kẹp trong [1, maxLevel]. */
export function itemSheet(item: ItemInstance, level: number = item.level): StatSheet {
  const sheet: StatSheet = {};
  const def = EQUIPS[item.defId];
  const r = RARITY[item.rarity];
  if (!def || !r) return sheet;
  const lv = Math.max(1, Math.min(r.maxLevel, Math.floor(level)));
  const main = def.main;
  sheet[main.stat] = (sheet[main.stat] ?? 0) + (main.base + main.perLevel * (lv - 1)) * r.statMul;
  if (def.second) {
    const s = def.second;
    sheet[s.stat] = (sheet[s.stat] ?? 0) + (s.base + s.perLevel * (lv - 1)) * r.statMul;
  }
  for (const sub of item.subs) sheet[sub.stat] = (sheet[sub.stat] ?? 0) + sub.value;
  return sheet;
}

/** Lực chiến của riêng một món. */
export function itemPower(item: ItemInstance, level: number = item.level): number {
  return sheetPower(itemSheet(item, level));
}

/** Vàng để lên từ cấp `level` sang `level + 1`. 0 nếu `level` đã tối đa. */
export function upgradeCostAt(rarity: Rarity, level: number): number {
  const r = RARITY[rarity];
  if (level >= r.maxLevel) return 0;
  const raw = EQUIP_TUNING.upgradeBase * Math.pow(level, EQUIP_TUNING.upgradeExp) * r.costMul;
  return Math.max(5, Math.round(raw / 5) * 5);
}

/** Tổng vàng để đưa món từ cấp `from` lên cấp `to` (mặc định lên tối đa). */
export function upgradeGoldBetween(rarity: Rarity, from: number, to: number = RARITY[rarity].maxLevel): number {
  let sum = 0;
  for (let l = Math.max(1, from); l < Math.min(to, RARITY[rarity].maxLevel); l++) sum += upgradeCostAt(rarity, l);
  return sum;
}

/** Tổng vàng đã bỏ ra nâng món này (tính lại từ cấp, không lưu riêng). */
export function goldSpentOn(item: ItemInstance): number {
  return upgradeGoldBetween(item.rarity, 1, item.level);
}

/** Vàng còn thiếu để nâng món này lên cấp tối đa. */
export function goldToMax(item: ItemInstance): number {
  return upgradeGoldBetween(item.rarity, item.level);
}

/** Vàng nhận lại khi phân giải. */
export function salvageGold(item: ItemInstance): number {
  const r = RARITY[item.rarity];
  return Math.round(EQUIP_TUNING.salvageBase * r.costMul + EQUIP_TUNING.salvageRefund * goldSpentOn(item));
}

/** Chọn chỉ số theo trọng số. Trả về chỉ số trong mảng. */
function weightedIndex(rng: Rng, weights: readonly number[]): number {
  let total = 0;
  for (const w of weights) total += Math.max(0, w);
  if (total <= 0) return 0;
  let x = rng.next() * total;
  for (let i = 0; i < weights.length; i++) {
    x -= Math.max(0, weights[i] ?? 0);
    if (x < 0) return i;
  }
  return weights.length - 1;
}

/** Rút độ hiếm theo một dòng của DROP_TABLE. */
export function rollRarity(rng: Rng, row: readonly number[]): Rarity {
  return RARITIES[weightedIndex(rng, row)] ?? "common";
}

/**
 * Rút chỉ số phụ: subCount loại khác nhau theo weight trong SUB_STATS, không trùng chỉ số chính (và chính thứ hai).
 * Giá trị = value * statMul * hệ số đều trong subRoll, làm tròn 2 chữ số.
 */
export function rollSubs(rng: Rng, def: EquipDef, rarity: Rarity): { stat: StatKey; value: number }[] {
  const r = RARITY[rarity];
  const banned = new Set<StatKey>([def.main.stat]);
  if (def.second) banned.add(def.second.stat);
  const pool = SUB_STATS.filter((s) => !banned.has(s.stat));
  const out: { stat: StatKey; value: number }[] = [];
  const [lo, hi] = EQUIP_TUNING.subRoll;
  while (out.length < r.subCount && pool.length > 0) {
    const i = weightedIndex(
      rng,
      pool.map((s) => s.weight),
    );
    const s = pool.splice(i, 1)[0];
    if (!s) break;
    out.push({ stat: s.stat, value: round2(s.value * r.statMul * rng.range(lo, hi)) });
  }
  return out;
}

/** Tạo một món mới cấp 1. defId không cho thì rút đều trong EQUIP_LIST. */
export function rollItem(rng: Rng, uid: number, rarity: Rarity, defId?: string): ItemInstance {
  const def = (defId !== undefined ? EQUIPS[defId] : undefined) ?? rng.pick(EQUIP_LIST);
  return { uid, defId: def.id, rarity, level: 1, subs: rollSubs(rng, def, rarity) };
}

/** Chênh lệch chỉ số giữa hai bảng (b trừ a), chỉ giữ khóa khác 0. */
export function diffSheets(a: StatSheet, b: StatSheet): StatSheet {
  const out: StatSheet = {};
  addSheet(out, b);
  addSheet(out, a, -1);
  for (const k of Object.keys(out) as StatKey[]) {
    if (Math.abs(out[k] ?? 0) < 1e-9) delete out[k];
  }
  return out;
}

export interface ItemCompare {
  /** Chỉ số của món mới trừ món cũ. */
  diff: StatSheet;
  /** Lực chiến món mới trừ món cũ. */
  powerDiff: number;
}

/** So sánh món `next` với món `current` (thường là món đang mặc cùng ô). current null là ô trống. */
export function compareItems(current: ItemInstance | null | undefined, next: ItemInstance): ItemCompare {
  const a = current ? itemSheet(current) : {};
  const b = itemSheet(next);
  return { diff: diffSheets(a, b), powerDiff: sheetPower(b) - sheetPower(a) };
}

/** Sắp xếp đồ: theo ô (thứ tự EQUIP_SLOTS), độ hiếm giảm dần, cấp giảm dần, uid tăng dần. */
export function sortItems(items: readonly ItemInstance[]): ItemInstance[] {
  const slotRank = (it: ItemInstance): number => {
    const s = itemSlot(it);
    return s ? EQUIP_SLOTS.indexOf(s) : 99;
  };
  return [...items].sort(
    (a, b) =>
      slotRank(a) - slotRank(b) ||
      rarityRank(b.rarity) - rarityRank(a.rarity) ||
      b.level - a.level ||
      a.uid - b.uid,
  );
}

/** Ghi một giá trị chỉ số cho người đọc: phần trăm thêm dấu %, số nhỏ giữ 1 hoặc 2 chữ số lẻ. */
export function formatStat(key: StatKey, value: number): string {
  const info = STAT_INFO[key];
  const abs = Math.abs(value);
  const digits = abs >= 100 ? 0 : abs >= 1 || abs === 0 ? 1 : 2;
  let s = value.toFixed(digits);
  if (s.includes(".")) s = s.replace(/0+$/, "").replace(/\.$/, "");
  return info.unit === "%" ? `${s}%` : s;
}
