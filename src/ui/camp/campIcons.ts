/**
 * Biểu tượng của trại lửa, vẽ bằng SVG nét mực đơn giản kiểu ấn triện (viewBox 0 0 48 48,
 * màu theo currentColor). Nhánh "ui trang bị" dùng lại được (import CAMP_ICONS, SLOT_ICONS).
 */
import type { EquipSlot } from "../../data/equipment";

const S = 'fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"';
const F = 'fill="currentColor"';

function svg(inner: string): string {
  return `<svg viewBox="0 0 48 48" aria-hidden="true">${inner}</svg>`;
}

export const CAMP_ICONS = {
  /** Dấu nhân của nút đóng. */
  close: svg(`<g ${S} stroke-width="4.2"><path d="M13 13 L35 35 M35 13 L13 35"/></g>`),
  /** Mũi tên quay lại. */
  back: svg(`<g ${S} stroke-width="4"><path d="M29 11 L16 24 L29 37"/></g>`),
  /** Vàng: đồng xu có lỗ vuông. */
  gold: svg(`<circle cx="24" cy="24" r="17" ${F}/><rect x="19" y="19" width="10" height="10" rx="1.5" fill="#0b0d14"/>`),
  /** Tinh thể: viên đá cắt mặt. */
  crystal: svg(`<path ${F} d="M24 4 L38 18 L24 44 L10 18Z"/><g fill="none" stroke="#0b0d14" stroke-width="2.2" stroke-linejoin="round"><path d="M10 18 H38 M24 4 L19 18 L24 44 L29 18Z"/></g>`),
  /** Mảnh ấn: mảnh trăng vỡ. */
  shard: svg(`<path ${F} d="M27 4 A20 20 0 1 0 44 30 L33 27 L36 20 L28 19 L31 11Z"/>`),
  /** Trang bị: giáp vai và liềm. */
  equip: svg(`<g ${S} stroke-width="3.2"><path d="M24 6 L38 11 Q38 30 24 42 Q10 30 10 11Z"/><path d="M18 18 Q24 15 30 18 M18 25 Q24 22 30 25" opacity=".7"/></g>`),
  /** Nguyệt Ấn: trăng khuyết trong ấn tròn. */
  sigil: svg(`<g ${S} stroke-width="2.6"><circle cx="24" cy="24" r="19"/></g><path ${F} d="M28 10 A14 14 0 1 0 37 32 A11 11 0 1 1 28 10Z"/>`),
  /** Cài đặt: bánh răng tròn. */
  settings: svg(`<g ${S} stroke-width="3.4"><circle cx="24" cy="24" r="7"/><path d="M24 5 V11 M24 37 V43 M5 24 H11 M37 24 H43 M10.6 10.6 L14.8 14.8 M33.2 33.2 L37.4 37.4 M10.6 37.4 L14.8 33.2 M33.2 14.8 L37.4 10.6"/><circle cx="24" cy="24" r="13"/></g>`),
  /** Xuất chinh: hai lưỡi liềm bắt chéo. */
  sortie: svg(`<g ${S} stroke-width="3.6"><path d="M12 38 L30 14 Q34 8 41 9 Q36 12 34 18"/><path d="M36 38 L18 14 Q14 8 7 9 Q12 12 14 18"/><path d="M9 34 l6 6 M39 34 l-6 6" stroke-width="3"/></g>`),
  /** Khóa. */
  lock: svg(`<g ${S} stroke-width="3.4"><path d="M16 21 V15 a8 8 0 0 1 16 0 V21"/></g><rect x="11" y="21" width="26" height="20" rx="5" ${F}/><circle cx="24" cy="30" r="3" fill="#0b0d14"/>`),
  /** Dấu đã xong (nét bút). */
  check: svg(`<g ${S} stroke-width="4.4"><path d="M10 25 L20 34 L38 14"/></g>`),
  /** Rương quà mốc sao. */
  chest: svg(`<g ${S} stroke-width="3"><path d="M8 20 H40 V38 H8Z"/><path d="M8 20 Q8 10 24 10 Q40 10 40 20"/><path d="M8 26 H40" opacity=".6"/></g><rect x="21" y="23" width="6" height="7" rx="1.5" ${F}/>`),
  /** Lửa trại (về trại). */
  camp: svg(`<path ${F} d="M24 6 C26 14 33 17 33 26 a9 9 0 0 1 -18 0 C15 21 18 18 19 14 C21 18 23 19 24 20 C26 15 25 11 24 6Z"/><g ${S} stroke-width="3.2"><path d="M9 42 L39 34 M9 34 L39 42"/></g>`),
  /** Đồng hồ cát (kỷ lục thời gian). */
  hourglass: svg(`<g ${S} stroke-width="3"><path d="M13 6 H35 M13 42 H35 M15 6 Q15 18 24 24 Q33 18 33 6 M15 42 Q15 30 24 24 Q33 30 33 42"/></g><path ${F} d="M18 40 Q20 33 24 31 Q28 33 30 40Z"/>`),
  /** Chép vào bộ nhớ tạm. */
  copy: svg(`<g ${S} stroke-width="3"><rect x="15" y="15" width="24" height="26" rx="5"/><path d="M33 10 Q33 7 30 7 H13 Q9 7 9 11 V31 Q9 34 12 34"/></g>`),
  /** Xuất (mũi tên ra khỏi khay). */
  export: svg(`<g ${S} stroke-width="3.2"><path d="M24 30 V7 M15 15 L24 6 L33 15"/><path d="M9 28 V39 Q9 42 12 42 H36 Q39 42 39 39 V28"/></g>`),
  /** Nhập (mũi tên vào khay). */
  import: svg(`<g ${S} stroke-width="3.2"><path d="M24 6 V29 M15 21 L24 30 L33 21"/><path d="M9 28 V39 Q9 42 12 42 H36 Q39 42 39 39 V28"/></g>`),
  /** Xóa (lưỡi liềm gạch ngang qua khay). */
  trash: svg(`<g ${S} stroke-width="3.2"><path d="M8 12 H40 M19 12 V8 H29 V12 M12 12 L14 41 H34 L36 12"/><path d="M20 19 V34 M28 19 V34" opacity=".7"/></g>`),
  /** Lực chiến: lưỡi kiếm dựng đứng. */
  power: svg(`<g ${S} stroke-width="3"><path d="M24 4 L29 28 L24 33 L19 28Z"/><path d="M14 29 H34 M24 33 V44"/></g>`),
  /** Codex: sách mở có trăng khuyết ở trang phải. */
  codex: svg(`<g ${S} stroke-width="3.2"><path d="M24 12 Q16 7 6 9 V38 Q16 36 24 41 Q32 36 42 38 V9 Q32 7 24 12Z"/><path d="M24 12 V41"/><path d="M11 17 Q15 16 19 18 M11 24 Q15 23 19 25" opacity=".7"/></g><path ${F} d="M33 15 A7 7 0 1 0 37 28 A5.5 5.5 0 1 1 33 15Z"/>`),
  /** Rương Nguyệt Ảnh (màn rương): thân rương có khóa trăng. */
  chestMoon: svg(`<g ${S} stroke-width="3"><path d="M7 21 H41 V40 H7Z"/><path d="M7 21 Q7 9 24 9 Q41 9 41 21"/><path d="M15 10.5 V21 M33 10.5 V21" opacity=".55"/></g><path ${F} d="M25 24 A6 6 0 1 0 29 34 A4.6 4.6 0 1 1 25 24Z"/>`),
  /** Ký ức: cuộn giấy. */
  memory: svg(`<g ${S} stroke-width="3"><path d="M13 8 H36 Q40 8 40 12 V40 H17 Q13 40 13 36Z"/><path d="M13 36 Q13 32 9 32 Q6 32 6 36 Q6 40 10 40 H17"/><path d="M19 16 H33 M19 23 H33 M19 30 H28" opacity=".7"/></g>`),
  /** Quái: đầu lâu sừng. */
  beast: svg(`<g ${S} stroke-width="3"><path d="M12 22 Q12 9 24 9 Q36 9 36 22 Q36 29 31 32 V38 H17 V32 Q12 29 12 22Z"/><path d="M12 15 Q6 12 6 5 M36 15 Q42 12 42 5"/><path d="M21 38 V34 M27 38 V34" opacity=".7"/></g><circle cx="19" cy="22" r="3.2" ${F}/><circle cx="29" cy="22" r="3.2" ${F}/>`),
  /** Tranh truyện: khung tranh có trăng và núi. */
  story: svg(`<g ${S} stroke-width="3"><rect x="5" y="9" width="38" height="30" rx="4"/><path d="M8 35 L19 22 L27 30 L32 25 L41 35"/></g><circle cx="33" cy="17" r="4" ${F}/>`),
  /** Mũi tên nhỏ sang trái, sang phải (chuyển chapter). */
  prev: svg(`<g ${S} stroke-width="4.4"><path d="M29 11 L16 24 L29 37"/></g>`),
  next: svg(`<g ${S} stroke-width="4.4"><path d="M19 11 L32 24 L19 37"/></g>`),
  /** Phát lại (xem lại tranh truyện). */
  play: svg(`<path ${F} d="M16 10 Q16 7 19 8.5 L38 21.5 Q41 24 38 26.5 L19 39.5 Q16 41 16 38Z"/>`),
  /** Thoại: bóng chữ. */
  talk: svg(`<g ${S} stroke-width="3.2"><path d="M8 12 Q8 8 12 8 H36 Q40 8 40 12 V28 Q40 32 36 32 H22 L13 40 V32 H12 Q8 32 8 28Z"/></g>`),
} as const;

/** Biểu tượng từng ô trang bị, dùng cho món đồ (vòng tròn màu độ hiếm do CSS .nst-camp-item vẽ). */
export const SLOT_ICONS: Readonly<Record<EquipSlot, string>> = {
  weapon: svg(`<g ${S} stroke-width="3.4"><path d="M12 38 L30 14 Q34 8 41 9 Q36 12 34 18"/><path d="M9 34 l6 6" stroke-width="3"/></g>`),
  helm: svg(`<g ${S} stroke-width="3.2"><path d="M8 30 Q8 9 24 8 Q40 9 40 30 L33 33 L30 26 H18 L15 33Z"/></g>`),
  armor: svg(`<g ${S} stroke-width="3.2"><path d="M16 7 L24 12 L32 7 L42 13 L37 21 L35 20 V41 H13 V20 L11 21 L6 13Z"/></g>`),
  gloves: svg(`<g ${S} stroke-width="3.2"><path d="M14 42 V22 Q14 18 17 18 V10 Q17 7 20 7 Q23 7 23 10 V18 V8 Q23 5 26 5 Q29 5 29 8 V19 V11 Q29 8 32 8 Q35 8 35 11 V30 Q35 37 30 42Z"/></g>`),
  boots: svg(`<g ${S} stroke-width="3.2"><path d="M14 6 H28 V26 L40 32 Q42 33 42 36 V41 H10 V36 L14 32Z"/><path d="M14 22 H28" opacity=".6"/></g>`),
  charm: svg(`<g ${S} stroke-width="3"><path d="M14 6 Q24 18 34 6"/></g><path ${F} d="M27 16 A12 12 0 1 0 36 36 A9 9 0 1 1 27 16Z"/>`),
};
