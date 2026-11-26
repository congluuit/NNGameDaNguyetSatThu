/**
 * Ảnh vẽ tay (GPT image, xử lý bằng tools/ui/process_ui_art.py) cho màn Trang bị và màn Nguyệt Ấn:
 *   equip_icons.webp   18 món đồ, lưới 6 cột (theo EQUIP_SLOTS) x 3 hàng, ô 160, có màu.
 *   sigil_glyphs.webp  18 ký hiệu nút ấn, lưới 6 x 3 đọc theo hàng, trắng có alpha (dùng làm mask, tô bằng CSS).
 *   sigil_board.webp   vòng ấn nền bảng Nguyệt Ấn, trắng có alpha.
 *   hero_ink.webp      Dạ Liêm nét mực, trắng có alpha, nền giữa màn Trang bị.
 * Ảnh nạp xong mới gắn lớp nst-art-* lên <html> để CSS bật ảnh. Chưa nạp hoặc lỗi thì giữ biểu tượng SVG cũ,
 * nên món đồ hay nút ấn mới chưa có ảnh vẫn hiện đúng.
 */
import "./art.css";
import { EQUIPS, EQUIP_SLOTS } from "../../data/equipment";

const BASE = import.meta.env.BASE_URL ?? "/";
const DIR = `${BASE}assets/ui/`;

type ArtKey = "items" | "glyphs" | "board" | "hero";

const FILES: Record<ArtKey, string> = {
  items: "equip_icons.webp",
  glyphs: "sigil_glyphs.webp",
  board: "sigil_board.webp",
  hero: "hero_ink.webp",
};

/** Món thứ mấy trong ô của nó (hàng của ảnh). Cột là vị trí ô trong EQUIP_SLOTS. */
const ITEM_ROW: Record<string, number> = {
  moonSickles: 0,
  bloodFangs: 1,
  shardEdge: 2,
  shadeHood: 0,
  boneMask: 1,
  wardenHelm: 2,
  nightMail: 0,
  rootBark: 1,
  tideCoat: 2,
  clawWraps: 0,
  inkGrips: 1,
  shadowBinds: 2,
  silentSteps: 0,
  marshBoots: 1,
  crystalTreads: 2,
  moonShard: 0,
  debtCoin: 1,
  bellShard: 2,
};

/** Thứ tự ô trong sigil_glyphs.webp (đọc theo hàng). Ô 18 (trăng vỡ) để dành. */
const GLYPH_ORDER = [
  "core", "atk1", "atk2", "atk3", "atk4", "def1",
  "def2", "def3", "vit1", "vit2", "vit3", "rec1",
  "rec2", "rec3", "spc1", "spc2", "spc3",
];

let started = false;

/** Nạp trước các tấm ảnh (gọi lúc dựng màn, gọi nhiều lần không sao). */
export function preloadArt(): void {
  if (started || typeof document === "undefined") return;
  started = true;
  const root = document.documentElement;
  for (const key of Object.keys(FILES) as ArtKey[]) {
    // Phải là đường dẫn tuyệt đối: url() tương đối trong biến CSS được trình duyệt giải theo thư mục của tệp CSS
    // dùng biến (bản build là assets/index-*.css), thành assets/assets/ui/... và lỗi 404. Bản dev không lộ lỗi
    // này vì CSS nằm trong thẻ <style> của trang.
    const url = new URL(DIR + FILES[key], document.baseURI).href;
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      root.style.setProperty(`--nst-art-${key}`, `url("${url}")`);
      root.classList.add(`nst-art-${key}`);
    };
    img.src = url;
  }
}

/** Thẻ ảnh món đồ đặt trong ô tròn (CSS .nst-art-item), rỗng nếu món chưa có ảnh. */
export function itemArtHtml(defId: string): string {
  preloadArt();
  const def = EQUIPS[defId];
  const row = ITEM_ROW[defId];
  if (!def || row === undefined) return "";
  const col = EQUIP_SLOTS.indexOf(def.slot);
  return `<i class="nst-art-item" style="--ax:${col};--ay:${row}" aria-hidden="true"></i>`;
}

/** Thẻ ký hiệu nút ấn (CSS .nst-art-glyph, tô bằng currentColor), rỗng nếu nút chưa có ảnh. */
export function glyphArtHtml(nodeId: string): string {
  preloadArt();
  const i = GLYPH_ORDER.indexOf(nodeId);
  if (i < 0) return "";
  return `<i class="nst-art-glyph" style="--gx:${i % 6};--gy:${Math.floor(i / 6)}" aria-hidden="true"></i>`;
}
