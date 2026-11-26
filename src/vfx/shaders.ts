/*
 * Mã GLSL của VFX. Ba loại:
 *   ribbon: dải (cung, quạt, vòng, vệt thẳng) dựng hình trong vertex shader từ uv, tô bằng dải màu
 *           ba điểm (cạnh, giữa, lõi) trên mặt nạ xám, có ngưỡng tan dần và UV cuộn.
 *   telegraph: vạch cảnh báo trên mặt đất, phần tô chạy đầy dần.
 *   sprite: lô hạt (mọi hạt chung một lưới), màu theo đỉnh, texture atlas xám.
 * Tham số từng lưới đặt trong onBind nên nhiều lưới dùng chung một vật liệu.
 */

/**
 * uShape: x chế độ (0 cung, 1 hình chữ nhật), y góc quét (radian) hoặc chiều dài,
 * z bán kính trong hoặc bề ngang, w bán kính ngoài.
 */
export const RIBBON_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
uniform mat4 world;
uniform mat4 viewProjection;
uniform vec4 uShape;
varying vec2 vUV;
void main(void) {
  float u = uv.x;
  float v = uv.y;
  vec3 p;
  if (uShape.x < 0.5) {
    float a = (u - 0.5) * uShape.y;
    float r = mix(uShape.z, uShape.w, v);
    p = vec3(sin(a) * r, position.y, cos(a) * r);
  } else {
    p = vec3((v - 0.5) * uShape.z, position.y, u * uShape.y);
  }
  vUV = uv;
  gl_Position = viewProjection * world * vec4(p, 1.0);
}
`;

/**
 * uA: x độ đậm, y ngưỡng tan, z độ cuộn UV, w cường độ.
 * uB: x vị trí đầu vệt (0..1 theo u), y độ dài đuôi, z lật chiều quét, w lượng nhiễu sọc.
 * uC: x số lần lặp nhiễu theo u, y kiểu mặt nạ (0 ảnh vệt chém, 1 dải mép ngoài, 2 đường giữa, 3 đĩa),
 *     z 1 nếu trộn alpha thường thay vì cộng màu, w 1 nếu làm mờ hai đầu dải (cung hở, vệt thẳng).
 */
export const RIBBON_FRAGMENT = /* glsl */ `
precision highp float;
varying vec2 vUV;
uniform sampler2D maskTex;
uniform sampler2D noiseTex;
uniform vec3 cEdge;
uniform vec3 cMid;
uniform vec3 cCore;
uniform vec4 uA;
uniform vec4 uB;
uniform vec4 uC;
void main(void) {
  float u = mix(vUV.x, 1.0 - vUV.x, uB.z);
  float v = vUV.y;
  float d = uB.x - u;
  float tail = max(uB.y, 0.001);
  float env = step(0.0, d) * (1.0 - clamp(d / tail, 0.0, 1.0)) * smoothstep(0.0, 0.08, d / tail);
  float mu = clamp(1.0 - d / tail, 0.0, 1.0);
  // Làm mềm mép đầu và mép đuôi để không thấy đường cắt thẳng.
  float q = d / tail;
  float soft = smoothstep(0.0, 0.08, q) * (1.0 - smoothstep(0.75, 1.0, q));
  float m;
  if (uC.y < 0.5) {
    m = texture2D(maskTex, vec2(mu, 1.0 - v)).r;
    env = soft;
  } else if (uC.y < 1.5) {
    m = smoothstep(0.0, 0.85, v) * (1.0 - smoothstep(0.9, 1.0, v));
    m = m * m;
  } else if (uC.y < 2.5) {
    float c = 1.0 - abs(v - 0.5) * 2.0;
    m = c * c * c;
  } else {
    m = 1.0 - smoothstep(0.6, 1.0, v);
  }
  if (uC.w > 0.5) env *= smoothstep(0.0, 0.07, vUV.x) * (1.0 - smoothstep(0.93, 1.0, vUV.x));
  float n = texture2D(noiseTex, vec2(u * uC.x - uA.z, v)).r;
  float g = clamp(m * mix(1.0, n * 1.7, uB.w) * env, 0.0, 1.0);
  float a = smoothstep(uA.y, uA.y + 0.12, g);
  vec3 col = g < 0.5 ? mix(cEdge, cMid, g * 2.0) : mix(cMid, cCore, (g - 0.5) * 2.0);
  float k = a * uA.x * uA.w;
  if (uC.z > 0.5) {
    gl_FragColor = vec4(col, clamp(k * (0.4 + g), 0.0, 1.0));
  } else {
    gl_FragColor = vec4(col * k, 1.0);
  }
}
`;

/**
 * tA: x phần đã tô (0..1), y chớp (0..1), z độ đậm, w trục tô (0 theo v từ tâm ra, 1 theo u dọc vệt).
 * tE: trọng số viền: x mép ngoài theo v, y hai cạnh theo u, z hai mép theo v (hình chữ nhật), w đầu xa theo u.
 */
export const TELEGRAPH_FRAGMENT = /* glsl */ `
precision highp float;
varying vec2 vUV;
uniform vec3 tColor;
uniform vec4 tA;
uniform vec4 tE;
void main(void) {
  float u = vUV.x;
  float v = vUV.y;
  float f = tA.w < 0.5 ? v : u;
  float outline = 0.0;
  outline = max(outline, tE.x * smoothstep(0.93, 0.99, v));
  outline = max(outline, tE.y * (1.0 - smoothstep(0.0, 0.025, u)));
  outline = max(outline, tE.y * smoothstep(0.975, 1.0, u));
  outline = max(outline, tE.z * (1.0 - smoothstep(0.0, 0.06, v)));
  outline = max(outline, tE.z * smoothstep(0.94, 1.0, v));
  outline = max(outline, tE.w * smoothstep(0.97, 1.0, u));
  float filled = 1.0 - smoothstep(tA.x - 0.01, tA.x, f);
  float front = filled * smoothstep(tA.x - 0.12, tA.x, f);
  float a = 0.16 + filled * 0.24 + front * 0.35 + outline * 0.6;
  vec3 col = tColor * (0.8 + front * 0.6 + outline * 0.4) + vec3(tA.y);
  gl_FragColor = vec4(col, clamp((a + tA.y * 0.5) * tA.z, 0.0, 1.0));
}
`;

export const SPRITE_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
attribute vec4 color;
uniform mat4 viewProjection;
varying vec2 vUV;
varying vec4 vColor;
void main(void) {
  vUV = uv;
  vColor = color;
  gl_Position = viewProjection * vec4(position, 1.0);
}
`;

/**
 * Lô hạt tô dải màu có flipbook (rampSprites.ts). Thuộc tính đỉnh: aEdge, aMid, aCore (ba màu của dải, chỉ
 * ghi lúc phát hạt), aFrame (khung 1, khung 2 cộng hệ số trộn ở phần lẻ, ngưỡng tan, alpha). uv là góc quad 0..1.
 */
export const RAMP_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
attribute vec3 aEdge;
attribute vec3 aMid;
attribute vec3 aCore;
attribute vec4 aFrame;
uniform mat4 viewProjection;
uniform float uGrid;
varying vec2 vUV0;
varying vec2 vUV1;
varying vec3 vEdge;
varying vec3 vMid;
varying vec3 vCore;
varying vec3 vMisc;
vec2 cellUV(float f, vec2 c) {
  float col = mod(f, uGrid);
  float row = floor(f / uGrid + 0.001);
  // Thu vào nửa điểm ảnh để không lấy mẫu sang ô bên.
  vec2 inner = mix(vec2(0.002), vec2(0.998), c);
  return (vec2(col, row) + inner) / uGrid;
}
void main(void) {
  float f1 = floor(aFrame.y);
  vUV0 = cellUV(aFrame.x, uv);
  vUV1 = cellUV(f1, uv);
  vEdge = aEdge;
  vMid = aMid;
  vCore = aCore;
  vMisc = vec3(aFrame.y - f1, aFrame.z, aFrame.w);
  gl_Position = viewProjection * vec4(position, 1.0);
}
`;

/**
 * uSolid: x hệ số đổi độ xám thành độ che ở lô trộn alpha (khói 1.5, vật thể đặc 5), y mức xám bỏ đi trước khi
 * đổi (cắt quầng mờ quanh tinh thể, không thì quầng thành mảng tối trên nền).
 */
export const RAMP_FRAGMENT = /* glsl */ `
precision highp float;
varying vec2 vUV0;
varying vec2 vUV1;
varying vec3 vEdge;
varying vec3 vMid;
varying vec3 vCore;
varying vec3 vMisc;
uniform sampler2D pageTex;
uniform vec2 uSolid;
void main(void) {
  float g = mix(texture2D(pageTex, vUV0).r, texture2D(pageTex, vUV1).r, vMisc.x);
  float dis = vMisc.y;
  float keep = smoothstep(dis, dis + 0.1, g);
  vec3 col = g < 0.5 ? mix(vEdge, vMid, g * 2.0) : mix(vMid, vCore, (g - 0.5) * 2.0);
#ifdef ALPHA_MODE
  float a = clamp((g - uSolid.y) * uSolid.x, 0.0, 1.0) * keep * vMisc.z;
  if (a < 0.004) discard;
  gl_FragColor = vec4(col, a);
#else
  float k = clamp(g * 1.8, 0.0, 1.0) * keep * vMisc.z;
  gl_FragColor = vec4(col * k, 1.0);
#endif
}
`;

/** Hai bản: cộng màu (lõi trắng bạc khi đủ sáng) và trộn alpha (khói, mảnh vụn). */
export const SPRITE_FRAGMENT = /* glsl */ `
precision highp float;
varying vec2 vUV;
varying vec4 vColor;
uniform sampler2D atlas;
void main(void) {
  float g = texture2D(atlas, vUV).r;
#ifdef ALPHA_MODE
  gl_FragColor = vec4(vColor.rgb * (0.55 + 0.6 * g), g * vColor.a);
#else
  vec3 col = vColor.rgb * g * 1.4 + vec3(1.0, 0.94, 0.92) * smoothstep(0.6, 1.0, g) * 0.8;
  gl_FragColor = vec4(col * vColor.a, 1.0);
#endif
}
`;
