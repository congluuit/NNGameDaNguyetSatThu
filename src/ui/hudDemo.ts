/**
 * Trang thử HUD độc lập (sandbox/hud-demo.html): SimView giả, ViewApi giả, bus giả và nút phát sự kiện.
 * Không cần sim thật hay Babylon, dùng để chỉnh giao diện và chụp ảnh.
 * Mặc định chạy lượt chơi giả 10 phòng (hudDemoRun.ts). ?trial là sân thử Phase 1.
 * Tham số URL: ?touch ép chế độ cảm ứng, ?auto=0 tắt tự đánh, ?panel=1 mở sẵn bảng nút,
 * ?warp=3 chạy trước 3 giây, ?still kết thúc hoạt ảnh để chụp ảnh, ?scene=death|lowhp|clear|eclipse|busy|reward|rare|door|boss|enraged|victory|defeat|list|dash4.
 * Ngoài trận (hudDemoCamp.ts): ?scene=camp|stages|settings|equip|sigil|chest|codex|loot|runset, ?lang=en, ?fresh.
 */
import { soloCoop } from "../net/solo";
import type { Scene } from "@babylonjs/core/scene";
import { defaultMods } from "../data/rewards";
import { STAGES } from "../data/stages";
import type { PresentationContext, SimView, ViewApi } from "../game/context";
import { InputMixer } from "../input/inputMixer";
import { KeyboardMouseSource } from "../input/keyboardMouse";
import { TouchSource } from "../input/touch";
import type { InputContext } from "../input/types";
import { SIM_HZ } from "../sim/core/constants";
import type { EnemyEntity, Entity, PlayerEntity } from "../sim/core/entity";
import { SimEventBus } from "../sim/core/events";
import type { SimEvent } from "../sim/core/events";
import { Button, emptyCommand } from "../sim/core/input";
import { maxDashCharges } from "../sim/player/state";
import { createRunState } from "../sim/run/runState";
import { CAMP_SCENES, createDemoApp, createDemoMeta, openDemoScene, settleAnimations } from "./hudDemoCamp";
import { DemoRun } from "./hudDemoRun";
import { createHud } from "./index";

const params = new URLSearchParams(location.search);
const trial = params.has("trial");
const scene = params.get("scene");
const app = createDemoApp(!trial && CAMP_SCENES.includes(scene ?? "") ? "camp" : "run");
const meta = await createDemoMeta(params);
const canvas = document.getElementById("game-canvas") as HTMLCanvasElement;
const uiRoot = document.getElementById("ui-root") as HTMLElement;
const g = canvas.getContext("2d") as CanvasRenderingContext2D;

const base = { vx: 0, vz: 0, fx: 0, fz: 1, prevX: 0, prevZ: 0, prevFx: 0, prevFz: 1 };
const player = {
  ...base, id: 1, kind: "player", team: "heroes", x: 0, z: 0, radius: 0.45, playerId: 0, heroId: "daLiem",
  hp: 100, maxHp: 100, mass: 1, moveSpeed: 6.5, buttons: 0, prevButtons: 0, aimX: 0, aimZ: 1,
  action: "none", moveId: "", actionTick: 0, actionSeq: 0, dashCharges: 2, dashRechargeTicks: 0,
  cooldowns: [0, 0, 0] as [number, number, number], gauge: 35, eclipseTicks: 0, combo: 0, comboTicks: 0, invulnTicks: 0, hitstopTicks: 0,
  mods: defaultMods(), orbAngle: 0,
} as PlayerEntity;
const entities = new Map<number, Entity>([[player.id, player]]);
let nextId = 2;
let tick = 0;
let halfSize = 16;

function spawnEnemy(archetype: string, x: number, z: number): EnemyEntity {
  const elite = archetype === "elite";
  const boss = archetype === "boss";
  const hp = boss ? 1400 : elite ? 600 : 120;
  const armor = boss ? 300 : elite ? 150 : 0;
  const e = {
    ...base, id: nextId++, kind: "enemy", team: "monsters", archetype, x, z, radius: boss ? 1.4 : elite ? 0.9 : 0.5,
    hp, maxHp: hp, mass: 1, moveSpeed: 2, state: "chase", stateTick: 0,
    stateSeq: 0, attackId: "", markTicks: 0, armor, maxArmor: armor, hitstopTicks: 0, bossPhase: boss ? 1 : 0,
    // Các trường sim khác không cần cho HUD.
  } as EnemyEntity;
  entities.set(e.id, e);
  return e;
}

const idleState = createRunState();
/** Màn cài đặt trong lượt chơi đang mở (ctx.actions.setPaused): sim giả đứng yên. */
let paused = false;
const bus = new SimEventBus();
function emit(e: SimEvent): void {
  bus.dispatch([e]);
}

let wave = 0;
const WAVES = 5;
function startWave(i: number, total = WAVES): void {
  wave = i;
  for (let n = 0; n < 6; n++) {
    const a = (n / 6) * Math.PI * 2;
    spawnEnemy(trial && n === 0 && i % 2 === 1 ? "elite" : "swarm", player.x + Math.cos(a) * 5, player.z + Math.sin(a) * 4);
  }
  emit({ type: "wave", tick, index: i, total, count: 6 });
}
function clearEnemies(): void {
  for (const id of [...entities.keys()]) if (id !== player.id) entities.delete(id);
}

const run = new DemoRun({
  emit,
  tick: () => tick,
  player,
  clearEnemies,
  spawnEnemy,
  startWave,
  setHalfSize: (h) => (halfSize = h),
});
run.bossLookup = (id) => {
  const e = entities.get(id);
  return e && e.kind === "enemy" ? e : undefined;
};

const sim: SimView = {
  get tick() {
    return tick;
  },
  getEntity: (id) => entities.get(id),
  entities: () => entities.values(),
  getPlayerEntity: (pid) => (pid === 0 && entities.has(player.id) ? player : undefined),
  get arenaHalfSize() {
    return halfSize;
  },
  run: {
    get state() {
      return trial || app.mode === "camp" ? idleState : run.state;
    },
  },
};

// Camera giả: nhìn nghiêng từ trên xuống, bám người chơi.
let camX = 0;
let camZ = 0;
const PX_PER_M = (): number => Math.min(canvas.clientWidth, canvas.clientHeight * 1.6) / 22;
const view: ViewApi = {
  scene: {} as Scene,
  getDisplayPosition: (id) => {
    const e = entities.get(id);
    return e ? { x: e.x, z: e.z } : null;
  },
  worldToScreen(x, y, z, out) {
    const k = PX_PER_M();
    out.x = canvas.clientWidth / 2 + (x - camX) * k;
    out.y = canvas.clientHeight * 0.55 - (z - camZ) * k * 0.72 - y * k * 0.85;
    return true;
  },
  addTrauma() {},
};

function restart(): void {
  clearEnemies();
  Object.assign(player, { hp: 100, maxHp: 100, action: "none", combo: 0, comboTicks: 0, gauge: 35, eclipseTicks: 0, x: 0, z: 0, mods: defaultMods(), dashCharges: 2 });
  if (trial) startWave(0);
  else run.start();
  camX = player.x;
  camZ = player.z;
}

const ctx: PresentationContext = {
  bus, sim, view, localPlayer: 0, coop: soloCoop(), uiRoot, canvas, meta, app,
  actions: {
    chooseReward: (i) => (run.pendingChoice = i + 1),
    restartRun: () => {
      app.setLoot(null);
      restart();
    },
    startRun: (id) => {
      run.stage = STAGES[id] ?? run.stage;
      app.setStage(run.stage.id);
      app.setLoot(null);
      app.setMode("run");
      restart();
    },
    returnToCamp: () => {
      clearEnemies();
      Object.assign(player, { hp: 100, action: "none", combo: 0, eclipseTicks: 0 });
      app.setMode("camp");
    },
    setPaused: (on) => {
      paused = on;
    },
  },
};
// Như game thật: lượt chơi kết thúc thì ghi kết quả vào file lưu ngay, màn kết quả đọc app.lastLoot.
bus.on("runEnd", (e) => {
  if (!trial) app.setLoot(meta.applyRunResult(run.state.stageId, e.victory, e.stars, e.stats));
});
const hud = createHud(ctx, { onRestart: () => restart() });
const input = new InputMixer();
input.add(new KeyboardMouseSource(canvas));
input.add(new TouchSource(uiRoot), 1);
const cmd = emptyCommand();
const inputCtx: InputContext = { cameraForwardX: 0, cameraForwardZ: 1, aimOrigin: null, projectToGround: () => null };

/** Một đòn của người chơi trúng quái (giả lập sim). */
function hitEnemy(e: EnemyEntity, damage: number, crit: boolean): void {
  let dmg = damage;
  let armored = false;
  if (e.armor > 0) {
    e.armor = Math.max(0, e.armor - dmg * 0.7);
    dmg = Math.round(dmg * 0.3);
    armored = true;
    if (e.armor === 0) emit({ type: "armorBreak", tick, id: e.id });
  }
  e.hp -= dmg;
  run.onDamageDealt(dmg);
  const killed = e.hp <= 0;
  emit({
    type: "hit", tick, sourceId: player.id, targetId: e.id, damage: dmg, crit, x: e.x, z: e.z,
    dirX: 0, dirZ: 0, moveId: "atk1", weight: crit ? 2 : 0, backstab: false, marked: e.markTicks > 0, armored, killed,
  });
  if (killed) {
    entities.delete(e.id);
    run.onKill();
    emit({ type: "death", tick, id: e.id, killerId: player.id });
  }
  player.combo++;
  run.onCombo(player.combo);
  player.comboTicks = Math.round(2.5 * SIM_HZ);
  player.gauge = Math.min(100, player.gauge + (player.eclipseTicks > 0 ? 0 : 1.5));
  const tiers = [10, 25, 50];
  const tier = tiers.filter((t) => player.combo >= t).length;
  emit({ type: "combo", tick, id: player.id, count: player.combo, tier, tierUp: tiers.includes(player.combo), dropped: false });
  if (enemies().length === 0) {
    if (!trial) run.onRoomEmpty();
    else if (wave + 1 < WAVES) startWave(wave + 1);
    else emit({ type: "arenaClear", tick });
  }
}

function enemies(): EnemyEntity[] {
  return [...entities.values()].filter((e): e is EnemyEntity => e.kind === "enemy");
}

function hurtPlayer(dmg: number): void {
  if (player.action === "dead") return;
  run.onDamageTaken(Math.min(dmg, player.hp));
  player.hp = Math.max(0, player.hp - dmg);
  // Đòn đến từ một con quái có thật trên sân, để màn thua có tên và mẹo như game thật.
  let src = 99;
  for (const e of entities.values()) if (e.kind === "enemy") { src = e.id; break; }
  emit({
    type: "hit", tick, sourceId: src, targetId: player.id, damage: dmg, crit: false, x: player.x, z: player.z,
    dirX: 0, dirZ: 0, moveId: "bite", weight: 1, backstab: false, marked: false, armored: false, killed: player.hp <= 0,
  });
  if (player.hp <= 0) player.action = "dead";
}

const SKILL_CD = [5, 8, 12];
let auto = params.get("auto") !== "0";
let autoTimer = 0;

function simStep(): void {
  tick++;
  input.sample(inputCtx, cmd);
  const p = player;
  const pressed = cmd.buttons & ~p.prevButtons;
  p.prevButtons = p.buttons;
  p.buttons = cmd.buttons;
  const maxDash = maxDashCharges(p);
  if (p.action !== "dead") {
    p.x += cmd.moveX * p.moveSpeed / SIM_HZ;
    p.z += cmd.moveZ * p.moveSpeed / SIM_HZ;
    if (pressed & Button.Dash && p.dashCharges > 0) {
      p.dashCharges--;
      if (p.dashRechargeTicks === 0) p.dashRechargeTicks = Math.round(2.5 * SIM_HZ);
    }
    [Button.Skill1, Button.Skill2, Button.Skill3].forEach((b, i) => {
      if (pressed & b && p.cooldowns[i] === 0) {
        p.cooldowns[i] = SKILL_CD[i]! * SIM_HZ;
        const list = enemies();
        list.slice(0, 4).forEach((e) => hitEnemy(e, 60 + Math.round(Math.random() * 40), Math.random() < 0.3));
      }
    });
    if (pressed & Button.Ultimate && p.gauge >= 100 && p.eclipseTicks === 0) {
      p.gauge = 0;
      p.eclipseTicks = 8 * SIM_HZ;
      emit({ type: "eclipse", tick, id: p.id, active: true });
    }
    if (p.buttons & Button.Attack && tick % 12 === 0) {
      const e = enemies()[0];
      if (e) hitEnemy(e, 18 + Math.round(Math.random() * 8), Math.random() < 0.15);
    }
  }
  for (let i = 0; i < 3; i++) p.cooldowns[i] = Math.max(0, (p.cooldowns[i] ?? 0) - 1);
  if (p.dashCharges > maxDash) p.dashCharges = maxDash;
  if (p.dashCharges < maxDash && p.dashRechargeTicks === 0) p.dashRechargeTicks = Math.round(2.5 * SIM_HZ);
  if (p.dashRechargeTicks > 0 && --p.dashRechargeTicks === 0) {
    p.dashCharges = Math.min(maxDash, p.dashCharges + 1);
    if (p.dashCharges < maxDash) p.dashRechargeTicks = Math.round(2.5 * SIM_HZ);
  }
  if (p.eclipseTicks > 0 && --p.eclipseTicks === 0) emit({ type: "eclipse", tick, id: p.id, active: false });
  if (p.comboTicks > 0 && --p.comboTicks === 0) {
    p.combo = 0;
    emit({ type: "combo", tick, id: p.id, count: 0, tier: 0, tierUp: false, dropped: true });
  }
  for (const e of enemies()) if (e.markTicks > 0) e.markTicks--;

  if (auto && p.action !== "dead" && ++autoTimer % 9 === 0) {
    const list = enemies();
    const e = list[Math.floor(Math.random() * list.length)];
    if (e) hitEnemy(e, 14 + Math.round(Math.random() * 12), Math.random() < 0.18);
    if (autoTimer % 150 === 0 && list.length > 0) hurtPlayer(7);
  }
  if (!trial && app.mode === "run") run.step(auto);
}

// ---------------------------------------------------------------- vẽ nền giả
function drawScene(): void {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr)) canvas.width = Math.round(w * dpr);
  if (canvas.height !== Math.round(h * dpr)) canvas.height = Math.round(h * dpr);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const grad = g.createRadialGradient(w / 2, h * 0.55, 40, w / 2, h * 0.55, Math.max(w, h) * 0.7);
  grad.addColorStop(0, "#2a2f3d");
  grad.addColorStop(1, "#0b0d14");
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  const p = { x: 0, y: 0 };
  const L = halfSize;
  g.strokeStyle = "#ffffff10";
  for (let i = -L; i <= L; i += 2) {
    view.worldToScreen(i, 0, -L, p);
    const ax = p.x, ay = p.y;
    view.worldToScreen(i, 0, L, p);
    g.beginPath(); g.moveTo(ax, ay); g.lineTo(p.x, p.y); g.stroke();
    view.worldToScreen(-L, 0, i, p);
    const bx = p.x, by = p.y;
    view.worldToScreen(L, 0, i, p);
    g.beginPath(); g.moveTo(bx, by); g.lineTo(p.x, p.y); g.stroke();
  }
  const k = PX_PER_M();
  const rs = sim.run.state;
  if (rs.phase === "door") {
    view.worldToScreen(rs.doorX, 0, rs.doorZ, p);
    g.fillStyle = "#b3122a88";
    g.beginPath(); g.ellipse(p.x, p.y, 1.7 * k, 1.7 * k * 0.6, 0, 0, Math.PI * 2); g.fill();
  }
  const sorted = [...entities.values()].sort((a, b) => b.z - a.z);
  for (const e of sorted) {
    view.worldToScreen(e.x, 0, e.z, p);
    g.fillStyle = "#0008";
    g.beginPath(); g.ellipse(p.x, p.y, e.radius * k, e.radius * k * 0.5, 0, 0, Math.PI * 2); g.fill();
    const tall = e.kind === "player" ? 1.7 : e.kind === "enemy" && e.archetype === "boss" ? 3.4 : e.kind === "enemy" && e.archetype === "elite" ? 2.4 : 1.3;
    g.fillStyle = e.kind === "player" ? "#8e0d20" : "#5d6b52";
    g.strokeStyle = "#000";
    g.lineWidth = 3;
    g.beginPath();
    g.roundRect(p.x - e.radius * k * 0.8, p.y - tall * k * 0.85, e.radius * k * 1.6, tall * k * 0.85, 8);
    g.fill(); g.stroke();
  }
}

// ---------------------------------------------------------------- bảng nút
function buildPanel(): void {
  const host = document.getElementById("demo") as HTMLElement;
  if (params.get("panel") === "1") host.classList.add("open");
  const t = document.createElement("button");
  t.textContent = "Thử";
  t.onclick = () => host.classList.toggle("open");
  const box = document.createElement("div");
  box.className = "box";
  host.append(t, box);
  const add = (label: string, fn: () => void): void => {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = () => {
      fn();
      b.blur();
    };
    box.appendChild(b);
  };
  const firstEnemy = (): EnemyEntity | undefined => enemies()[0];
  add("Trúng thường", () => { const e = firstEnemy(); if (e) hitEnemy(e, 23, false); });
  add("Chí mạng", () => { const e = firstEnemy(); if (e) hitEnemy(e, 87, true); });
  add("Loạt 12 đòn", () => { for (let i = 0; i < 12; i++) setTimeout(() => { const e = firstEnemy(); if (e) hitEnemy(e, 11, i % 4 === 0); }, i * 40); });
  add("Mất máu", () => hurtPlayer(18));
  add("Đánh dấu", () => enemies().forEach((e) => (e.markTicks = 6 * SIM_HZ)));
  add("Sinh elite", () => spawnEnemy("elite", player.x + 3, player.z + 2));
  add("Chết", () => hurtPlayer(999));
  add("Đầy gauge", () => (player.gauge = 100));
  add("Huyết Nguyệt", () => { player.eclipseTicks = 8 * SIM_HZ; emit({ type: "eclipse", tick, id: player.id, active: true }); });
  add("Hồi 3 skill", () => { player.cooldowns = [5 * SIM_HZ, 3.4 * SIM_HZ, 0.6 * SIM_HZ]; });
  if (trial) {
    add("Đợt kế", () => startWave(Math.min(WAVES - 1, wave + 1)));
    add("Dọn sân", () => emit({ type: "arenaClear", tick }));
  } else {
    add("Dọn phòng", () => run.skipRoom());
    add("Bảng thưởng", () => run.offer(false));
    add("Thưởng tinh anh", () => run.offer(true));
    add("Phòng boss", () => run.jumpToRoom(9));
    add("Thắng", () => { run.state.stats.ticks = 7 * 60 * SIM_HZ; run.endRun(true); });
    add("Lướt 4 lần", () => {
      for (let i = 0; i < 3; i++) run.grantReward(0, "shadowStep");
    });
  }
  const lab = document.createElement("label");
  const cb = document.createElement("input");
  cb.type = "checkbox";
  cb.checked = auto;
  cb.onchange = () => (auto = cb.checked);
  lab.append(cb, document.createTextNode(" Tự đánh"));
  box.appendChild(lab);
}

// ---------------------------------------------------------------- khởi động
if (app.mode === "run") restart();
function seedRewards(n: number): void {
  for (const id of ["crescentSplit", "orb_fire", "vitality", "shadowStep", "keenEye", "orb_ice", "whirlStorm", "edge"].slice(0, n)) {
    run.grantReward(0, id);
  }
}
if (scene === "death") hurtPlayer(999);
if (scene === "lowhp") hurtPlayer(78);
if (scene === "clear") emit({ type: "arenaClear", tick });
if (scene === "eclipse") {
  player.eclipseTicks = 6.4 * SIM_HZ;
  emit({ type: "eclipse", tick, id: player.id, active: true });
}
if (scene === "busy") {
  player.cooldowns = [4.2 * SIM_HZ, 0.7 * SIM_HZ, 0];
  player.dashCharges = 1;
  player.dashRechargeTicks = 80;
  player.gauge = 72;
  player.hp = 64;
}
if (!trial && scene) {
  if (scene === "reward" || scene === "rare") {
    seedRewards(3);
    run.skipRoom();
    if (scene === "rare") run.offer(true);
  }
  if (scene === "door") {
    seedRewards(2);
    run.skipRoom();
    run.pendingChoice = 1;
  }
  if (scene === "boss" || scene === "enraged") {
    seedRewards(6);
    run.jumpToRoom(9);
  }
  if (scene === "victory" || scene === "defeat" || scene === "loot") {
    seedRewards(7);
    run.jumpToRoom(scene === "defeat" ? 6 : 9);
    Object.assign(run.state.stats, { ticks: 8 * 60 * SIM_HZ + 23 * SIM_HZ, kills: 214, damageDealt: 48230, damageTaken: scene === "defeat" ? 260 : 184, maxCombo: 87 });
    if (scene === "defeat") hurtPlayer(999); else { clearEnemies(); run.endRun(true); }
  }
  if (scene === "list") seedRewards(6);
  if (scene === "dash4") {
    run.grantReward(0, "shadowStep");
    run.grantReward(0, "shadowStep");
    run.grantReward(0, "shadowStep");
  }
}
buildPanel();

// Bảng chỉnh với Game giả (cheats, director, run, renderer tối thiểu) để thử giao diện bảng.
const fakeGame = {
  timeScale: 1,
  restart,
  get pendingChoice() {
    return run.pendingChoice;
  },
  set pendingChoice(v: number) {
    run.pendingChoice = v;
  },
  world: {
    cheats: { godMode: false, noCooldown: false, infiniteGauge: false },
    director: { paused: false, skipWave: () => startWave(Math.min(WAVES - 1, wave + 1)) },
    get arenaHalfSize() {
      return halfSize;
    },
    get entityCount() {
      return entities.size;
    },
    run,
    spawnEnemy,
    getPlayerEntity: sim.getPlayerEntity,
  },
  renderer: { setOutlineMode: (m: string) => console.info("viền", m), engine: { getFps: () => 60 } },
};
void import("../debug/tuningPanel").then((m) => m.createTuningPanel(fakeGame as unknown as Parameters<typeof m.createTuningPanel>[0]));

if (scene === "enraged") {
  const b = run.state.bossId ? (entities.get(run.state.bossId) as EnemyEntity | undefined) : undefined;
  if (b) { b.hp = b.maxHp * 0.42; b.armor = 0; }
}

// ?warp=3 chạy trước 3 giây giả lập ngay lúc tải (Chrome headless gần như không chạy rAF khi chụp ảnh).
const warp = Math.min(30, Number(params.get("warp") ?? 0) || 0);
for (let i = 0; i < warp * SIM_HZ; i++) {
  simStep();
  camX = player.x;
  camZ = player.z;
  hud.update(1 / SIM_HZ);
}
if (scene === "list") (document.querySelector(".nst-rwlist-btn") as HTMLElement | null)?.click();
openDemoScene(scene);
// ?still: kết thúc ngay mọi hoạt ảnh đang chạy (ảnh chụp headless không bị bắt giữa chừng).
if (params.has("still")) settleAnimations();

let acc = 0;
let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  acc += paused ? 0 : dt * fakeGame.timeScale;
  while (acc >= 1 / SIM_HZ) {
    simStep();
    acc -= 1 / SIM_HZ;
  }
  camX += (player.x - camX) * Math.min(1, dt * 6);
  camZ += (player.z - camZ) * Math.min(1, dt * 6);
  drawScene();
  hud.update(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
canvas.focus();
