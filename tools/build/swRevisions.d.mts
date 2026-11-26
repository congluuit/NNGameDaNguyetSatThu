import type { Plugin } from "vite";

/** Điền mã bản build và bảng băm tệp vào dist/sw.js, ghi dist/version.json (xem swRevisions.mjs). */
export function swRevisions(): Plugin;
