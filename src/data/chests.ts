/**
 * Rương trang bị: mở bằng Tinh thể kiếm trong game, không có tiền thật.
 * Session chính cân các số trong file này.
 */

export interface ChestDef {
  id: string;
  name: string;
  desc: string;
  /** Tinh thể cho một lần mở và cho mười lần mở. */
  cost: number;
  cost10: number;
  /** Trọng số độ hiếm: common, fine, rare, epic, legend. */
  weights: number[];
  /** Mở mười lần thì chắc chắn có ít nhất một món từ bậc độ hiếm này (0 đến 4) trở lên. */
  tenGuarantee: number;
  /** Sau chừng này rương liên tiếp không ra Sử thi trở lên thì rương kế chắc chắn ra Sử thi trở lên. */
  pityEpic: number;
}

export const CHEST_LIST: ChestDef[] = [
  {
    id: "moon",
    name: "Rương Nguyệt Ảnh",
    desc: "Rương của hội gửi xuống Vực. Mở mười rương một lượt chắc chắn có đồ Hiếm. Ba mươi rương liền không ra Sử thi thì rương kế chắc chắn ra.",
    cost: 30,
    cost10: 270,
    weights: [0, 50, 36, 12, 2],
    tenGuarantee: 2,
    pityEpic: 30,
  },
];

export const CHESTS: Record<string, ChestDef> = Object.fromEntries(CHEST_LIST.map((c) => [c.id, c]));
