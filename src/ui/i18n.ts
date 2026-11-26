/*
 * Đa ngôn ngữ cho ui. Tiếng Việt là ngôn ngữ gốc: mỗi module ui đăng ký bảng chuỗi của mình bằng
 * registerStrings, gọi t("khóa") để lấy chuỗi. Thiếu bản dịch thì rơi về tiếng Việt, thiếu nữa thì trả khóa.
 * Tên và mô tả nằm trong src/data (phần thưởng, trait, trang bị, nút ấn...) vốn viết bằng tiếng Việt:
 * dùng tData để lấy bản dịch theo khóa "data.<loại>.<id>.<trường>", thiếu thì trả chuỗi gốc trong data.
 */

export type Lang = "vi" | "en";

type Dict = Record<string, string>;

const tables: Record<Lang, Dict> = { vi: {}, en: {} };
const listeners = new Set<(lang: Lang) => void>();
let current: Lang = "vi";

/** Đăng ký (gộp thêm) chuỗi cho một ngôn ngữ. Gọi ở đầu module, trước khi dựng DOM. */
export function registerStrings(lang: Lang, dict: Dict): void {
  Object.assign(tables[lang], dict);
}

export function getLang(): Lang {
  return current;
}

export function setLang(lang: Lang): void {
  if (lang === current) return;
  current = lang;
  document.documentElement.lang = lang;
  for (const fn of Array.from(listeners)) fn(lang);
}

/** Gọi fn mỗi khi đổi ngôn ngữ, để màn đang mở vẽ lại chữ. Trả về hàm hủy đăng ký. */
export function onLangChange(fn: (lang: Lang) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Thay {tên} trong chuỗi bằng giá trị trong params. */
function fill(s: string, params?: Record<string, string | number>): string {
  if (!params) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}

/** Chuỗi theo khóa ở ngôn ngữ hiện tại. */
export function t(key: string, params?: Record<string, string | number>): string {
  const s = tables[current][key] ?? tables.vi[key] ?? key;
  return fill(s, params);
}

/** Chuỗi của dữ liệu game: bản dịch nếu có, không thì fallback (chuỗi tiếng Việt trong src/data). */
export function tData(kind: string, id: string, field: string, fallback: string): string {
  if (current === "vi") return fallback;
  return tables[current][`data.${kind}.${id}.${field}`] ?? fallback;
}
