import { freshSeed, newSave, parseSave } from "./save";
import { MetaStore } from "./store";
import type { MetaOptions } from "./store";
import type { MetaApi, SaveStorage } from "./types";

export type * from "./types";
export type { MetaOptions } from "./store";
export { browserStorage } from "./storage";
export { defaultSettings } from "./save";
export {
  compareItems,
  diffSheets,
  formatStat,
  goldSpentOn,
  goldToMax,
  itemPower,
  rarityRank,
  sortItems,
  upgradeCostAt,
  upgradeGoldBetween,
} from "./items";
export type { ItemCompare } from "./items";
export {
  bagCount,
  bagFull,
  bagItems,
  bossMemoryOf,
  chapterMaxStars,
  enemyProgress,
  equippedItem,
  gearSheet,
  itemProgress,
  lastGrantedItem,
  latestUnlockedStage,
  memoriesOfChapter,
  memoryProgress,
  sigilSheet,
  sigilShardToMax,
  unlockedMemories,
} from "./progress";
export { CHEST_COUNTS, chestCost, chestPityLeft, chestRates } from "./chest";

/**
 * Nạp file lưu từ kho (không có hoặc hỏng thì tạo mới) và trả về MetaApi.
 * File lạ được sửa lành (bỏ món hỏng, ô mặc trỏ sai, trường sai kiểu). Không bao giờ ném lỗi vì file lưu.
 * `opts` chỉ dành cho test (seed cố định, nhịp ghi).
 */
export async function createMeta(storage: SaveStorage, opts: MetaOptions = {}): Promise<MetaApi> {
  let text: string | null = null;
  try {
    text = await storage.load();
  } catch (e) {
    try {
      console.warn("[meta] đọc file lưu lỗi, tạo file mới", e);
    } catch {
      // bỏ qua
    }
  }
  const data = parseSave(text) ?? newSave(opts.seed ?? freshSeed());
  return new MetaStore(data, storage, opts);
}

/** Kho lưu trong bộ nhớ, cho test và trang thử. */
export function memoryStorage(initial: string | null = null): SaveStorage {
  let text = initial;
  return {
    load: async () => text,
    save: async (t) => {
      text = t;
    },
    clear: async () => {
      text = null;
    },
  };
}
