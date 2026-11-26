import { describe, expect, it } from "vitest";
import { KIND_TRAUMA, NEW_KINDS, WARN_COLORS } from "./hazardKinds";
import { PROP, RAMP_PAGES } from "./rampSprites";

describe("bẫy Phase 4", () => {
  it("đủ sáu khóa hình ảnh của bản mô tả chung", () => {
    expect([...NEW_KINDS].sort()).toEqual(["bloat", "crystal", "quake", "shadow", "spore", "tide"]);
    for (const k of NEW_KINDS) expect(KIND_TRAUMA[k]).toBeGreaterThan(0);
  });

  it("vòng báo mỗi loại một màu, đều thuộc họ đỏ", () => {
    const seen = new Set<string>();
    for (const c of Object.values(WARN_COLORS)) {
      expect(c.r).toBeGreaterThanOrEqual(0.85);
      expect(c.r).toBeGreaterThan(c.g * 2);
      expect(c.r).toBeGreaterThan(c.b * 2.5);
      seen.add(`${c.r},${c.g},${c.b}`);
    }
    expect(seen.size).toBe(Object.keys(WARN_COLORS).length);
  });

  it("ô props nằm trong lưới 4x4, không trùng", () => {
    const cells = Object.values(PROP);
    expect(new Set(cells).size).toBe(cells.length);
    for (const c of cells) expect(c).toBeLessThan(16);
    expect(Object.values(RAMP_PAGES).every((f) => f.endsWith(".webp"))).toBe(true);
  });
});
