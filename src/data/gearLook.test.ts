import { describe, expect, it } from "vitest";
import { EQUIP_LIST, RARITIES, RARITY } from "./equipment";
import {
  ARMOR_STYLE,
  BOOT_STYLE,
  CHARM_STYLE,
  GLOVE_STYLE,
  GLOW_TIER_MAX,
  HELM_STYLE,
  WEAPON_STYLE,
  glowLevel,
  glowTier,
  lookFromSave,
  lookKey,
  nextGlowLevel,
  sanitizeLook,
} from "./gearLook";

describe("ánh sáng theo nâng cấp", () => {
  it("thường cấp tối đa vừa mở bậc 1, huyền thoại cấp tối đa đạt bậc cao nhất", () => {
    expect(glowTier(glowLevel("common", 9))).toBe(0);
    expect(glowTier(glowLevel("common", 10))).toBe(1);
    expect(glowTier(glowLevel("legend", RARITY.legend.maxLevel))).toBe(GLOW_TIER_MAX);
  });

  it("cấp tối đa của mỗi độ hiếm chạm bậc khởi điểm của độ hiếm kế tiếp", () => {
    for (let i = 0; i + 1 < RARITIES.length; i++) {
      const r = RARITIES[i]!;
      const next = RARITIES[i + 1]!;
      const top = glowTier(glowLevel(r, RARITY[r].maxLevel));
      expect(top).toBeGreaterThanOrEqual(glowTier(glowLevel(next, 1)));
      expect(top).toBeGreaterThan(glowTier(glowLevel(r, 1)));
    }
  });

  it("mỗi cấp sáng hơn cấp trước", () => {
    for (const r of RARITIES) {
      for (let lv = 2; lv <= RARITY[r].maxLevel; lv++) {
        expect(glowLevel(r, lv)).toBeGreaterThanOrEqual(glowLevel(r, lv - 1));
      }
    }
  });

  it("mốc kế tiếp nằm trong cùng độ hiếm hoặc null", () => {
    expect(nextGlowLevel("common", 1)).toEqual({ level: 10, tier: 1 });
    expect(nextGlowLevel("common", 10)).toBeNull();
    expect(nextGlowLevel("legend", 30)).toBeNull();
    const n = nextGlowLevel("rare", 1);
    expect(n && n.level > 1 && n.level <= RARITY.rare.maxLevel).toBe(true);
  });
});

describe("HeroLook", () => {
  it("dựng từ đồ đang mặc, ô trống không có khóa", () => {
    const look = lookFromSave({
      items: [
        { uid: 1, defId: "bloodFangs", rarity: "epic", level: 7, subs: [] },
        { uid: 2, defId: "tideCoat", rarity: "rare", level: 3, subs: [] },
      ],
      equipped: { weapon: 1, helm: null, armor: 2, gloves: null, boots: null, charm: 99 },
    });
    expect(look).toEqual({ weapon: { id: "bloodFangs", rarity: "epic", level: 7 }, armor: { id: "tideCoat", rarity: "rare", level: 3 } });
    expect(Object.keys(look)).toEqual(["weapon", "armor"]);
    expect(lookKey(look)).not.toBe(lookKey({}));
  });

  it("làm sạch dữ liệu nhận qua mạng", () => {
    const look = sanitizeLook({
      weapon: { id: "shardEdge", rarity: "legend", level: 999 },
      helm: { id: "bloodFangs", rarity: "rare", level: 2 },
      armor: { id: "khongCo", rarity: "rare", level: 2 },
      boots: { id: "marshBoots", rarity: "??", level: -3 },
    });
    expect(look).toEqual({
      weapon: { id: "shardEdge", rarity: "legend", level: RARITY.legend.maxLevel },
      boots: { id: "marshBoots", rarity: "common", level: 1 },
    });
    expect(sanitizeLook(null)).toEqual({});
  });

  it("mọi món trang bị đều có kiểu dáng", () => {
    const tables: Record<string, Record<string, unknown>> = {
      weapon: WEAPON_STYLE,
      armor: ARMOR_STYLE,
      helm: HELM_STYLE,
      gloves: GLOVE_STYLE,
      boots: BOOT_STYLE,
      charm: CHARM_STYLE,
    };
    for (const def of EQUIP_LIST) expect(tables[def.slot]![def.id], def.id).toBeDefined();
  });
});
