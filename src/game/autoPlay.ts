/**
 * Bật tắt tự đánh và trộn lệnh của bot (autoPilot.ts) với thao tác của người chơi:
 *   - Người chơi chạm cần, bấm nút hay chọn phần thưởng thì lệnh của họ thắng, bot đứng ngoài thêm một nhịp ngắn
 *     sau lần chạm cuối, để can thiệp giữa trận (né một đòn, gom quái) không bị bot giật lại.
 *   - Chỉ chạy trong lượt chơi. Ở trại lửa không làm gì.
 */
import type { InputCommand, PlayerId } from "../sim/core/input";
import type { SimEventBus } from "../sim/core/events";
import type { World } from "../sim/core/world";
import { AutoPilot } from "./autoPilot";
import type { AutoPlayApi } from "./context";

/** Sau lần chạm cuối của người chơi, bot chờ chừng này mili giây mới điều khiển lại. */
const MANUAL_HOLD_MS = 700;

export class AutoPlayController implements AutoPlayApi {
  private readonly pilot: AutoPilot;
  private enabled = false;
  private manualUntil = 0;
  private readonly listeners = new Set<(on: boolean) => void>();

  constructor(bus: SimEventBus) {
    this.pilot = new AutoPilot(bus);
  }

  get on(): boolean {
    return this.enabled;
  }

  set(on: boolean): void {
    if (on === this.enabled) return;
    this.enabled = on;
    this.manualUntil = 0;
    this.pilot.reset();
    for (const fn of this.listeners) fn(on);
  }

  onChange(fn: (on: boolean) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /**
   * Gọi ngay sau khi lấy mẫu input của người chơi tại máy (trước khi gắn lựa chọn phần thưởng từ giao diện).
   * Người chơi không thao tác thì đè lệnh bằng lệnh của bot.
   */
  apply(cmd: InputCommand, world: World, pid: PlayerId, nowMs: number): void {
    if (!this.enabled) return;
    const manual = cmd.moveX !== 0 || cmd.moveZ !== 0 || cmd.buttons !== 0;
    if (manual) {
      this.manualUntil = nowMs + MANUAL_HOLD_MS;
      return;
    }
    if (nowMs < this.manualUntil) return;
    this.pilot.command(world, pid, cmd);
  }

  dispose(): void {
    this.listeners.clear();
    this.pilot.dispose();
  }
}
