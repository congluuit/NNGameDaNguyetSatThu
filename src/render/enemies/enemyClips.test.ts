import { describe, expect, it } from "vitest";
import { attackClipKey, attackPlayback, clipChain, pickClipKey, strikeSeconds } from "./enemyClips";

describe("chọn clip quái", () => {
  it("clip riêng của đòn đứng trước clip theo trạng thái", () => {
    const has = (k: string): boolean => k === "windup" || k === "strike" || k === attackClipKey("roar", "windup");
    expect(pickClipKey(has, "windup", "roar")).toBe(attackClipKey("roar", "windup"));
    // Đòn roar không có clip strike riêng: dùng tiếp clip windup của chính nó.
    expect(pickClipKey(has, "strike", "roar")).toBe(attackClipKey("roar", "windup"));
    // Đòn khác không khai báo gì: rơi về clip theo trạng thái.
    expect(pickClipKey(has, "strike", "sweep")).toBe("strike");
    expect(pickClipKey(has, "idle", "roar")).toBeUndefined();
  });

  it("trạng thái không phải pha đòn thì bỏ qua attackId", () => {
    expect(clipChain("chase", "sweep")).toEqual(["move", "idle"]);
  });

  it("clip liền từ gồng tới ra đòn tách tại strikeAt", () => {
    const d: [number, number, number] = [1, 0.2, 0.6];
    const w = attackPlayback(0, [0, 1, 2], 2, 0.5, d);
    expect(w.speed).toBeCloseTo(0.5);
    const s = attackPlayback(1, [0, 1, 2], 2, 0.5, d);
    expect(s.startSec).toBeCloseTo(0.5);
    expect(s.speed).toBeCloseTo(1.5 / 0.8);
  });

  it("strikeAt dạng tỉ lệ đổi ra giây theo độ dài clip, dạng cũ giữ nguyên", () => {
    expect(strikeSeconds(0.5, "fraction", 2.4)).toBeCloseTo(1.2);
    expect(strikeSeconds(1.4, "fraction", 2)).toBeCloseTo(2);
    expect(strikeSeconds(0.57, undefined, 2.4)).toBe(0.57);
    expect(strikeSeconds(0.5, "fraction", undefined)).toBe(0.5);
  });

  it("clip ra đòn riêng trải đều trên các pha nó phủ", () => {
    const d: [number, number, number] = [1, 0.5, 0.5];
    const s = attackPlayback(1, [1, 2], 1.5, 0.3, d);
    expect(s.startSec).toBe(0);
    expect(s.speed).toBeCloseTo(1.5);
    const w = attackPlayback(0, [0], 2, 0.3, d);
    expect(w.speed).toBeCloseTo(2);
  });
});
