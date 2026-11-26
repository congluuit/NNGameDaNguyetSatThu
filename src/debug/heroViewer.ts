// Trang xem thử model nhân vật: chọn clip (tự soạn hoặc Meshy), chỉnh tốc độ, kéo tới một thời điểm.
// Tham số URL: file (đường dẫn GLB), clip (tên clip), t (0..1, dừng tại vị trí đó), yaw (độ, hướng camera
// quanh trục đứng, 90 là nhìn thẳng mặt), pitch (độ, góc camera nhìn xuống), dist (mét), ty (độ cao điểm
// nhìn, mét), edge=1 vẽ dây cung lưỡi kiếm (vàng) và pháp tuyến cạnh sắc (đỏ), ui=0 ẩn bảng.
import "@babylonjs/core/Animations/animatable";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { SkeletonViewer } from "@babylonjs/core/Debug/skeletonViewer";
import { Engine } from "@babylonjs/core/Engines/engine";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { ImportMeshAsync } from "@babylonjs/core/Loading/sceneLoader";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import { CreateLineSystem } from "@babylonjs/core/Meshes/Builders/linesBuilder";
import type { LinesMesh } from "@babylonjs/core/Meshes/linesMesh";
import { Scene } from "@babylonjs/core/scene";
import type { AnimationGroup } from "@babylonjs/core/Animations/animationGroup";
import { registerGltfLoader } from "../render/loaders";
import { HERO_CLIPS, HERO_CLIP_EVENTS, buildHeroClips } from "../render/hero/heroClips";
import { HERO_SURVEY, SIDES } from "../render/hero/rig";
import { type ClipDef, key } from "../render/hero/clipKeys";
import { guardPose } from "../render/hero/clipsMove";
import type { PoseParams } from "../render/hero/pose";

const params = new URLSearchParams(location.search);
const file = params.get("file") ?? "assets/hero/hero_fixed.glb";
const canvas = document.getElementById("view") as HTMLCanvasElement;
const engine = new Engine(canvas, true, { preserveDrawingBuffer: true });
const scene = new Scene(engine);
scene.clearColor = new Color4(0.08, 0.09, 0.11, 1);
if (params.get("ui") === "0") (document.getElementById("panel") as HTMLDivElement).style.display = "none";

const deg = Math.PI / 180;
const camera = new ArcRotateCamera("cam", 90 * deg, 1.25, 4.2, new Vector3(0, 0.95, 0), scene);
camera.wheelPrecision = 60;
camera.minZ = 0.05;
camera.attachControl(canvas, true);
function setView(yaw: number | null, pitch: number | null, dist: number | null, ty: number | null = null): void {
  if (ty !== null) camera.target.y = ty;
  if (yaw !== null) camera.alpha = yaw * deg;
  if (pitch !== null) camera.beta = (90 - pitch) * deg;
  if (dist !== null) camera.radius = dist;
}
const num = (k: string): number | null => (params.get(k) === null ? null : Number(params.get(k)));
setView(num("yaw") ?? 90, num("pitch"), num("dist"), num("ty"));
const light = new HemisphericLight("sky", new Vector3(0.3, 1, 0.4), scene);
light.intensity = 1.5;
light.groundColor = new Color3(0.45, 0.42, 0.42);

// Sàn và vạch chỉ hướng +Z (hướng trước mặt nhân vật) để soi chân chạm đất và hướng nhìn.
const ground = CreateGround("ground", { width: 6, height: 6 }, scene);
const groundMat = new StandardMaterial("groundMat", scene);
groundMat.diffuseColor = new Color3(0.2, 0.21, 0.24);
groundMat.specularColor = Color3.Black();
ground.material = groundMat;
const arrow = CreateBox("fwd", { width: 0.03, height: 0.005, depth: 0.8 }, scene);
arrow.position.set(0, 0.003, 0.9);
const arrowMat = new StandardMaterial("fwdMat", scene);
arrowMat.emissiveColor = new Color3(0.8, 0.25, 0.25);
arrow.material = arrowMat;

registerGltfLoader();
const result = await ImportMeshAsync(file, scene);
const meshyGroups: AnimationGroup[] = result.animationGroups;
for (const g of meshyGroups) g.stop();
// Mesh có xương đổi dáng nhiều nên khung bao tĩnh không còn đúng, tắt cắt bỏ theo khung nhìn.
for (const m of result.meshes) m.alwaysSelectAsActiveMesh = true;
const skeleton = result.skeletons[0];
const built = skeleton ? buildHeroClips(scene, skeleton, HERO_CLIPS, meshyGroups) : null;
const ownGroups = built ? built.groups : [];
const groups: AnimationGroup[] = [...ownGroups, ...meshyGroups];
engine.resize();

const clipsEl = document.getElementById("clips") as HTMLDivElement;
const infoEl = document.getElementById("info") as HTMLDivElement;
const speedEl = document.getElementById("speed") as HTMLInputElement;
const scrubEl = document.getElementById("scrub") as HTMLInputElement;
let current: AnimationGroup | null = null;

function play(group: AnimationGroup, at: number | null): void {
  for (const g of groups) g.stop();
  current = group;
  group.start(true, Number(speedEl.value));
  if (at !== null) {
    group.goToFrame(group.from + (group.to - group.from) * at);
    group.pause();
  }
  for (const b of clipsEl.querySelectorAll("button")) b.classList.toggle("on", b.textContent === group.name);
  info();
}

function info(): void {
  if (!current) return;
  const seconds = (current.to - current.from) / 60;
  const ev = HERO_CLIP_EVENTS[current.name];
  let text = `${current.name}\n${seconds.toFixed(2)} giây ở tốc độ gốc`;
  if (ev) {
    text += `\nlấy đà tới ${ev.windupEnd}s, ra đòn tới ${ev.strikeEnd}s, hủy từ ${ev.cancelFrom}s`;
    for (const h of ev.hits) text += `\nsát thương ${h.start}..${h.end}s (${h.blades.join(", ")})`;
  }
  infoEl.textContent = text;
}

function section(title: string, list: AnimationGroup[]): void {
  const h = document.createElement("div");
  h.textContent = title;
  h.style.cssText = "margin:8px 0 2px;color:#a59f93;font-size:12px";
  clipsEl.appendChild(h);
  for (const g of list) {
    const b = document.createElement("button");
    b.textContent = g.name;
    b.onclick = () => play(g, null);
    clipsEl.appendChild(b);
  }
}
section("Tự soạn", ownGroups);
section("Meshy", meshyGroups);

speedEl.oninput = () => {
  (document.getElementById("speedValue") as HTMLSpanElement).textContent = Number(speedEl.value).toFixed(2);
  if (current) current.speedRatio = Number(speedEl.value);
};
scrubEl.oninput = () => {
  if (current) play(current, Number(scrubEl.value));
};
const skinned = result.meshes.find((m) => m.skeleton);
let bones: SkeletonViewer | null = null;
function showBones(on: boolean): void {
  if (on && skeleton && skinned && !bones) bones = new SkeletonViewer(skeleton, skinned, scene);
  if (bones) bones.isEnabled = on;
}
(document.getElementById("skeleton") as HTMLInputElement).onchange = (e) => showBones((e.target as HTMLInputElement).checked);

const wanted = groups.find((g) => g.name === params.get("clip")) ?? groups[0];
const t = params.get("t");
if (wanted) play(wanted, t === null ? null : Number(t));

engine.runRenderLoop(() => scene.render());
window.addEventListener("resize", () => engine.resize());

/** Vẽ dây cung lưỡi kiếm và các vạch chỉ phía cạnh sắc, gắn vào xương bàn tay (tọa độ khung bàn tay). */
const edgeLines: LinesMesh[] = [];
function showEdges(on: boolean): void {
  if (on && !edgeLines.length && skeleton) {
    for (const s of SIDES) {
      const bone = skeleton.bones.find((b) => b.name.endsWith(s === "l" ? "LeftHand" : "RightHand"));
      const node = bone?.getTransformNode();
      if (!node) continue;
      const tip = Vector3.FromArray(HERO_SURVEY.bladeTip[s]);
      const mid = Vector3.FromArray(HERO_SURVEY.bladeMid[s]);
      const en = Vector3.FromArray(HERO_SURVEY.edgeNormal[s]).normalize().scale(0.18);
      const lines = [[Vector3.Zero(), tip]];
      for (const f of [0.35, 0.6, 0.85]) {
        const p = Vector3.Lerp(Vector3.Zero(), tip, f).add(mid.subtract(tip.scale(0.5)).scale(1 - Math.abs(f - 0.5) * 2));
        lines.push([p, p.add(en)]);
      }
      const red = new Color4(1, 0.15, 0.1, 1);
      const yellow = new Color4(1, 0.9, 0.2, 1);
      const m = CreateLineSystem(`edge_${s}`, { lines, colors: lines.map((_, i) => (i ? [red, red] : [yellow, yellow])) }, scene);
      m.parent = node;
      m.renderingGroupId = 1;
      m.alwaysSelectAsActiveMesh = true;
      edgeLines.push(m);
    }
  }
  for (const m of edgeLines) m.setEnabled(on);
}
if (params.get("edge") === "1") showEdges(true);

/** Dùng cho script chụp ảnh: đặt clip, thời điểm (0..1) và góc camera rồi chờ hai khung hình. */
async function show(name: string, at: number, yaw: number, pitch: number, dist?: number, ty?: number): Promise<boolean> {
  const g = groups.find((x) => x.name === name);
  if (!g) return false;
  setView(yaw, pitch, dist ?? null, ty ?? 0.95);
  play(g, at);
  for (let i = 0; i < 2; i++) await new Promise((r) => requestAnimationFrame(() => r(null)));
  scene.render();
  return true;
}
/** Thử nhanh một tư thế tĩnh (ghép lên thế thủ) mà không sửa dữ liệu clip: tạo clip "_preview". */
function preview(over: Partial<PoseParams>): unknown {
  if (!skeleton) return null;
  const old = groups.findIndex((g) => g.name === "_preview");
  if (old >= 0) groups.splice(old, 1)[0]!.dispose();
  const clip: ClipDef = { name: "_preview", duration: 0.1, loop: false, keys: [key(0, over, guardPose()), key(0.1, over, guardPose())] };
  const one = buildHeroClips(scene, skeleton, [clip], meshyGroups);
  groups.push(one.groups[0]!);
  return one.diag[0];
}
/**
 * Soi lưới bị kéo giãn ở khung hình hiện tại: so cạnh dài nhất của mỗi tam giác sau khi skin với lúc
 * nghỉ, trả số tam giác dài thêm quá ngưỡng (mét) và vài tam giác tệ nhất.
 */
let restPos: Float32Array | null = null;
function stretch(threshold = 0.12): unknown {
  if (!skinned) return null;
  const idx = skinned.getIndices();
  const rest = (restPos ??= Float32Array.from(skinned.getVerticesData("position") ?? []));
  const now = skinned.getPositionData(true, false);
  if (!idx || !now) return null;
  const edge = (p: ArrayLike<number>, a: number, b: number): number =>
    Math.hypot(p[a * 3]! - p[b * 3]!, p[a * 3 + 1]! - p[b * 3 + 1]!, p[a * 3 + 2]! - p[b * 3 + 2]!);
  const bad: { tri: number[]; grow: number }[] = [];
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i]!, b = idx[i + 1]!, c = idx[i + 2]!;
    if (a === b || b === c) continue;
    const r = Math.max(edge(rest, a, b), edge(rest, b, c), edge(rest, c, a));
    const n = Math.max(edge(now, a, b), edge(now, b, c), edge(now, c, a));
    if (n - r > threshold) bad.push({ tri: [a, b, c], grow: n - r });
  }
  bad.sort((x, y) => y.grow - x.grow);
  return { count: bad.length, worst: bad.slice(0, 12) };
}
(window as unknown as { __viewer: unknown }).__viewer = { scene, groups, play, show, showBones, showEdges, preview, stretch, diag: built?.diag, ready: true };
