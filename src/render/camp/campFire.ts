// Ngọn lửa trại động và ánh sáng của nó:
//   - Ngọn lửa: lưới của FireKit (texture GPT image: lõi flipbook 4x4 trộn khung, quầng lưỡi lửa cuộn UV
//     hai tốc độ méo bằng nhiễu), tô dải màu ba điểm, cộng màu, quay theo camera quanh trục dọc.
//   - Khói mỏng phía trên: cột khói texture cuộn lên, uốn theo gió (tắt ở mức low).
//   - Tàn lửa: tấm nhỏ bay lên theo đường cong có gió, tắt dần; vị trí tính hết trong vertex shader.
//   - Một PointLight không đổ bóng và quầng ấm trên đất, cùng nhịp với cường độ ngọn lửa.
import { Constants } from "@babylonjs/core/Engines/constants";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { BaseTexture } from "@babylonjs/core/Materials/Textures/baseTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import type { InstancedMesh } from "@babylonjs/core/Meshes/instancedMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { seeded } from "../arena/textures";
import { CAMP_FIRE_QUADS, type FireKit } from "../fx/fireKit";
import { SMOKE_LAYER } from "../fx/fireShaders";

ShaderStore.ShadersStore["nstCampEmberVertexShader"] = `precision highp float;
attribute vec3 position;
attribute vec2 uv;
attribute vec2 uv2;
uniform mat4 world;
uniform mat4 view;
uniform mat4 viewProjection;
uniform float time;
uniform float size;
varying vec2 vUv;
varying float vAlpha;
varying float vHeat;
void main(void) {
  float seed = uv2.x;
  float spd = uv2.y;
  float life = 1.8 + seed * 1.7;
  float age = fract(time / life + seed * 7.13);
  vec3 o = (world * vec4(position * (1.0 + age * 0.8), 1.0)).xyz;
  o.y += age * (1.9 + spd * 1.9);
  // Gió nhẹ đẩy sang phải theo đường cong, cộng xoắn nhỏ.
  o.x += age * age * 0.6 + sin(time * 1.7 + seed * 31.0) * 0.18 * age;
  o.z += cos(time * 1.3 + seed * 17.0) * 0.16 * age;
  float twinkle = 0.65 + 0.35 * sin(time * (9.0 + seed * 7.0) + seed * 40.0);
  vAlpha = smoothstep(0.0, 0.07, age) * (1.0 - age) * twinkle;
  vHeat = 1.0 - age;
  float s = size * (0.55 + seed * 0.9) * (1.0 - age * 0.55);
  vec3 right = vec3(view[0][0], view[1][0], view[2][0]);
  vec3 up = vec3(view[0][1], view[1][1], view[2][1]);
  o += (right * uv.x + up * uv.y) * s;
  vUv = uv;
  gl_Position = viewProjection * vec4(o, 1.0);
}`;

ShaderStore.ShadersStore["nstCampEmberFragmentShader"] = `precision highp float;
varying vec2 vUv;
varying float vAlpha;
varying float vHeat;
uniform float intensity;
void main(void) {
  float d = length(vUv);
  float a = 1.0 - smoothstep(0.15, 1.0, d);
  vec3 c = mix(vec3(0.85, 0.1, 0.04), vec3(1.0, 0.72, 0.32), vHeat);
  gl_FragColor = vec4(c, a * a * vAlpha * intensity);
}`;

/** Tham số trình bày của lửa trại. */
export const FIRE = {
  /** Màu và cường độ gốc của đèn lửa. */
  lightColor: new Color3(1, 0.5, 0.22),
  lightIntensity: 3.1,
  lightRange: 9,
  lightHeight: 0.85,
  /** Màu quầng trên đất (đã nhân độ đậm). */
  glow: new Color3(1, 0.42, 0.14),
  groundGlowSize: 5.2,
  haloSize: 2.6,
  embers: 46,
  emberSize: 0.035,
  /** Cỡ ngọn lửa so với lưới gốc CAMP_FIRE_QUADS. */
  flameScale: 0.82,
};

/**
 * Nhịp lửa: tổng vài sóng lệch pha và một nhịp bùng chậm, quanh 1. Dùng chung cho ngọn lửa, đèn và quầng
 * nên ba thứ sáng tối cùng lúc.
 */
export function fireFlicker(t: number): number {
  return 1 + Math.sin(t * 11.3) * 0.06 + Math.sin(t * 23.7 + 2.1) * 0.045 + Math.sin(t * 5.1 + 0.7) * 0.06 + Math.max(0, Math.sin(t * 1.7)) * 0.05;
}

function emberMesh(scene: Scene, n: number): Mesh {
  const rnd = seeded(808);
  const pos: number[] = [], uv: number[] = [], uv2: number[] = [], idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 0.32;
    const x = Math.cos(a) * r, y = 0.15 + rnd() * 0.3, z = Math.sin(a) * r;
    const seed = rnd(), spd = rnd();
    const b = pos.length / 3;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      pos.push(x, y, z);
      uv.push(u, v);
      uv2.push(seed, spd);
    }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const vd = new VertexData();
  vd.positions = pos;
  vd.uvs = uv;
  vd.uvs2 = uv2;
  vd.indices = idx;
  const m = new Mesh("campEmbers", scene);
  vd.applyToMesh(m, false);
  return m;
}

export class CampFire {
  readonly light: PointLight;
  /** Độ sáng tức thời của lửa (quanh 1), CampScene dùng để nhịp mũ than. */
  flicker = 1;
  private readonly kit: FireKit;
  private readonly root: TransformNode;
  private readonly flame: Mesh;
  private readonly smoke: Mesh;
  private readonly embers: Mesh;
  private readonly emberMat: ShaderMaterial;
  private readonly glowSrc: Mesh;
  private readonly glowMat: StandardMaterial;
  private readonly floorGlow: InstancedMesh;
  private readonly halo: InstancedMesh;
  private readonly basePos: Vector3;

  constructor(scene: Scene, x: number, z: number, glowTex: BaseTexture, kit: FireKit) {
    this.kit = kit;
    this.root = new TransformNode("campFire", scene);
    this.root.position.set(x, 0, z);
    this.basePos = new Vector3(x, FIRE.lightHeight, z);

    this.light = new PointLight("campFireLight", this.basePos.clone(), scene);
    this.light.diffuse = FIRE.lightColor.clone();
    this.light.specular = new Color3(0.2, 0.1, 0.04);
    this.light.range = FIRE.lightRange;
    this.light.intensity = 0;
    // Không đổ bóng: chỉ có đèn trăng đổ bóng (mức high).
    this.light.shadowEnabled = false;

    this.flame = kit.createFire("campFlame", scene, CAMP_FIRE_QUADS, "camp", 12);
    this.flame.parent = this.root;
    this.flame.position.y = 0.04;
    this.flame.scaling.setAll(FIRE.flameScale);

    this.smoke = kit.createSmoke(
      "campSmoke",
      scene,
      [{ x: 0, w: 2.3, y: 1.1, h: 4.2, layer: SMOKE_LAYER.column, seed: 0.3 }],
      [0.24, 0.22, 0.25],
      [0.7, 0.3, 0.1],
      0.6,
      0.13,
    );
    this.smoke.parent = this.root;

    this.emberMat = new ShaderMaterial("campEmberMat", scene, { vertex: "nstCampEmber", fragment: "nstCampEmber" }, {
      attributes: ["position", "uv", "uv2"],
      uniforms: ["world", "view", "viewProjection", "time", "size", "intensity"],
      needAlphaBlending: true,
    });
    this.emberMat.alphaMode = Constants.ALPHA_ADD;
    this.emberMat.backFaceCulling = false;
    this.emberMat.disableDepthWrite = true;
    this.emberMat.setFloat("size", FIRE.emberSize);
    this.embers = emberMesh(scene, FIRE.embers);
    this.embers.material = this.emberMat;
    this.embers.parent = this.root;
    this.embers.isPickable = false;
    // Đỉnh thật nằm ở gốc, shader dời lên tới vài mét: luôn vẽ, không cắt theo hộp bao.
    this.embers.alwaysSelectAsActiveMesh = true;

    const gm = new StandardMaterial("campFireGlowMat", scene);
    gm.disableLighting = true;
    gm.diffuseColor = Color3.Black();
    gm.specularColor = Color3.Black();
    gm.emissiveColor = Color3.Black();
    gm.opacityTexture = glowTex;
    gm.alphaMode = Constants.ALPHA_ADD;
    gm.disableDepthWrite = true;
    gm.backFaceCulling = false;
    gm.fogEnabled = false;
    gm.zOffset = -1;
    this.glowMat = gm;
    this.glowSrc = CreatePlane("campFireGlow", { size: 1 }, scene);
    this.glowSrc.material = gm;
    this.glowSrc.isVisible = false;
    this.glowSrc.isPickable = false;
    this.glowSrc.position.y = -500;
    this.glowSrc.alwaysSelectAsActiveMesh = true;

    this.floorGlow = this.glowSrc.createInstance("campFireFloorGlow");
    this.floorGlow.parent = this.root;
    this.floorGlow.position.y = 0.03;
    this.floorGlow.rotation.x = Math.PI / 2;
    this.floorGlow.scaling.setAll(FIRE.groundGlowSize);
    this.floorGlow.isPickable = false;
    this.halo = this.glowSrc.createInstance("campFireHalo");
    this.halo.parent = this.root;
    this.halo.position.y = 0.75;
    this.halo.billboardMode = TransformNode.BILLBOARDMODE_ALL;
    this.halo.scaling.setAll(FIRE.haloSize);
    this.halo.isPickable = false;
  }

  /** Bật, tắt tàn lửa bay và khói (trang trí, tắt ở mức low). */
  setDecor(on: boolean): void {
    this.embers.setEnabled(on);
    this.smoke.setEnabled(on);
  }

  /** time: giây từ lúc vào trại. fade: 0..1 lúc mới vào (lửa bùng lên rồi cảnh sáng dần). */
  update(time: number, fade: number): void {
    const f = fireFlicker(time);
    this.flicker = f;
    const flameIn = Math.min(1, fade * 2.5);
    this.kit.setIntensity(this.flame, flameIn * (0.92 + (f - 1) * 1.2));
    this.kit.setSmokeOpacity(this.smoke, 0.6 * fade);
    this.light.intensity = FIRE.lightIntensity * f * fade;
    // Tâm sáng rung nhẹ theo ngọn lửa để bóng sáng trên người nhân vật chập chờn.
    this.light.position.set(
      this.basePos.x + Math.sin(time * 7.3) * 0.05,
      this.basePos.y + Math.sin(time * 9.1) * 0.06,
      this.basePos.z + Math.cos(time * 6.1) * 0.05,
    );
    this.emberMat.setFloat("time", time);
    this.emberMat.setFloat("intensity", flameIn);
    this.glowMat.emissiveColor.copyFrom(FIRE.glow).scaleInPlace(0.5 * f * fade);
    const s = FIRE.groundGlowSize * (0.97 + (f - 1) * 0.6);
    this.floorGlow.scaling.set(s, s, s);
    this.halo.scaling.setAll(FIRE.haloSize * (0.95 + (f - 1) * 0.8));
  }

  dispose(): void {
    this.light.dispose();
    this.floorGlow.dispose();
    this.halo.dispose();
    this.glowSrc.dispose();
    this.flame.dispose();
    this.smoke.dispose();
    this.embers.dispose();
    this.emberMat.dispose();
    this.glowMat.dispose();
    this.root.dispose();
  }
}
