/**
 * Biểu tượng từng nhánh cây Nguyệt Ấn, nét mực kiểu ấn triện (viewBox 0 0 48 48, màu theo currentColor).
 * Nút gốc là trăng khuyết đỏ.
 */
import type { SigilBranch } from "../../../data/sigils";

const S = 'fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"';
const F = 'fill="currentColor"';

function svg(inner: string): string {
  return `<svg viewBox="0 0 48 48" aria-hidden="true">${inner}</svg>`;
}

export const BRANCH_GLYPH: Readonly<Record<SigilBranch, string>> = {
  /** Trăng khuyết máu. */
  core: svg(`<path ${F} d="M30 5 A19 19 0 1 0 43 35 A15 15 0 1 1 30 5Z"/>`),
  /** Công: lưỡi liềm chém xéo. */
  attack: svg(`<g ${S} stroke-width="3.6"><path d="M11 39 L31 13 Q35 8 41 8 Q37 12 35 18"/><path d="M8 35 l6 6"/></g>`),
  /** Thủ: khiên. */
  defense: svg(`<g ${S} stroke-width="3.4"><path d="M24 6 L39 12 Q39 32 24 42 Q9 32 9 12Z"/><path d="M24 14 V33" opacity=".6"/></g>`),
  /** Máu: giọt máu. */
  vitality: svg(`<path ${F} d="M24 6 C18 16 12 23 12 30 a12 12 0 0 0 24 0 C36 23 30 16 24 6Z"/>`),
  /** Hồi phục: lá non. */
  recovery: svg(`<path ${F} d="M9 39 Q9 12 39 9 Q37 38 9 39Z"/><path fill="none" stroke="#0b0d14" stroke-width="2.6" stroke-linecap="round" d="M12 36 L29 19"/>`),
  /** Đặc biệt: mắt ấn. */
  special: svg(`<g ${S} stroke-width="3.2"><path d="M5 24 Q24 8 43 24 Q24 40 5 24Z"/></g><circle cx="24" cy="24" r="6" ${F}/>`),
};
