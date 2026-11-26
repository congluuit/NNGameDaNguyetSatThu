/** Cấu hình sân chơi và các đợt quái. */

/** Một nhóm quái trong đợt: sinh theo từng bầy packSize con quanh một điểm ở rìa sân. */
export interface WaveGroup {
  archetype: string;
  count: number;
  packSize: number;
}

export interface WaveConfig {
  groups: WaveGroup[];
}

export interface ArenaConfig {
  /** Nửa cạnh sân vuông, tâm ở gốc tọa độ. */
  halfSize: number;
  /** Cỡ ô của lưới không gian. Nên lớn hơn đường kính thực thể lớn nhất thường gặp. */
  gridCellSize: number;
  /** Danh sách đợt quái của sân thử (director chạy lần lượt). */
  waves: WaveConfig[];
  /** Quái sinh trong vành khăn này quanh người chơi (rồi kẹp vào trong sân). */
  spawnRingMin: number;
  spawnRingMax: number;
  /** Độ tỏa của một bầy quanh điểm sinh, mét. */
  packSpread: number;
  /** Chờ trước đợt đầu và nghỉ giữa hai đợt, giây. */
  firstWaveDelaySec: number;
  waveRestSec: number;

  // ---- Sân thử cũ của Phase 0 (setupSandbox), giữ cho test cũ ----
  /** Số quái rải ngẫu nhiên lúc vào sân. */
  enemyCount: number;
  enemyArchetype: string;
  /** Không rải quái trong bán kính này quanh điểm xuất phát. */
  spawnSafeRadius: number;
}

/** Sân thử chiến đấu Phase 1: năm đợt tăng dần, đợt cuối có tinh anh. */
export const TRIAL_ARENA: ArenaConfig = {
  halfSize: 18,
  gridCellSize: 2,
  waves: [
    { groups: [{ archetype: "swarm", count: 8, packSize: 4 }] },
    {
      groups: [
        { archetype: "swarm", count: 12, packSize: 6 },
        { archetype: "shooter", count: 3, packSize: 1 },
      ],
    },
    {
      groups: [
        { archetype: "swarm", count: 14, packSize: 7 },
        { archetype: "shooter", count: 4, packSize: 2 },
        { archetype: "charger", count: 2, packSize: 1 },
      ],
    },
    {
      groups: [
        { archetype: "swarm", count: 18, packSize: 6 },
        { archetype: "shooter", count: 5, packSize: 1 },
        { archetype: "charger", count: 3, packSize: 1 },
      ],
    },
    {
      groups: [
        { archetype: "elite", count: 1, packSize: 1 },
        { archetype: "swarm", count: 26, packSize: 6 },
        { archetype: "shooter", count: 6, packSize: 2 },
        { archetype: "charger", count: 4, packSize: 1 },
      ],
    },
  ],
  spawnRingMin: 9,
  spawnRingMax: 13,
  packSpread: 1.6,
  firstWaveDelaySec: 1,
  waveRestSec: 1.5,
  enemyCount: 6,
  enemyArchetype: "dummy",
  spawnSafeRadius: 4,
};

/** Tên cũ, game.ts đang dùng làm sân mặc định. */
export const SANDBOX_ARENA: ArenaConfig = TRIAL_ARENA;
