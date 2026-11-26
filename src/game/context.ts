import type { Scene } from "@babylonjs/core/scene";
import type { WeaponStyle } from "../data/gearLook";
import type { EntityId, PlayerEntity, Entity } from "../sim/core/entity";
import type { SimEventBus } from "../sim/core/events";
import type { PlayerId } from "../sim/core/input";
import type { MetaApi, Quality, RunLoot } from "../meta/types";
import type { RunState } from "../sim/run/runState";
import type { CoopApi } from "../net/types";

/** Phần sim mà tầng hiển thị được đọc. World thỏa mãn interface này. */
export interface SimView {
  readonly tick: number;
  getEntity(id: EntityId): Entity | undefined;
  entities(): Iterable<Entity>;
  getPlayerEntity(playerId: PlayerId): PlayerEntity | undefined;
  /** Nửa cạnh sân hiện tại (đổi theo phòng). */
  readonly arenaHalfSize: number;
  /** Lượt chơi: phòng, pha, phần thưởng đã nhặt, thống kê. Chỉ đọc. */
  readonly run: { readonly state: Readonly<RunState> };
}

/** Việc tầng hiển thị nhờ game làm (đi qua lệnh input hoặc dựng lại lượt chơi). */
export interface GameActions {
  /** Chọn phần thưởng thứ index (0, 1, 2) trong bảng đang chào người chơi tại máy. */
  chooseReward(index: number): void;
  /** Chơi lại stage đang chơi từ đầu. */
  restartRun(): void;
  /** Rời trại lửa, bắt đầu lượt chơi của stage này (đã kèm thưởng trang bị và cây Nguyệt Ấn). */
  startRun(stageId: string): void;
  /** Bỏ lượt chơi hiện tại (hoặc sau màn kết quả) và quay về trại lửa. */
  returnToCamp(): void;
  /**
   * Dừng hoặc chạy tiếp sim (màn cài đặt trong lượt chơi). Hình vẫn vẽ, nhạc vẫn phát để người chơi
   * nghe thử âm lượng. Đổi màn (về trại, bắt đầu lượt mới) luôn bỏ dừng.
   */
  setPaused(paused: boolean): void;
}

/**
 * Màn đang hiện: "loading" lúc nạp, "camp" là trại lửa (sảnh chính, không có chiến đấu),
 * "run" là đang trong lượt chơi (hoặc sân thử).
 */
export type AppMode = "loading" | "camp" | "run";

export interface AppState {
  readonly mode: AppMode;
  /** Stage của lượt chơi hiện tại hoặc gần nhất ("" nếu chưa chơi). */
  readonly stageId: string;
  /** Thứ vừa nhận sau lượt chơi gần nhất (đặt ngay khi runEnd phát, xóa khi bắt đầu lượt mới). */
  readonly lastLoot: RunLoot | null;
  /** Gọi fn mỗi khi đổi màn. Trả về hàm hủy đăng ký. */
  onMode(fn: (mode: AppMode) => void): () => void;
}

/** Ngoại hình theo trang bị của một nhân vật người chơi (src/data/gearLook.ts) ở khung vừa vẽ, cho vfx. */
export interface GearView {
  /** Kiểu vũ khí đang cầm (null là tay không món nào). */
  readonly weapon: WeaponStyle | null;
  /** Bậc ánh sáng 0..5 và mức sáng 0..1 của vũ khí. */
  readonly weaponTier: number;
  readonly weaponGlow: number;
  /** [gốc lưỡi trái, mũi trái, gốc lưỡi phải, mũi phải], mỗi điểm 3 số, tọa độ thế giới. */
  readonly blades: Float32Array;
  /** Quả bùa treo hông (thế giới), null nếu không đeo phụ kiện. */
  charmPosition(): { x: number; y: number; z: number } | null;
}

/** Phần render mà vfx, ui được dùng. Renderer thỏa mãn interface này. */
export interface ViewApi {
  readonly scene: Scene;
  /** Vị trí đã nội suy của thực thể ở khung vừa vẽ. Null nếu không còn hiển thị. */
  getDisplayPosition(id: EntityId): { x: number; z: number } | null;
  /** Chiếu điểm thế giới ra tọa độ CSS px trong canvas. Trả false nếu ở sau camera. */
  worldToScreen(x: number, y: number, z: number, out: { x: number; y: number }): boolean;
  /** Cộng rung camera kiểu trauma, 0 đến 1. */
  addTrauma(amount: number): void;
  /** Ngoại hình theo trang bị của nhân vật người chơi, null nếu chưa có model. View giả có thể bỏ qua. */
  getGear?(id: EntityId): GearView | null;
}

/** Phần render mà game điều khiển khi đổi màn và đổi cài đặt. Renderer thỏa mãn interface này. */
export interface StageControl {
  /** Dựng cảnh trại lửa (lửa trại, lều, đá, cây), camera gần và thấp hơn lúc chiến đấu. */
  enterCamp(): void;
  /** Bỏ cảnh trại lửa, trả camera về kiểu chiến đấu. Sân của lượt chơi do sự kiện roomEnter dựng. */
  leaveCamp(): void;
  /** Chất lượng đồ họa: low tắt bóng, giảm độ phân giải. mid bóng đĩa. high bóng theo dáng nhân vật. */
  setQuality(q: Quality): void;
}

/** Thứ mọi module hiển thị (vfx, audio, ui) nhận khi khởi tạo. */
export interface PresentationContext {
  bus: SimEventBus;
  sim: SimView;
  view: ViewApi;
  /**
   * Người chơi tại máy này. Chơi đơn và host là 0, khách co-op là số host cấp. Có thể đổi khi vào hoặc rời
   * phòng, nên luôn đọc lại thay vì chép ra biến.
   */
  readonly localPlayer: PlayerId;
  /** Co-op LAN: sảnh, mời, vào phòng, thành viên (src/net/types.ts). */
  coop: CoopApi;
  /** Phần tử DOM phủ trên canvas (#ui-root, pointer-events: none). */
  uiRoot: HTMLElement;
  canvas: HTMLCanvasElement;
  actions: GameActions;
  /** File lưu và mọi thao tác ngoài trận (trang bị, cây Nguyệt Ấn, chapter, cài đặt). */
  meta: MetaApi;
  app: AppState;
  /** Tự đánh. Trang thử không có thì nút Auto ẩn. */
  auto?: AutoPlayApi;
}

/** Chế độ tự đánh (nút Auto trên HUD, src/game/autoPlay.ts). Giữ nguyên qua các lượt chơi trong phiên. */
export interface AutoPlayApi {
  readonly on: boolean;
  set(on: boolean): void;
  /** Gọi fn mỗi khi bật tắt. Trả về hàm hủy. */
  onChange(fn: (on: boolean) => void): () => void;
}

/** Module hiển thị: game gọi update mỗi khung hình (dt giây thật), dispose khi thoát. */
export interface PresentationModule {
  update(dtSeconds: number): void;
  dispose(): void;
}
