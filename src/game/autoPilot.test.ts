import { describe, expect, it } from "vitest";
import { DEFAULT_HERO } from "../data/heroes";
import { STAGES } from "../data/stages";
import type { StageConfig } from "../data/stages";
import { SimEventBus } from "../sim/core/events";
import type { InputCommand } from "../sim/core/input";
import { setupRun, worldOptionsForStage } from "../sim/core/scenario";
import { World } from "../sim/core/world";
import { runBotCommand } from "../sim/testkit";
import { AutoPilot } from "./autoPilot";

const MAX_TICKS = 60 * 60 * 12;

interface Out {
  victory: boolean;
  rooms: number;
  damageTaken: number;
}

/** Chạy một lượt chơi với bot tự đánh (hoặc bot đơn giản của bộ cân bằng để so sánh). */
function play(stage: StageConfig, seed: number, useAuto: boolean): Out {
  const w = new World(worldOptionsForStage(stage, seed));
  const bus = new SimEventBus();
  const pilot = new AutoPilot(bus);
  setupRun(w, stage, [{ playerId: 0, heroId: DEFAULT_HERO }]);
  bus.dispatch(w.drainEvents());
  const cmd: InputCommand = { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, buttons: 0, choice: 0 };
  const cmds = new Map<number, InputCommand>([[0, cmd]]);
  for (let i = 0; i < MAX_TICKS; i++) {
    const s = w.run.state;
    if (s.phase === "victory" || s.phase === "defeat") break;
    if (useAuto) pilot.command(w, 0, cmd);
    else runBotCommand(w, cmd);
    w.step(cmds);
    bus.dispatch(w.drainEvents());
  }
  const s = w.run.state;
  pilot.dispose();
  return { victory: s.phase === "victory", rooms: s.stats.roomsCleared, damageTaken: s.stats.damageTaken };
}

describe("tự đánh (AutoPilot)", () => {
  it("tự qua phòng: đánh, chọn phần thưởng, đi ra cửa", () => {
    const stage = STAGES["1-1"]!;
    const out = play(stage, 7, true);
    expect(out.rooms).toBeGreaterThanOrEqual(5);
  });

  it("né đòn: mất ít máu hơn bot đứng đánh của bộ cân bằng", () => {
    const stage = STAGES["1-1"]!;
    let auto = 0;
    let plain = 0;
    for (const seed of [3, 11, 29]) {
      const a = play(stage, seed, true);
      const b = play(stage, seed, false);
      // So máu mất trên mỗi phòng đã dọn, vì bot thường gục sớm hơn.
      auto += a.damageTaken / Math.max(1, a.rooms);
      plain += b.damageTaken / Math.max(1, b.rooms);
    }
    expect(auto).toBeLessThan(plain);
  });
});
