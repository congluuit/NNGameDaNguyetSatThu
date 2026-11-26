import type { InputCommand } from "../sim/core/input";

export interface GroundPoint {
  x: number;
  z: number;
}

/**
 * Thông tin khung hình mà nguồn input cần để đổi thao tác màn hình sang lệnh thế giới.
 * Do tầng game dựng từ render, nên input không phải import Babylon.
 */
export interface InputContext {
  /** Hướng "lên trên màn hình" chiếu xuống XZ, vector đơn vị. */
  cameraForwardX: number;
  cameraForwardZ: number;
  /** Vị trí nhân vật đang điều khiển (đã nội suy), gốc để tính hướng ngắm. Null nếu chưa có. */
  aimOrigin: GroundPoint | null;
  /** Chiếu một điểm màn hình (tọa độ client, px CSS) xuống mặt sàn y = 0. */
  projectToGround(clientX: number, clientY: number): GroundPoint | null;
}

/**
 * Một nguồn input (bàn phím chuột, cảm ứng, tay cầm...). Mỗi khung, InputMixer gọi
 * contribute theo thứ tự ưu tiên, các nguồn cùng ghi vào một lệnh:
 *   - move: cộng dồn, mixer kẹp độ dài về tối đa 1 sau cùng.
 *   - aim: chỉ ghi khi lệnh chưa có aim (nguồn ưu tiên cao thắng).
 *   - buttons: OR các cờ.
 */
export interface InputSource {
  readonly name: string;
  contribute(cmd: InputCommand, ctx: InputContext): void;
  /** Gọi sau khi lệnh đã lấy xong, để xóa các lần bấm nhanh đã chốt. */
  endSample?(): void;
  /** Thả hết nút (mất focus, mở menu). */
  reset?(): void;
  dispose(): void;
}
