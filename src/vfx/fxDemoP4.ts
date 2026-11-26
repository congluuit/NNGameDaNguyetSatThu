// Kịch bản Phase 4 cho trang thử VFX (sandbox/fxdemo.html): sáu bẫy mới, bốn loại đạn mới, khiên chặn, nhảy vồ,
// boss2 dịch chuyển, boss mới chuyển giai đoạn, thử tải 40 quái và 10 bẫy. Chỉ phát sự kiện giả, không
// phụ thuộc sim mới (khóa bẫy, đạn, quái lấy theo bản mô tả chung Phase 4).
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { EnemyEntity } from "../sim/core/entity";
import type { DemoApi } from "./fxDemoRun";
import type { DemoView } from "./demoWorld";

export const HAZARD_KINDS = ["spore", "crystal", "tide", "bloat", "shadow", "quake"] as const;
const HAZARD_NAME: Record<(typeof HAZARD_KINDS)[number], string> = {
  spore: "bào tử nổ",
  crystal: "gai tinh thể",
  tide: "cột nước",
  bloat: "nổ xác",
  shadow: "bóng chém",
  quake: "đất nứt",
};

/** Màu nền thử độ đọc của vòng báo trên ba chapter. */
const FLOORS: Record<string, [number, number, number]> = {
  "Nền rừng tối": [0.07, 0.1, 0.06],
  "Nền hang ngọc": [0.05, 0.16, 0.16],
  "Nền thành ngập": [0.03, 0.06, 0.1],
  "Nền thử mặc định": [0.13, 0.12, 0.14],
};

export function phase4Scenarios(api: DemoApi, view: DemoView): Record<string, () => void> {
  const { sim, hero, emit, after } = api;
  let hazardId = 1000;
  const enemies = new Map<string, EnemyEntity>();

  const hazard = (kind: string, x: number, z: number, radius: number, sec: number): void => {
    const id = hazardId++;
    emit({ type: "hazard", tick: api.tick(), hazardId: id, phase: "warn", kind, x, z, radius, ticks: Math.round(sec * 60), hits: "heroes" });
    after(sec, () => emit({ type: "hazard", tick: api.tick(), hazardId: id, phase: "strike", kind, x, z, radius, ticks: 0, hits: "heroes" }));
  };

  /** Quái đứng sẵn theo khóa, tạo một lần và giữ lại. */
  const enemy = (archetype: string, x: number, z: number): EnemyEntity => {
    const old = enemies.get(archetype);
    if (old && sim.getEntity(old.id)) return old;
    const e = sim.addEnemy(x, z, archetype);
    emit({ type: "spawn", tick: api.tick(), id: e.id, kind: "enemy", x, z });
    enemies.set(archetype, e);
    return e;
  };

  const aimAt = (from: { x: number; z: number }, to: { x: number; z: number }, speed: number): { vx: number; vz: number; t: number } => {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const d = Math.hypot(dx, dz) || 1;
    return { vx: (dx / d) * speed, vz: (dz / d) * speed, t: Math.max(0.05, (d - 0.6) / speed) };
  };

  const hitHero = (sourceId: number, moveId: string): void => {
    emit({
      type: "hit", tick: api.tick(), sourceId, targetId: hero.id, damage: 8, crit: false, x: hero.x, z: hero.z, dirX: 0, dirZ: -1,
      moveId, weight: 1, backstab: false, marked: false, armored: false, killed: false,
    });
  };

  const out: Record<string, () => void> = {};
  HAZARD_KINDS.forEach((k, i) => {
    out[`Bẫy ${HAZARD_NAME[k]} (${k})`] = () => hazard(k, 1.4, 1.2, k === "bloat" ? 2.6 : k === "quake" ? 2.8 : 2.2, 1.0 + (i % 2) * 0.2);
  });
  Object.assign(out, {
    "Sáu bẫy cùng lúc": () => {
      HAZARD_KINDS.forEach((k, i) => hazard(k, -5 + (i % 3) * 5, 0.5 + Math.floor(i / 3) * 4.2, 1.9, 0.9 + i * 0.1));
    },
    "Đạn mảnh tinh thể (3 xòe)": () => {
      const s = enemy("shardling", -4, 7);
      const base = aimAt(s, hero, 9);
      for (const a of [-0.3, 0, 0.3]) {
        const c = Math.cos(a), sn = Math.sin(a);
        api.shoot("shard", s.id, s.x, s.z, base.vx * c - base.vz * sn, base.vx * sn + base.vz * c, base.t, a === 0 ? () => hitHero(s.id, "shard") : undefined);
      }
    },
    "Đạn lao (harpoon)": () => {
      const s = enemy("harpooner", 5, 8);
      const v = aimAt(s, hero, 18);
      api.shoot("harpoon", s.id, s.x, s.z, v.vx, v.vz, v.t, () => hitHero(s.id, "harpoon"));
    },
    "Dao phi (knife, quạt 5)": () => {
      const b = enemy("boss2", 0, 8);
      const base = aimAt(b, hero, 13);
      for (let i = -2; i <= 2; i++) {
        const a = i * 0.22;
        const c = Math.cos(a), sn = Math.sin(a);
        api.shoot("knife", b.id, b.x, b.z, base.vx * c - base.vz * sn, base.vx * sn + base.vz * c, base.t, i === 0 ? () => hitHero(b.id, "knife") : undefined);
      }
    },
    "Cầu nước (tideOrb)": () => {
      const b = enemy("boss3", 3, 8.5);
      const v = aimAt(b, hero, 6);
      api.shoot("tideOrb", b.id, b.x, b.z, v.vx, v.vz, v.t, () => hitHero(b.id, "tideOrb"));
    },
    "Khiên chặn đòn (frontGuard)": () => {
      const g = enemy("shieldGuard", 0, 2.6);
      g.fx = g.prevFx = 0;
      g.fz = g.prevFz = -1;
      for (let i = 0; i < 3; i++) {
        after(i * 0.28, () =>
          emit({
            type: "hit", tick: api.tick(), sourceId: hero.id, targetId: g.id, damage: 1, crit: false, x: g.x, z: g.z, dirX: 0, dirZ: 1,
            moveId: "atk1", weight: i === 2 ? 2 : 0, backstab: false, marked: false, armored: true, killed: false,
          }),
        );
      }
    },
    "Thú vồ nhảy xuống (leap)": () => {
      const l = enemy("leaper", -3, 6);
      // Nhảy tới gần người chơi: dời tức thì (render thật tự nội suy), nhát vồ ở điểm rơi.
      after(0.05, () => {
        l.x = l.prevX = hero.x - 1.2;
        l.z = l.prevZ = hero.z + 1.4;
        emit({
          type: "swing", tick: api.tick(), id: l.id, moveId: "pounce", hitIndex: 0, x: l.x, z: l.z, dirX: 0.6, dirZ: -0.8,
          shape: { kind: "circle", radius: 1.6, forward: 0 }, ticks: 6,
        });
      });
      after(1.6, () => {
        l.x = l.prevX = -3;
        l.z = l.prevZ = 6;
      });
    },
    "Boss2 dịch chuyển (blink)": () => {
      const b = enemy("boss2", 0, 8);
      after(0.1, () => {
        const fromX = b.x, fromZ = b.z;
        const toX = hero.x + (Math.random() < 0.5 ? -2.2 : 2.2);
        const toZ = hero.z + 1.6;
        emit({ type: "blink", tick: api.tick(), id: b.id, fromX, fromZ, toX, toZ });
        b.x = b.prevX = toX;
        b.z = b.prevZ = toZ;
      });
      after(1.5, () => {
        const fromX = b.x, fromZ = b.z;
        emit({ type: "blink", tick: api.tick(), id: b.id, fromX, fromZ, toX: 0, toZ: 8 });
        b.x = b.prevX = 0;
        b.z = b.prevZ = 8;
      });
    },
    "Boss2 sang giai đoạn 2": () => {
      const b = enemy("boss2", 0, 8);
      after(0.3, () => emit({ type: "bossPhase", tick: api.tick(), id: b.id, phase: 2 }));
    },
    "Boss3 sang giai đoạn 2": () => {
      const b = enemy("boss3", 3, 8.5);
      after(0.3, () => emit({ type: "bossPhase", tick: api.tick(), id: b.id, phase: 2 }));
    },
    "Thử tải: 40 quái, 10 bẫy, mưa đạn": () => {
      const crowd: EnemyEntity[] = [];
      for (let i = 0; i < 40; i++) crowd.push(sim.addEnemy(-9 + (i % 10) * 2, -2 + Math.floor(i / 10) * 2.6, i % 4 ? "swarm" : "crawler"));
      for (let w = 0; w < 3; w++) {
        after(w * 1.2, () => {
          for (let i = 0; i < 10; i++) {
            const k = HAZARD_KINDS[(i + w) % HAZARD_KINDS.length] as string;
            hazard(k, -8 + (i % 5) * 4, -1 + Math.floor(i / 5) * 5, 1.8, 0.8);
          }
          crowd.forEach((e, i) => {
            if (i % 2) return;
            const t = ["shard", "harpoon", "knife", "tideOrb"][i % 4] as string;
            api.shoot(t, e.id, e.x, e.z, 0, -9, 0.9);
          });
        });
      }
      after(4.5, () => crowd.forEach((e) => sim.remove(e.id)));
    },
  });
  for (const [name, c] of Object.entries(FLOORS)) {
    out[name] = () => {
      const m = view.scene.getMaterialByName("floorMat");
      if (m instanceof StandardMaterial) m.diffuseColor = new Color3(c[0], c[1], c[2]);
    };
  }
  return out;
}
