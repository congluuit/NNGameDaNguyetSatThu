import { describe, expect, it } from "vitest";
import configJson from "../../../tools/env/camp/camp.config.json";
import manifestJson from "../../../public/assets/npc/manifest.json";
import { NPC_LIST } from "../../data/story";
import { FIRE_POS, NPC_SPOTS, campPlacementIds } from "./campProps";

const config = configJson as { pieces: { id: string }[]; meshy?: { pieces: { id: string }[] }; npcs: { id: string }[] };
const manifest = manifestJson as { npcs: Record<string, { file: string; height: number } | undefined> };

describe("bố cục trại lửa", () => {
  it("mọi món được đặt đều có trong bộ camp_kit", () => {
    const kit = new Set([...config.pieces, ...(config.meshy?.pieces ?? [])].map((p) => p.id));
    for (const id of campPlacementIds()) expect(kit.has(id), id).toBe(true);
  });

  it("mỗi nhân vật phụ có một chỗ đứng và một model", () => {
    const ids = NPC_SPOTS.map((s) => s.id).sort();
    expect(ids).toEqual(NPC_LIST.map((n) => n.id).sort());
    for (const id of ids) {
      expect(config.npcs.some((n) => n.id === id)).toBe(true);
      expect(manifest.npcs[id]?.height).toBeGreaterThan(0);
    }
  });

  it("nhân vật phụ không đứng đè lên lửa hay nhân vật chính", () => {
    for (const s of NPC_SPOTS) {
      expect(Math.hypot(s.x - FIRE_POS.x, s.z - FIRE_POS.z)).toBeGreaterThan(1.5);
      expect(Math.hypot(s.x, s.z)).toBeGreaterThan(2);
    }
  });
});
