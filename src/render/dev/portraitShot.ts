// Trang chụp chân dung (src/render/dev/portraitShot.html): kết xuất cận mặt và vai của một nhân vật từ
// chính model trong game, cùng vật liệu chia bậc và viền mực, dưới ánh lửa trại ấm chiếu từ một bên.
// Ảnh ghép lên nền đêm đỏ thẫm, thu về khung vuông rồi ghi ra webp vào thẻ ẩn #shot để script
// tools chụp bằng Chrome headless (--dump-dom) đọc ra file.
// Tham số URL: who=hero|smith|keeper|merchant|enemy (enemy cần thêm arch=<loại quái>, khung theo bảng
// ENEMY_FRAMING trong portraitEnemy.ts, ghi đè được bằng at, cy, span, yaw, pitch, dx, eclip, anchor), size (cạnh ảnh ra, mặc định 384), yaw (độ, góc nhìn chếch
// so với hướng mặt, dương là lệch sang trái màn hình), pitch (độ, camera cao hơn tâm), span (mét nhìn thấy
// theo chiều dọc), up (mét, dời tâm khung lên trên điểm đầu), clip (clip của nhân vật chính), at (giây),
// ink (độ dày viền, mét), q (chất lượng webp 0..1), side (1 lửa bên phải màn hình, -1 bên trái),
// key, amb, rim (cường độ đèn lửa, đèn trời, viền trăng), fd, fs, fy (chỗ đặt đèn lửa so với mặt).
// Viền mực mảnh hơn trong game (0,8 cm thay 2,8 cm) vì ở cận cảnh nét game dày cả chục điểm ảnh.
// Tham số đã dùng cho ảnh trong public/assets (cạnh 384):
//   npc_smith: key=3.2 amb=0.7 up=0 pitch=4 span=0.64 yaw=12 fy=0.1
//   npc_keeper: key=3.2 amb=0.75 up=0.05 pitch=4 span=0.62 yaw=22 fy=0.1 (vừa mũ trùm)
//   npc_merchant: key=3.4 amb=0.75 up=0 pitch=-4 span=0.78 yaw=8 fy=0 (lưng còng, mũ chóp cao)
//   ui/hero_avatar: clip=idle_combat key=4.4 amb=0.75 up=0.03 pitch=-8 span=0.52 yaw=-32 side=-1 fy=0.1 fs=1.0
import "@babylonjs/core/Animations/animatable";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { Engine } from "@babylonjs/core/Engines/engine";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import type { NpcId } from "../../data/story";
import { PoseMixer } from "../anim/poseMixer";
import { CampNpc, loadNpcTemplate } from "../camp/campNpcs";
import { NPC_SPOTS } from "../camp/campProps";
import { HeroTemplate } from "../hero/heroAsset";
import { registerGltfLoader } from "../loaders";
import { buildHullTemplate, createInkHullMaterial } from "../outline/inkHull";
import { enemyFrame, loadEnemySubject } from "./portraitEnemy";
import type { EnemySubject } from "./portraitEnemy";

const params = new URLSearchParams(location.search);
const num = (k: string, d: number): number => {
  const v = Number(params.get(k));
  return params.has(k) && Number.isFinite(v) ? v : d;
};
const who = (params.get("who") ?? "hero") as "hero" | "enemy" | NpcId;
const arch = params.get("arch") ?? "swarm";
const SIZE = num("size", 384);
const RENDER = SIZE * 2;
const side = num("side", 1);

const canvas = document.getElementById("view") as HTMLCanvasElement;
canvas.width = canvas.height = RENDER;
canvas.style.width = canvas.style.height = `${RENDER / (window.devicePixelRatio || 1)}px`;
const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, premultipliedAlpha: false, alpha: true, stencil: false });
engine.setHardwareScalingLevel(1);
registerGltfLoader();
const scene = new Scene(engine);
scene.clearColor = new Color4(0, 0, 0, 0);
scene.skipFrustumClipping = true;

// Ánh sáng: lửa ấm ở phía trước chếch một bên, trời đêm tím đỏ rất yếu, viền trăng lạnh phía sau bên kia.
const hemi = new HemisphericLight("pHemi", new Vector3(0, 1, 0), scene);
hemi.diffuse = new Color3(0.42, 0.3, 0.4);
hemi.groundColor = new Color3(0.16, 0.06, 0.07);
hemi.specular = Color3.Black();
hemi.intensity = num("amb", 0.55);
const fire = new PointLight("pFire", Vector3.Zero(), scene);
fire.diffuse = new Color3(1, 0.62, 0.34);
fire.specular = new Color3(0.3, 0.16, 0.08);
fire.intensity = num("key", 1.6);
fire.range = 12;
const rim = new DirectionalLight("pRim", new Vector3(0, -0.3, 1), scene);
rim.diffuse = new Color3(0.55, 0.62, 0.85);
rim.specular = Color3.Black();
rim.intensity = num("rim", 0.5);

if (who === "enemy") {
  // Quái: ánh gần ánh sân đấu (trời lạnh, đèn chính trắng ấm thay lửa cam) để giữ đúng màu model và tông chapter.
  hemi.diffuse = new Color3(0.62, 0.72, 0.92);
  hemi.groundColor = new Color3(0.14, 0.1, 0.12);
  hemi.intensity = num("amb", 0.72);
  fire.diffuse = new Color3(1, 0.86, 0.7);
  fire.intensity = num("key", 1.7);
  rim.diffuse = new Color3(0.6, 0.7, 1);
  rim.intensity = num("rim", 0.9);
}

const ink = createInkHullMaterial(scene, "portraitInk", new Color4(0.02, 0.015, 0.02, 1), num("ink", 0.008));
// Viền chỉ đẩy ra sau một chút: ở cận cảnh, độ đẩy của game (8 cm) nuốt mất nét quanh tóc và cằm.
ink.setFloat("inkPush", num("push", 0.015));

const camera = new FreeCamera("pCam", new Vector3(0, 1.6, 3), scene);
camera.fov = num("fov", 0.42);
camera.minZ = 0.05;
camera.maxZ = 50;

/** Thêm viền mực cho lưới của nhân vật chính, như OutlineManager.addMesh. */
function addHull(src: Mesh): void {
  const tpl = buildHullTemplate(src, scene);
  if (!tpl) return;
  const hull = tpl.clone(`${src.name}_ink`, src.parent, true);
  hull.position.copyFrom(src.position);
  hull.rotationQuaternion = src.rotationQuaternion ? src.rotationQuaternion.clone() : null;
  hull.rotation.copyFrom(src.rotation);
  hull.scaling.copyFrom(src.scaling);
  hull.sideOrientation = src.sideOrientation;
  hull.skeleton = src.skeleton;
  hull.numBoneInfluencers = src.numBoneInfluencers;
  hull.updatePoseMatrix(src.getPoseMatrix());
  if (src.skeleton) hull.onBeforeRenderObservable.add(() => scene.resetCachedMaterial());
  hull.material = ink;
  hull.alwaysSelectAsActiveMesh = true;
  hull.isPickable = false;
  hull.setEnabled(true);
}

interface Subject {
  root: TransformNode;
  /** Gọi trước mỗi khung (đặt tư thế). */
  pose(): void;
  /** Chỉ có ở chế độ quái: tư thế, lưới và bảng khung. */
  enemy?: EnemySubject;
}

async function loadSubject(): Promise<Subject> {
  if (who === "enemy") {
    const enemy = await loadEnemySubject(scene, arch, params);
    for (const m of enemy.meshes) addHull(m);
    return { root: enemy.root, pose: enemy.pose, enemy };
  }
  if (who === "hero") {
    const tpl = await HeroTemplate.load(scene);
    const inst = tpl.instantiate();
    for (const m of inst.meshes) addHull(m);
    const clip = tpl.clips.get(params.get("clip") ?? "idle_combat") ?? tpl.clips.get("idle_combat");
    const mixer = new PoseMixer(tpl.clips.all(), inst.findNode);
    const at = num("at", 0);
    return { root: inst.root, pose: () => clip && mixer.evaluate(clip, at, true, 0) };
  }
  const tpl = await loadNpcTemplate(scene, who);
  const base = NPC_SPOTS.find((s) => s.id === who);
  if (!tpl || !base) throw new Error(`Không nạp được ${who}`);
  const npc = new CampNpc(scene, tpl, { ...base, x: 0, z: 0, faceX: 0, faceZ: 1 }, ink, []);
  return { root: npc.root, pose: () => {} };
}

/** Điểm đầu: xương đầu nếu tìm thấy, không thì đỉnh khung bao trừ một chút. */
function headPoint(root: TransformNode): { head: Vector3; top: number; name: string } {
  const nodes = root.getDescendants(false) as TransformNode[];
  let top = -Infinity;
  for (const n of nodes) {
    const m = n as AbstractMesh;
    if (typeof m.getTotalVertices !== "function" || m.getTotalVertices() <= 0 || m.material === ink) continue;
    m.refreshBoundingInfo({ applySkeleton: true });
    top = Math.max(top, m.getBoundingInfo().boundingBox.maximumWorld.y);
  }
  const head = nodes.find((n) => /head/i.test(n.name) && !/(end|top|_ink)/i.test(n.name) && typeof n.getAbsolutePosition === "function");
  if (head) return { head: head.getAbsolutePosition().clone(), top, name: head.name };
  return { head: new Vector3(0, top - 0.15, 0), top, name: "(khung bao)" };
}

const frames = (n: number, each: () => void): Promise<void> =>
  new Promise((resolve) => {
    const step = (): void => {
      each();
      scene.render();
      if (--n <= 0) resolve();
      else window.setTimeout(step, 16);
    };
    // setTimeout thay cho requestAnimationFrame: Chrome headless có hạn thời gian ảo không chạy rAF đều.
    window.setTimeout(step, 16);
  });

/** Hệ số co giãn vị trí đèn lửa theo cỡ khung (1 với người, lớn hơn với quái to). */
let lightScale = 1;

async function main(): Promise<void> {
  document.title = "nạp";
  const subj = await loadSubject();
  document.title = "đợi shader";
  await scene.whenReadyAsync();
  document.title = "vẽ";
  await frames(num("warm", 20), subj.pose);
  const { head, top, name } = headPoint(subj.root);
  // Tâm khung ở giữa đầu và vai: thấp hơn điểm xương đầu một chút, cộng tham số up.
  let target = new Vector3(head.x, head.y + num("up", -0.04), head.z);
  let span = num("span", 0.62);
  let yawDeg = num("yaw", 32);
  let pitchDeg = num("pitch", 6);
  let headName = name;
  if (subj.enemy) {
    // Quái to nhỏ đủ cỡ: khung theo bảng, đèn và viền co giãn theo bề cao khung (mốc 0,62 m của người).
    const fr = enemyFrame(subj.enemy);
    target = fr.target;
    span = fr.span;
    headName = fr.headName;
    yawDeg = subj.enemy.framing.yaw;
    pitchDeg = subj.enemy.framing.pitch;
    const k = span / 0.62;
    ink.setFloat("inkWidth", num("ink", 0.0075) * k);
    ink.setFloat("inkPush", num("push", 0.015) * k);
    fire.range = 12 * k;
    lightScale = k;
    const fr2 = subj.enemy.framing;
    if (fr2.key !== undefined && !params.has("key")) fire.intensity = fr2.key;
    if (fr2.amb !== undefined && !params.has("amb")) hemi.intensity = fr2.amb;
  }
  const dist = span / 2 / Math.tan(camera.fov / 2);
  camera.maxZ = Math.max(50, dist * 4);
  const yaw = (yawDeg * Math.PI) / 180;
  const pitch = (pitchDeg * Math.PI) / 180;
  const dir = new Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  camera.position.copyFrom(target.add(dir.scale(dist)));
  camera.setTarget(target);
  // Lửa phía trước chếch về side (theo màn hình), hơi thấp hơn mặt, cách 1,4 m. Viền trăng phía sau bên kia.
  const right = Vector3.Cross(Vector3.Up(), dir).normalize().scale(-1);
  const ls = lightScale;
  fire.position.copyFrom(
    target.add(dir.scale(num("fd", 1.1) * ls)).add(right.scale(side * num("fs", 0.8) * ls)).add(new Vector3(0, num("fy", -0.05) * ls, 0)),
  );
  rim.direction = dir.scale(1).add(right.scale(side * 0.8)).add(new Vector3(0, -0.4, 0)).normalize();
  await frames(6, subj.pose);

  // Ghép lên nền đêm đỏ thẫm và thu về cạnh SIZE.
  const out = document.createElement("canvas");
  out.width = out.height = SIZE;
  const g = out.getContext("2d")!;
  const lx = SIZE * (0.5 + side * 0.18);
  const bg = g.createRadialGradient(lx, SIZE * 0.42, SIZE * 0.04, SIZE * 0.5, SIZE * 0.5, SIZE * 0.72);
  bg.addColorStop(0, "#5a1a1c");
  bg.addColorStop(0.45, "#2a0c12");
  bg.addColorStop(1, "#09070b");
  g.fillStyle = bg;
  g.fillRect(0, 0, SIZE, SIZE);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
  g.drawImage(canvas, 0, 0, SIZE, SIZE);
  const url = out.toDataURL("image/webp", num("q", 0.86));
  (document.getElementById("out") as HTMLImageElement).src = url;
  const shot = document.getElementById("shot") as HTMLTextAreaElement;
  // textContent (không phải value) để --dump-dom thấy được.
  shot.textContent = url;
  shot.dataset.info = JSON.stringify({ who, arch: subj.enemy ? arch : undefined, head: headName, headY: +head.y.toFixed(3), top: +top.toFixed(3), bytes: Math.round((url.length - 23) * 0.75) });
  document.title = "xong";
}

main().catch((err: unknown) => {
  console.error(err);
  const shot = document.getElementById("shot") as HTMLTextAreaElement;
  shot.dataset.info = JSON.stringify({ error: String(err) });
  document.title = "lỗi";
});
