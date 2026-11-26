import { describe, expect, it } from "vitest";

/*
 * Canh ranh giới kiến trúc: sim và data không được kéo Babylon, DOM hay các tầng hiển thị vào.
 * (Ngoài ra tsconfig.sim.json kiểm tra kiểu không có lib DOM.)
 */
const sources = import.meta.glob(["/src/sim/**/*.ts", "/src/data/**/*.ts", "!**/*.test.ts"], {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

const FORBIDDEN_IMPORT = /from\s+["'](@babylonjs\/[^"']*|[^"']*\/(render|vfx|audio|ui|input|net|meta|game|debug)\/[^"']*)["']/;
const FORBIDDEN_GLOBAL = /\b(window|document|navigator|localStorage|performance|requestAnimationFrame|Math\.random|Date\.now)\b/;

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
}

describe("ranh giới sim", () => {
  it("tìm thấy file nguồn để kiểm tra", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(5);
  });

  for (const [path, raw] of Object.entries(sources)) {
    it(`${path} không import tầng hiển thị và không dùng API trình duyệt`, () => {
      const code = stripComments(raw);
      expect(code).not.toMatch(FORBIDDEN_IMPORT);
      expect(code).not.toMatch(FORBIDDEN_GLOBAL);
    });
  }
});
