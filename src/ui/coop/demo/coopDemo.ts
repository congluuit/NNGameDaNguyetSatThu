/**
 * Trang thử ui co-op (sandbox/coop-demo.html): HUD thật (createHud) trên sim giả, CoopApi giả (fakeCoop.ts),
 * file lưu thật trong bộ nhớ (hudDemoCamp.ts), lượt chơi giả (hudDemoRun.ts). Không cần Babylon hay mạng.
 * Tham số ?coop=:
 *   lobby (mặc định): trại, màn Đồng hành lúc chơi đơn.
 *   host: chủ phòng đang mời (mã QR, ô mã trả lời). join: khách ở bước dán mã mời.
 *   client: khách đang đưa mã trả lời, chờ chủ phòng. room: chủ phòng trong phòng bốn người.
 *   camp: trại khi chủ phòng có phòng (số người trên nút, dải thành viên). guest: trại của khách (Xuất chinh khóa).
 *   run: lượt chơi bốn người, một đồng đội gục gần, một gục ngoài khung nhìn. down: mình gục, đồng đội đang hồi sinh.
 *   result: khách thua lượt chơi (không có nút Chơi lại).
 * Thêm ?lang=en để xem tiếng Anh, ?pause để đứng sim (chụp ảnh), ?still để dừng hoạt ảnh.
 */
import type { Scene } from "@babylonjs/core/scene";
import { COOP } from "../../../data/coop";
import { defaultMods } from "../../../data/rewards";
import { STAGES } from "../../../data/stages";
import type { PresentationContext, SimView, ViewApi } from "../../../game/context";
import { SIM_HZ, secondsToTicks } from "../../../sim/core/constants";
import type { EnemyEntity, Entity, PlayerEntity } from "../../../sim/core/entity";
import { SimEventBus } from "../../../sim/core/events";
import type { SimEvent } from "../../../sim/core/events";
import { createRunState } from "../../../sim/run/runState";
import { createDemoApp, createDemoMeta, settleAnimations } from "../../hudDemoCamp";
import { DemoRun } from "../../hudDemoRun";
import { setLang, getLang } from "../../i18n";
import { createHud } from "../../index";
import { createFakeCoop } from "./fakeCoop";

const params = new URLSearchParams(location.search);
const scene = params.get("coop") ?? "lobby";
const RUN_SCENES = ["run", "down", "result"];
const app = createDemoApp(RUN_SCENES.includes(scene) ? "run" : "camp");
const meta = await createDemoMeta(params);
const canvas = document.getElementById("game-canvas") as HTMLCanvasElement;
const uiRoot = document.getElementById("ui-root") as HTMLElement;
const g = canvas.getContext("2d") as CanvasRenderingContext2D;
const { api: coop, ctl } = createFakeCoop({ hostScanMs: scene === "client" ? 0 : 4000 });
let localPlayer = scene === "result" || scene === "guest" ? 1 : 0;

// ---------------------------------------------------------------- sim giả
const base = { vx: 0, vz: 0, fx: 0, fz: 1, prevX: 0, prevZ: 0, prevFx: 0, prevFz: 1 };
function makePlayer(id: number, playerId: number, x: number, z: number): PlayerEntity {
  return {
    ...base, id, kind: "player", team: "heroes", x, z, radius: 0.45, playerId, heroId: "daLiem",
    hp: 100, maxHp: 100, mass: 1, moveSpeed: 6.5, buttons: 0, prevButtons: 0, aimX: 0, aimZ: 1,
    action: "none", moveId: "", actionTick: 0, actionSeq: 0, dashCharges: 2, dashRechargeTicks: 0,
    cooldowns: [0, 0, 0], gauge: 35, eclipseTicks: 0, combo: 0, comboTicks: 0, invulnTicks: 0, hitstopTicks: 0,
    mods: defaultMods(), orbAngle: 0, reviveTicks: 0,
  } as unknown as PlayerEntity;
}
const players = [makePlayer(1, 0, 0, 0), makePlayer(2, 1, 4, 3), makePlayer(3, 2, -3, 2), makePlayer(4, 3, 15, -1)];
const entities = new Map<number, Entity>();
let nextId = 10;
let tick = 0;
let halfSize = 16;
const bus = new SimEventBus();
const emit = (e: SimEvent): void => bus.dispatch([e]);
const activePlayers = (): PlayerEntity[] => players.filter((p) => coop.state.members.some((m) => m.playerId === p.playerId) || p.playerId === localPlayer);
function syncEntities(): void {
  for (const p of players) entities.delete(p.id);
  for (const p of activePlayers()) entities.set(p.id, p);
}
const me = (): PlayerEntity => players.find((p) => p.playerId === localPlayer)!;

function spawnEnemy(archetype: string, x: number, z: number): EnemyEntity {
  const hp = archetype === "boss" ? 1400 : 120;
  const e = {
    ...base, id: nextId++, kind: "enemy", team: "monsters", archetype, x, z, radius: 0.5,
    hp, maxHp: hp, mass: 1, moveSpeed: 2, state: "chase", stateTick: 0, stateSeq: 0, attackId: "",
    markTicks: 0, armor: 0, maxArmor: 0, hitstopTicks: 0, bossPhase: 0,
  } as unknown as EnemyEntity;
  entities.set(e.id, e);
  return e;
}
const run = new DemoRun({
  emit,
  tick: () => tick,
  get player() {
    return me();
  },
  clearEnemies: () => {
    for (const [id, e] of entities) if (e.kind === "enemy") entities.delete(id);
  },
  spawnEnemy,
  startWave: (i, total) => {
    for (let n = 0; n < 5; n++) spawnEnemy("swarm", -6 + n * 3, 6 + (n % 2) * 2);
    emit({ type: "wave", tick, index: i, total, count: 5 });
  },
  setHalfSize: (h) => (halfSize = h),
});
const idle = createRunState();
const sim: SimView = {
  get tick() {
    return tick;
  },
  getEntity: (id) => entities.get(id),
  entities: () => entities.values(),
  getPlayerEntity: (pid) => {
    const p = players.find((x) => x.playerId === pid);
    return p && entities.has(p.id) ? p : undefined;
  },
  get arenaHalfSize() {
    return halfSize;
  },
  run: {
    get state() {
      return app.mode === "camp" ? idle : run.state;
    },
  },
};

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

const ctx: PresentationContext = {
  bus, sim, view, coop, uiRoot, canvas, meta, app,
  get localPlayer() {
    return localPlayer;
  },
  actions: {
    chooseReward: (i) => (run.pendingChoice = i + 1),
    restartRun: () => {
      if (coop.state.role === "client") return;
      app.setLoot(null);
      startRun();
    },
    startRun: (id) => {
      if (coop.state.role === "client") return;
      run.stage = STAGES[id] ?? run.stage;
      app.setStage(run.stage.id);
      startRun();
    },
    returnToCamp: () => {
      if (coop.state.status !== "idle") ctl.setStatus("lobby");
      app.setMode("camp");
    },
    setPaused: () => {},
  },
};

function startRun(): void {
  if (coop.state.status !== "idle") ctl.setStatus("inRun");
  syncEntities();
  for (const p of activePlayers()) Object.assign(p, { hp: 100, action: "none", reviveTicks: 0 });
  app.setLoot(null);
  app.setMode("run");
  run.start();
  for (const [i, p] of activePlayers().entries()) {
    p.x = [0, 4, -3, 15][i] ?? 0;
    p.z = [0, 3, 2, -1][i] ?? 0;
  }
  camX = me().x;
  camZ = me().z;
}

/** Hạ một người chơi (máu về 0, phát death như sim). */
function down(p: PlayerEntity, revive = 0): void {
  p.hp = 0;
  p.action = "dead";
  p.reviveTicks = revive;
  emit({ type: "death", tick, id: p.id, killerId: null } as SimEvent);
}

const FULL = secondsToTicks(COOP.reviveSec);
function simStep(): void {
  tick++;
  const t = tick / SIM_HZ;
  const list = activePlayers();
  // Đồng đội còn đứng đi vòng quanh, người số 2 đứng cạnh người gục gần nhất để hồi sinh.
  for (const p of list) {
    if (p.playerId === localPlayer || p.action === "dead") continue;
    const target = list.find((o) => o !== p && o.action === "dead" && Math.hypot(o.x - p.x, o.z - p.z) < 8);
    if (target && p.playerId === 2) {
      p.x += (target.x + 1 - p.x) * 0.05;
      p.z += (target.z - p.z) * 0.05;
    } else if (p.playerId === 2 || p.playerId === 1) {
      p.x += Math.cos(t * 0.9 + p.playerId) * 0.03;
      p.z += Math.sin(t * 0.9 + p.playerId) * 0.03;
    }
  }
  // Hồi sinh: mỗi người sống đứng cạnh cộng một tick, không ai cạnh thì đứng yên (trang thử dễ chụp).
  for (const p of list) {
    if (p.action !== "dead") continue;
    const helpers = list.filter((o) => o !== p && o.action !== "dead" && Math.hypot(o.x - p.x, o.z - p.z) <= COOP.reviveRadius);
    if (helpers.length === 0) continue;
    p.reviveTicks += helpers.length;
    if (p.reviveTicks >= FULL) {
      p.reviveTicks = 0;
      p.action = "none";
      p.hp = Math.round(p.maxHp * COOP.reviveHpPct);
      emit({ type: "revive", tick, id: p.id, playerId: p.playerId, byId: helpers[0]!.id, hp: p.hp });
    }
  }
  if (app.mode === "run") run.step(false);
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
  grad.addColorStop(0, app.mode === "camp" ? "#3a2418" : "#2a2f3d");
  grad.addColorStop(1, "#0b0d14");
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  if (app.mode === "camp") return;
  const p = { x: 0, y: 0 };
  const k = PX_PER_M();
  const sorted = [...entities.values()].sort((a, b) => b.z - a.z);
  for (const e of sorted) {
    view.worldToScreen(e.x, 0, e.z, p);
    g.fillStyle = "#0008";
    g.beginPath();
    g.ellipse(p.x, p.y, e.radius * k, e.radius * k * 0.5, 0, 0, Math.PI * 2);
    g.fill();
    const dead = e.kind === "player" && e.action === "dead";
    const tall = dead ? 0.5 : e.kind === "player" ? 1.7 : 1.3;
    const wide = dead ? 1.7 : 0.8;
    g.fillStyle = e.kind === "player" ? (e.playerId === localPlayer ? "#8e0d20" : "#3b4258") : "#5d6b52";
    g.strokeStyle = "#000";
    g.lineWidth = 3;
    g.beginPath();
    g.roundRect(p.x - e.radius * k * wide, p.y - tall * k * 0.85, e.radius * k * wide * 2, tall * k * 0.85, 8);
    g.fill();
    g.stroke();
  }
}

// ---------------------------------------------------------------- dựng cảnh
const hud = createHud(ctx, { onRestart: () => startRun() });
const click = (sel: string): void => (document.querySelector(sel) as HTMLElement | null)?.click();
const openCoop = (): void => click('.nst-camp-shell [data-open="coop"]');
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

coop.setName(scene === "lobby" ? "" : "Dạ Liêm");
switch (scene) {
  case "lobby":
    openCoop();
    break;
  case "host":
    openCoop();
    click('.nst-coop [data-act="create"]');
    break;
  case "join":
  case "client":
    openCoop();
    click('.nst-coop [data-act="join"]');
    if (scene === "client") {
      const input = document.querySelector<HTMLTextAreaElement>('.nst-coop [data-role="input"]');
      if (input) input.value = ctl.sampleInvite();
      click('.nst-coop [data-act="joinGo"]');
    }
    break;
  case "room":
    ctl.room("host", 4);
    openCoop();
    break;
  case "camp":
    ctl.room("host", 3);
    setTimeout(() => ctl.notice("coop.notice.joined", { name: "Kim Sương" }), 300);
    break;
  case "guest":
    ctl.room("client", 3);
    break;
  case "run":
  case "down":
  case "result":
    ctl.room(scene === "result" ? "client" : "host", 4);
    startRun();
    if (scene === "run") {
      down(players[1]!, Math.round(FULL * 0.45));
      down(players[3]!, Math.round(FULL * 0.2));
      players[2]!.hp = 46;
    }
    if (scene === "down") {
      down(me(), Math.round(FULL * 0.3));
      players[2]!.x = 1;
      players[2]!.z = 0.3;
      players[1]!.hp = 22;
    }
    if (scene === "result") {
      run.jumpToRoom(6);
      for (const p of activePlayers()) down(p);
      run.endRun(false);
    }
    break;
}
syncEntities();
await wait(0);

// Bảng nút thử.
const bar = document.getElementById("demo-bar") as HTMLElement;
const add = (label: string, fn: () => void): void => {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "ghost";
  b.textContent = label;
  b.onclick = (e) => {
    e.stopPropagation();
    fn();
    b.blur();
  };
  bar.appendChild(b);
};
add("VI / EN", () => {
  meta.setSetting("lang", getLang() === "vi" ? "en" : "vi");
  setLang(meta.data.settings.lang);
});
add("Báo", () => ctl.notice("coop.notice.left", { name: "Lam Ảnh" }));
if (app.mode === "run") {
  add("Gục đồng đội", () => down(players[1]!, 0));
  add("Mình gục", () => down(me(), 0));
  add("Cứu mình", () => {
    players[2]!.x = me().x + 1;
    players[2]!.z = me().z;
    players[2]!.action = "none";
  });
}

if (params.has("still")) settleAnimations();
const paused = params.has("pause");
let acc = 0;
let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(document.hidden ? 0.5 : 0.1, (now - last) / 1000);
  last = now;
  syncEntities();
  acc += paused ? 0 : dt;
  while (acc >= 1 / SIM_HZ) {
    simStep();
    acc -= 1 / SIM_HZ;
  }
  camX += (me().x - camX) * Math.min(1, dt * 6);
  camZ += (me().z - camZ) * Math.min(1, dt * 6);
  drawScene();
  hud.update(dt);
  next();
}
// Khung trình duyệt bị ẩn (chụp ảnh tự động) thì rAF đứng: chạy tiếp bằng hẹn giờ.
function next(): void {
  if (document.hidden) window.setTimeout(() => frame(performance.now()), 50);
  else requestAnimationFrame(frame);
}
next();
