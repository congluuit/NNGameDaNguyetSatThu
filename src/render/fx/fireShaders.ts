// GLSL cho lửa và khói động của môi trường (lửa trại, đuốc, lòng cổng, khói, sương).
// Cùng cách với src/vfx/shaders.ts (RIBBON_FRAGMENT): texture chỉ là ảnh xám trên nền đen, màu quyết định
// lúc chạy bằng dải màu ba điểm (cạnh, giữa, lõi), có ngưỡng tan ở mép. Phần dải màu chép từ đó.
import "@babylonjs/core/Shaders/ShadersInclude/instancesDeclaration";
import "@babylonjs/core/Shaders/ShadersInclude/instancesVertex";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";

/**
 * Đỉnh dùng chung cho lửa và khói. uv2.x là loại lớp, uv2.y là hạt giống.
 * Lớp nhỏ hơn 1.5 là tấm quay theo camera quanh trục dọc (position.x ngang, position.y lên,
 * position.z dời về phía camera), lớp từ 1.5 trở lên là tấm cố định theo ma trận thế giới.
 * fLayers: 1 là đủ lớp, 0 là mức thấp (bỏ lớp lưỡi lửa cuộn).
 */
const VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
attribute vec2 uv2;
#include<instancesDeclaration>
uniform mat4 view;
uniform mat4 viewProjection;
uniform float fLayers;
varying vec2 vUV;
varying float vLayer;
varying float vSeed;
void main(void) {
#include<instancesVertex>
  vec3 center = (finalWorld * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float sc = length(finalWorld[1].xyz);
  vec3 wp;
  if (uv2.x < 1.5) {
    vec3 right = vec3(view[0][0], 0.0, view[2][0]);
    right = normalize(right + vec3(1e-5, 0.0, 0.0));
    vec3 toCam = vec3(right.z, 0.0, -right.x);
    wp = center + right * position.x * sc + vec3(0.0, position.y * sc, 0.0) + toCam * position.z * sc;
  } else {
    wp = (finalWorld * vec4(position, 1.0)).xyz;
  }
  vUV = uv;
  vLayer = uv2.x;
  // Mỗi ngọn lửa (mỗi instance) lệch pha theo chỗ đặt, để các đuốc không cháy y hệt nhau.
  vSeed = uv2.y + fract(center.x * 0.731 + center.z * 0.413);
  gl_Position = viewProjection * vec4(wp, 1.0);
  // Mức thấp (fLayers = 0): bỏ lớp lưỡi lửa cuộn, chỉ giữ lõi flipbook (và lòng cổng).
  if (fLayers < 0.5 && uv2.x > 0.5 && uv2.x < 1.5) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
}
`;

/**
 * Lửa, cộng màu. Lớp 0: flipbook (lõi), trộn hai khung liền nhau, méo nhẹ bằng nhiễu.
 * Lớp 1: lưỡi lửa cuộn UV hai tốc độ, méo bằng nhiễu, mặt nạ hình ngọn lửa (rộng đáy, nhọn đỉnh), tan ở đỉnh.
 * Lớp 2: lòng cổng (tấm cố định): lưỡi lửa cuộn lên trong khung vòm, mép mềm.
 * fA: x cường độ, y số khung mỗi giây của flipbook, z số ô mỗi cạnh, w độ khuếch.
 */
const FIRE_FRAGMENT = /* glsl */ `
precision highp float;
varying vec2 vUV;
varying float vLayer;
varying float vSeed;
uniform sampler2D flipTex;
uniform sampler2D stripTex;
uniform sampler2D noiseTex;
uniform float time;
uniform vec3 cEdge;
uniform vec3 cMid;
uniform vec3 cCore;
uniform vec4 fA;
vec3 ramp(float g) {
  return g < 0.5 ? mix(cEdge, cMid, g * 2.0) : mix(cMid, cCore, (g - 0.5) * 2.0);
}
float cellSample(vec2 q, float frame) {
  float n = fA.z;
  float f = mod(frame, n * n);
  float c = mod(f, n);
  float r = floor(f / n);
  // Texture nạp lật dọc (invertY): hàng r của ảnh (đếm từ trên) nằm ở v từ (n - 1 - r) / n.
  return texture2D(flipTex, vec2(c + q.x, n - 1.0 - r + q.y) / n).r;
}
void main(void) {
  vec2 uv = vUV;
  float t = time + vSeed * 13.0;
  float g;
  if (vLayer < 0.5) {
    float nz = texture2D(noiseTex, vec2(uv.x * 0.6 + vSeed, uv.y * 0.5 - t * 0.35)).r;
    vec2 q = uv;
    q.x += (nz - 0.5) * 0.09 * uv.y;
    q = clamp(q, vec2(0.01), vec2(0.99));
    float fr = t * fA.y;
    float k = floor(fr);
    g = mix(cellSample(q, k), cellSample(q, k + 1.0), fract(fr));
    // Mép tấm luôn đen để không bao giờ lộ ô vuông.
    g *= smoothstep(0.0, 0.07, uv.x) * (1.0 - smoothstep(0.93, 1.0, uv.x)) * (1.0 - smoothstep(0.94, 1.0, uv.y));
  } else if (vLayer < 1.5) {
    float nz = texture2D(noiseTex, vec2(uv.x * 0.8 + vSeed, uv.y * 0.6 - t * 0.5)).r;
    float dx = (nz - 0.5) * 0.24 * uv.y;
    float s1 = texture2D(stripTex, vec2(uv.x * 0.7 + dx + vSeed, uv.y * 0.55 - t * 0.7)).r;
    float s2 = texture2D(stripTex, vec2(uv.x * 1.1 - dx * 1.3 + vSeed * 1.7 + 0.37, uv.y * 0.9 - t * 1.3)).r;
    float w = mix(0.5, 0.05, pow(uv.y, 0.8));
    float shape = 1.0 - smoothstep(w * 0.3, w, abs(uv.x - 0.5 + dx * 0.6));
    float top = 1.0 - smoothstep(0.3, 1.0, uv.y + (nz - 0.5) * 0.35);
    float base = smoothstep(0.0, 0.12, uv.y);
    g = (s1 * 0.7 + s2 * 0.6) * shape * top * base + shape * base * pow(1.0 - uv.y, 3.0) * 0.4;
  } else {
    float nz = texture2D(noiseTex, vec2(uv.x * 0.9 + vSeed, uv.y * 0.7 - t * 0.4)).r;
    float dx = (nz - 0.5) * 0.12;
    float s1 = texture2D(stripTex, vec2(uv.x * 0.8 + dx, uv.y * 0.6 - t * 0.55)).r;
    float s2 = texture2D(stripTex, vec2(uv.x * 1.3 - dx + 0.41, uv.y * 0.9 - t * 0.95)).r;
    float side = smoothstep(0.0, 0.3, uv.x) * (1.0 - smoothstep(0.7, 1.0, uv.x));
    float vert = smoothstep(0.0, 0.08, uv.y) * (1.0 - smoothstep(0.25, 0.95, uv.y + (nz - 0.5) * 0.35));
    float m = side * vert;
    // Lưỡi lửa liếm lên từ ngưỡng cửa, giữa các lưỡi còn thấy lòng cổng tối.
    g = (s1 * s2 * 1.6 + s1 * 0.25) * m + m * pow(1.0 - uv.y, 4.0) * 0.35;
  }
  g = clamp(g * fA.w, 0.0, 1.0);
  float a = smoothstep(0.03, 0.2, g);
  gl_FragColor = vec4(ramp(g) * a * fA.x, 1.0);
}
`;

/**
 * Khói và sương, trộn alpha. Lớp 0: cột khói mỏng trên ngọn lửa (quay theo camera), nở rộng dần lên trên,
 * uốn theo gió. Lớp 2: tấm sương cố định, hai lớp nhiễu trôi ngang ngược chiều.
 * sA: x độ đậm, y tốc độ trôi, z độ ấm ở đáy, w hệ số lặp ngang.
 */
const SMOKE_FRAGMENT = /* glsl */ `
precision highp float;
varying vec2 vUV;
varying float vLayer;
varying float vSeed;
uniform sampler2D smokeTex;
uniform float time;
uniform vec3 sColor;
uniform vec3 sWarm;
uniform vec4 sA;
void main(void) {
  vec2 uv = vUV;
  float t = time + vSeed * 7.0;
  float a;
  if (vLayer < 1.5) {
    float sway = sin(uv.y * 3.0 + t * 0.6) * 0.07 * uv.y + uv.y * uv.y * 0.12;
    float n1 = texture2D(smokeTex, vec2(uv.x * 0.7 + vSeed, uv.y * 0.5 - t * sA.y)).r;
    float n2 = texture2D(smokeTex, vec2(uv.x * 1.2 + 0.3 + vSeed, uv.y * 0.8 - t * sA.y * 1.7)).r;
    float w = mix(0.1, 0.48, uv.y);
    float shape = 1.0 - smoothstep(w * 0.25, w, abs(uv.x - 0.5 - sway));
    float fade = smoothstep(0.0, 0.25, uv.y) * (1.0 - smoothstep(0.5, 1.0, uv.y));
    a = (n1 * 0.7 + n2 * 0.6) * shape * fade;
  } else {
    float n1 = texture2D(smokeTex, vec2(uv.x * sA.w + t * sA.y, uv.y * 0.9 + vSeed)).r;
    float n2 = texture2D(smokeTex, vec2(uv.x * sA.w * 1.6 - t * sA.y * 0.7 + 0.5, uv.y * 1.3 + vSeed * 0.5 + t * 0.01)).r;
    float fade = smoothstep(0.0, 0.35, uv.y) * (1.0 - smoothstep(0.55, 1.0, uv.y));
    a = (n1 * 0.65 + n2 * 0.55) * fade;
  }
  vec3 col = sColor + sWarm * (1.0 - smoothstep(0.0, 0.45, uv.y)) * sA.z;
  gl_FragColor = vec4(col, clamp(a * sA.x, 0.0, 1.0));
}
`;

ShaderStore.ShadersStore["nstEnvFireVertexShader"] = VERTEX;
ShaderStore.ShadersStore["nstEnvFireFragmentShader"] = FIRE_FRAGMENT;
ShaderStore.ShadersStore["nstEnvSmokeVertexShader"] = VERTEX;
ShaderStore.ShadersStore["nstEnvSmokeFragmentShader"] = SMOKE_FRAGMENT;

/** Loại lớp (ghi vào uv2.x của đỉnh). */
export const FIRE_LAYER = { flipbook: 0, tongues: 1, portal: 2 } as const;
export const SMOKE_LAYER = { column: 0, card: 2 } as const;
