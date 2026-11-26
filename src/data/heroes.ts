/** Chỉ số nhân vật chính. Toàn bộ là dữ liệu, sim đọc khi tạo thực thể và khi tính sát thương. */
export interface HeroStats {
  /** Bán kính thân trên XZ, đơn vị mét. */
  radius: number;
  /** Tốc độ chạy, mét mỗi giây. */
  moveSpeed: number;
  maxHp: number;
  /** Khối lượng tương đối khi đẩy nhau. */
  mass: number;
  /** Tỉ lệ chí mạng (0 đến 1) và hệ số sát thương khi chí mạng. Sim đọc mỗi đòn trúng. */
  critChance: number;
  critMultiplier: number;
}

// Không dùng "as const" để bảng chỉnh trực tiếp sửa được số.
export const HEROES = {
  daLiem: {
    radius: 0.45,
    moveSpeed: 6.5,
    maxHp: 160,
    mass: 1,
    critChance: 0.12,
    critMultiplier: 1.6,
  },
} satisfies Record<string, HeroStats>;

export type HeroId = keyof typeof HEROES;

export const DEFAULT_HERO: HeroId = "daLiem";

export function getHeroStats(id: string): HeroStats {
  const stats = (HEROES as Record<string, HeroStats>)[id];
  if (!stats) throw new Error(`Không có hero "${id}" trong src/data/heroes.ts`);
  return stats;
}
