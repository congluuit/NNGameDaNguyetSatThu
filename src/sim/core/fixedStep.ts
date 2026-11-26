import { MAX_FRAME_SECONDS, MAX_STEPS_PER_FRAME, SIM_DT } from "./constants";

/**
 * Đồng hồ bước cố định kiểu accumulator.
 * Mỗi khung hình gọi advance(thời gian khung), nhận về số bước sim cần chạy.
 * Sau đó alpha cho biết đang ở đâu giữa bước trước và bước hiện tại, dùng để nội suy hình.
 */
export class FixedStepClock {
  private accumulator = 0;
  /** Tổng thời gian đã bỏ đi vì vượt giới hạn bước bù. Dùng cho bảng debug. */
  droppedSeconds = 0;

  readonly stepSeconds: number;
  readonly maxStepsPerFrame: number;
  readonly maxFrameSeconds: number;

  constructor(
    stepSeconds: number = SIM_DT,
    maxStepsPerFrame: number = MAX_STEPS_PER_FRAME,
    maxFrameSeconds: number = MAX_FRAME_SECONDS,
  ) {
    this.stepSeconds = stepSeconds;
    this.maxStepsPerFrame = maxStepsPerFrame;
    this.maxFrameSeconds = maxFrameSeconds;
  }

  advance(frameSeconds: number): number {
    let dt = Number.isFinite(frameSeconds) ? frameSeconds : 0;
    if (dt < 0) dt = 0;
    if (dt > this.maxFrameSeconds) {
      this.droppedSeconds += dt - this.maxFrameSeconds;
      dt = this.maxFrameSeconds;
    }
    this.accumulator += dt;

    let steps = Math.floor(this.accumulator / this.stepSeconds);
    if (steps > this.maxStepsPerFrame) {
      const dropped = steps - this.maxStepsPerFrame;
      this.droppedSeconds += dropped * this.stepSeconds;
      this.accumulator -= dropped * this.stepSeconds;
      steps = this.maxStepsPerFrame;
    }
    this.accumulator -= steps * this.stepSeconds;
    if (this.accumulator < 0) this.accumulator = 0;
    return steps;
  }

  /** Tỉ lệ nội suy trong [0, 1). */
  get alpha(): number {
    return Math.min(this.accumulator / this.stepSeconds, 0.999999);
  }

  reset(): void {
    this.accumulator = 0;
    this.droppedSeconds = 0;
  }
}
