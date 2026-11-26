import { describe, expect, it } from "vitest";
import { SANDBOX_ARENA, TRIAL_ARENA } from "../../data/arenas";
import { DEFAULT_HERO } from "../../data/heroes";
import { Button, type InputCommand } from "./input";
import { Rng } from "./rng";
import { botCommand } from "../testkit";
import { setupSandbox, setupTrial, worldOptionsFor } from "./scenario";
import { restoreWorld, snapshotWorld } from "./snapshot";
import { World, type CommandFrame } from "./world";

/** Nút ngẫu nhiên: chủ yếu đánh thường, thỉnh thoảng lướt và skill. */
function randomButtons(rng: Rng): number {
  let b = rng.chance(0.4) ? Button.Attack : 0;
  if (rng.chance(0.03)) b |= Button.Dash;
  if (rng.chance(0.02)) b |= Button.Skill1;
  if (rng.chance(0.02)) b |= Button.Skill2;
  if (rng.chance(0.01)) b |= Button.Skill3;
  if (rng.chance(0.01)) b |= Button.Ultimate;
  return b;
}

/** Sinh chuỗi lệnh giả từ một RNG riêng (không dùng RNG của world). */
function makeCommandScript(seed: number, ticks: number, players: number[]): CommandFrame[] {
  const rng = new Rng(seed);
  const frames: CommandFrame[] = [];
  for (let t = 0; t < ticks; t++) {
    const frame = new Map<number, InputCommand>();
    for (const pid of players) {
      frame.set(pid, {
        moveX: rng.range(-1, 1),
        moveZ: rng.range(-1, 1),
        aimX: rng.range(-1, 1),
        aimZ: rng.range(-1, 1),
        buttons: randomButtons(rng),
      });
    }
    frames.push(frame);
  }
  return frames;
}

function makeWorld(seed: number, playerIds: number[]): World {
  const world = new World(worldOptionsFor(SANDBOX_ARENA, seed));
  setupSandbox(
    world,
    SANDBOX_ARENA,
    playerIds.map((playerId) => ({ playerId, heroId: DEFAULT_HERO })),
  );
  return world;
}

function run(world: World, frames: CommandFrame[]): void {
  for (const f of frames) world.step(f);
}

describe("tính xác định của sim", () => {
  const players = [0, 1];
  const script = makeCommandScript(99, 600, players);

  it("cùng seed, cùng chuỗi lệnh cho ra snapshot giống hệt", () => {
    const a = makeWorld(1234, players);
    const b = makeWorld(1234, players);
    run(a, script);
    run(b, script);
    const sa = snapshotWorld(a);
    const sb = snapshotWorld(b);
    expect(sa.tick).toBe(600);
    expect(sb).toEqual(sa);
    // So cả chuỗi JSON để bắt cả khác biệt thứ tự khóa và -0.
    expect(JSON.stringify(sb)).toBe(JSON.stringify(sa));
  });

  it("khác seed thì quái rải khác chỗ", () => {
    const a = makeWorld(1, players);
    const b = makeWorld(2, players);
    expect(JSON.stringify(snapshotWorld(a))).not.toBe(JSON.stringify(snapshotWorld(b)));
  });

  it("khôi phục snapshot giữa chừng rồi chạy tiếp vẫn khớp với bản chạy liền", () => {
    const full = makeWorld(777, players);
    run(full, script);

    const half = makeWorld(777, players);
    run(half, script.slice(0, 300));
    const json = JSON.stringify(snapshotWorld(half));
    const resumed = restoreWorld(JSON.parse(json), worldOptionsFor(SANDBOX_ARENA, 0));
    run(resumed, script.slice(300));

    // So chuỗi JSON (khác 0 và -0 không phải lệch trạng thái thật).
    expect(JSON.stringify(snapshotWorld(resumed))).toBe(JSON.stringify(snapshotWorld(full)));
  });

  it("snapshot là object thuần, qua structuredClone không đổi", () => {
    const w = makeWorld(5, players);
    run(w, script.slice(0, 60));
    const s = snapshotWorld(w);
    expect(structuredClone(s)).toEqual(s);
    for (const e of s.entities) {
      expect(e).not.toHaveProperty("prevX");
    }
  });
});

// ------------------------------------------------------------- kịch bản có chiến đấu

function makeTrial(seed: number): World {
  const world = new World(worldOptionsFor(TRIAL_ARENA, seed));
  setupTrial(world, TRIAL_ARENA, [{ playerId: 0, heroId: DEFAULT_HERO }]);
  return world;
}

/** Chạy n bước với lệnh từ script (nếu có) hoặc bot. Trả về chuỗi JSON các sự kiện. */
function runTrial(world: World, n: number, script?: CommandFrame[]): string {
  const cmd: InputCommand = { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, buttons: 0 };
  const botFrame = new Map([[0, cmd]]);
  const events: unknown[] = [];
  for (let i = 0; i < n; i++) {
    if (script) world.step(script[i]);
    else {
      botCommand(world, cmd);
      world.step(botFrame);
    }
    events.push(...world.drainEvents());
  }
  return JSON.stringify(events);
}

describe("tính xác định khi có chiến đấu và đợt quái", () => {
  const TICKS = 2400;

  it("cùng seed, cùng bot thì cùng trạng thái và cùng chuỗi sự kiện", () => {
    const a = makeTrial(31337);
    const b = makeTrial(31337);
    const ea = runTrial(a, TICKS);
    const eb = runTrial(b, TICKS);
    expect(eb).toBe(ea);
    expect(JSON.stringify(snapshotWorld(b))).toBe(JSON.stringify(snapshotWorld(a)));
    // Có đánh nhau thật: có đòn trúng, có quái chết, đã sang đợt 2.
    expect(ea).toContain('"type":"hit"');
    expect(ea).toContain('"type":"death"');
    expect(a.director.waveIndex).toBeGreaterThanOrEqual(1);
  });

  it("chụp giữa trận rồi khôi phục chạy tiếp ra y hệt bản chạy liền (bot)", () => {
    const full = makeTrial(4242);
    runTrial(full, TICKS / 2);
    const fullTail = runTrial(full, TICKS / 2);

    const half = makeTrial(4242);
    runTrial(half, TICKS / 2);
    const json = JSON.stringify(snapshotWorld(half));
    const resumed = restoreWorld(JSON.parse(json), worldOptionsFor(TRIAL_ARENA, 0));
    const resumedTail = runTrial(resumed, TICKS / 2);

    expect(resumedTail).toBe(fullTail);
    expect(JSON.stringify(snapshotWorld(resumed))).toBe(JSON.stringify(snapshotWorld(full)));
  });

  it("chụp giữa trận rồi khôi phục chạy tiếp ra y hệt (lệnh ngẫu nhiên có skill)", () => {
    const script = makeCommandScript(7, TICKS, [0]);
    const full = makeTrial(99);
    runTrial(full, TICKS, script);

    const half = makeTrial(99);
    runTrial(half, 900, script.slice(0, 900));
    const snap = structuredClone(snapshotWorld(half));
    const resumed = restoreWorld(snap, worldOptionsFor(TRIAL_ARENA, 0));
    runTrial(resumed, TICKS - 900, script.slice(900));
    expect(JSON.stringify(snapshotWorld(resumed))).toBe(JSON.stringify(snapshotWorld(full)));
  });

  it("snapshot chứa director, cheats, mảng hồi chiêu và token, chép sâu các mảng", () => {
    const w = makeTrial(3);
    w.cheats.noCooldown = true;
    runTrial(w, 90);
    const s = snapshotWorld(w);
    expect(s.director).toMatchObject({ phase: "fighting", waveIndex: 0 });
    expect(s.cheats.noCooldown).toBe(true);
    const p = s.entities.find((e) => e.kind === "player");
    expect(p && "cooldowns" in p ? p.cooldowns : null).toHaveLength(3);
    const live = w.getPlayerEntity(0)!;
    expect(p && "cooldowns" in p ? p.cooldowns : null).not.toBe(live.cooldowns);
    expect(s.entities.some((e) => e.kind === "enemy" && "hasToken" in e)).toBe(true);
  });
});
