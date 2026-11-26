// Kịch bản Phase 2 cho trang thử VFX (sandbox/fxdemo.html): bẫy, vòng nguyên tố, tia sét, hồi máu, phần thưởng,
// cửa, dọn phòng, boss chuyển giai đoạn, đạn mới. Tách khỏi fxDemo.ts cho file gọn.
import type { OrbElement } from "../data/rewards";
import type { EnemyEntity, PlayerEntity } from "../sim/core/entity";
import type { SimEvent } from "../sim/core/events";
import type { DemoSim } from "./demoWorld";

export interface DemoApi {
  sim: DemoSim;
  hero: PlayerEntity;
  /** Ba quái bầy đứng trước mặt người chơi (có thể đổi khi giết rồi hồi). */
  swarm: () => EnemyEntity[];
  emit: (e: SimEvent) => void;
  after: (sec: number, fn: () => void) => void;
  tick: () => number;
  shoot: (projType: string, ownerId: number, x: number, z: number, vx: number, vz: number, life: number, onEnd?: () => void) => void;
}

const ELEMENTS: OrbElement[] = ["fire", "ice", "lightning", "poison", "shadow"];
const ELEMENT_NAME: Record<OrbElement, string> = { fire: "lửa", ice: "băng", lightning: "sét", poison: "độc", shadow: "bóng tối" };

export function runScenarios(api: DemoApi): Record<string, () => void> {
  const { sim, hero, emit, after } = api;
  let hazardId = 1;
  let boss: EnemyEntity | null = null;

  const hazard = (kind: string, x: number, z: number, radius: number, sec: number, hits: "heroes" | "monsters"): void => {
    const id = hazardId++;
    const ticks = Math.round(sec * 60);
    emit({ type: "hazard", tick: api.tick(), hazardId: id, phase: "warn", kind, x, z, radius, ticks, hits });
    after(sec, () => emit({ type: "hazard", tick: api.tick(), hazardId: id, phase: "strike", kind, x, z, radius, ticks: 0, hits }));
  };

  const setOrbs = (list: OrbElement[]): void => {
    hero.mods = { ...hero.mods, orbs: list.map((element) => ({ element, level: 1 })) };
  };

  const orbHits = (element: OrbElement): void => {
    api.swarm().forEach((e, i) => {
      after(i * 0.12, () => {
        if (!sim.getEntity(e.id)) return;
        emit({
          type: "hit", tick: api.tick(), sourceId: hero.id, targetId: e.id, damage: 8, crit: false, x: e.x, z: e.z, dirX: 0, dirZ: 1,
          moveId: `orb_${element}`, weight: 0, backstab: false, marked: false, armored: false, killed: false,
        });
        if (element === "ice") emit({ type: "status", tick: api.tick(), targetId: e.id, kind: "slow", ticks: 120 });
        if (element === "poison") emit({ type: "status", tick: api.tick(), targetId: e.id, kind: "poison", ticks: 180 });
      });
    });
    if (element === "lightning") {
      const s = api.swarm();
      for (let i = 0; i + 1 < s.length; i++) {
        const a = s[i] as EnemyEntity;
        const b = s[i + 1] as EnemyEntity;
        after(0.05 + i * 0.08, () => emit({ type: "chain", tick: api.tick(), fromX: a.x, fromZ: a.z, toX: b.x, toZ: b.z }));
      }
    }
  };

  const ensureBoss = (): EnemyEntity => {
    if (boss && sim.getEntity(boss.id)) return boss;
    boss = sim.addEnemy(0, 7.5, "boss");
    emit({ type: "spawn", tick: api.tick(), id: boss.id, kind: "enemy", x: boss.x, z: boss.z });
    return boss;
  };

  const out: Record<string, () => void> = {
    "Bẫy rễ (root)": () => hazard("root", -2, 1.5, 1.9, 1, "heroes"),
    "Bẫy đập đất (slam)": () => hazard("slam", 2, 1.5, 2.4, 1, "heroes"),
    "Bẫy gai (thorn)": () => hazard("thorn", 0, -1.8, 1.6, 0.8, "heroes"),
    "Phân thân nổ": () => hazard("afterimage", hero.x, hero.z + 2.2, 2.6, 0.45, "monsters"),
    "Bẫy lạ (mặc định)": () => hazard("strange", -3, -1, 1.8, 0.8, "heroes"),
    "Mưa bẫy (5 cái)": () => {
      for (let i = 0; i < 5; i++) hazard(i % 2 ? "root" : "slam", -5 + i * 2.5, 4 - (i % 2) * 3, 1.7, 0.8 + i * 0.15, "heroes");
    },
  };
  for (const el of ELEMENTS) out[`Vòng ${ELEMENT_NAME[el]} (3 cầu)`] = () => setOrbs([el, el, el]);
  out["Vòng 5 hệ"] = () => setOrbs([...ELEMENTS]);
  out["Tắt vòng nguyên tố"] = () => setOrbs([]);
  for (const el of ELEMENTS) out[`Cầu ${ELEMENT_NAME[el]} trúng quái`] = () => orbHits(el);
  Object.assign(out, {
    "Độc rút máu": () => {
      for (const e of api.swarm()) {
        emit({
          type: "hit", tick: api.tick(), sourceId: hero.id, targetId: e.id, damage: 3, crit: false, x: e.x, z: e.z, dirX: 0, dirZ: 0,
          moveId: "poison", weight: 0, backstab: false, marked: false, armored: false, killed: false,
        });
      }
    },
    "Tia sét nhảy": () => {
      const s = api.swarm();
      let px = hero.x, pz = hero.z + 1;
      s.forEach((e, i) => {
        const fx = px, fz = pz;
        after(i * 0.07, () => emit({ type: "chain", tick: api.tick(), fromX: fx, fromZ: fz, toX: e.x, toZ: e.z }));
        px = e.x;
        pz = e.z;
      });
    },
    "Hồi máu": () => emit({ type: "heal", tick: api.tick(), id: hero.id, amount: 12, source: "room" }),
    "Huyết Ảnh": () => emit({ type: "heal", tick: api.tick(), id: hero.id, amount: 3, source: "rally" }),
    "Hồi dần": () => emit({ type: "heal", tick: api.tick(), id: hero.id, amount: 1, source: "regen" }),
    "Nhặt biến thể (cam)": () => emit({ type: "rewardPicked", tick: api.tick(), playerId: 0, entityId: hero.id, rewardId: "afterimage", level: 1 }),
    "Nhặt cầu (xanh)": () => emit({ type: "rewardPicked", tick: api.tick(), playerId: 0, entityId: hero.id, rewardId: "orb_fire", level: 1 }),
    "Nhặt chỉ số (lục)": () => emit({ type: "rewardPicked", tick: api.tick(), playerId: 0, entityId: hero.id, rewardId: "vitality", level: 1 }),
    "Chào phần thưởng": () => emit({ type: "rewardOffer", tick: api.tick(), playerId: 0, choices: [], rare: false }),
    "Dọn phòng": () => emit({ type: "roomClear", tick: api.tick(), index: 0, kind: "normal" }),
    "Cửa mở": () => emit({ type: "doorOpen", tick: api.tick(), x: 3.5, z: 4.5 }),
    "Sang phòng (dọn hiệu ứng)": () =>
      emit({ type: "roomEnter", tick: api.tick(), index: 1, total: 10, kind: "normal", halfSize: 10, variant: 0 }),
    "Boss xuất hiện": () => void ensureBoss(),
    "Boss sang giai đoạn 2": () => {
      const b = ensureBoss();
      after(0.3, () => emit({ type: "bossPhase", tick: api.tick(), id: b.id, phase: 2 }));
    },
    "Boss bắn gai": () => {
      const b = ensureBoss();
      after(0.3, () => {
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          api.shoot("thorn", b.id, b.x + Math.sin(a) * 0.8, b.z + Math.cos(a) * 0.8, Math.sin(a) * 8, Math.cos(a) * 8, 1.4);
        }
      });
    },
    "Sóng kiếm đòn 4 (finisherWave)": () => api.shoot("finisherWave", hero.id, hero.x, hero.z + 0.6, 0, 17, 0.55),
    "Sóng kiếm phụ (crescentSide)": () => {
      for (const a of [-0.28, 0.28]) api.shoot("crescentSide", hero.id, hero.x, hero.z + 0.6, Math.sin(a) * 16, Math.cos(a) * 16, 0.6);
    },
    "Đạn loại lạ": () => api.shoot("mystery", hero.id, hero.x, hero.z + 0.6, 0, 9, 0.8),
    "Thắng lượt": () => emit({ type: "runEnd", tick: api.tick(), victory: true, stars: [true, true, false], stats: sim.run.state.stats }),
    "Thua lượt": () => emit({ type: "runEnd", tick: api.tick(), victory: false, stars: [false, false, false], stats: sim.run.state.stats }),
  });
  return out;
}
