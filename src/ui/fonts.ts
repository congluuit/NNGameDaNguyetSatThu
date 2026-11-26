// Font của game, đóng gói kèm bản build để chạy offline và giống nhau trên mọi máy (Android không có Palatino,
// iOS không có Segoe). Vai trò từng font và token dùng chung nằm ở typography.css.
//
// - Chữ viết tay nét mực (tiêu đề, tên, con số, nút, nhãn ngắn): Shantell Sans bản biến thiên, trục độ đậm
//   và trục INFM (độ "viết tay"). File infm gồm hai trục đó, không kèm trục nảy và giãn chữ để nhẹ hơn.
// - Chữ đọc (mô tả, hội thoại, đoạn dài): Be Vietnam Pro, đủ dấu tiếng Việt và rõ nét ở cỡ nhỏ.
//   Chỉ nạp tập ký tự latin và vietnamese, đúng các độ đậm đang dùng.
import "@fontsource-variable/shantell-sans/infm.css";
import "@fontsource/be-vietnam-pro/latin-400.css";
import "@fontsource/be-vietnam-pro/vietnamese-400.css";
import "@fontsource/be-vietnam-pro/latin-600.css";
import "@fontsource/be-vietnam-pro/vietnamese-600.css";
import "@fontsource/be-vietnam-pro/latin-800.css";
import "@fontsource/be-vietnam-pro/vietnamese-800.css";
import "./typography.css";

/** Họ chữ viết tay cho chỗ vẽ bằng canvas (số sát thương). Khớp --font-hand trong typography.css. */
export const HAND_FONT = `"Shantell Sans Variable", "Be Vietnam Pro", "Arial Black", sans-serif`;

// Canvas không tự kích hoạt tải web font như DOM: nạp sẵn phần chữ số để số sát thương đầu tiên đã đúng font.
if (typeof document !== "undefined" && document.fonts) {
  void document.fonts.load(`800 24px ${HAND_FONT}`, "0123456789").catch(() => {});
}
