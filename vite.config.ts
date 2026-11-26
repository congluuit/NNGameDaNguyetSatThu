import basicSsl from "@vitejs/plugin-basic-ssl";
import { defineConfig } from "vitest/config";
import { swRevisions } from "./tools/build/swRevisions.mjs";

// `npm run dev:lan` (mode "lan"): phục vụ HTTPS tự ký cho cả mạng LAN, để điện thoại cùng Wi-Fi mở được
// và dùng được camera quét QR co-op (trình duyệt chỉ cho camera ở https hoặc localhost).
export default defineConfig(({ mode }) => ({
  base: "./",
  // swRevisions: điền mã bản build và bảng băm tệp vào dist/sw.js để bản deploy mới tự cập nhật (public/sw.js).
  plugins: mode === "lan" ? [basicSsl({ name: "nanosatthu-lan" }), swRevisions()] : [swRevisions()],
  build: {
    target: "es2022",
    sourcemap: true,
    // Babylon.js gom vào một chunk lớn có chủ đích (game tải một lần rồi chạy offline).
    chunkSizeWarningLimit: 4096,
  },
  server: {
    port: 5173,
  },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
}));
