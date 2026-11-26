/** Số bước mô phỏng mỗi giây. Mọi timer trong sim tính bằng tick, không tính bằng giây. */
export const SIM_HZ = 60;

/** Độ dài một bước, tính bằng giây. */
export const SIM_DT = 1 / SIM_HZ;

/** Số bước bù tối đa trong một khung hình, tránh vòng xoáy chậm dần khi máy lag. */
export const MAX_STEPS_PER_FRAME = 5;

/** Khung hình dài hơn mức này (đổi tab, dừng debugger) bị cắt bớt trước khi đưa vào accumulator. */
export const MAX_FRAME_SECONDS = 0.25;

/** Đổi giây sang tick, làm tròn lên để timer không bao giờ ngắn hơn ý định. */
export function secondsToTicks(seconds: number): number {
  return Math.max(0, Math.ceil(seconds * SIM_HZ - 1e-9));
}
