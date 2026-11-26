/**
 * Chỉ số co-op LAN (Phase 5). Sim đọc mỗi bước, sửa trực tiếp được để cân bằng.
 * Chỉ có hiệu lực khi lượt chơi có từ hai người chơi trở lên.
 */
export interface CoopTuning {
  /** Đứng trong bán kính này (mét, tính từ tâm) quanh đồng đội đã gục thì nạp tiến độ hồi sinh. */
  reviveRadius: number;
  /** Số giây đứng cạnh để hồi sinh xong (một người). Hai người cùng đứng thì nhanh gấp đôi. */
  reviveSec: number;
  /** Không ai đứng cạnh thì tiến độ tụt theo tỉ lệ này so với tốc độ nạp. */
  reviveDecayRate: number;
  /** Máu khi được đồng đội hồi sinh, tỉ lệ máu tối đa. */
  reviveHpPct: number;
  /** Bất tử sau khi hồi sinh, giây. */
  reviveInvulnSec: number;
  /** Dọn xong phòng thì người gục tự đứng dậy với chừng này máu (tỉ lệ máu tối đa). 0 là tắt. */
  roomClearReviveHpPct: number;
  /** Máu quái nhân thêm cho mỗi người chơi ngoài người đầu tiên. */
  enemyHpPerExtraPlayer: number;
  /** Sát thương quái nhân thêm cho mỗi người chơi ngoài người đầu tiên. */
  enemyDamagePerExtraPlayer: number;
}

export const COOP: CoopTuning = {
  reviveRadius: 1.8,
  reviveSec: 3,
  reviveDecayRate: 0.5,
  reviveHpPct: 0.35,
  reviveInvulnSec: 2,
  roomClearReviveHpPct: 0.25,
  enemyHpPerExtraPlayer: 0.6,
  enemyDamagePerExtraPlayer: 0.1,
};
