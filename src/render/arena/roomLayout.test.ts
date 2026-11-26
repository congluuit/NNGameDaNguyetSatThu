import { describe, expect, it } from "vitest";
import type { ChapterTheme } from "../../data/chapters";
import type { RoomKind } from "../../data/stages";
import { EDGE_LOW_KINDS, GATE_HALF_GAP, NEAR_SIDE_MAX_H, layoutRoom, type Prop } from "./roomLayout";

const KINDS: RoomKind[] = ["normal", "elite", "boss"];
const THEMES: ChapterTheme[] = ["forest", "crystal", "sunken"];

/** Độ lấn vào trong sân của một điểm (dương là nằm trong vùng chơi). */
function depthInside(x: number, z: number, H: number): number {
  return H - Math.max(Math.abs(x), Math.abs(z));
}

function footprint(p: Prop): number {
  // Đoạn tường chạy dọc mép sân: chỉ bề dày lấn về phía sân.
  if (p.kind === "wall") return Math.min(p.w, p.d) / 2;
  return Math.max(p.w, p.d) / 2;
}

describe("bố cục phòng", () => {
  it("cùng tham số thì cùng kết quả, khác variant thì khác", () => {
    const a = layoutRoom(15, 7, "normal");
    const b = layoutRoom(15, 7, "normal");
    const c = layoutRoom(15, 8, "normal");
    expect(a).toEqual(b);
    expect(JSON.stringify(a.props)).not.toEqual(JSON.stringify(c.props));
  });

  it("khác chủ đề thì khác bố cục, mặc định là forest", () => {
    expect(layoutRoom(15, 7, "normal")).toEqual(layoutRoom(15, 7, "normal", "forest"));
    const f = layoutRoom(15, 7, "normal", "forest");
    const s = layoutRoom(15, 7, "normal", "sunken");
    expect(f.theme).toBe("forest");
    expect(s.theme).toBe("sunken");
    expect(f.props.some((p) => p.kind === "tree")).toBe(true);
    expect(s.props.some((p) => p.kind === "tree")).toBe(false);
    expect(s.props.some((p) => p.kind === "puddle")).toBe(true);
  });

  for (const theme of THEMES) {
    for (const kind of KINDS) {
      for (let H = 13; H <= 18; H++) {
        it(`trang trí không lấn vào vùng chơi, phía gần camera chỉ có vật thấp (${theme}, ${kind}, H = ${H})`, () => {
          for (let variant = 0; variant < 12; variant++) {
            const L = layoutRoom(H, variant * 7919 + 3, kind, theme);
            for (const p of L.props) {
              if (EDGE_LOW_KINDS.includes(p.kind)) {
                // Sỏi, rong sát chân tường: thấp, chỉ lấn vào trong rất ít.
                expect(p.h).toBeLessThan(0.35);
                expect(depthInside(p.x, p.z, H)).toBeLessThan(1.0);
                continue;
              }
              if (p.kind === "rootArc") {
                // Đầu ngoài nằm ngoài tường, đầu trong chỉ bò sát mép.
                expect(depthInside(p.x, p.z, H)).toBeLessThan(0);
                expect(depthInside(p.x2!, p.z2!, H)).toBeLessThan(1.0);
                continue;
              }
              if (p.kind === "puddle") {
                // Vũng nước phẳng sát tường, không vào giữa sân.
                expect(p.h).toBeLessThanOrEqual(0.02);
                expect(depthInside(p.x, p.z, H)).toBeLessThan(2.5);
                continue;
              }
              expect(depthInside(p.x, p.z, H) + footprint(p) * 0.5).toBeLessThan(0.05);
              if (p.z < -H) expect(p.h).toBeLessThanOrEqual(NEAR_SIDE_MAX_H);
            }
            // Đuốc gắn trên mặt trong của cột, cao trên đầu: chỉ chạm mép sân.
            for (const t of L.torches) expect(depthInside(t.x, t.z, H)).toBeLessThan(0.3);
          }
        });
      }
    }
  }

  it("phòng thường và tinh anh có cổng, chừa khoảng hở ở giữa tường +Z", () => {
    for (const theme of THEMES) {
      for (const kind of ["normal", "elite"] as const) {
        const L = layoutRoom(16, 42, kind, theme);
        expect(L.hasGate).toBe(true);
        const blocking = L.props.filter((p) => (p.kind === "wall" || p.kind === "pillar") && p.z > 16 && Math.abs(p.x) < GATE_HALF_GAP - 0.3);
        expect(blocking).toEqual([]);
      }
    }
  });

  it("phòng boss không có cổng, có cột lớn; phòng tinh anh có vòng đá", () => {
    for (const theme of THEMES) {
      const boss = layoutRoom(18, 5, "boss", theme);
      expect(boss.hasGate).toBe(false);
      expect(boss.props.filter((p) => p.kind === "rootColumn").length).toBeGreaterThanOrEqual(6);
      const elite = layoutRoom(16, 5, "elite", theme);
      expect(elite.props.filter((p) => p.kind === "menhir").length).toBeGreaterThanOrEqual(8);
    }
  });
});
