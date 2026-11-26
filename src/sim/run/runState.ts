import type { RoomKind } from "../../data/stages";
import type { MetaBonus } from "../../data/metaStats";
import type { EntityId } from "../core/entity";

/*
 * Trạng thái lượt chơi (run) dạng object thuần, nằm trong snapshot. Tầng hiển thị đọc qua sim.run.state
 * (chỉ đọc). Mọi thay đổi đều kèm sự kiện (runStart, roomEnter, roomClear, rewardOffer, rewardPicked,
 * doorOpen, runEnd), ui nên dựa vào sự kiện để diễn và đọc state để vẽ số liệu.
 */

/**
 * Pha của lượt chơi:
 *   idle: không có lượt chơi (sân thử Phase 1, test cũ).
 *   fighting: đang đánh trong phòng (director chạy đợt quái).
 *   reward: phòng đã sạch, chờ mọi người chơi chọn phần thưởng.
 *   door: cửa đã mở, chờ một người chơi còn sống bước vào cửa.
 *   victory, defeat: lượt chơi kết thúc.
 */
export type RunPhase = "idle" | "fighting" | "reward" | "door" | "victory" | "defeat";

/** Một lựa chọn phần thưởng đang chào. */
export interface RewardChoice {
  rewardId: string;
  /** Cấp sau khi nhặt. Phần thưởng dùng ngay (instant) luôn là 1. */
  level: number;
}

export interface RunPlayerState {
  /** Cấp của từng phần thưởng đã nhặt (khóa là RewardDef.id). */
  rewards: Record<string, number>;
  /** Thứ tự nhặt, để ui liệt kê. */
  order: string[];
  /** Ba lựa chọn đang chờ, null nếu không có bảng chọn nào mở. */
  offer: RewardChoice[] | null;
  /** Thưởng ngoài trận mang vào lượt chơi (trang bị, cây Nguyệt Ấn). Không có thì bỏ trống. */
  bonus?: MetaBonus | null;
}

export interface RunStats {
  /** Tick đã trôi từ đầu lượt (không tính lúc chờ chọn phần thưởng và đi ra cửa). */
  ticks: number;
  kills: number;
  damageDealt: number;
  damageTaken: number;
  maxCombo: number;
  roomsCleared: number;
  /** Số quái đã hạ theo loại (khóa là archetype). Codex đọc số này. */
  killsBy: Record<string, number>;
}

export interface RunResult {
  victory: boolean;
  /** Đạt từng điều kiện sao của stage (cùng thứ tự StageConfig.stars). Thua thì toàn false. */
  stars: boolean[];
}

export interface RunState {
  phase: RunPhase;
  stageId: string;
  /** Phòng hiện tại (0 trở đi) và tổng số phòng. */
  roomIndex: number;
  roomTotal: number;
  roomKind: RoomKind;
  /** Số nguyên ngẫu nhiên để render chọn kiểu trang trí phòng. */
  roomVariant: number;
  /** Tick đã trôi trong pha hiện tại. */
  phaseTicks: number;
  /** Vị trí cửa sang phòng kế (có nghĩa khi phase = "door"). */
  doorX: number;
  doorZ: number;
  /** Hệ số của phòng hiện tại (đã gộp traits và độ khó tăng dần). */
  enemyHpMul: number;
  enemyDamageMul: number;
  enemySpeedMul: number;
  gaugeGainMul: number;
  /** Tick tới lần bẫy trait kế tiếp. */
  traitTimer: number;
  /** Thực thể boss của phòng boss (0 nếu không có hoặc đã chết). */
  bossId: EntityId;
  /** Trạng thái từng người chơi, khóa là PlayerId. */
  players: Record<number, RunPlayerState>;
  stats: RunStats;
  result: RunResult | null;
}

export function emptyRunStats(): RunStats {
  return { ticks: 0, kills: 0, damageDealt: 0, damageTaken: 0, maxCombo: 0, roomsCleared: 0, killsBy: {} };
}

export function createRunState(): RunState {
  return {
    phase: "idle",
    stageId: "",
    roomIndex: 0,
    roomTotal: 0,
    roomKind: "normal",
    roomVariant: 0,
    phaseTicks: 0,
    doorX: 0,
    doorZ: 0,
    enemyHpMul: 1,
    enemyDamageMul: 1,
    enemySpeedMul: 1,
    gaugeGainMul: 1,
    traitTimer: 0,
    bossId: 0,
    players: {},
    stats: emptyRunStats(),
    result: null,
  };
}
