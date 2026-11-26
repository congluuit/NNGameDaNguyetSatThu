// Trang thử VFX và âm thanh (sandbox/fxdemo.html): sim giả, bus giả, nút bấm phát từng loại sự kiện.
// Tham số URL: play=<tên kịch bản> tự chạy lúc mở, at=<giây> dừng hình sau từng ấy giây (để chụp ảnh),
// ui=0 ẩn bảng nút, cam=<mét> đặt khoảng cách camera (chụp cận), eclipse=1 bật sẵn Huyết Nguyệt, orbs=5 bật sẵn vòng 5 hệ.
import { soloCoop } from "../net/solo";
import { createAudio } from "../audio";
import type { PresentationContext } from "../game/context";
import type { EnemyEntity } from "../sim/core/entity";
import { SimEventBus } from "../sim/core/events";
import type { HitShape, SimEvent } from "../sim/core/events";
import { createFx } from "./index";
import { DemoSim, DemoView } from "./demoWorld";
import { runScenarios } from "./fxDemoRun";
import { phase4Scenarios } from "./fxDemoP4";
import { SceneInstrumentation } from "@babylonjs/core/Instrumentation/sceneInstrumentation";

const params = new URLSearchParams(location.search);
const canvas = document.getElementById("view") as HTMLCanvasElement;
const uiRoot = document.getElementById("ui-root") as HTMLDivElement;
const panel = document.getElementById("panel") as HTMLDivElement;
if (params.get("ui") === "0") panel.style.display = "none";

const sim = new DemoSim();
const view = new DemoView(canvas, sim);
const bus = new SimEventBus();
const ctx: PresentationContext = {
  bus, sim, view, localPlayer: 0, coop: soloCoop(), uiRoot, canvas,
  actions: { chooseReward: () => {}, restartRun: () => {}, startRun: () => {}, returnToCamp: () => {}, setPaused: () => {} },
  // Trang thử hiệu ứng không dùng file lưu.
  meta: null as unknown as PresentationContext["meta"],
  app: { mode: "run", stageId: "", lastLoot: null, onMode: () => () => {} },
};
// Âm thanh là phần phụ của trang thử: nhánh audio đổi cách nối (ví dụ cần file lưu thật) thì vẫn chạy được hình.
function makeAudio(): { unlock(): void; update(dt: number): void } {
  try {
    return createAudio(ctx);
  } catch (err) {
    console.warn("Trang thử VFX chạy không tiếng:", err);
    return { unlock() {}, update() {} };
  }
}
const audio = makeAudio();
const fx = createFx(ctx);

if (params.get("cam")) view.camera.radius = Number(params.get("cam"));
const hero = sim.addPlayer(0, 0);
const swarm = [sim.addEnemy(-2.4, 2.8, "swarm"), sim.addEnemy(0, 3.1, "swarm"), sim.addEnemy(2.4, 2.8, "swarm")];
const shooter = sim.addEnemy(5.5, 6, "shooter");
const charger = sim.addEnemy(-5.5, 5, "charger");
const elite = sim.addEnemy(0, 6.5, "elite");

// ---- Bộ hẹn giờ theo thời gian sim giả ----
let simTime = 0;
const timers: Array<{ at: number; fn: () => void }> = [];
function after(sec: number, fn: () => void): void {
  timers.push({ at: simTime + sec, fn });
}

function emit(e: SimEvent): void {
  bus.dispatch([e]);
}
const T = (): number => sim.tick;

function dirTo(ax: number, az: number, bx: number, bz: number): { x: number; z: number } {
  const dx = bx - ax;
  const dz = bz - az;
  const l = Math.hypot(dx, dz) || 1;
  return { x: dx / l, z: dz / l };
}

function swing(id: number, moveId: string, shape: HitShape, hitIndex = 0, dirX = 0, dirZ = 1): void {
  const e = sim.getEntity(id);
  if (!e) return;
  emit({ type: "swing", tick: T(), id, moveId, hitIndex, x: e.x, z: e.z, dirX, dirZ, shape, ticks: 6 });
}

interface HitOpts {
  weight?: 0 | 1 | 2;
  crit?: boolean;
  backstab?: boolean;
  armored?: boolean;
  killed?: boolean;
  marked?: boolean;
  moveId?: string;
}

function hit(sourceId: number, target: { id: number; x: number; z: number }, o: HitOpts = {}): void {
  const s = sim.getEntity(sourceId);
  const d = s ? dirTo(s.x, s.z, target.x, target.z) : { x: 0, z: 1 };
  emit({
    type: "hit", tick: T(), sourceId, targetId: target.id, damage: 10, crit: !!o.crit, x: target.x, z: target.z,
    dirX: d.x, dirZ: d.z, moveId: o.moveId ?? "atk1", weight: o.weight ?? 0, backstab: !!o.backstab,
    marked: !!o.marked, armored: !!o.armored, killed: !!o.killed,
  });
}

function startAction(moveId: string, slot: "attack" | "dash" | "skill1" | "skill2" | "skill3" | "ultimate", action: "attack" | "dash" | "skill"): void {
  hero.action = action;
  hero.moveId = moveId;
  hero.actionSeq++;
  hero.actionTick = 0;
  emit({ type: "actionStart", tick: T(), id: hero.id, slot, moveId, dirX: 0, dirZ: 1 });
}

function endAction(): void {
  hero.action = "none";
  hero.moveId = "";
  hero.vx = hero.vz = 0;
}

function killEnemy(e: EnemyEntity): void {
  hit(hero.id, e, { weight: 2, killed: true });
  emit({ type: "death", tick: T(), id: e.id, killerId: hero.id });
  emit({ type: "despawn", tick: T(), id: e.id, reason: "killed" });
  sim.remove(e.id);
}

function respawn(e: EnemyEntity, x: number, z: number): EnemyEntity {
  const n = sim.addEnemy(x, z, e.archetype);
  emit({ type: "spawn", tick: T(), id: n.id, kind: "enemy", x, z });
  return n;
}

const ATK: Record<string, HitShape> = {
  atk1: { kind: "arc", radius: 2.3, angleDeg: 140 },
  atk2: { kind: "arc", radius: 2.3, angleDeg: 150 },
  atk3: { kind: "rect", length: 3.4, width: 1.3 },
  atk4: { kind: "arc", radius: 3.0, angleDeg: 210 },
};

function attack(moveId: string, weight: 0 | 1 | 2): void {
  startAction(moveId, "attack", "attack");
  after(0.1, () => {
    swing(hero.id, moveId, ATK[moveId] as HitShape);
    after(0.04, () => {
      for (const e of swarm) if (sim.getEntity(e.id)) hit(hero.id, e, { weight, moveId });
    });
  });
  after(0.4, endAction);
}

function shoot(projType: string, ownerId: number, x: number, z: number, vx: number, vz: number, life: number, onEnd?: () => void): void {
  const p = sim.addProjectile(x, z, ownerId, projType, vx, vz);
  emit({ type: "spawn", tick: T(), id: p.id, kind: "projectile", x, z });
  after(life, () => {
    emit({ type: "despawn", tick: T(), id: p.id, reason: "expired" });
    sim.remove(p.id);
    onEnd?.();
  });
}

function telegraph(e: EnemyEntity, attackId: string, shape: HitShape, sec: number, attached: boolean, cancelAt = -1): void {
  const d = dirTo(e.x, e.z, hero.x, hero.z);
  e.fx = e.prevFx = d.x;
  e.fz = e.prevFz = d.z;
  e.state = "windup";
  e.stateSeq++;
  emit({ type: "telegraph", tick: T(), id: e.id, attackId, shape, x: e.x, z: e.z, dirX: d.x, dirZ: d.z, ticks: Math.round(sec * 60), attached });
  if (attached) {
    // Quái xoay theo người chơi và nhích tới trong lúc gồng.
    e.vx = d.x * 0.8;
    e.vz = d.z * 0.8;
  }
  if (cancelAt >= 0) {
    after(cancelAt, () => {
      e.state = "stagger";
      e.vx = e.vz = 0;
    });
    after(cancelAt + 0.6, () => (e.state = "idle"));
    return;
  }
  after(sec, () => {
    e.state = "strike";
    e.vx = e.vz = 0;
    swing(e.id, attackId, shape, 0, e.fx, e.fz);
  });
  after(sec + 0.3, () => (e.state = "idle"));
}

const scenarios: Record<string, () => void> = {
  "Chém 1": () => attack("atk1", 0),
  "Chém 2": () => attack("atk2", 0),
  "Chém 3 (thẳng)": () => attack("atk3", 1),
  "Chém 4 (nặng)": () => attack("atk4", 2),
  "Chuỗi 4 nhát": () => {
    attack("atk1", 0);
    after(0.32, () => attack("atk2", 0));
    after(0.64, () => attack("atk3", 1));
    after(1.0, () => attack("atk4", 2));
  },
  "Nhát kết Huyết Nguyệt": () => {
    startAction("eclipseFinisher", "ultimate", "skill");
    after(0.2, () => {
      swing(hero.id, "eclipseFinisher", { kind: "circle", radius: 7, forward: 0 });
      for (const e of [...swarm, shooter, charger, elite]) if (sim.getEntity(e.id)) hit(hero.id, e, { weight: 2, crit: e === elite, moveId: "eclipseFinisher" });
    });
    after(0.7, endAction);
  },
  "Quái chém (tím)": () => swing(swarm[1]?.id ?? 0, "claw", { kind: "arc", radius: 1.6, angleDeg: 110 }, 0, 0, -1),
  "Quái bắn chém (ngọc)": () => swing(shooter.id, "slash", { kind: "arc", radius: 1.8, angleDeg: 120 }, 0, -0.6, -0.8),
  "Trúng nhẹ": () => hit(hero.id, swarm[1] as EnemyEntity, { weight: 0 }),
  "Trúng vừa": () => hit(hero.id, swarm[1] as EnemyEntity, { weight: 1 }),
  "Trúng nặng": () => hit(hero.id, swarm[1] as EnemyEntity, { weight: 2 }),
  "Chí mạng": () => hit(hero.id, swarm[1] as EnemyEntity, { weight: 1, crit: true }),
  "Đánh lén": () => hit(hero.id, swarm[1] as EnemyEntity, { weight: 1, backstab: true }),
  "Trúng giáp": () => hit(hero.id, elite, { weight: 1, armored: true }),
  "Người chơi trúng": () => hit(swarm[1]?.id ?? 0, hero, { weight: 1, moveId: "claw" }),
  "Giết quái": () => {
    const e = swarm[0] as EnemyEntity;
    if (!sim.getEntity(e.id)) return;
    killEnemy(e);
    after(1.2, () => (swarm[0] = respawn(e, -2.4, 2.8)));
  },
  "30 quái trúng cùng lúc": () => {
    const crowd: EnemyEntity[] = [];
    for (let i = 0; i < 30; i++) crowd.push(sim.addEnemy(-5 + (i % 6) * 2, 2 + Math.floor(i / 6) * 1.6, "swarm"));
    after(0.1, () => {
      swing(hero.id, "eclipseFinisher", { kind: "circle", radius: 9, forward: 0 });
      for (const e of crowd) hit(hero.id, e, { weight: 2, crit: Math.random() < 0.3, killed: Math.random() < 0.5 });
    });
    after(1.0, () => crowd.forEach((e) => sim.remove(e.id)));
  },
  "Cảnh báo quạt": () => telegraph(swarm[1] as EnemyEntity, "claw", { kind: "arc", radius: 2.2, angleDeg: 100 }, 0.8, false),
  "Cảnh báo tròn (tinh anh)": () => telegraph(elite, "slam", { kind: "circle", radius: 2.8, forward: 1 }, 1.0, false),
  "Cảnh báo lao (bám theo)": () => telegraph(charger, "charge", { kind: "rect", length: 7, width: 1.4 }, 1.0, true),
  "Cảnh báo bị ngắt": () => telegraph(elite, "slam", { kind: "circle", radius: 2.8, forward: 1 }, 1.2, false, 0.5),
  "Lướt": () => {
    startAction("dash", "dash", "dash");
    hero.vx = 16;
    after(0.2, endAction);
    after(1.0, () => {
      hero.x = hero.prevX = 0;
      hero.z = hero.prevZ = 0;
    });
  },
  "Truy Ảnh (dịch chuyển)": () => {
    startAction("pursuit", "skill2", "skill");
    const t = swarm[2] as EnemyEntity;
    emit({ type: "blink", tick: T(), id: hero.id, fromX: hero.x, fromZ: hero.z, toX: t.x - 0.8, toZ: t.z - 0.8 });
    hero.x = hero.prevX = t.x - 0.8;
    hero.z = hero.prevZ = t.z - 0.8;
    after(0.08, () => hit(hero.id, t, { weight: 2, marked: true, moveId: "pursuit" }));
    after(0.3, endAction);
    after(1.0, () => {
      hero.x = hero.prevX = 0;
      hero.z = hero.prevZ = 0;
    });
  },
  "Đánh dấu": () => {
    const t = swarm[1] as EnemyEntity;
    emit({ type: "mark", tick: T(), targetId: t.id, sourceId: hero.id });
  },
  "Loạn Vũ (xoáy)": () => {
    startAction("whirl", "skill3", "skill");
    for (let i = 0; i < 6; i++) {
      after(i * 0.25, () => {
        swing(hero.id, "whirl", { kind: "circle", radius: 2.4, forward: 0 }, i);
        for (const e of swarm) if (sim.getEntity(e.id)) hit(hero.id, e, { weight: 0, moveId: "whirl" });
      });
    }
    after(1.5, endAction);
  },
  "Nguyệt Trảm (sóng)": () => {
    startAction("crescent", "skill1", "skill");
    after(0.18, () => shoot("crescent", hero.id, hero.x, hero.z + 0.6, 0, 14, 0.7));
    after(0.5, endAction);
  },
  "Sóng Huyết Nguyệt": () => {
    for (const a of [-0.35, 0, 0.35]) shoot("eclipseWave", hero.id, hero.x, hero.z + 0.6, Math.sin(a) * 13, Math.cos(a) * 13, 0.75);
  },
  "Quái bắn đạn": () => {
    const d = dirTo(shooter.x, shooter.z, hero.x, hero.z);
    const dist = Math.hypot(shooter.x - hero.x, shooter.z - hero.z);
    shoot("bolt", shooter.id, shooter.x, shooter.z, d.x * 8, d.z * 8, (dist - 0.5) / 8, () => hit(shooter.id, hero, { weight: 1, moveId: "bolt" }));
  },
  "Vỡ giáp": () => emit({ type: "armorBreak", tick: T(), id: elite.id }),
  "Quái xuất hiện": () => {
    const x = (Math.random() - 0.5) * 8;
    const z = 3 + Math.random() * 4;
    const e = sim.addEnemy(x, z, "swarm");
    emit({ type: "spawn", tick: T(), id: e.id, kind: "enemy", x, z });
    after(2, () => sim.remove(e.id));
  },
  "Bật Huyết Nguyệt": () => {
    hero.eclipseTicks = 480;
    emit({ type: "eclipse", tick: T(), id: hero.id, active: true });
  },
  "Tắt Huyết Nguyệt": () => {
    hero.eclipseTicks = 0;
    emit({ type: "eclipse", tick: T(), id: hero.id, active: false });
  },
  "Lên mốc combo": () => {
    const tier = (hero.combo = (hero.combo % 3) + 1);
    emit({ type: "combo", tick: T(), id: hero.id, count: tier * 10, tier, tierUp: true, dropped: false });
  },
};

const phase2 = runScenarios({
  sim, hero, swarm: () => swarm, emit, after, tick: T, shoot,
});
Object.assign(scenarios, phase2);
const phase4 = phase4Scenarios({ sim, hero, swarm: () => swarm, emit, after, tick: T, shoot }, view);
Object.assign(scenarios, phase4);

function addButtons(list: Record<string, () => void>, containerId: string): void {
  for (const [name, fn] of Object.entries(list)) {
    const b = document.createElement("button");
    b.textContent = name;
    b.onclick = () => {
      audio.unlock();
      fn();
    };
    (document.getElementById(containerId) as HTMLDivElement).appendChild(b);
  }
}
addButtons(Object.fromEntries(Object.entries(scenarios).filter(([k]) => !(k in phase2) && !(k in phase4))), "buttons");
addButtons(phase2, "buttons2");
addButtons(phase4, "buttons4");

// Số đo nhanh: khung hình, số lần vẽ, số hạt.
const stats = document.getElementById("stats") as HTMLDivElement | null;
const inst = new SceneInstrumentation(view.scene);
inst.captureFrameTime = true;
let statTimer = 0;
(document.getElementById("sound") as HTMLButtonElement).onclick = () => audio.unlock();
const slow = document.getElementById("slow") as HTMLInputElement;

// ---- Vòng lặp: sim giả 60 Hz, có chế độ dừng hình để chụp ảnh ----
// shots=t1,t2,... : chụp chuỗi khung trong một lần nạp (ảnh JPEG của canvas ghi vào thẻ #shotData, đọc bằng
// chrome --headless --dump-dom, xem tools/vfx/capture_fx.py). Không có shots thì at=<giây> dừng hình một lần.
const shotTimes = (params.get("shots") ?? "").split(",").filter((x) => x !== "").map(Number);
let freezeAt = shotTimes.length > 0 ? (shotTimes[0] as number) : params.get("at") === null ? -1 : Number(params.get("at"));
const autoplay = params.get("play");
if (params.get("eclipse") === "1") scenarios["Bật Huyết Nguyệt"]?.();
if (params.get("orbs") === "5") scenarios["Vòng 5 hệ"]?.();
// pre=<kịch bản>|<kịch bản> : chạy trước lúc tự phát (ví dụ đổi màu nền để thử độ đọc của vòng báo).
for (const name of (params.get("pre") ?? "").split("|")) if (name) scenarios[name]?.();
// hide=tên1,tên2 : ẩn vài lưới (ví dụ fxRamp_smoke) để soi lớp nào gây lỗi hình.
const hidden = (params.get("hide") ?? "").split(",").filter((x) => x !== "");
let elapsed = 0;
let acc = 0;
let started = autoplay === null;
let frozen = false;
const STEP = 1 / 60;

function advance(dt: number): void {
  acc += dt;
  while (acc >= STEP) {
    acc -= STEP;
    sim.step(STEP);
    simTime += STEP;
    for (let i = timers.length - 1; i >= 0; i--) {
      const t = timers[i];
      if (t && t.at <= simTime) {
        timers.splice(i, 1);
        t.fn();
      }
    }
  }
  view.sync(dt);
  fx.update(dt);
  audio.update(dt);
}

function frame(real: number): void {
  if (!started) {
    // Chờ texture nạp xong (khoảng nửa giây) rồi mới chạy kịch bản tự động.
    // Đếm khung thay vì giây: Chrome headless có thể báo dt bằng 0.
    elapsed += 1;
    if (elapsed > 30) {
      started = true;
      elapsed = 0;
      if (autoplay) scenarios[autoplay]?.();
    }
    advance(0);
  } else if (freezeAt >= 0) {
    if (!frozen) {
      // Bước cố định để ảnh chụp lặp lại được.
      advance(STEP);
      elapsed += STEP;
      if (elapsed >= freezeAt) frozen = true;
    }
  } else {
    advance(Math.min(0.1, real) * (slow.checked ? 0.25 : 1));
  }
  for (const name of hidden) {
    const m = view.scene.getMeshByName(name);
    if (m) m.isVisible = false;
  }
  view.scene.render();
  if (stats && ++statTimer % 20 === 0) {
    stats.textContent = `${view.engine.getFps().toFixed(0)} fps, ${inst.drawCallsCounter.current} lần vẽ, ${view.scene.getActiveMeshes().length} lưới`;
  }
}

if (freezeAt >= 0) {
  // Chế độ chụp ảnh: chạy bằng setTimeout vì Chrome headless gần như không gọi requestAnimationFrame.
  const shotData: string[] = [];
  let shotIndex = 0;
  const loop = (): void => {
    frame(STEP);
    if (frozen && shotIndex < shotTimes.length) {
      shotData.push(canvas.toDataURL("image/jpeg", 0.88));
      shotIndex++;
      if (shotIndex < shotTimes.length) {
        freezeAt = shotTimes[shotIndex] as number;
        frozen = false;
      } else {
        const box = document.createElement("textarea");
        box.id = "shotData";
        box.style.display = "none";
        box.textContent = shotData.join(" ");
        document.body.appendChild(box);
      }
    }
    if (frozen) document.body.dataset.frozen = "1";
    setTimeout(loop, frozen ? 100 : 16);
  };
  loop();
} else {
  view.engine.runRenderLoop(() => frame(view.engine.getDeltaTime() / 1000));
}

// Cho phép gọi tay từ console hoặc công cụ chụp ảnh.
// until(giây): ở chế độ dừng hình (có at), chạy tiếp tới mốc mới rồi dừng lại, để chụp chuỗi khung không cần nạp lại trang.
const until = (sec: number): void => {
  freezeAt = sec;
  frozen = false;
  delete document.body.dataset.frozen;
};
// bench(n, render): chạy n bước sim giả và cập nhật VFX (có vẽ nếu render), trả về mili giây trung bình mỗi khung.
const bench = (n: number, render: boolean): number => {
  const t0 = performance.now();
  for (let i = 0; i < n; i++) {
    advance(STEP);
    if (render) view.scene.render();
  }
  return (performance.now() - t0) / n;
};
(window as unknown as { __fxdemo: unknown }).__fxdemo = { scenarios, sim, view, bus, until, bench };
