// Dấu trên sàn và trên đầu thực thể, vẽ bằng instance nên mỗi loại chỉ tốn một lượt vẽ:
// bóng đĩa tối dưới chân, vòng ấn đỏ khi bị đánh dấu, vòng giáp của quái tinh anh, viên ấn đỏ trên đầu.
import { Constants } from "@babylonjs/core/Engines/constants";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import { CreatePolyhedron } from "@babylonjs/core/Meshes/Builders/polyhedronBuilder";
import type { InstancedMesh } from "@babylonjs/core/Meshes/instancedMesh";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { PLAYER_COLORS } from "../net/types";

export type SealKind = "seal0" | "seal1" | "seal2" | "seal3";
export type MarkerKind = "shadow" | "mark" | "armor" | "sigil" | SealKind;

const SEAL_KINDS: readonly SealKind[] = ["seal0", "seal1", "seal2", "seal3"];

type Ctx = CanvasRenderingContext2D;

function makeTexture(scene: Scene, name: string, size: number, draw: (g: Ctx, s: number) => void): DynamicTexture {
  const tex = new DynamicTexture(name, { width: size, height: size }, scene, true);
  const g = tex.getContext() as unknown as Ctx;
  g.clearRect(0, 0, size, size);
  draw(g, size);
  tex.hasAlpha = true;
  tex.update();
  return tex;
}

function drawShadow(g: Ctx, s: number): void {
  const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grad.addColorStop(0, "rgba(0,0,0,0.78)");
  grad.addColorStop(0.55, "rgba(0,0,0,0.55)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, s, s);
}

/** Vòng ấn: hai vòng tròn, các vạch khắc và bốn mũi nhọn chỉ vào tâm. */
function drawMarkRing(g: Ctx, s: number): void {
  const c = s / 2;
  g.strokeStyle = "rgba(255,255,255,1)";
  g.lineWidth = s * 0.03;
  g.beginPath();
  g.arc(c, c, s * 0.44, 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = s * 0.012;
  g.beginPath();
  g.arc(c, c, s * 0.36, 0, Math.PI * 2);
  g.stroke();
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const r0 = s * 0.37;
    const r1 = s * (i % 2 ? 0.4 : 0.42);
    g.beginPath();
    g.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
    g.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
    g.stroke();
  }
  g.fillStyle = "rgba(255,255,255,1)";
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const tip = s * 0.27;
    const base = s * 0.45;
    const w = 0.09;
    g.beginPath();
    g.moveTo(c + Math.cos(a) * tip, c + Math.sin(a) * tip);
    g.lineTo(c + Math.cos(a + w) * base, c + Math.sin(a + w) * base);
    g.lineTo(c + Math.cos(a - w) * base, c + Math.sin(a - w) * base);
    g.closePath();
    g.fill();
  }
}

/** Vòng ấn co-op dưới chân mỗi người chơi: vòng mảnh kèm ba vạch, tô màu ấn của người đó. */
function drawSealRing(g: Ctx, s: number): void {
  const c = s / 2;
  g.strokeStyle = "rgba(255,255,255,1)";
  g.lineWidth = s * 0.035;
  for (let i = 0; i < 3; i++) {
    const a0 = (i / 3) * Math.PI * 2 + 0.22;
    const a1 = ((i + 1) / 3) * Math.PI * 2 - 0.22;
    g.beginPath();
    g.arc(c, c, s * 0.43, a0, a1);
    g.stroke();
    const a = (i / 3) * Math.PI * 2;
    g.beginPath();
    g.moveTo(c + Math.cos(a) * s * 0.36, c + Math.sin(a) * s * 0.36);
    g.lineTo(c + Math.cos(a) * s * 0.47, c + Math.sin(a) * s * 0.47);
    g.stroke();
  }
}

/** Vòng giáp: dải dày chia sáu mảnh như vảy giáp. */
function drawArmorRing(g: Ctx, s: number): void {
  const c = s / 2;
  g.strokeStyle = "rgba(255,255,255,1)";
  g.lineCap = "butt";
  for (let i = 0; i < 6; i++) {
    const a0 = (i / 6) * Math.PI * 2 + 0.06;
    const a1 = ((i + 1) / 6) * Math.PI * 2 - 0.06;
    g.lineWidth = s * 0.07;
    g.beginPath();
    g.arc(c, c, s * 0.42, a0, a1);
    g.stroke();
  }
  g.lineWidth = s * 0.012;
  g.beginPath();
  g.arc(c, c, s * 0.34, 0, Math.PI * 2);
  g.stroke();
}

function decalMaterial(scene: Scene, name: string, tex: DynamicTexture, color: Color3, additive: boolean): StandardMaterial {
  const m = new StandardMaterial(name, scene);
  m.disableLighting = true;
  m.diffuseColor = Color3.Black();
  m.specularColor = Color3.Black();
  m.emissiveColor = color;
  m.opacityTexture = tex;
  m.backFaceCulling = false;
  m.disableDepthWrite = true;
  m.alphaMode = additive ? Constants.ALPHA_ADD : Constants.ALPHA_COMBINE;
  m.zOffset = -2;
  m.fogEnabled = false;
  return m;
}

class Pool {
  private readonly free: InstancedMesh[] = [];
  private n = 0;
  readonly source: Mesh;

  constructor(source: Mesh) {
    this.source = source;
    // Lưới gốc ẩn, chỉ để mang instance (instance vẫn vẽ khi gốc ẩn, gốc không tốn lượt vẽ riêng).
    source.position.y = -500;
    source.isVisible = false;
    source.isPickable = false;
    source.alwaysSelectAsActiveMesh = true;
  }

  take(parent: TransformNode): InstancedMesh {
    const inst = this.free.pop() ?? this.source.createInstance(`${this.source.name}_${this.n++}`);
    inst.parent = parent;
    inst.position.setAll(0);
    inst.rotation.setAll(0);
    inst.scaling.setAll(1);
    inst.isPickable = false;
    inst.setEnabled(true);
    return inst;
  }

  give(inst: InstancedMesh): void {
    inst.setEnabled(false);
    inst.parent = null;
    this.free.push(inst);
  }
}

export class Markers {
  private readonly pools: Record<MarkerKind, Pool>;
  private readonly disposables: { dispose(): void }[] = [];
  private readonly liveDiscs = new Set<InstancedMesh>();
  private discsOn = true;

  constructor(scene: Scene) {
    const shadowTex = makeTexture(scene, "shadowTex", 128, drawShadow);
    const markTex = makeTexture(scene, "markTex", 256, drawMarkRing);
    const armorTex = makeTexture(scene, "armorTex", 256, drawArmorRing);
    const shadowMat = decalMaterial(scene, "shadowMat", shadowTex, Color3.Black(), false);
    const markMat = decalMaterial(scene, "markMat", markTex, new Color3(1.0, 0.12, 0.1), true);
    const armorMat = decalMaterial(scene, "armorMat", armorTex, new Color3(0.55, 0.85, 0.92), true);
    const sigilMat = new StandardMaterial("sigilMat", scene);
    sigilMat.disableLighting = true;
    sigilMat.emissiveColor = new Color3(1, 0.16, 0.12);
    sigilMat.fogEnabled = false;

    const plane = (name: string, mat: StandardMaterial, rg: number): Mesh => {
      const m = CreateGround(name, { width: 2, height: 2 }, scene);
      m.material = mat;
      m.renderingGroupId = rg;
      return m;
    };
    // Bóng vẽ trước mọi thứ trong nhóm 0 nhờ zOffset; vòng ấn, vòng giáp nằm trên bóng.
    const shadow = plane("shadowDisc", shadowMat, 0);
    shadow.alphaIndex = 0;
    const mark = plane("markRing", markMat, 0);
    mark.alphaIndex = 2;
    const armor = plane("armorRing", armorMat, 0);
    armor.alphaIndex = 1;
    const sigil = CreatePolyhedron("markSigil", { type: 1, size: 0.16 }, scene);
    sigil.scaling.y = 1.6;
    sigil.bakeCurrentTransformIntoVertices();
    sigil.material = sigilMat;

    // Vòng ấn co-op: một lưới gốc cho mỗi màu (instance dùng chung vật liệu của gốc).
    const sealTex = makeTexture(scene, "sealTex", 256, drawSealRing);
    const seals = {} as Record<SealKind, Pool>;
    SEAL_KINDS.forEach((kind, i) => {
      const mat = decalMaterial(scene, `${kind}Mat`, sealTex, Color3.FromHexString(PLAYER_COLORS[i] ?? "#ffffff"), true);
      mat.freeze();
      const mesh = plane(`${kind}Ring`, mat, 0);
      mesh.alphaIndex = 1;
      seals[kind] = new Pool(mesh);
      this.disposables.push(mat, mesh);
    });
    this.disposables.push(sealTex);

    this.pools = { shadow: new Pool(shadow), mark: new Pool(mark), armor: new Pool(armor), sigil: new Pool(sigil), ...seals };
    for (const m of [shadowMat, markMat, armorMat, sigilMat]) m.freeze();
    this.disposables.push(shadowTex, markTex, armorTex, shadowMat, markMat, armorMat, sigilMat, shadow, mark, armor, sigil);
  }

  take(kind: MarkerKind, parent: TransformNode): InstancedMesh {
    const inst = this.pools[kind].take(parent);
    if (kind === "shadow") {
      this.liveDiscs.add(inst);
      inst.setEnabled(this.discsOn);
    }
    return inst;
  }

  give(kind: MarkerKind, inst: InstancedMesh): void {
    if (kind === "shadow") this.liveDiscs.delete(inst);
    this.pools[kind].give(inst);
  }

  /** Bật, tắt đĩa bóng tròn dưới chân mọi thực thể (mức bóng "thường"). */
  setShadowDiscs(on: boolean): void {
    this.discsOn = on;
    for (const inst of this.liveDiscs) inst.setEnabled(on);
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}

/** Dấu trên một thực thể: bóng luôn có, vòng ấn, viên ấn và vòng giáp bật theo trạng thái. */
export class EntityMarkers {
  private readonly markers: Markers;
  private readonly parent: TransformNode;
  private readonly radius: number;
  private readonly height: number;
  readonly shadow: InstancedMesh;
  private mark: InstancedMesh | null = null;
  private sigil: InstancedMesh | null = null;
  private armor: InstancedMesh | null = null;
  private seal: InstancedMesh | null = null;
  private sealKind: SealKind | null = null;
  private t = 0;

  constructor(markers: Markers, parent: TransformNode, radius: number, height: number) {
    this.markers = markers;
    this.parent = parent;
    this.radius = radius;
    this.height = height;
    this.shadow = markers.take("shadow", parent);
    this.shadow.position.y = 0.02;
    this.shadow.scaling.setAll(radius * 1.25);
  }

  /** Cập nhật mỗi khung. fade (0..1) làm mờ bóng khi xác tan biến. */
  update(dt: number, marked: boolean, armored: boolean): void {
    this.t += dt;
    if (marked && !this.mark) {
      this.mark = this.markers.take("mark", this.parent);
      this.sigil = this.markers.take("sigil", this.parent);
    } else if (!marked && this.mark) {
      this.markers.give("mark", this.mark);
      this.markers.give("sigil", this.sigil!);
      this.mark = this.sigil = null;
    }
    if (armored && !this.armor) this.armor = this.markers.take("armor", this.parent);
    else if (!armored && this.armor) {
      this.markers.give("armor", this.armor);
      this.armor = null;
    }
    if (this.mark && this.sigil) {
      const pulse = 1 + Math.sin(this.t * 7) * 0.06;
      this.mark.position.y = 0.04;
      this.mark.scaling.setAll(this.radius * 1.55 * pulse);
      this.mark.rotation.y = this.t * 0.9;
      this.sigil.position.y = this.height + 0.45 + Math.sin(this.t * 3) * 0.06;
      this.sigil.rotation.y = this.t * 2.4;
    }
    if (this.armor) {
      this.armor.position.y = 0.03;
      this.armor.scaling.setAll(this.radius * 1.4);
      this.armor.rotation.y = -this.t * 0.6;
    }
  }

  /** Vòng ấn co-op màu của người chơi index (0 đến 3), -1 là tắt. down: người chơi đang gục (vòng nhấp nháy). */
  setSeal(index: number, down: boolean): void {
    const kind = index >= 0 ? (SEAL_KINDS[index % SEAL_KINDS.length] ?? null) : null;
    if (kind !== this.sealKind) {
      if (this.seal && this.sealKind) this.markers.give(this.sealKind, this.seal);
      this.seal = kind ? this.markers.take(kind, this.parent) : null;
      this.sealKind = kind;
    }
    if (!this.seal) return;
    const pulse = down ? 1 + Math.sin(this.t * 6) * 0.12 : 1;
    this.seal.position.y = 0.035;
    this.seal.scaling.setAll(this.radius * 1.9 * pulse);
    this.seal.rotation.y = this.t * 0.4;
  }

  dispose(): void {
    if (this.seal && this.sealKind) this.markers.give(this.sealKind, this.seal);
    this.seal = null;
    this.sealKind = null;
    this.markers.give("shadow", this.shadow);
    if (this.mark) this.markers.give("mark", this.mark);
    if (this.sigil) this.markers.give("sigil", this.sigil);
    if (this.armor) this.markers.give("armor", this.armor);
    this.mark = this.sigil = this.armor = null;
  }
}
