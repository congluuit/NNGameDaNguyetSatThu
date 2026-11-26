#!/usr/bin/env bash
# Chạy game trên macOS (bấm đúp file này) hoặc Linux (bash play.command).
# Build bản phát hành rồi mở bằng vite preview. Cổng bận thì Vite tự chuyển sang cổng khác.
cd "$(dirname "$0")" || exit 1

echo
echo "  =============================================="
echo "    Nguyệt Dạ Sát Thủ - chạy game trên máy này"
echo "  =============================================="
echo

if ! command -v node >/dev/null 2>&1; then
  echo "  [!] Chưa có Node.js. Hãy cài bản LTS tại https://nodejs.org rồi chạy lại file này."
  echo "      Node.js is not installed. Install the LTS version from https://nodejs.org and run this file again."
  (command -v open >/dev/null && open "https://nodejs.org") || true
  read -r -p "  Nhấn Enter để đóng..." _
  exit 1
fi

fail() {
  echo
  echo "  [!] Có lỗi ở bước trên. Chụp màn hình cửa sổ này để hỏi tác giả."
  read -r -p "  Nhấn Enter để đóng..." _
  exit 1
}

if [ ! -d node_modules ]; then
  echo "  [1/3] Cài thư viện lần đầu, chờ một chút..."
  npm install --no-audit --no-fund || fail
else
  echo "  [1/3] Thư viện đã có sẵn."
fi

echo "  [2/3] Build game..."
npx vite build --logLevel warn || fail

echo "  [3/3] Mở game trong trình duyệt. Cổng đang bận thì tự chuyển sang cổng khác."
echo "        Điện thoại, iPad cùng Wi-Fi: mở địa chỉ \"Network\" in bên dưới bằng Safari."
echo "        Đóng cửa sổ này hoặc bấm Ctrl+C để tắt game."
echo
npx vite preview --open --host --port 4173
