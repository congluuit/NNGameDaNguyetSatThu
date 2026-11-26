/**
 * Chapter, quà mốc sao và kinh tế ngoài trận (vàng, tinh thể, mảnh ấn).
 * Session chính cân các số trong file này.
 */
import type { Rarity } from "./equipment";

export interface StarMilestone {
  /** Tổng số sao của chapter cần đạt. */
  stars: number;
  gold: number;
  crystal: number;
  shard: number;
  /** Tặng kèm một món trang bị độ hiếm này (rút ngẫu nhiên loại đồ). */
  item?: Rarity;
}

export type ChapterTheme = "forest" | "crystal" | "sunken";

export interface ChapterDef {
  id: number;
  name: string;
  /** Một câu dẫn truyện ngắn hiện ở màn chọn ải. */
  blurb: string;
  /** Các stage theo thứ tự. Stage sau mở khi đã qua stage trước. Chapter sau mở khi đã qua stage cuối của chapter trước. */
  stages: string[];
  /** Bộ hình ảnh môi trường của chapter (render chọn sàn, tường, đạo cụ, ánh sáng theo khóa này). */
  theme: ChapterTheme;
  milestones: StarMilestone[];
}

export const CHAPTERS: ChapterDef[] = [
  {
    id: 1,
    name: "Rừng Rễ Đen",
    blurb: "Tầng một của Vực. Rễ cây ăn xuyên đá, nấm sáng soi lối cho kẻ đi săn lẫn con mồi.",
    stages: ["1-1", "1-2", "1-3"],
    theme: "forest",
    milestones: [
      { stars: 3, gold: 300, crystal: 20, shard: 10, item: "fine" },
      { stars: 6, gold: 600, crystal: 40, shard: 20, item: "rare" },
      { stars: 9, gold: 1200, crystal: 80, shard: 40, item: "epic" },
    ],
  },
  {
    id: 2,
    name: "Hang Tinh Thể",
    blurb: "Tầng hai của Vực. Đá xanh ngọc mọc thành rừng, mỗi mặt tinh thể soi lại một gương mặt đã quên.",
    stages: ["2-1", "2-2", "2-3"],
    theme: "crystal",
    milestones: [
      { stars: 3, gold: 700, crystal: 30, shard: 20, item: "rare" },
      { stars: 6, gold: 1400, crystal: 60, shard: 35, item: "epic" },
      { stars: 9, gold: 2600, crystal: 120, shard: 60, item: "epic" },
    ],
  },
  {
    id: 3,
    name: "Thành Chìm",
    blurb: "Tầng ba của Vực. Một tòa thành ngập nước đen, chuông vẫn điểm canh dù không còn ai gác.",
    stages: ["3-1", "3-2", "3-3"],
    theme: "sunken",
    milestones: [
      { stars: 3, gold: 1500, crystal: 40, shard: 30, item: "epic" },
      { stars: 6, gold: 3000, crystal: 80, shard: 50, item: "epic" },
      { stars: 9, gold: 5500, crystal: 160, shard: 90, item: "legend" },
    ],
  },
];

/** Chapter chứa stage này, undefined nếu không có. */
export function chapterOfStage(stageId: string): ChapterDef | undefined {
  return CHAPTERS.find((c) => c.stages.includes(stageId));
}

export function getChapter(id: number): ChapterDef | undefined {
  return CHAPTERS.find((c) => c.id === id);
}

/** Thưởng sau mỗi lượt chơi. */
export const ECONOMY = {
  /** Vàng: mỗi quái hạ, mỗi phòng dọn xong, thưởng khi thắng. Nhân goldMul của người chơi và hệ số bậc rơi. */
  goldPerKill: 1,
  goldPerRoom: 25,
  goldVictory: 300,
  /** Mỗi bậc rơi (dropTier) của stage thêm chừng này vàng và mảnh ấn. */
  tierBonus: 0.35,
  /** Mảnh ấn: mỗi phòng tinh anh đã qua, khi hạ boss, và mỗi sao đạt LẦN ĐẦU. */
  shardPerElite: 4,
  shardVictory: 10,
  shardPerNewStar: 6,
  /** Tinh thể: mỗi sao đạt lần đầu (rương trang bị ở Phase 4 mới tiêu). */
  crystalPerNewStar: 10,
  /** Tinh thể mỗi lượt: khi thắng và mỗi phòng tinh anh đã dọn (nhân hệ số bậc rơi như vàng). */
  crystalVictory: 6,
  crystalPerElite: 1,
  /** Trang bị rơi: thắng thì chừng này món, thua nhưng đã qua ít nhất itemRoomsOnDefeat phòng thì 1 món. */
  itemsOnVictory: 2,
  itemRoomsOnDefeat: 5,
  /** Lần đầu qua một stage chắc chắn rơi một món từ độ hiếm này trở lên (theo bậc rơi 0, 1, 2...). */
  firstClearRarity: ["fine", "rare", "rare", "rare", "epic", "epic", "epic", "epic", "legend"] as Rarity[],
  /** Tài nguyên lúc tạo file lưu mới. */
  startGold: 200,
  startShard: 6,
};
