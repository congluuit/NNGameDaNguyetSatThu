// Trang thử trại lửa (src/render/dev/campDemo.html, mở qua máy chủ dev của vite): sim giả làm đúng như
// game.enterCamp (dọn thực thể, nhân vật đứng ở (0, 0) nhìn về -Z) rồi gọi renderer.enterCamp; rời trại thì
// renderer.leaveCamp rồi phát roomEnter như lượt chơi. Có nút đổi chất lượng và thử rò rỉ 20 lần vào ra.
// Tham số URL: quality=low|mid|high, shadow, outline (ghi đè), ui=0 (tắt khung giả lập giao diện),
// panel=0 (ẩn bảng nút, để chụp ảnh), marks=0 (ẩn dấu đầu nhân vật phụ), start=room (mở ở sân chiến đấu).
// Chạm vào nhân vật phụ thì camera lia về phía người đó (focusNpc), chạm lại thì trả về.
import { SANDBOX_ARENA } from "../../data/arenas";
import type { NpcId } from "../../data/story";
import type { CampScene } from "../camp/campScene";
import type { EntityId } from "../../sim/core/entity";
import { SimEventBus, type SimEvent } from "../../sim/core/events";
import { parseQuality } from "../quality";
import { Renderer } from "../renderer";
import { FakeSim } from "./fakeSim";

const params = new URLSearchParams(location.search);
const canvas = document.getElementById("view") as HTMLCanvasElement;
const sim = new FakeSim();
const bus = new SimEventBus();
const renderer = new Renderer(canvas, sim, { ...SANDBOX_ARENA, halfSize: 13 });
renderer.attach(bus);
renderer.setQuality(parseQuality(params.get("quality")) ?? "mid");

const emit = (e: SimEvent): void => bus.dispatch([e]);
let heroId: EntityId | null = null;

function clearWorld(): void {
  for (const e of Array.from(sim.entities())) {
    sim.remove(e.id);
    emit({ type: "despawn", tick: sim.tick, id: e.id, reason: "removed" });
  }
}

/** Như Game.enterCamp: dọn world, nhân vật mới đứng ở (0, 0) nhìn về phía camera. */
function enterCamp(): void {
  clearWorld();
  sim.arenaHalfSize = 8;
  const p = sim.addPlayer(0, 0);
  p.fx = p.prevFx = 0;
  p.fz = p.prevFz = -1;
  heroId = p.id;
  emit({ type: "spawn", tick: sim.tick, id: p.id, kind: "player", x: 0, z: 0 });
  renderer.enterCamp();
  renderer.setFollowTarget(p.id);
}

/** Như Game.startRun: rời trại, dựng lượt chơi mới (nhân vật mới ở mép -Z), phát roomEnter. */
function leaveCamp(): void {
  renderer.leaveCamp();
  clearWorld();
  sim.arenaHalfSize = 13;
  const p = sim.addPlayer(0, -9.5);
  heroId = p.id;
  emit({ type: "spawn", tick: sim.tick, id: p.id, kind: "player", x: p.x, z: p.z });
  emit({ type: "roomEnter", tick: sim.tick, index: 0, total: 10, kind: "normal", halfSize: 13, variant: 7 });
  renderer.setFollowTarget(p.id);
  renderer.playHeroDrop(p.id);
}

function counts(): { meshes: number; materials: number; textures: number; lights: number; geometries: number; transformNodes: number } {
  const s = renderer.scene;
  return {
    meshes: s.meshes.length,
    materials: s.materials.length,
    textures: s.textures.length,
    lights: s.lights.length,
    geometries: s.geometries.length,
    transformNodes: s.transformNodes.length,
  };
}

const frames = (n: number): Promise<void> =>
  new Promise((resolve) => {
    const step = (): void => {
      if (--n <= 0) resolve();
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });

/** Vào ra trại n lần, mỗi lần vẽ vài khung. Trả số đếm sau lần đầu và sau lần cuối (đang ở sân). */
async function leakTest(n = 20): Promise<{ first: ReturnType<typeof counts>; last: ReturnType<typeof counts> }> {
  let first = counts();
  for (let i = 0; i < n; i++) {
    enterCamp();
    await frames(4);
    leaveCamp();
    await frames(4);
    if (i === 0) first = counts();
  }
  return { first, last: counts() };
}

let last = performance.now();
renderer.engine.runRenderLoop(() => {
  const now = performance.now();
  const dt = (now - last) / 1000;
  last = now;
  sim.tick++;
  renderer.renderFrame(0.5, dt);
  for (const e of sim.entities()) {
    e.prevX = e.x;
    e.prevZ = e.z;
  }
});

// Khung giả lập giao diện theo src/ui/camp/shell.css ở màn thấp (cao dưới 400 px): khối tên, lực chiến, tài
// nguyên góc trái trên; cụm nút góc phải dưới (khung 204x196, cách mép phải 14, mép dưới 8).
if (params.get("ui") !== "0") {
  const mock = document.getElementById("mock")!;
  const res = document.createElement("div");
  res.className = "mock res";
  mock.appendChild(res);
  // [right, bottom] tính từ góc phải dưới của khung nút (khung cách mép phải 14 px, mép dưới 8 px).
  const btns: [number, number, string][] = [[114, 4, "btn"], [96, 84, "btn"], [20, 128, "btn"], [0, 0, "sortie"]];
  for (const [r, b, cls] of btns) {
    const el = document.createElement("div");
    el.className = `mock ${cls}`;
    el.style.right = `${14 + r}px`;
    el.style.bottom = `${8 + b + (cls === "btn" ? 16 : 18)}px`;
    mock.appendChild(el);
  }
}

/** Cảnh trại đang dựng (Renderer giữ riêng; trang thử đọc thẳng để gọi API mới). */
const camp = (): CampScene | null => (renderer as unknown as { camp: CampScene | null }).camp;
const NPC_IDS: NpcId[] = ["smith", "keeper", "merchant"];
const marks = new Map<NpcId, HTMLElement>();
if (params.get("marks") !== "0") {
  for (const id of NPC_IDS) {
    const el = document.createElement("div");
    el.className = "mark";
    el.innerHTML = `<span>${id}</span>`;
    document.body.appendChild(el);
    marks.set(id, el);
  }
}
const pt = { x: 0, y: 0 };
renderer.scene.onAfterRenderObservable.add(() => {
  const c = camp();
  for (const [id, el] of marks) {
    const p = c?.npcScreenPos(id, pt);
    el.style.display = p ? "block" : "none";
    if (p) {
      el.style.left = `${p.x}px`;
      el.style.top = `${p.y}px`;
    }
  }
});
canvas.addEventListener("pointerdown", (e) => {
  const c = camp();
  if (!c) return;
  const r = canvas.getBoundingClientRect();
  const id = c.npcAtScreen(e.clientX - r.left, e.clientY - r.top);
  c.focusNpc(id === c.focusedNpc ? null : id);
});
if (params.get("panel") === "0") document.getElementById("panel")!.classList.add("hidden");

const buttons = document.getElementById("buttons")!;
const button = (label: string, fn: () => void): void => {
  const b = document.createElement("button");
  b.textContent = label;
  b.onclick = fn;
  buttons.appendChild(b);
};
button("Vào trại", enterCamp);
button("Rời trại (vào phòng)", leaveCamp);
for (const q of ["low", "mid", "high"] as const) button(`Chất lượng ${q}`, () => renderer.setQuality(q));
for (const id of NPC_IDS) button(`Nhìn ${id}`, () => camp()?.focusNpc(id));
button("Trả camera", () => camp()?.focusNpc(null));
button("Thử rò rỉ 20 lần", () => {
  void leakTest(20).then((r) => {
    console.info("[campDemo] rò rỉ", r);
    leakEl = `rò rỉ: mesh ${r.first.meshes}>${r.last.meshes} mat ${r.first.materials}>${r.last.materials} tex ${r.first.textures}>${r.last.textures}`;
  });
});
let leakEl = "";
const statsEl = document.getElementById("stats")!;
setInterval(() => {
  const s = renderer.stats();
  const c = counts();
  statsEl.textContent = `draw ${s.drawCalls}  fps ${s.fps}  tam giác ${activeTriangles()}\nmesh ${c.meshes} mat ${c.materials} tex ${c.textures}\n${renderer.inCamp ? "trại" : "sân"} ${renderer.getQuality() ?? ""}\n${leakEl}`;
}, 500);

/** Tổng tam giác của các lưới đang được vẽ (kể cả viền, khung vừa vẽ). */
function activeTriangles(): number {
  let n = 0;
  for (const m of renderer.scene.getActiveMeshes().data.slice(0, renderer.scene.getActiveMeshes().length)) n += m.getTotalIndices() / 3;
  return Math.round(n);
}

/** Đếm gọn để đo ngân sách: draw call, tam giác đang vẽ, tam giác đạo cụ và nhân vật phụ, chỗ nhân vật phụ. */
function budget(): Record<string, unknown> {
  const c = camp();
  const pos: Record<string, unknown> = {};
  for (const id of NPC_IDS) {
    const p = c?.npcScreenPos(id);
    pos[id] = p ? { x: Math.round(p.x), y: Math.round(p.y) } : null;
  }
  return { draw: renderer.stats().drawCalls, active: activeTriangles(), camp: c?.triangleStats(), loaded: c?.isLoaded, heads: pos, w: canvas.clientWidth, h: canvas.clientHeight };
}

const demo = { ready: false, enterCamp, leaveCamp, leakTest, counts, renderer, budget, camp, stats: () => renderer.stats(), heroId: () => heroId };
(window as unknown as { __demo: typeof demo }).__demo = demo;

// Như game: chờ model nhân vật nạp xong rồi mới dựng màn đầu, nên không bao giờ thấy hình tạm.
void renderer.ready.then(() => {
  if (params.get("start") === "room") leaveCamp();
  else enterCamp();
  // Sẵn sàng chụp khi model trại đã dựng và cảnh đã sáng hẳn.
  void (camp()?.ready ?? Promise.resolve()).then(() => {
    window.setTimeout(() => {
      demo.ready = true;
    }, 2200);
  });
});
