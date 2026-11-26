/**
 * Biểu tượng chiêu vẽ bằng SVG nét mực đơn giản (viewBox 0 0 48 48, màu theo currentColor).
 * Tạm thời, sau này có thể thay bằng ảnh vẽ tay.
 */

const S = 'fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"';

export const ICONS = {
  /** Song Liêm: hai lưỡi liềm bắt chéo. */
  attack: `<svg viewBox="0 0 48 48"><g ${S} stroke-width="3.4">
    <path d="M12 38 L30 14 Q34 8 41 9 Q36 12 34 18"/>
    <path d="M36 38 L18 14 Q14 8 7 9 Q12 12 14 18"/>
    <path d="M9 34 l6 6 M39 34 l-6 6" stroke-width="3"/></g></svg>`,
  /** Ảnh Bộ: vệt lướt. */
  dash: `<svg viewBox="0 0 48 48"><g ${S} stroke-width="3.2">
    <path d="M24 12 L36 24 L24 36"/><path d="M14 16 L22 24 L14 32" opacity=".7"/>
    <path d="M6 24 H12" opacity=".5"/></g></svg>`,
  /** Nguyệt Trảm: sóng kiếm trăng khuyết. */
  skill1: `<svg viewBox="0 0 48 48"><path fill="currentColor"
    d="M14 6 Q40 10 40 24 Q40 38 14 42 Q30 34 30 24 Q30 14 14 6 Z"/>
    <path ${S} stroke-width="2" opacity=".6" d="M8 18 H20 M6 24 H22 M8 30 H20"/></svg>`,
  /** Truy Ảnh: bóng người lao tới sau lưng mục tiêu. */
  skill2: `<svg viewBox="0 0 48 48"><g ${S} stroke-width="3">
    <circle cx="33" cy="12" r="4" fill="currentColor"/>
    <path d="M33 17 L29 29 L35 39 M29 29 L22 33 M31 21 L39 25 M31 21 L23 19"/>
    <path d="M8 14 H18 M5 22 H15 M8 30 H16" opacity=".55" stroke-dasharray="3 3"/></g></svg>`,
  /** Loạn Vũ: xoáy kiếm. */
  skill3: `<svg viewBox="0 0 48 48"><g ${S} stroke-width="3">
    <path d="M24 24 m0 -3 a3 3 0 1 1 -3 3 a7 7 0 0 1 7 -7 a10 10 0 0 1 10 10 a14 14 0 0 1 -14 14 a17 17 0 0 1 -17 -17"/>
    <path d="M7 24 l-2 -5 M7 24 l5 -2"/></g></svg>`,
} as const;

/*
 * Biểu tượng phần thưởng kiểu ấn triện: nét mực đơn giản trong viewBox 48, màu theo currentColor.
 * Khung tròn do CSS vẽ (.nst-rw-icon), ở đây chỉ có nét bên trong.
 */
const F = 'fill="currentColor"';
const REWARD_GLYPHS: Record<string, string> = {
  // Chỉ số
  vitality: `<path ${F} d="M24 7 C18 17 12 23 12 30 a12 12 0 0 0 24 0 C36 23 30 17 24 7Z"/>`,
  edge: `<g ${S} stroke-width="3.2"><path d="M13 35 L33 11 L38 10 L37 15 L15 37Z"/><path d="M10 34 l4 4 M8 40 l4 -4"/></g>`,
  keenEye: `<g ${S} stroke-width="3"><path d="M5 24 Q24 7 43 24 Q24 41 5 24Z"/></g><circle cx="24" cy="24" r="6" ${F}/>`,
  cruelty: `<g ${S} stroke-width="3.4"><path d="M13 9 Q18 24 14 39 M24 7 Q29 23 25 41 M35 9 Q38 22 35 37"/></g>`,
  swiftness: `<g ${S} stroke-width="3.4"><path d="M10 12 L22 24 L10 36 M24 12 L36 24 L24 36"/></g>`,
  fleetFoot: `<g ${S} stroke-width="3"><path d="M8 16 H30 Q38 16 38 22 Q38 27 32 26 M6 25 H26 M10 34 H34 Q40 34 40 39"/></g>`,
  bloodthirst: `<path ${F} d="M24 7 C18 17 12 23 12 30 a12 12 0 0 0 24 0 C36 23 30 17 24 7Z" opacity=".35"/>
    <g ${S} stroke-width="3"><path d="M17 26 L21 34 L24 27 L27 34 L31 26"/></g>`,
  moonHunger: `<path ${F} d="M30 7 A17 17 0 1 0 41 33 A14 14 0 1 1 30 7Z"/>`,
  ironSkin: `<g ${S} stroke-width="3.2"><path d="M24 6 L39 12 Q39 32 24 42 Q9 32 9 12Z"/><path d="M24 14 V34 M16 22 H32" opacity=".6"/></g>`,
  mend: `<g ${S} stroke-width="4"><path d="M24 11 V37 M11 24 H37"/></g>`,
  // Biến thể chiêu
  crescentSplit: `<g ${F}><path d="M8 10 Q22 13 22 24 Q22 35 8 38 Q16 32 16 24 Q16 16 8 10Z" opacity=".55"/>
    <path d="M20 6 Q38 10 38 24 Q38 38 20 42 Q31 34 31 24 Q31 14 20 6Z"/></g>`,
  afterimage: `<g ${S} stroke-width="3"><circle cx="30" cy="13" r="4" ${F}/><path d="M30 18 L27 30 L32 40 M27 30 L21 34"/>
    <path d="M16 13 m-4 0 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0 M16 18 L13 30 L18 40" stroke-dasharray="2.5 3" opacity=".6"/></g>`,
  shadowStep: `<g ${S} stroke-width="3.2"><path d="M26 12 L38 24 L26 36"/><path d="M16 12 L28 24 L16 36" opacity=".65"/><path d="M6 12 L18 24 L6 36" opacity=".35"/></g>`,
  pursuitChain: `<g ${S} stroke-width="3"><rect x="5" y="17" width="20" height="13" rx="6.5" transform="rotate(-25 15 24)"/>
    <rect x="23" y="17" width="20" height="13" rx="6.5" transform="rotate(-25 33 24)"/></g>`,
  whirlStorm: `<g ${S} stroke-width="3"><path d="M24 24 m0 -3 a3 3 0 1 1 -3 3 a7 7 0 0 1 7 -7 a10 10 0 0 1 10 10 a14 14 0 0 1 -14 14 a17 17 0 0 1 -17 -17"/></g>`,
  executioner: `<g ${S} stroke-width="3"><circle cx="24" cy="24" r="13"/><path d="M24 5 V15 M24 33 V43 M5 24 H15 M33 24 H43"/></g><circle cx="24" cy="24" r="3.5" ${F}/>`,
  backstabber: `<g ${S} stroke-width="3.2"><path d="M24 6 L29 30 L24 35 L19 30Z"/><path d="M15 31 H33 M24 35 V42"/></g>`,
  finisherWave: `<g ${S} stroke-width="3.2"><path d="M8 34 Q24 6 40 34"/><path d="M14 38 Q24 20 34 38" opacity=".6"/></g>`,
  longEclipse: `<circle cx="24" cy="24" r="15" ${F} opacity=".9"/><circle cx="29" cy="21" r="13" fill="#0b0d14"/>
    <g ${S} stroke-width="2"><circle cx="24" cy="24" r="20" stroke-dasharray="3 4"/></g>`,
  // Vòng nguyên tố
  orb_fire: `<path ${F} d="M24 6 C26 14 34 17 34 28 a10 10 0 0 1 -20 0 C14 22 18 19 19 14 C21 19 23 20 24 21 C26 16 25 11 24 6Z"/>`,
  orb_ice: `<g ${S} stroke-width="3"><path d="M24 6 V42 M8.4 15 L39.6 33 M8.4 33 L39.6 15"/><path d="M19 9 L24 13 L29 9 M19 39 L24 35 L29 39" stroke-width="2.4"/></g>`,
  orb_lightning: `<path ${F} d="M27 5 L12 27 H22 L19 43 L36 19 H26Z"/>`,
  orb_poison: `<path ${F} d="M24 9 C19 18 15 23 15 29 a9 9 0 0 0 18 0 C33 23 29 18 24 9Z"/>
    <g ${S} stroke-width="2.4"><circle cx="37" cy="12" r="3"/><circle cx="11" cy="16" r="2.2"/></g>`,
  orb_shadow: `<circle cx="24" cy="24" r="11" ${F}/><g ${S} stroke-width="2.6"><circle cx="24" cy="24" r="17" stroke-dasharray="5 4"/></g>`,
};

const CATEGORY_GLYPH: Record<string, string> = {
  variant: REWARD_GLYPHS.crescentSplit!,
  orb: `<circle cx="24" cy="24" r="10" ${F}/>`,
  stat: REWARD_GLYPHS.vitality!,
};

/** SVG đầy đủ của biểu tượng phần thưởng. Không biết id thì lấy hình chung theo nhóm. */
export function rewardIconSvg(id: string, category = "stat"): string {
  const inner = REWARD_GLYPHS[id] ?? CATEGORY_GLYPH[category] ?? CATEGORY_GLYPH.stat!;
  return `<svg viewBox="0 0 48 48" aria-hidden="true">${inner}</svg>`;
}

/** Trăng khuyết đỏ dùng thay ngôi sao chấm điểm. Màu do CSS (.nst-star, .nst-star.on). */
export const CRESCENT_SVG = `<svg viewBox="0 0 48 48" class="nst-star-svg" aria-hidden="true">
  <path d="M30 5 A19 19 0 1 0 43 35 A15 15 0 1 1 30 5Z"/></svg>`;

/** Dấu loại phòng trong viên chỉ báo: tinh anh là hai lưỡi bắt chéo, boss là trăng máu có nanh. */
export const ROOM_MARKS: Record<string, string> = {
  elite: `<svg viewBox="0 0 48 48" aria-hidden="true"><g ${S} stroke-width="5"><path d="M10 38 L36 10 M38 38 L12 10"/></g></svg>`,
  boss: `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="22" r="16" ${F}/>
    <path d="M15 32 L19 42 L22 33 M33 32 L29 42 L26 33" fill="currentColor"/></svg>`,
};

/**
 * Trăng Huyết Nguyệt dùng làm thanh nạp: bóng tối trượt dần ra khỏi đĩa trăng đỏ,
 * từ trăng non (rỗng) tới trăng tròn (đầy). Vòng ngoài là tiến độ chính xác.
 */
export const MOON_SVG = `<svg viewBox="0 0 100 100" class="nst-moon">
  <defs>
    <radialGradient id="nst-moon-grad" cx="42%" cy="40%" r="65%">
      <stop offset="0" stop-color="#ff6a6a"/><stop offset=".55" stop-color="#c0142c"/>
      <stop offset="1" stop-color="#5c0914"/></radialGradient>
    <clipPath id="nst-moon-clip"><circle cx="50" cy="50" r="36"/></clipPath>
  </defs>
  <circle cx="50" cy="50" r="46" class="nst-moon-track"/>
  <circle cx="50" cy="50" r="46" class="nst-moon-ring" pathLength="100"
    transform="rotate(-90 50 50)"/>
  <circle cx="50" cy="50" r="36" fill="url(#nst-moon-grad)"/>
  <g clip-path="url(#nst-moon-clip)">
    <circle class="nst-moon-shadow" cx="50" cy="50" r="37" fill="#0b0d14"/>
  </g>
  <circle cx="50" cy="50" r="36" fill="none" stroke="#e0384a66" stroke-width="1.5"/>
</svg>`;
