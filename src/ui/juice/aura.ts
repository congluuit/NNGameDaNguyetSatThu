/**
 * Hào quang theo độ hiếm cho ô đồ (thẻ hiếm có quầng sáng màu phía sau, đồ cao cấp lóe sáng).
 * Trả về chuỗi HTML chèn vào trong ô; ô chứa phải có lớp AURA_HOST (tạo lớp xếp chồng riêng để quầng nằm
 * sau biểu tượng mà không chui xuống dưới nền của khung cha).
 *
 * - Thường, Tốt: không có gì.
 * - Hiếm: vệt sáng lướt qua chậm.
 * - Sử thi: quầng tím thở, vài đốm sáng nhấp nháy, vệt sáng lướt.
 * - Huyền thoại: quầng vàng thở, tia sáng xoay chậm phía sau, đốm sáng, vệt sáng lướt.
 */
import type { Rarity } from "../../data/equipment";

export const AURA_HOST = "nst-aura-host";

/** Lệch pha vệt sáng theo seed để cả túi đồ không lóe cùng lúc như một khối. */
function delayStyle(seed: number): string {
  const d = ((Math.abs(Math.round(seed)) * 0.618) % 1) * 3.4;
  return ` style="--jd:-${d.toFixed(2)}s"`;
}

export function auraHtml(rarity: Rarity, seed = 0): string {
  switch (rarity) {
    case "rare":
      return `<i class="nst-shine slow" aria-hidden="true"${delayStyle(seed)}></i>`;
    case "epic":
      return `<i class="nst-aura epic" aria-hidden="true"></i><i class="nst-shine" aria-hidden="true"${delayStyle(seed)}></i>`;
    case "legend":
      return `<i class="nst-aura legend" aria-hidden="true"><i class="nst-rays"></i></i><i class="nst-shine" aria-hidden="true"${delayStyle(seed)}></i>`;
    default:
      return "";
  }
}

/** Độ hiếm có hào quang (để thêm AURA_HOST khi cần). */
export function hasAura(rarity: Rarity): boolean {
  return rarity === "rare" || rarity === "epic" || rarity === "legend";
}
