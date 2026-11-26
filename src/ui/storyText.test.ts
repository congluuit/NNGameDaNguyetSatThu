import { describe, expect, it } from "vitest";
import { CODEX_ENEMIES } from "../data/codex";
import { STAGES } from "../data/stages";
import { enemyLabel, initialOf, memoryById, memoryTitle, stageBossArchetype, storyFallbackName } from "./storyText";

describe("chữ dữ liệu Phase 4", () => {
  it("mỗi stage có boss trong codex", () => {
    for (const id of Object.keys(STAGES)) {
      const a = stageBossArchetype(id);
      expect(a, id).not.toBe("");
      expect(enemyLabel(a), id).not.toBe("");
    }
  });

  it("tên quái (tiếng Việt) lấy từ codex", () => {
    for (const e of CODEX_ENEMIES) expect(enemyLabel(e.id)).toBe(e.name);
  });

  it("tên thay của tranh truyện và mảnh ký ức không rỗng", () => {
    expect(storyFallbackName("prologue")).toBe("Mở đầu");
    expect(storyFallbackName("ch2Intro")).toContain("2");
    const m = memoryById("m1-e1");
    expect(m).toBeDefined();
    if (m) expect(memoryTitle(m).length).toBeGreaterThan(0);
  });

  it("chữ cái đầu viết hoa", () => {
    expect(initialOf("mộc ma")).toBe("M");
    expect(initialOf("")).toBe("?");
  });
});
