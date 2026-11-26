/** Chỉ số người chơi trong phòng (0 là chủ phòng hoặc người chơi đơn). Khác với EntityId. */
export type PlayerId = number;

/** Các nút dạng cờ bit. Thêm nút mới thì dùng bit kế tiếp, không đổi bit cũ (ảnh hưởng replay và mạng). */
export const Button = {
  Attack: 1 << 0,
  Dash: 1 << 1,
  Skill1: 1 << 2,
  Skill2: 1 << 3,
  Skill3: 1 << 4,
  Ultimate: 1 << 5,
} as const;

export type ButtonName = keyof typeof Button;

export const ALL_BUTTONS_MASK = 0b111111;

/**
 * Lệnh của một người chơi cho một bước sim. Đây là thứ duy nhất sim biết về input,
 * cũng là thứ máy khách gửi lên máy chủ phòng khi co-op.
 *
 * - move: hướng di chuyển trên mặt phẳng XZ của thế giới, độ dài trong [0, 1] (hỗ trợ cần analog).
 * - aim: hướng ngắm trên XZ, đã chuẩn hóa, hoặc (0, 0) nếu không ngắm.
 * - buttons: các nút đang giữ (cờ Button). Sim tự tính "vừa bấm" bằng cách so với bước trước.
 */
export interface InputCommand {
  moveX: number;
  moveZ: number;
  aimX: number;
  aimZ: number;
  buttons: number;
  /** Chọn phần thưởng: 1, 2 hoặc 3 là lựa chọn tương ứng trong bảng đang chào, 0 hoặc bỏ trống là không chọn. */
  choice?: number;
}

export function emptyCommand(): InputCommand {
  return { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, buttons: 0, choice: 0 };
}

export function hasButton(buttons: number, button: number): boolean {
  return (buttons & button) !== 0;
}

function finiteOr0(v: number): number {
  return Number.isFinite(v) ? v : 0;
}

/**
 * Làm sạch lệnh trước khi sim dùng: bỏ NaN, kẹp độ dài move về tối đa 1, chuẩn hóa aim,
 * cắt bit nút lạ. Lệnh đến từ mạng không đáng tin nên sim luôn gọi hàm này.
 */
export function sanitizeCommand(cmd: InputCommand, out: InputCommand = emptyCommand()): InputCommand {
  let mx = finiteOr0(cmd.moveX);
  let mz = finiteOr0(cmd.moveZ);
  const mLen2 = mx * mx + mz * mz;
  if (mLen2 > 1) {
    const inv = 1 / Math.sqrt(mLen2);
    mx *= inv;
    mz *= inv;
  } else if (mLen2 < 1e-6) {
    mx = 0;
    mz = 0;
  }

  let ax = finiteOr0(cmd.aimX);
  let az = finiteOr0(cmd.aimZ);
  const aLen2 = ax * ax + az * az;
  if (aLen2 < 1e-8) {
    ax = 0;
    az = 0;
  } else {
    const inv = 1 / Math.sqrt(aLen2);
    ax *= inv;
    az *= inv;
  }

  out.moveX = mx;
  out.moveZ = mz;
  out.aimX = ax;
  out.aimZ = az;
  out.buttons = (cmd.buttons | 0) & ALL_BUTTONS_MASK;
  const choice = (cmd.choice ?? 0) | 0;
  out.choice = choice >= 1 && choice <= 3 ? choice : 0;
  return out;
}
