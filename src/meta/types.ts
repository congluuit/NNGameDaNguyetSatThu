/*
 * Hợp đồng của tầng ngoài trận (meta): file lưu và các thao tác lên nó. Tầng này thuần TypeScript,
 * không import Babylon hay ui. Chỗ duy nhất chạm trình duyệt là kho lưu (SaveStorage).
 * Ui và game chỉ dùng MetaApi, không sửa SaveData trực tiếp.
 */
import type { EquipSlot, ItemInstance } from "../data/equipment";
import type { MetaBonus, StatSheet } from "../data/metaStats";
import type { RunStats } from "../sim/run/runState";

export const SAVE_VERSION = 2;

export type Quality = "low" | "mid" | "high";
export type Lang = "vi" | "en";

export interface Settings {
  /** Âm lượng hiệu ứng, 0 đến 1. */
  sfxVolume: number;
  /** Âm lượng nhạc, 0 đến 1 (nhạc có từ Phase 4, thanh trượt vẫn lưu sẵn). */
  musicVolume: number;
  quality: Quality;
  lang: Lang;
  /** Rung máy khi trúng đòn nặng (điện thoại). */
  vibration: boolean;
  /** Hiện dòng FPS và độ trễ mạng (co-op) ở mép trên màn hình. */
  showStats: boolean;
  /** Giới hạn khung hình mỗi giây. 0 là theo màn hình (60, 90, 120 Hz...), 30 để đỡ nóng máy và tốn pin. */
  fpsCap: FpsCap;
}

export type FpsCap = 0 | 30 | 60;

export interface StageRecord {
  /** Từng sao đã từng đạt (cùng thứ tự StageConfig.stars). */
  stars: boolean[];
  clears: number;
  /** Lần qua ải nhanh nhất, tick. 0 là chưa qua. */
  bestTicks: number;
}

/** Toàn bộ file lưu. Object thuần, JSON được. */
export interface SaveData {
  version: number;
  gold: number;
  crystal: number;
  shard: number;
  /** Mọi món đồ đang giữ, kể cả đồ đang mặc. */
  items: ItemInstance[];
  /** uid món đang mặc ở từng ô, null là trống. */
  equipped: Record<EquipSlot, number | null>;
  /** Cấp từng nút của cây Nguyệt Ấn (khóa là SigilNode.id). */
  sigils: Record<string, number>;
  /** Tiến trình từng stage (khóa là StageConfig.id). */
  stages: Record<string, StageRecord>;
  /** Mốc sao đã nhận quà: khóa "<chapter>:<stars>". */
  milestones: Record<string, boolean>;
  settings: Settings;
  /** uid kế tiếp cho món đồ mới. */
  nextUid: number;
  /** Trạng thái RNG của việc rơi đồ (để file lưu quyết định kết quả, không phải lúc bấm). */
  lootSeed: number;
  /** Số lượt đã chơi. */
  runs: number;

  // ---- Phase 4 (file lưu bản 1 nâng lên thì các trường này nhận giá trị rỗng) ----
  codex: CodexData;
  chest: ChestData;
  /** Những thứ đã xem một lần: tranh truyện (khóa StoryPanel.id), thoại (khóa "talk:<DialogueDef.id>"). */
  seen: Record<string, boolean>;
}

export interface CodexData {
  /** Số quái đã hạ theo loại (khóa là archetype). Có khóa là đã gặp. */
  kills: Record<string, number>;
  /** Loại trang bị đã từng cầm (khóa là EquipDef.id), giá trị là bậc độ hiếm cao nhất từng có (0 đến 4). */
  items: Record<string, number>;
  /** Mảnh ký ức đã mở (khóa là MemoryDef.id). */
  memories: Record<string, boolean>;
}

export interface ChestData {
  /** Tổng số rương đã mở. */
  opened: number;
  /** Số rương đã mở kể từ lần gần nhất ra đồ Sử thi trở lên (để tính bảo hiểm). */
  sinceEpic: number;
}

/** Thứ nhận được sau một lượt chơi. */
export interface RunLoot {
  gold: number;
  shard: number;
  crystal: number;
  /** Món đồ rơi ra (đã nằm trong túi). */
  items: ItemInstance[];
  /** Món đồ rơi ra nhưng túi đầy nên đã tự phân giải, kèm số vàng nhận lại. */
  salvaged: { item: ItemInstance; gold: number }[];
  /** Chỉ số các sao đạt lần đầu trong lượt này. */
  newStars: number[];
  /** true nếu đây là lần đầu qua stage này. */
  firstClear: boolean;
  /** Mảnh ký ức vừa mở trong lượt này (khóa MemoryDef.id). */
  memories: string[];
}

/** Kết quả mở rương. */
export type ChestResult =
  | { ok: true; items: ItemInstance[]; salvaged: { item: ItemInstance; gold: number }[] }
  | { ok: false; reason: MetaFail };

export type MetaResult = { ok: true } | { ok: false; reason: MetaFail };

export type MetaFail =
  | "notFound"
  | "notEnoughGold"
  | "notEnoughShard"
  | "notEnoughCrystal"
  | "maxLevel"
  | "locked"
  | "equipped"
  | "alreadyClaimed"
  | "notReached"
  | "badData";

/** Nơi cất file lưu. Bản thật dùng IndexedDB (dự phòng localStorage), test dùng bộ nhớ. */
export interface SaveStorage {
  load(): Promise<string | null>;
  save(text: string): Promise<void>;
  clear(): Promise<void>;
}

export interface MetaApi {
  /** File lưu hiện tại. Chỉ đọc: muốn đổi thì gọi các hàm bên dưới. */
  readonly data: Readonly<SaveData>;
  /** Gọi fn sau mỗi thay đổi. Trả về hàm hủy đăng ký. */
  onChange(fn: () => void): () => void;

  // ---- chỉ số ----
  /** Bảng chỉ số cộng dồn từ đồ đang mặc và cây Nguyệt Ấn. */
  sheet(): StatSheet;
  /** Thưởng mang vào lượt chơi. */
  bonus(): MetaBonus;
  /** Lực chiến để hiển thị. */
  power(): number;
  /** Bảng chỉ số của riêng một món đồ ở cấp cho trước (mặc định cấp hiện tại). */
  itemSheet(item: ItemInstance, level?: number): StatSheet;

  // ---- trang bị ----
  getItem(uid: number): ItemInstance | undefined;
  isEquipped(uid: number): boolean;
  /** Mặc món đồ vào ô của nó (món đang mặc ở ô đó trở về túi). */
  equip(uid: number): MetaResult;
  unequip(slot: EquipSlot): MetaResult;
  /** Vàng để nâng món này lên cấp kế, 0 nếu đã tối đa. */
  upgradeCost(uid: number): number;
  upgradeItem(uid: number): MetaResult;
  /** Vàng nhận khi phân giải món này. */
  salvageValue(uid: number): number;
  /** Phân giải (đồ đang mặc thì không được). */
  salvageItem(uid: number): MetaResult;

  // ---- cây Nguyệt Ấn ----
  sigilLevel(id: string): number;
  /** Nút đã mở (các nút yêu cầu đã có ít nhất 1 cấp). */
  sigilUnlocked(id: string): boolean;
  /** Mảnh ấn để lên cấp kế của nút, 0 nếu đã tối đa. */
  sigilCost(id: string): number;
  upgradeSigil(id: string): MetaResult;

  // ---- chapter ----
  stageUnlocked(stageId: string): boolean;
  stageRecord(stageId: string): StageRecord | undefined;
  /** Tổng sao đã đạt của một chapter. */
  chapterStars(chapterId: number): number;
  milestoneClaimed(chapterId: number, stars: number): boolean;
  claimMilestone(chapterId: number, stars: number): MetaResult;
  /**
   * Ghi kết quả một lượt chơi: cập nhật sao, số lần qua, cộng vàng, mảnh ấn, tinh thể, rơi đồ.
   * Trả về những gì vừa nhận để màn kết quả hiển thị.
   */
  applyRunResult(stageId: string, victory: boolean, stars: readonly boolean[], stats: RunStats): RunLoot;

  // ---- rương trang bị (src/data/chests.ts) ----
  /** Tinh thể để mở `count` rương (1 hoặc 10). */
  chestCost(chestId: string, count: number): number;
  /** Mở rương: trừ tinh thể, rút đồ bằng lootSeed, áp bảo hiểm. Túi đầy thì món mới tự phân giải. */
  openChest(chestId: string, count: number): ChestResult;

  // ---- codex và truyện ----
  /** Số quái loại này đã hạ, 0 là chưa gặp. */
  enemyKills(archetype: string): number;
  /** Bậc độ hiếm cao nhất từng cầm của loại trang bị này, -1 là chưa từng có. */
  itemSeen(defId: string): number;
  memoryUnlocked(id: string): boolean;
  seen(id: string): boolean;
  markSeen(id: string): void;

  // ---- cài đặt, file lưu ----
  setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void;
  /** Chuỗi để người chơi chép sang máy khác. */
  exportString(): string;
  /** Nạp file lưu từ chuỗi đã xuất. Sai định dạng thì không đổi gì. */
  importString(text: string): MetaResult;
  /** Xóa sạch, tạo file lưu mới. */
  resetAll(): void;
  /** Ghi ngay xuống kho lưu (bình thường tự ghi sau mỗi thay đổi, có gom nhịp). */
  flush(): Promise<void>;
}
