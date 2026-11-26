// Trang xem thử các model quái theo manifest. Mở qua dev server:
// http://localhost:5173/tools/enemies/preview.html
// Mũi tên đỏ dưới chân là hướng +Z của thế giới Babylon (hướng quái phải nhìn sau khi áp yawOffsetDeg).
import "@babylonjs/core/Animations/animatable";
import "@babylonjs/loaders/glTF/2.0";
import "@babylonjs/core/Materials/standardMaterial";
import "@babylonjs/core/Materials/PBR/pbrMaterial";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Engine } from "@babylonjs/core/Engines/engine";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { ImportMeshAsync } from "@babylonjs/core/Loading/sceneLoader";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import { CreateLines } from "@babylonjs/core/Meshes/Builders/linesBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import type { AnimationGroup } from "@babylonjs/core/Animations/animationGroup";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";

type Entry = {
  file: string;
  scale: number;
  yawOffsetDeg: number;
  height: number;
  strikeAt?: number;
  clips: Record<string, string>;
};
type Manifest = { version: number; archetypes: Record<string, Entry> };

const BASE = "/assets/enemies/";
const canvas = document.getElementById("view") as HTMLCanvasElement;
const engine = new Engine(canvas, true);
const scene = new Scene(engine);
scene.clearColor = new Color4(0.08, 0.09, 0.11, 1);
const cam = new ArcRotateCamera("cam", Math.PI * 1.5, 1.25, 9, new Vector3(0, 1, 0), scene);
cam.attachControl(canvas, true);
new HemisphericLight("h", new Vector3(0.3, 1, 0.2), scene).intensity = 1.1;
CreateGround("g", { width: 14, height: 8 }, scene);

type Loaded = { name: string; entry: Entry; holder: TransformNode; meshes: AbstractMesh[]; groups: AnimationGroup[] };
const loaded: Loaded[] = [];

function play(key: string): void {
  for (const l of loaded) {
    for (const g of l.groups) g.stop();
    const clip = l.entry.clips[key];
    const g = l.groups.find((x) => x.name === clip);
    if (!g) continue;
    if (key === "strike" && l.entry.strikeAt !== undefined) {
      g.start(false, 1);
      g.goToFrame(g.from + (g.to - g.from) * l.entry.strikeAt);
      g.pause();
    } else {
      g.start(key === "idle" || key === "move", 1);
    }
  }
}

/** Dừng clip clipName của model name ở tỉ lệ frac (0..1), ẩn mọi model khác (soát strikeAt từng đòn). */
function pose(name: string, clipName: string, frac: number): boolean {
  let ok = false;
  for (const l of loaded) {
    for (const g of l.groups) g.stop();
    l.holder.setEnabled(l.name === name);
    if (l.name !== name) continue;
    const g = l.groups.find((x) => x.name === clipName);
    if (!g) continue;
    g.start(false, 1);
    g.goToFrame(g.from + (g.to - g.from) * frac);
    g.pause();
    cam.target.set(l.holder.position.x, (l.entry.height ?? 1.5) * 0.5, 0);
    cam.radius = Math.max(4, (l.entry.height ?? 1.5) * 2.6);
    ok = true;
  }
  return ok;
}

function measure(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const l of loaded) {
    let minY = Infinity, maxY = -Infinity;
    for (const m of l.meshes) {
      if (!m.getTotalVertices()) continue;
      m.computeWorldMatrix(true);
      m.refreshBoundingInfo({ applySkeleton: true });
      const bb = m.getBoundingInfo().boundingBox;
      minY = Math.min(minY, bb.minimumWorld.y);
      maxY = Math.max(maxY, bb.maximumWorld.y);
    }
    const eyes = l.meshes.find((m) => /_Eyes/.test(m.name));
    const head = l.meshes.find((m) => /_(Head|Skull)$/.test(m.name));
    let facing: number[] | null = null;
    if (eyes && head) {
      const e = eyes.getBoundingInfo().boundingBox.centerWorld;
      const h = head.getBoundingInfo().boundingBox.centerWorld;
      facing = [+(e.x - h.x).toFixed(3), +(e.z - h.z).toFixed(3)];
    }
    out[l.name] = { height: +(maxY - minY).toFixed(2), minY: +minY.toFixed(2), eyesMinusHeadXZ: facing };
  }
  return out;
}

async function main(): Promise<void> {
  const manifest = (await (await fetch(BASE + "manifest.json")).json()) as Manifest;
  const names = Object.keys(manifest.archetypes);
  let x = -((names.length - 1) * 2.6) / 2;
  for (const name of names) {
    const entry = manifest.archetypes[name]!;
    const res = await ImportMeshAsync(BASE + entry.file, scene);
    const holder = new TransformNode(name, scene);
    holder.position.x = x;
    holder.scaling.setAll(entry.scale);
    holder.rotation.y = (entry.yawOffsetDeg * Math.PI) / 180;
    res.meshes[0]!.parent = holder;
    for (const g of res.animationGroups) g.stop();
    const arrow = CreateLines(`${name}_fwd`, { points: [new Vector3(x, 0.02, 0), new Vector3(x, 0.02, 1), new Vector3(x - 0.15, 0.02, 0.8), new Vector3(x, 0.02, 1), new Vector3(x + 0.15, 0.02, 0.8)] }, scene);
    arrow.color = new Color3(1, 0.2, 0.2);
    loaded.push({ name, entry, holder, meshes: res.meshes, groups: res.animationGroups });
    x += 2.6;
  }
  const keys = document.getElementById("keys")!;
  for (const k of ["idle", "move", "windup", "strike", "stagger", "death", "spawn"]) {
    const b = document.createElement("button");
    b.textContent = k;
    b.onclick = () => play(k);
    keys.appendChild(b);
  }
  play("idle");
  (window as unknown as { __enemies: unknown }).__enemies = { loaded, play, pose, measure, scene, importMesh: ImportMeshAsync, ready: true };
  setTimeout(() => {
    document.getElementById("info")!.textContent = JSON.stringify(measure(), null, 1);
  }, 500);
}

engine.runRenderLoop(() => scene.render());
window.addEventListener("resize", () => engine.resize());
void main();
