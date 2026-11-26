import type { PresentationContext } from "../../game/context";

/**
 * Một màn phủ của trại lửa (trang bị, cây Nguyệt Ấn, chọn ải, cài đặt). Vỏ trại lửa (src/ui/camp/index.ts)
 * dựng từng màn một lần rồi mở, đóng theo nút bấm. Mỗi lúc chỉ một màn mở.
 */
export interface CampScreen {
  /** Hiện màn (vẽ lại theo dữ liệu mới nhất). */
  open(): void;
  close(): void;
  isOpen(): boolean;
  dispose(): void;
}

/** Thứ vỏ trại lửa đưa cho từng màn. */
export interface CampScreenDeps {
  ctx: PresentationContext;
  /** Phần tử cha để gắn DOM của màn (phủ kín vùng ui, đã tôn trọng safe area). */
  host: HTMLElement;
  /** Người chơi bấm nút đóng trong màn: vỏ sẽ gọi close() và quay về trại. */
  requestClose(): void;
}

export type CampScreenFactory = (deps: CampScreenDeps) => CampScreen;
