/**
 * Cây Nguyệt Ấn: mạng nút nâng cấp vĩnh viễn, mua bằng Mảnh ấn. Năm nhánh tỏa từ nút gốc ở giữa.
 * Tọa độ (x, y) là vị trí trên bảng vẽ 0 đến 100 của ui (x sang phải, y xuống dưới).
 * Session chính cân các số trong file này.
 */
import type { StatKey } from "./metaStats";

export type SigilBranch = "core" | "attack" | "defense" | "vitality" | "recovery" | "special";

export const BRANCH_INFO: Record<SigilBranch, { name: string; color: string }> = {
  core: { name: "Ấn Gốc", color: "#e0384a" },
  attack: { name: "Công", color: "#e08a3a" },
  defense: { name: "Thủ", color: "#52a6ea" },
  vitality: { name: "Máu", color: "#6dbb73" },
  recovery: { name: "Hồi phục", color: "#5fd1c0" },
  special: { name: "Đặc biệt", color: "#b77be6" },
};

export interface SigilNode {
  id: string;
  branch: SigilBranch;
  name: string;
  x: number;
  y: number;
  maxLevel: number;
  /** Chỉ số cộng mỗi cấp. */
  stat: StatKey;
  perLevel: number;
  /** Mảnh ấn cho cấp đầu và phần tăng mỗi cấp sau: giá cấp L (1 trở đi) = costBase + (L - 1) * costStep. */
  costBase: number;
  costStep: number;
  /** Các nút phải có ít nhất 1 cấp thì nút này mới mở. Rỗng là mở sẵn. */
  requires: string[];
}

function node(
  id: string,
  branch: SigilBranch,
  name: string,
  x: number,
  y: number,
  stat: StatKey,
  perLevel: number,
  maxLevel: number,
  costBase: number,
  costStep: number,
  requires: string[],
): SigilNode {
  return { id, branch, name, x, y, maxLevel, stat, perLevel, costBase, costStep, requires };
}

export const SIGIL_NODES: SigilNode[] = [
  node("core", "core", "Huyết Nguyệt Ấn", 50, 50, "dmgPct", 1, 5, 3, 2, []),

  // Công: lên trên.
  node("atk1", "attack", "Liềm Bén", 50, 32, "dmgPct", 1.5, 8, 4, 2, ["core"]),
  node("atk2", "attack", "Nhãn Sát", 38, 17, "critPct", 1, 8, 6, 3, ["atk1"]),
  node("atk3", "attack", "Đoạn Hồn", 62, 17, "critDmgPct", 4, 8, 6, 3, ["atk1"]),
  node("atk4", "attack", "Trăng Khát", 50, 5, "dmgPct", 2.5, 6, 12, 5, ["atk2", "atk3"]),

  // Thủ: sang phải trên.
  node("def1", "defense", "Da Sắt", 67, 42, "drPct", 1, 8, 4, 2, ["core"]),
  node("def2", "defense", "Bóng Lẩn", 82, 33, "movePct", 0.8, 6, 6, 3, ["def1"]),
  node("def3", "defense", "Tường Rễ", 93, 46, "drPct", 1.5, 6, 12, 5, ["def2"]),

  // Máu: sang phải dưới.
  node("vit1", "vitality", "Huyết Mạch", 62, 66, "hp", 5, 8, 4, 2, ["core"]),
  node("vit2", "vitality", "Tim Sói", 76, 78, "hp", 8, 8, 6, 3, ["vit1"]),
  node("vit3", "vitality", "Thân Bất Hoại", 90, 88, "hp", 12, 6, 12, 5, ["vit2"]),

  // Hồi phục: sang trái dưới.
  node("rec1", "recovery", "Hơi Thở Đêm", 38, 66, "roomHealPct", 0.6, 8, 4, 2, ["core"]),
  node("rec2", "recovery", "Uống Máu", 24, 78, "killHeal", 0.15, 8, 6, 3, ["rec1"]),
  node("rec3", "recovery", "Trăng Lành", 10, 88, "roomHealPct", 1, 6, 12, 5, ["rec2"]),

  // Đặc biệt: sang trái trên.
  node("spc1", "special", "Ấn Thức Tỉnh", 33, 42, "gaugePct", 3, 8, 4, 2, ["core"]),
  node("spc2", "special", "Mắt Con Buôn", 18, 33, "goldPct", 4, 8, 6, 3, ["spc1"]),
  node("spc3", "special", "Nguyệt Thực Sâu", 7, 46, "gaugePct", 5, 6, 12, 5, ["spc2"]),
];

export const SIGILS: Record<string, SigilNode> = Object.fromEntries(SIGIL_NODES.map((n) => [n.id, n]));

/** Mảnh ấn để lên cấp `level` (1 trở đi) của một nút. */
export function sigilLevelCost(n: SigilNode, level: number): number {
  return n.costBase + (level - 1) * n.costStep;
}
