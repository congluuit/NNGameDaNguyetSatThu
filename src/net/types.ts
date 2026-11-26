import type { PlayerId } from "../sim/core/input";

/*
 * Hợp đồng chung của co-op LAN (Phase 5). Nguồn chuẩn cho net/, game/ và ui/.
 *
 * Mô hình: máy chủ phòng (host, PlayerId 0) chạy World duy nhất. Máy khách gửi InputCommand mỗi bước sim,
 * host gửi về snapshot (nén delta) kèm sự kiện sim khoảng 30 lần mỗi giây. Máy khách không chạy sim,
 * chỉ nạp snapshot vào một World soi gương, nội suy vị trí và phát lại sự kiện qua bus của mình.
 *
 * Kết nối: WebRTC DataChannel, không server. Trao đổi thông tin kết nối bằng "mã mời" dạng chuỗi
 * (hiện thành QR, hoặc sao chép và dán): host tạo mã mời cho từng chỗ trống, khách quét và trả lại mã trả lời,
 * host quét mã trả lời là xong.
 */

/** Một đường nối hai chiều đã mở, gửi chuỗi (JSON) tin cậy, đúng thứ tự. */
export interface PeerLink {
  send(data: string): void;
  /** Đăng ký nghe tin. Trả về hàm hủy. */
  onMessage(fn: (data: string) => void): () => void;
  /** Gọi một lần khi đường nối đóng (bên kia thoát, mất mạng, close()). */
  onClose(fn: () => void): () => void;
  close(): void;
  readonly open: boolean;
  /** Số byte đang chờ gửi (DataChannel.bufferedAmount), để host bỏ bớt snapshot khi mạng nghẽn. */
  readonly bufferedAmount: number;
}

/** Host: một lời mời cho một chỗ trống. */
export interface HostInvite {
  /** Mã mời (chuỗi ngắn, an toàn để làm QR và dán). */
  readonly code: string;
  /** Nạp mã trả lời của khách. Xong khi DataChannel mở. */
  accept(answerCode: string): Promise<PeerLink>;
  /** Hủy lời mời chưa dùng. */
  cancel(): void;
}

/** Khách: đã nạp mã mời, có mã trả lời để đưa lại cho host. */
export interface GuestAnswer {
  readonly code: string;
  /** Xong khi host nạp mã trả lời và DataChannel mở. */
  readonly link: Promise<PeerLink>;
  cancel(): void;
}

export type CoopRole = "solo" | "host" | "client";

/**
 * Trạng thái phiên co-op:
 *   idle: chơi đơn.
 *   lobby: đã có phòng (host) hoặc đã vào phòng (khách), đang ở trại lửa.
 *   starting: host bấm xuất chinh, đang chờ mọi máy nạp xong asset của ải.
 *   inRun: đang trong lượt chơi chung.
 */
export type CoopStatus = "idle" | "lobby" | "starting" | "inRun";

export interface LobbyMember {
  playerId: PlayerId;
  name: string;
  /** Lực chiến từ file lưu của máy đó, để hiện trong sảnh. */
  power: number;
  /** true là chính máy này. */
  local: boolean;
  /** Độ trễ khứ hồi đo được, mili giây (host đo với từng khách; khách đo với host). -1 là chưa đo. */
  pingMs: number;
}

export interface CoopState {
  readonly role: CoopRole;
  readonly status: CoopStatus;
  /** PlayerId của máy này (0 khi chơi đơn hoặc là host). */
  readonly localPlayer: PlayerId;
  /** Mọi thành viên trong phòng, sắp theo playerId, gồm cả máy này. Rỗng khi chơi đơn. */
  readonly members: readonly LobbyMember[];
}

/** Số người tối đa trong một phòng (gồm host). */
export const MAX_PLAYERS = 4;

/**
 * Điều khiển co-op cho ui. Game cài đặt interface này (ctx.coop). Mọi hàm có thể ném Error với message
 * là khóa i18n (bắt đầu bằng "coop.err.") để ui hiện.
 */
export interface CoopApi {
  readonly state: CoopState;
  /** Gọi fn mỗi khi state đổi (người vào, người rời, đổi trạng thái, ping). Trả về hàm hủy. */
  onChange(fn: () => void): () => void;
  /**
   * Gọi fn khi có thông báo cần hiện (khóa i18n và tham số), ví dụ người chơi vào hoặc rời phòng,
   * mất kết nối với host. Trả về hàm hủy.
   */
  onNotice(fn: (key: string, params?: Record<string, string | number>) => void): () => void;

  /** Tên hiện trong phòng của máy này (lưu riêng ở máy, không nằm trong file lưu). */
  readonly name: string;
  setName(name: string): void;

  /** Host: mở phòng nếu chưa có (từ chơi đơn thành host) và tạo lời mời cho chỗ trống kế tiếp. */
  createInvite(): Promise<HostInvite>;
  /** Khách: nạp mã mời của host, trả về mã trả lời. Vào phòng khi host nạp mã trả lời. */
  join(offerCode: string): Promise<GuestAnswer>;
  /** Rời phòng (khách) hoặc giải tán phòng (host). Về chơi đơn ở trại lửa. */
  leave(): void;
  /** Host: mời một khách ra khỏi phòng. */
  kick(playerId: PlayerId): void;
}

/** Màu ấn của từng người chơi (theo playerId), dùng cho vòng dưới chân, tên, thanh máu đồng đội. */
export const PLAYER_COLORS: readonly string[] = ["#d23a3a", "#6fb7e8", "#e2b33c", "#a77be0"];
