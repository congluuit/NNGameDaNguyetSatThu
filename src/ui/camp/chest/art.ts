/**
 * Ảnh rương vẽ bằng GPT image (tách nền bằng tools/ui/process_chest_art.py) và "sân khấu" đặt rương:
 *   chest_closed.webp, chest_open.webp  cùng khung 512x534, đáy chân và tâm thân rương trùng nhau,
 *   nên đổi ảnh đóng sang mở tại chỗ không nhảy hình.
 * Đường dẫn ảnh là tuyệt đối (new URL theo document.baseURI) và gắn bằng thẻ img, không qua url() trong biến CSS:
 * ở bản build biến CSS chứa đường dẫn tương đối bị tính theo thư mục file css và lỗi 404.
 * Ảnh chưa nạp được thì sân khấu giữ ấn tròn SVG cũ (lớp has-art chỉ gắn khi ảnh đóng nạp xong).
 */
import { CAMP_ICONS } from "../campIcons";

export type ChestArtKind = "closed" | "open";

const BASE = import.meta.env.BASE_URL ?? "/";

export function chestArtUrl(kind: ChestArtKind): string {
  const path = `${BASE}assets/ui/chest_${kind}.webp`;
  try {
    return new URL(path, document.baseURI).href;
  } catch {
    return path;
  }
}

let ready: Promise<boolean> | null = null;

/** Nạp trước hai ảnh rương (một lần). Kết quả: ảnh đóng nạp được chưa. */
export function loadChestArt(): Promise<boolean> {
  if (ready) return ready;
  const one = (kind: ChestArtKind): Promise<boolean> =>
    new Promise<boolean>((resolve) => {
      if (typeof Image === "undefined") {
        resolve(false);
        return;
      }
      const img = new Image();
      img.decoding = "async";
      img.onload = () => resolve(true);
      img.onerror = () => resolve(false);
      img.src = chestArtUrl(kind);
    });
  ready = Promise.all([one("closed"), one("open")]).then(([closed]) => closed);
  return ready;
}

/** Số đốm tàn lửa bay lên quanh rương (CSS tự chạy, chỉ là trang trí). */
const EMBERS = 7;

/**
 * Sân khấu rương: tia sáng xoay, quầng, bệ sáng dưới chân, rương (hai ảnh chồng nhau và ấn dự phòng),
 * đốm tàn lửa. Lớp trên gốc: has-art (ảnh đã nạp), opened (hiện ảnh mở), charging, burst, backdrop.
 * Màu sáng đặt bằng biến --glow trên gốc.
 */
export function chestStageHtml(extraClass = ""): string {
  let embers = "";
  for (let i = 0; i < EMBERS; i++) {
    // Lệch vị trí, nhịp, độ trễ theo chỉ số để các đốm không bay đều tăm tắp.
    const x = ((i * 37) % 90) + 5;
    const d = (2.6 + ((i * 0.73) % 1.8)).toFixed(2);
    const delay = ((i * 0.61) % 3).toFixed(2);
    embers += `<i style="--ex:${x}%;--ed:${d}s;--edl:-${delay}s"></i>`;
  }
  return `<div class="nst-ch-stage ${extraClass}">
      <i class="nst-ch-rays" aria-hidden="true"></i>
      <i class="nst-ch-halo" aria-hidden="true"></i>
      <i class="nst-ch-pedestal" aria-hidden="true"></i>
      <div class="nst-ch-box">
        <img class="nst-ch-img closed" alt="" draggable="false" src="${chestArtUrl("closed")}">
        <img class="nst-ch-img open" alt="" draggable="false" src="${chestArtUrl("open")}">
        <span class="nst-ch-fallback" aria-hidden="true">${CAMP_ICONS.chestMoon}</span>
      </div>
      <span class="nst-ch-embers" aria-hidden="true">${embers}</span>
    </div>`;
}

/**
 * Đặt màu sáng của sân khấu: --glow (đặc) và --glow-soft (cùng màu, alpha 0,45). Tính sẵn rgba ở đây thay vì
 * color-mix trong CSS: vài trình duyệt vẽ sai màu color-mix trong gradient và drop-shadow.
 */
export function setStageGlow(stage: HTMLElement, hex: string): void {
  stage.style.setProperty("--glow", hex);
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m || !m[1]) return;
  const n = parseInt(m[1], 16);
  stage.style.setProperty("--glow-soft", `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, 0.45)`);
}

/** Gắn lớp has-art lên sân khấu khi ảnh đóng nạp được. */
export function mountChestArt(stage: HTMLElement): void {
  void loadChestArt().then((ok) => {
    if (ok) stage.classList.add("has-art");
  });
}
