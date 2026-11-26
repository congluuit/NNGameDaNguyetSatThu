/**
 * Phần dùng chung của ui co-op: biểu tượng nét mực (viewBox 0 0 48 48, màu theo currentColor),
 * chữ lỗi từ Error mà CoopApi ném, tên hiện của thành viên, màu ấn, chép mã vào bộ nhớ tạm.
 */
import "./strings";
import type { LobbyMember } from "../../net/types";
import { PLAYER_COLORS } from "../../net/types";
import { t } from "../i18n";

const S = 'fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"';
const F = 'fill="currentColor"';
const svg = (inner: string): string => `<svg viewBox="0 0 48 48" aria-hidden="true">${inner}</svg>`;

export const COOP_ICONS = {
  /** Đồng hành: hai ấn tròn chồng mép nhau. */
  coop: svg(`<g ${S} stroke-width="3.2"><circle cx="18" cy="24" r="11"/><circle cx="30" cy="24" r="11"/></g><path ${F} d="M24 14.8 A11 11 0 0 1 24 33.2 A11 11 0 0 1 24 14.8Z"/>`),
  /** Tạo phòng: ngọn lửa trại có ấn tròn. */
  host: svg(`<path ${F} d="M24 5 C26 13 33 16 33 25 a9 9 0 0 1 -18 0 C15 20 18 17 19 13 C21 17 23 18 24 19 C26 14 25 10 24 5Z"/><g ${S} stroke-width="3"><path d="M8 42 H40"/><circle cx="24" cy="25" r="17" opacity=".45"/></g>`),
  /** Vào phòng: lối cửa có bước chân đi vào. */
  join: svg(`<g ${S} stroke-width="3.2"><path d="M20 7 H38 Q41 7 41 10 V38 Q41 41 38 41 H20"/><path d="M6 24 H29 M21 15 L30 24 L21 33"/></g>`),
  /** Quét mã: bốn góc khung và đường quét. */
  scan: svg(`<g ${S} stroke-width="3.4"><path d="M7 16 V9 Q7 7 9 7 H16 M32 7 H39 Q41 7 41 9 V16 M41 32 V39 Q41 41 39 41 H32 M16 41 H9 Q7 41 7 39 V32"/><path d="M12 24 H36"/></g>`),
  /** Chép. */
  copy: svg(`<g ${S} stroke-width="3"><rect x="15" y="15" width="24" height="26" rx="5"/><path d="M33 10 Q33 7 30 7 H13 Q9 7 9 11 V31 Q9 34 12 34"/></g>`),
  /** Thêm người. */
  plus: svg(`<g ${S} stroke-width="4"><path d="M24 10 V38 M10 24 H38"/></g>`),
  /** Rời phòng: cửa có mũi ra ngoài. */
  leave: svg(`<g ${S} stroke-width="3.2"><path d="M28 7 H10 Q7 7 7 10 V38 Q7 41 10 41 H28"/><path d="M19 24 H42 M34 15 L43 24 L34 33"/></g>`),
  /** Mời ra: dấu nhân nhỏ. */
  kick: svg(`<g ${S} stroke-width="4.2"><path d="M14 14 L34 34 M34 14 L14 34"/></g>`),
  /** Quay lại. */
  back: svg(`<g ${S} stroke-width="4"><path d="M29 11 L16 24 L29 37"/></g>`),
  /** Xác nhận: nét bút. */
  check: svg(`<g ${S} stroke-width="4.4"><path d="M10 25 L20 34 L38 14"/></g>`),
} as const;

/** Màu ấn của người chơi theo playerId. */
export function playerColor(playerId: number): string {
  return PLAYER_COLORS[playerId] ?? PLAYER_COLORS[0] ?? "#d23a3a";
}

/** Tên hiện của thành viên: tên đã đặt, không có thì "Sát thủ N". */
export function memberName(m: Pick<LobbyMember, "name" | "playerId"> | undefined, playerId = 0): string {
  const name = m?.name.trim() ?? "";
  return name || t("coop.player", { n: (m?.playerId ?? playerId) + 1 });
}

/** Chữ lỗi từ Error của CoopApi (message là khóa i18n), khóa lạ thì báo lỗi chung. */
export function coopErrorText(err: unknown): string {
  const key = err instanceof Error ? err.message : typeof err === "string" ? err : "";
  if (key.startsWith("coop.err.")) {
    const text = t(key);
    if (text !== key) return text;
  }
  return t("coop.err.generic");
}

/** Chuỗi trông như một mã co-op (để bộ quét bỏ qua QR lạ). */
export function looksLikeCode(text: string): boolean {
  const s = text.trim();
  return s.length > 3 && s.toUpperCase().startsWith("NST");
}

/** Chép chữ vào bộ nhớ tạm. Trang không an toàn thì chọn ô chữ rồi chép kiểu cũ. Trả true nếu chép được. */
export async function copyText(text: string, field?: HTMLTextAreaElement | HTMLInputElement): Promise<boolean> {
  if (field) {
    field.focus({ preventScroll: true });
    field.select();
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return typeof document.execCommand === "function" && document.execCommand("copy");
  }
}

/** Lỗi do chính máy này hủy mã (đóng màn, quay lại): không cần báo. */
export function isCancelled(err: unknown): boolean {
  return err instanceof Error && err.message === "coop.err.cancelled";
}

/** Thoát ký tự HTML. */
export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}
