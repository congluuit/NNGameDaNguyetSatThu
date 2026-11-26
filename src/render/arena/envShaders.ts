// Vật liệu động của môi trường phòng đấu, theo pipeline VFX của dự án: texture chỉ là ảnh xám, màu quyết
// định lúc chạy bằng dải màu ba điểm (cạnh, giữa, lõi), chuyển động bằng cuộn UV.
//   glow:  phần phát sáng của đạo cụ (mũ nấm, tinh thể, rong sáng). Nhiễu khói xám cuộn theo tọa độ thế
//          giới làm ánh sáng loang chậm, mỗi cụm nhấp nháy lệch pha theo chỗ đặt, mép mặt sáng hơn (fresnel).
//          Bản ATLAS (món mẫu Meshy) lấy độ sáng texture vẽ làm vân, màu vẫn theo dải màu của chủ đề.
//   water: nước (mặt nước ngoài tường của thành chìm, vũng nước trên sàn). Ảnh vân sáng đáy nước xám cuộn
//          hai lớp ngược chiều, tô dải màu, mép vũng mềm và méo theo vân, phản quang nhẹ theo góc nhìn.
// Hai vật liệu tự tính sương (EXP2, cùng màu, cùng độ đậm với scene) vì ShaderMaterial không có sẵn.
import "@babylonjs/core/Shaders/ShadersInclude/instancesDeclaration";
import "@babylonjs/core/Shaders/ShadersInclude/instancesVertex";
import { Constants } from "@babylonjs/core/Engines/constants";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Vector3, Vector4 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import { KIT_DIR } from "./themeKit";

/** Dải màu ba điểm (RGB tuyến tính, lõi được phép lớn hơn 1). */
export interface Ramp {
  edge: [number, number, number];
  mid: [number, number, number];
  core: [number, number, number];
}

const GLOW_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
#ifdef VERTEXCOLOR
attribute vec4 color;
#endif
#ifdef ATLAS
attribute vec2 uv;
varying vec2 vUV;
#endif
#include<instancesDeclaration>
uniform mat4 viewProjection;
varying vec3 vW;
varying vec3 vN;
varying vec3 vC;
varying float vPhase;
void main(void) {
#include<instancesVertex>
#ifdef ATLAS
  vUV = uv;
#endif
  vec4 wp = finalWorld * vec4(position, 1.0);
  vW = wp.xyz;
  vN = normalize(mat3(finalWorld) * normal);
  vec3 c = vec3(1.0);
#ifdef VERTEXCOLOR
  c = color.rgb;
#endif
#ifdef INSTANCESCOLOR
  c *= instanceColor.rgb;
#endif
  vC = c;
  vec3 o = (finalWorld * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vPhase = fract(o.x * 0.371 + o.z * 0.613) * 6.2831;
  gl_Position = viewProjection * wp;
}
`;

const FOG_GLSL = /* glsl */ `
uniform vec3 eye;
uniform vec3 fogColor;
uniform float fogDensity;
vec3 applyFog(vec3 c, vec3 w) {
  float d = length(eye - w) * fogDensity;
  return mix(fogColor, c, clamp(exp(-d * d), 0.0, 1.0));
}
`;

/** gA: x cường độ, y tốc độ nhấp nháy, z cỡ vân nhiễu (1 trên mét), w biên độ nhấp nháy. */
const GLOW_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vW;
varying vec3 vN;
varying vec3 vC;
varying float vPhase;
#ifdef ATLAS
varying vec2 vUV;
uniform sampler2D atlasTex;
#endif
uniform sampler2D noiseTex;
uniform float time;
uniform vec3 cEdge;
uniform vec3 cMid;
uniform vec3 cCore;
uniform vec4 gA;
${FOG_GLSL}
vec3 ramp(float g) {
  return g < 0.5 ? mix(cEdge, cMid, g * 2.0) : mix(cMid, cCore, (g - 0.5) * 2.0);
}
void main(void) {
  vec3 n = normalize(vN);
  vec3 v = normalize(eye - vW);
  float fres = 1.0 - abs(dot(n, v));
  float n1 = texture2D(noiseTex, vW.xz * gA.z + vec2(time * 0.031, time * 0.017)).r;
  float n2 = texture2D(noiseTex, vec2(vW.x + vW.z, vW.y) * gA.z * 1.7 - vec2(time * 0.023, time * 0.041)).r;
  float tw = 0.5 + 0.5 * sin(time * gA.y + vPhase);
  float base = dot(vC, vec3(0.333));
#ifdef ATLAS
  // Món Meshy: độ sáng texture vẽ giữ vân mặt cắt tinh thể, mũ nấm; màu vẫn theo dải màu của chủ đề.
  vec3 t = texture2D(atlasTex, vUV).rgb;
  float lum = dot(t, vec3(0.3, 0.59, 0.11));
  float g = base * lum * 1.35 + n1 * n2 * 0.22 + fres * 0.15;
  g *= 1.0 - gA.w + gA.w * tw;
  g = clamp(g, 0.0, 1.0);
  // Giữ vân vẽ: vùng tối của texture tối thật, không phủ đều một màu.
  gl_FragColor = vec4(applyFog(ramp(g) * gA.x * (0.2 + 1.1 * lum), vW), 1.0);
  return;
#else
  float g = base * 0.55 + n1 * n2 * 0.8 + fres * 0.3 + max(0.0, n.y) * 0.1;
#endif
  g *= 1.0 - gA.w + gA.w * tw;
  g = clamp(g, 0.0, 1.0);
  gl_FragColor = vec4(applyFog(ramp(g) * gA.x, vW), 1.0);
}
`;

const WATER_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
#include<instancesDeclaration>
uniform mat4 viewProjection;
varying vec3 vW;
varying vec2 vUV;
void main(void) {
#include<instancesVertex>
  vec4 wp = finalWorld * vec4(position, 1.0);
  vW = wp.xyz;
  vUV = uv;
  gl_Position = viewProjection * wp;
}
`;

/** wA: x độ đục, y cỡ vân (1 trên mét), z tốc độ trôi, w độ chói vân sáng. wB: màu phản quang (rgb), a mạnh. */
const WATER_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vW;
varying vec2 vUV;
uniform sampler2D causticTex;
uniform float time;
uniform vec3 cEdge;
uniform vec3 cMid;
uniform vec3 cCore;
uniform vec4 wA;
uniform vec4 wB;
${FOG_GLSL}
vec3 ramp(float g) {
  return g < 0.5 ? mix(cEdge, cMid, g * 2.0) : mix(cMid, cCore, (g - 0.5) * 2.0);
}
void main(void) {
  vec2 p = vW.xz * wA.y;
  float s = time * wA.z;
  float a1 = texture2D(causticTex, p + vec2(s, s * 0.63)).r;
  float a2 = texture2D(causticTex, p * 1.31 + vec2(-s * 0.71, s * 0.37) + 0.5).r;
  float g = clamp(0.16 + (a1 + a2) * 0.14 + a1 * a2 * 0.55 * wA.w, 0.0, 1.0);
  vec3 col = ramp(g);
  vec3 v = normalize(eye - vW);
  float fres = pow(1.0 - clamp(v.y, 0.0, 1.0), 3.0);
  col += wB.rgb * (fres * wB.a + smoothstep(0.55, 0.95, a1 * a2) * wB.a * 0.35);
  float alpha = wA.x;
#ifdef PUDDLE
  vec2 q = vUV * 2.0 - 1.0;
  float r = length(q) + (a1 - 0.5) * 0.22;
  alpha *= 1.0 - smoothstep(0.55, 0.98, r);
#endif
  gl_FragColor = vec4(applyFog(col, vW), alpha);
}
`;

ShaderStore.ShadersStore["nstEnvGlowVertexShader"] = GLOW_VERTEX;
ShaderStore.ShadersStore["nstEnvGlowFragmentShader"] = GLOW_FRAGMENT;
ShaderStore.ShadersStore["nstEnvWaterVertexShader"] = WATER_VERTEX;
ShaderStore.ShadersStore["nstEnvWaterFragmentShader"] = WATER_FRAGMENT;

/** Tham số nước của một chủ đề. */
export interface WaterLook {
  ramp: Ramp;
  /** Độ đục, cỡ vân, tốc độ trôi, độ chói vân. */
  a: [number, number, number, number];
  /** Màu và độ mạnh phản quang. */
  reflect: [number, number, number, number];
}

/**
 * Vật liệu động dùng chung cho mọi phòng của sân: glow (đạo cụ phát sáng), mặt nước ngoài tường, vũng
 * nước. Sống suốt đời ArenaStage. update() mỗi khung đẩy thời gian, mắt camera và sương.
 */
export class EnvMaterials {
  readonly glow: ShaderMaterial;
  readonly water: ShaderMaterial;
  /** Bản glow đọc atlas của món Meshy, mỗi atlas một bản (tạo, hủy theo bộ đạo cụ). */
  private readonly atlasGlows = new Set<ShaderMaterial>();
  private glowArgs: [Ramp, number, number, number, number] | null = null;
  private readonly scene: Scene;
  readonly puddle: ShaderMaterial;
  private readonly noise: Texture;
  private readonly caustic: Texture;
  private time = 0;

  constructor(scene: Scene) {
    this.scene = scene;
    const tex = (url: string): Texture => {
      const t = new Texture(url, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE);
      t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
      return t;
    };
    this.noise = tex(`${import.meta.env.BASE_URL}assets/vfx/env_smoke.png`);
    this.caustic = tex(`${KIT_DIR}water_caustic.png`);
    const common = ["world", "viewProjection", "time", "cEdge", "cMid", "cCore", "eye", "fogColor", "fogDensity"];
    this.glow = new ShaderMaterial("envGlowMat", scene, { vertex: "nstEnvGlow", fragment: "nstEnvGlow" }, {
      attributes: ["position", "normal"],
      uniforms: [...common, "gA"],
      samplers: ["noiseTex"],
    });
    this.glow.setTexture("noiseTex", this.noise);
    const water = (name: string, puddle: boolean): ShaderMaterial => {
      const m = new ShaderMaterial(name, scene, { vertex: "nstEnvWater", fragment: "nstEnvWater" }, {
        attributes: ["position", "uv"],
        uniforms: [...common, "wA", "wB"],
        samplers: ["causticTex"],
        defines: puddle ? ["PUDDLE"] : [],
        needAlphaBlending: puddle,
      });
      m.setTexture("causticTex", this.caustic);
      if (puddle) {
        m.alphaMode = Constants.ALPHA_COMBINE;
        m.disableDepthWrite = true;
        m.zOffset = -1;
      }
      return m;
    };
    this.water = water("envWaterMat", false);
    this.puddle = water("envPuddleMat", true);
    this.setGlow({ edge: [0.05, 0.1, 0.2], mid: [0.3, 0.6, 1], core: [0.9, 1.1, 1.2] }, 1, 1.2, 0.25, 0.3);
  }

  /** Vật liệu phát sáng đọc độ sáng từ atlas texture (phần tự phát sáng của món Meshy). */
  createAtlasGlow(atlas: Texture, name: string): ShaderMaterial {
    const m = new ShaderMaterial(name, this.scene, { vertex: "nstEnvGlow", fragment: "nstEnvGlow" }, {
      attributes: ["position", "normal", "uv"],
      uniforms: ["world", "viewProjection", "time", "cEdge", "cMid", "cCore", "eye", "fogColor", "fogDensity", "gA"],
      samplers: ["noiseTex", "atlasTex"],
      defines: ["ATLAS"],
    });
    m.setTexture("noiseTex", this.noise);
    m.setTexture("atlasTex", atlas);
    // Mặt mỏng (mũ nấm, cánh tinh thể) nhìn từ trên cao chếch xuống: vẽ cả hai mặt.
    m.backFaceCulling = false;
    this.atlasGlows.add(m);
    if (this.glowArgs) this.applyGlow(m, ...this.glowArgs);
    return m;
  }

  /** Hủy một vật liệu tạo bằng createAtlasGlow (không hủy atlas, bộ đạo cụ giữ). */
  releaseAtlasGlow(m: ShaderMaterial): void {
    this.atlasGlows.delete(m);
    m.dispose(false, false);
  }

  /** Dải màu và nhịp của vật liệu phát sáng (đổi theo chủ đề và loại phòng). */
  setGlow(r: Ramp, intensity: number, speed: number, scale: number, flicker: number): void {
    this.glowArgs = [r, intensity, speed, scale, flicker];
    this.applyGlow(this.glow, r, intensity, speed, scale, flicker);
    for (const m of this.atlasGlows) this.applyGlow(m, r, intensity, speed, scale, flicker);
  }

  private applyGlow(m: ShaderMaterial, r: Ramp, intensity: number, speed: number, scale: number, flicker: number): void {
    m.setVector3("cEdge", toV(r.edge));
    m.setVector3("cMid", toV(r.mid));
    m.setVector3("cCore", toV(r.core));
    m.setVector4("gA", new Vector4(intensity, speed, scale, flicker));
  }

  setWater(w: WaterLook, puddle: WaterLook): void {
    for (const [m, l] of [[this.water, w], [this.puddle, puddle]] as const) {
      m.setVector3("cEdge", toV(l.ramp.edge));
      m.setVector3("cMid", toV(l.ramp.mid));
      m.setVector3("cCore", toV(l.ramp.core));
      m.setVector4("wA", new Vector4(...l.a));
      m.setVector4("wB", new Vector4(...l.reflect));
    }
  }

  update(dt: number, scene: Scene): void {
    this.time = (this.time + dt) % 3600;
    const cam = scene.activeCamera;
    const tick = (m: ShaderMaterial): void => {
      m.setFloat("time", this.time);
      if (cam) m.setVector3("eye", cam.globalPosition);
      m.setColor3("fogColor", scene.fogColor);
      m.setFloat("fogDensity", scene.fogDensity);
    };
    tick(this.glow);
    tick(this.water);
    tick(this.puddle);
    for (const m of this.atlasGlows) tick(m);
  }

  dispose(): void {
    for (const m of this.atlasGlows) m.dispose(false, false);
    this.atlasGlows.clear();
    this.glow.dispose();
    this.water.dispose();
    this.puddle.dispose();
    this.noise.dispose();
    this.caustic.dispose();
  }
}

function toV(c: readonly [number, number, number]): Vector3 {
  return new Vector3(c[0], c[1], c[2]);
}
