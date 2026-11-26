import { describe, expect, it } from "vitest";
import { CHAPTERS } from "../data/chapters";
import { MusicPlayer, trackForStage } from "./music";

describe("nhạc nền", () => {
  it("chọn nhạc theo chủ đề chapter của stage", () => {
    for (const ch of CHAPTERS) {
      for (const stageId of ch.stages) expect(trackForStage(stageId), stageId).toBe(ch.theme);
    }
  });

  it("stage lạ hoặc rỗng (sân thử) dùng nhạc rừng", () => {
    expect(trackForStage("")).toBe("forest");
    expect(trackForStage("khong-co")).toBe("forest");
  });

  it("không có AudioContext thì mọi lệnh đều im lặng, không ném lỗi", () => {
    const m = new MusicPlayer(null, "/assets/music/");
    expect(() => {
      m.setVolume(0.5);
      m.setDuck(0.3, 1);
      m.play("camp");
      m.prefetch("boss");
      m.play(null);
      m.dispose();
    }).not.toThrow();
    expect(m.playing).toBeNull();
  });
});
