import { describe, expect, it } from "vitest";
import { QUALITY_PRESETS, hardwareScalingFor, parseQuality, renderPixelRatio } from "./quality";

describe("mức chất lượng", () => {
  it("low vẽ ở 0,7 lần mật độ điểm ảnh, có chặn hai đầu", () => {
    expect(renderPixelRatio("low", 2)).toBeCloseTo(1.4);
    expect(renderPixelRatio("low", 3)).toBe(1.5);
    expect(renderPixelRatio("low", 1)).toBe(0.75);
  });

  it("mid theo mật độ của máy, trần 2", () => {
    expect(renderPixelRatio("mid", 1)).toBe(1);
    expect(renderPixelRatio("mid", 3)).toBe(2);
  });

  it("high trần 2,5 và không thấp hơn 1", () => {
    expect(renderPixelRatio("high", 3)).toBe(2.5);
    expect(renderPixelRatio("high", 0.5)).toBe(1);
  });

  it("devicePixelRatio hỏng thì coi là 1", () => {
    expect(renderPixelRatio("mid", 0)).toBe(1);
    expect(renderPixelRatio("mid", Number.NaN)).toBe(1);
  });

  it("mức co giãn là nghịch đảo", () => {
    expect(hardwareScalingFor("mid", 2)).toBeCloseTo(0.5);
  });

  it("bóng theo mức, đọc chuỗi", () => {
    expect(QUALITY_PRESETS.low.shadow).toBe("off");
    expect(QUALITY_PRESETS.mid.shadow).toBe("disc");
    expect(QUALITY_PRESETS.high.shadow).toBe("high");
    expect(parseQuality("high")).toBe("high");
    expect(parseQuality("ultra")).toBeNull();
  });
});
