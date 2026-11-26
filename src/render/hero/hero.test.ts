import { describe, expect, it } from "vitest";
import { HERO_CLIP_EVENTS } from "./clipEvents";
import { poseAt } from "./clipKeys";
import { ATTACK_CLIPS } from "./clipsAttack";
import { MOVE_CLIPS } from "./clipsMove";
import { type V3, ik2, len, qmap, qrot, sub } from "./poseMath";

const CLIPS = [...MOVE_CLIPS, ...ATTACK_CLIPS];

describe("toán tư thế", () => {
  it("IK hai đoạn tới đúng đích trong tầm với", () => {
    const k = ik2([0, 0, 0], [0.3, -0.2, 0.1], 0.26, 0.27, [0, 0, -1]);
    expect(len(sub(k.end, [0.3, -0.2, 0.1]))).toBeLessThan(1e-6);
    expect(len(sub(k.mid, [0, 0, 0]))).toBeCloseTo(0.26, 6);
  });

  it("qmap đưa trục chính về đúng hướng đích", () => {
    const a1: V3 = [0.2, -0.7, 0.4];
    const q = qmap([0, 1, 0], [1, 0, 0], a1, [0, 0, 1]);
    const r = qrot(q, [0, 1, 0]);
    const n = len(a1);
    expect(r[0]).toBeCloseTo(a1[0] / n, 6);
    expect(r[1]).toBeCloseTo(a1[1] / n, 6);
    expect(r[2]).toBeCloseTo(a1[2] / n, 6);
  });
});

describe("dữ liệu clip", () => {
  for (const clip of CLIPS) {
    it(`${clip.name} có bảng sự kiện khớp thời lượng`, () => {
      const ev = HERO_CLIP_EVENTS[clip.name];
      expect(ev).toBeDefined();
      expect(ev!.duration).toBeCloseTo(clip.duration, 3);
      expect(ev!.loop).toBe(clip.loop);
      expect(ev!.windupEnd).toBeLessThanOrEqual(ev!.strikeEnd);
      expect(ev!.cancelFrom).toBeLessThanOrEqual(clip.duration);
      for (const h of ev!.hits) {
        expect(h.start).toBeLessThan(h.end);
        expect(h.end).toBeLessThanOrEqual(clip.duration + 1e-9);
        expect(h.blades.length).toBeGreaterThan(0);
      }
    });

    if (clip.keys) {
      it(`${clip.name} có khóa đầu ở 0 và khóa cuối ở cuối clip`, () => {
        const keys = clip.keys!;
        expect(keys[0]!.t).toBe(0);
        expect(keys[keys.length - 1]!.t).toBeCloseTo(clip.duration, 6);
        for (let i = 1; i < keys.length; i++) expect(keys[i]!.t).toBeGreaterThan(keys[i - 1]!.t);
      });
    }

    it(`${clip.name} quay mặt về hướng trước ở đầu và cuối clip`, () => {
      const a = poseAt(clip, 0);
      const b = poseAt(clip, clip.duration);
      expect(((a.spin % 360) + 360) % 360).toBeCloseTo(0, 6);
      expect(((b.spin % 360) + 360) % 360).toBeCloseTo(0, 6);
      if (clip.loop) expect(b.hipsOff[1]).toBeCloseTo(a.hipsOff[1], 6);
    });
  }

  it("các đòn tấn công dùng cả hai kiếm", () => {
    for (const clip of ATTACK_CLIPS) {
      const hits = HERO_CLIP_EVENTS[clip.name]!.hits;
      expect(hits.some((h) => h.blades.includes("l") && h.blades.includes("r"))).toBe(true);
    }
  });
});
