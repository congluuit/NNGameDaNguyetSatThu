// Trang xếp hàng quái theo chapter đứng cạnh hero, dựng bằng đúng các phần render của game (EnemyAssets,
// EntityViews, viền mực, bóng, camera, ánh sáng của sân) với sim giả. Không dùng Renderer và ArenaStage để
// trang vẫn chạy khi sân, trại đang được nhánh khác sửa. Mở qua dev server: /tools/enemies/lineup.html
// Tham số URL: set=ch1|ch2|ch3 (mặc định ch2), state=idle|chase|windup|strike|recover|stagger|spawn,
// attack=<attackId> (đòn riêng của boss, tinh anh), ui=0 (ẩn bảng), cam=far|near (lùi, tiến camera).
// Quái luôn quay mặt về hero, nên nhìn là biết yawOffsetDeg đúng hay sai.
import { Engine } from "@babylonjs/core/Engines/engine";
import { SceneInstrumentation } from "@babylonjs/core/Instrumentation/sceneInstrumentation";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import { Scene } from "@babylonjs/core/scene";
import type { EnemyEntity, EnemyState } from "../../src/sim/core/entity";
import { SimEventBus, type SimEvent } from "../../src/sim/core/events";
import { ArenaStage, CLEAR_COLOR, createLights } from "../../src/render/arena/arena";
import { FireKit } from "../../src/render/fx/fireKit";
import { CameraRig } from "../../src/render/cameraRig";
import { FakeSim } from "../../src/render/dev/fakeSim";
import { EnemyAssets } from "../../src/render/enemies/enemyAssets";
import { EntityViews } from "../../src/render/entityViews";
import { HeroTemplate } from "../../src/render/hero/heroAsset";
import { registerGltfLoader } from "../../src/render/loaders";
import { Markers } from "../../src/render/markers";
import { OutlineManager } from "../../src/render/outline/outline";
import { PlaceholderKit } from "../../src/render/placeholders";
import { ShadowManager } from "../../src/render/shadows";

/** archetype, x, z, bán kính thân. */
type Slot = [string, number, number, number];

const SETS: Record<string, Slot[]> = {
  ch1: [
    ["swarm", -4.2, -1.2, 0.45], ["shooter", -2.4, -0.4, 0.45], ["charger", 2.4, -0.4, 0.6],
    ["spore", 4.2, -1.2, 0.5], ["elite", -5.5, 2.4, 0.9], ["boss", 1.5, 4.5, 1.6],
  ],
  ch2: [
    ["crawler", -4.6, -1.4, 0.5], ["shardling", -2.6, -0.6, 0.45], ["leaper", 2.6, -0.6, 0.6],
    ["geomancer", 4.6, -1.4, 0.45], ["golem", -5.6, 2.2, 1.0], ["elite2", 5.6, 2.2, 0.9], ["boss2", 0, 3.6, 1.2],
  ],
  ch3: [
    ["drowned", -4.6, -1.4, 0.45], ["harpooner", -2.6, -0.6, 0.45], ["shieldGuard", 2.6, -0.6, 0.6],
    ["tidecaller", 4.6, -1.4, 0.5], ["bloater", -5.6, 2.2, 0.8], ["elite3", 5.6, 2.2, 0.9], ["boss3", 0, 4.8, 1.8],
  ],
};

// set=new: 15 quái Phase 4 xếp lưới, cùng nhìn về phía camera (-Z) để soát hướng mặt từng con.
const NEW_ARCHES = ["spore", "crawler", "shardling", "leaper", "golem", "geomancer", "elite2", "boss2",
  "drowned", "harpooner", "shieldGuard", "bloater", "tidecaller", "elite3", "boss3"];
SETS["new"] = NEW_ARCHES.map((a, i): Slot => [a, -8 + (i % 5) * 4, 9 - Math.floor(i / 5) * 5, 0.5]);

const params = new URLSearchParams(location.search);
// set=only&only=a,b,c: một hàng các loại được chọn, nhìn về camera, hero đứng đầu hàng để so tỉ lệ.
const ONLY = (params.get("only") ?? "").split(",").filter(Boolean);
SETS["only"] = ONLY.map((a, i): Slot => [a, 1.8 + i * 3.2, 0, 0.5]);
const canvas = document.getElementById("view") as HTMLCanvasElement;
const sim = new FakeSim();
const bus = new SimEventBus();
registerGltfLoader();
const engine = new Engine(canvas, true, { stencil: true }, true);
const scene = new Scene(engine);
scene.clearColor = CLEAR_COLOR.clone();
scene.ambientColor.set(0, 0, 0);
const cameraRig = new CameraRig(scene);
// arena=1: dựng sân thật của game (đuốc, sàn, sương) để chụp ảnh đúng không khí. Sân lỗi (đang được nhánh
// khác sửa) thì quay về sàn phẳng.
let arena: ArenaStage | null = null;
let fire: FireKit | null = null;
if (params.get("arena") === "1") {
  try {
    fire = new FireKit(scene);
    arena = new ArenaStage(scene, { halfSize: 13, variant: Number(params.get("variant") ?? 3), kind: "normal" }, fire);
    scene.fogMode = Scene.FOGMODE_EXP2;
    scene.fogDensity = 0.024;
    scene.fogColor.set(CLEAR_COLOR.r, CLEAR_COLOR.g, CLEAR_COLOR.b);
  } catch (err) {
    console.warn("[lineup] Không dựng được sân, dùng sàn phẳng.", err);
    arena = null;
    for (const l of scene.lights.slice()) l.dispose();
  }
}
const sun = arena ? arena.sun : createLights(scene).sun;
const receivers = arena ? arena.shadowReceivers : [CreateGround("floor", { width: 40, height: 40 }, scene)];
if (!arena) {
  const floorMat = new StandardMaterial("floorMat", scene);
  floorMat.diffuseColor = new Color3(0.17, 0.165, 0.18);
  floorMat.specularColor = Color3.Black();
  receivers[0]!.material = floorMat;
}
const outline = new OutlineManager(scene, cameraRig.camera, params.get("outline") === "off" ? "off" : "hull");
const markers = new Markers(scene);
const shadows = new ShadowManager(sun, receivers, markers, params.get("shadow") === "disc" ? "disc" : "high", 16);
const kit = new PlaceholderKit(scene, outline);
const enemyAssets = new EnemyAssets(scene);
const views = new EntityViews(sim, { scene, outline, markers, shadows, kit, enemies: enemyAssets });
views.attach(bus);
const heroReady = HeroTemplate.load(scene).then((t) => views.setHeroTemplate(t));
const instrumentation = new SceneInstrumentation(scene);
const stats = (): { drawCalls: number; activeMeshes: number; fps: number } => ({
  drawCalls: instrumentation.drawCallsCounter.current,
  activeMeshes: scene.getActiveMeshes().length,
  fps: Math.round(engine.getFps()),
});
const emit = (e: SimEvent): void => bus.dispatch([e]);

const player = sim.addPlayer(0, -4.2);
emit({ type: "spawn", tick: sim.tick, id: player.id, kind: "player", x: player.x, z: player.z });
const enemies: EnemyEntity[] = [];

function faceHero(e: EnemyEntity): void {
  const dx = player.x - e.x, dz = player.z - e.z;
  const len = Math.hypot(dx, dz) || 1;
  e.fx = e.prevFx = dx / len;
  e.fz = e.prevFz = dz / len;
}

function spawnSet(name: string): void {
  for (const e of enemies) {
    sim.remove(e.id);
    emit({ type: "despawn", tick: sim.tick, id: e.id, reason: "removed" });
  }
  enemies.length = 0;
  for (const [arch, x, z, r] of SETS[name] ?? []) {
    const e = sim.addEnemy(x, z, arch, r);
    if (name === "new" || name === "only") {
      e.fx = e.prevFx = 0;
      e.fz = e.prevFz = -1;
    } else faceHero(e);
    enemies.push(e);
    emit({ type: "spawn", tick: sim.tick, id: e.id, kind: "enemy", x, z });
  }
}

function setState(state: EnemyState, attackId = ""): void {
  for (const e of enemies) {
    e.state = state;
    e.stateSeq++;
    e.stateTick = 0;
    e.attackId = attackId;
  }
}

/** Hạ cả bầy: phát hủy vì bị giết để xem clip chết và xác chìm dần. */
function killAll(): void {
  for (const e of enemies) {
    sim.remove(e.id);
    emit({ type: "despawn", tick: sim.tick, id: e.id, reason: "killed" });
  }
  enemies.length = 0;
}

let current = params.get("set") ?? "ch2";
cameraRig.snapTo(player.x, player.z + 3.6);
if (params.get("cam") === "far") cameraRig.camera.radius = 30;
if (params.get("cam") === "near") cameraRig.camera.radius = 11;
if (current === "only") {
  player.x = player.prevX = 0;
  player.z = player.prevZ = 0;
  player.fz = player.prevFz = -1;
  cameraRig.snapTo((1.8 + (ONLY.length - 1) * 3.2) / 2, 0.6);
  cameraRig.camera.radius = 4 + ONLY.length * 1.7;
}
if (current === "new") {
  cameraRig.snapTo(0, 3);
  cameraRig.camera.radius = params.get("cam") === "near" ? 26 : 34;
}

let last = performance.now();
engine.runRenderLoop(() => {
  const now = performance.now();
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  sim.tick++;
  views.sync(0.5, dt);
  cameraRig.update(dt);
  fire?.update(dt);
  arena?.update(dt, { x: player.x, z: player.z });
  scene.render();
  for (const e of sim.entities()) {
    e.prevX = e.x;
    e.prevZ = e.z;
    if (e.kind === "enemy") e.stateTick++;
  }
});

const buttons = document.getElementById("buttons")!;
const button = (label: string, fn: () => void): void => {
  const b = document.createElement("button");
  b.textContent = label;
  b.onclick = fn;
  buttons.appendChild(b);
};
for (const s of Object.keys(SETS)) button(s, () => spawnSet((current = s)));
for (const st of ["idle", "chase", "windup", "strike", "recover", "stagger", "spawn"] as const) button(st, () => setState(st));
button("chết", killAll);
if (params.get("ui") === "0") document.getElementById("panel")!.classList.add("hidden");
const statsEl = document.getElementById("stats")!;
setInterval(() => {
  const s = stats();
  statsEl.textContent = `${current}  draw ${s.drawCalls}  fps ${s.fps}  mesh ${s.activeMeshes}`;
}, 500);

const lineup = {
  ready: false,
  spawnSet,
  setState,
  killAll,
  scene,
  enemies,
  stats,
  /** Tên các model quái đã nạp được (để kiểm manifest). */
  loaded: () => Object.keys(SETS).flatMap((k) => SETS[k]!.map((s) => s[0])).filter((a) => !!enemyAssets.get(a)),
};
(window as unknown as { __lineup: typeof lineup }).__lineup = lineup;

window.addEventListener("resize", () => engine.resize());
void Promise.all([heroReady, enemyAssets.ready]).then(() => {
  spawnSet(current);
  const st = params.get("state") as EnemyState | null;
  if (st) setState(st, params.get("attack") ?? "");
  window.setTimeout(() => {
    lineup.ready = true;
  }, 1800);
});
