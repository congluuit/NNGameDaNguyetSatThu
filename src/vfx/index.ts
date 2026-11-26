import type { PresentationContext, PresentationModule } from "../game/context";
import { onHit, onSwing, onTelegraph } from "./combatFx";
import { FxCore } from "./core";
import { GearFx } from "./gearFx";
import { HazardFx } from "./hazardFx";
import { OrbFx, onChain, onOrbHit, onPoisonTick, onStatus } from "./orbFx";
import { ProjectileFx } from "./projectileFx";
import { RunFx } from "./runFx";
import { EclipseFx, onActionStart, onArmorBreak, onBlink, onDeath, onEnemySpawn, onMark } from "./skillFx";

/**
 * Vệt chém, tia trúng, vạch cảnh báo, hình đạn, hiệu ứng skill, rung camera, vòng nguyên tố, bẫy,
 * nhịp lượt chơi. Mọi thứ phát sinh từ SimEvent, chỉ đọc sim. Tài nguyên dùng pool, hủy sạch trong dispose.
 */
export function createFx(ctx: PresentationContext): PresentationModule {
  const fx = new FxCore(ctx);
  const projectiles = new ProjectileFx(fx);
  const eclipse = new EclipseFx(fx);
  const orbs = new OrbFx(fx);
  const hazards = new HazardFx(fx);
  const run = new RunFx(fx);
  const gear = new GearFx(fx);
  const bus = ctx.bus;
  const offs = [
    bus.on("swing", (e) => onSwing(fx, e)),
    bus.on("hit", (e) => {
      // Cầu nguyên tố và độc rút máu có tia trúng riêng, nhỏ. Cú giết vẫn diễn nổ vụn chung.
      if (e.moveId.startsWith("orb_")) {
        onOrbHit(fx, e, e.moveId.slice(4));
        if (e.killed) onHit(fx, e);
      } else if (e.moveId === "poison") {
        if (e.killed) onHit(fx, e);
        else onPoisonTick(fx, e);
      } else {
        onHit(fx, e);
        gear.onHit(e);
      }
    }),
    bus.on("telegraph", (e) => onTelegraph(fx, e)),
    bus.on("spawn", (e) => {
      projectiles.onSpawn(e);
      onEnemySpawn(fx, e);
    }),
    bus.on("despawn", (e) => projectiles.onDespawn(e.id)),
    bus.on("death", (e) => onDeath(fx, e)),
    bus.on("actionStart", (e) => onActionStart(fx, e)),
    bus.on("blink", (e) => onBlink(fx, e)),
    bus.on("mark", (e) => onMark(fx, e)),
    bus.on("armorBreak", (e) => onArmorBreak(fx, e)),
    bus.on("eclipse", (e) => eclipse.onEclipse(e)),
    bus.on("chain", (e) => onChain(fx, e)),
    bus.on("status", (e) => onStatus(fx, e)),
    bus.on("hazard", (e) => hazards.onHazard(e)),
    bus.on("heal", (e) => run.onHeal(e)),
    bus.on("rewardPicked", (e) => run.onRewardPicked(e)),
    bus.on("doorOpen", (e) => run.onDoorOpen(e)),
    bus.on("roomClear", (e) => run.onRoomClear(e)),
    bus.on("roomEnter", () => {
      hazards.clearRoom();
      run.onRoomEnter();
    }),
    bus.on("runStart", () => {
      hazards.clearRoom();
      run.onRoomEnter();
    }),
    bus.on("bossPhase", (e) => run.onBossPhase(e)),
  ];
  return {
    update(dt: number): void {
      projectiles.update(dt);
      eclipse.update(dt);
      orbs.update(dt);
      hazards.update(dt);
      gear.update(dt);
      fx.update(dt);
    },
    dispose(): void {
      for (const off of offs) off();
      projectiles.clear();
      eclipse.dispose();
      orbs.clear();
      hazards.dispose();
      gear.clear();
      fx.dispose();
    },
  };
}
