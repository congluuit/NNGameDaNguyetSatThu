// Viền mực kiểu hậu xử lý: vẽ riêng các lưới nhân vật vào một texture (pháp tuyến góc nhìn, độ sâu,
// độ phủ), rồi một bước hậu xử lý dò chỗ độ phủ, độ sâu hoặc pháp tuyến đổi đột ngột để tô mực.
// Chỉ nhân vật có viền, nền không bị tô.
import "@babylonjs/core/Shaders/ShadersInclude/bonesDeclaration";
import "@babylonjs/core/Shaders/ShadersInclude/bonesVertex";
import "@babylonjs/core/Shaders/ShadersInclude/instancesDeclaration";
import "@babylonjs/core/Shaders/ShadersInclude/instancesVertex";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import { Constants } from "@babylonjs/core/Engines/constants";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { RenderTargetTexture } from "@babylonjs/core/Materials/Textures/renderTargetTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color4 } from "@babylonjs/core/Maths/math.color";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { PostProcess } from "@babylonjs/core/PostProcesses/postProcess";
import type { Scene } from "@babylonjs/core/scene";

ShaderStore.ShadersStore["nstInkGbufVertexShader"] = `precision highp float;
attribute vec3 position;
attribute vec3 normal;
#include<bonesDeclaration>
#include<instancesDeclaration>
uniform mat4 viewProjection;
uniform mat4 view;
varying vec3 vN;
varying float vDepth;
void main(void) {
#include<instancesVertex>
#include<bonesVertex>
  vec4 wp = finalWorld * vec4(position, 1.0);
  gl_Position = viewProjection * wp;
  vN = mat3(view) * normalize(mat3(finalWorld) * normal);
  vDepth = gl_Position.w;
}`;

ShaderStore.ShadersStore["nstInkGbufFragmentShader"] = `precision highp float;
varying vec3 vN;
varying float vDepth;
void main(void) {
  vec3 n = normalize(vN);
  gl_FragColor = vec4(n.xy * 0.5 + 0.5, vDepth / 64.0, 1.0);
}`;

ShaderStore.ShadersStore["nstInkPostFragmentShader"] = `precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform sampler2D inkSampler;
uniform vec2 texel;
uniform vec4 inkColor;
uniform float thick;

float edgeAt(vec4 c, vec2 uv) {
  vec4 n = texture2D(inkSampler, uv);
  float e = abs(n.a - c.a);
  if (n.a > 0.5 && c.a > 0.5) {
    e = max(e, smoothstep(0.004, 0.012, abs(n.b - c.b)));
    vec3 a = vec3(c.rg * 2.0 - 1.0, 0.0);
    a.z = sqrt(max(0.0, 1.0 - dot(a.xy, a.xy)));
    vec3 b = vec3(n.rg * 2.0 - 1.0, 0.0);
    b.z = sqrt(max(0.0, 1.0 - dot(b.xy, b.xy)));
    e = max(e, 0.8 * smoothstep(0.55, 0.25, dot(a, b)));
  }
  return e;
}

void main(void) {
  vec4 col = texture2D(textureSampler, vUV);
  vec4 c = texture2D(inkSampler, vUV);
  vec2 o = texel * thick;
  float e = 0.0;
  e = max(e, edgeAt(c, vUV + vec2(o.x, 0.0)));
  e = max(e, edgeAt(c, vUV - vec2(o.x, 0.0)));
  e = max(e, edgeAt(c, vUV + vec2(0.0, o.y)));
  e = max(e, edgeAt(c, vUV - vec2(0.0, o.y)));
  e = max(e, edgeAt(c, vUV + o * 0.7071));
  e = max(e, edgeAt(c, vUV - o * 0.7071));
  e = max(e, edgeAt(c, vUV + vec2(o.x, -o.y) * 0.7071));
  e = max(e, edgeAt(c, vUV + vec2(-o.x, o.y) * 0.7071));
  gl_FragColor = vec4(mix(col.rgb, inkColor.rgb, clamp(e, 0.0, 1.0) * inkColor.a), col.a);
}`;

export class InkPost {
  private readonly scene: Scene;
  private readonly camera: Camera;
  private readonly rtt: RenderTargetTexture;
  private readonly gbufMat: ShaderMaterial;
  private post: PostProcess | null = null;
  private readonly tracked = new Set<AbstractMesh>();
  private active = false;
  /** Độ dày nét, điểm ảnh (theo độ phân giải vẽ). */
  thickness = 1.6;
  color = new Color4(0.02, 0.015, 0.02, 1);

  constructor(scene: Scene, camera: Camera) {
    this.scene = scene;
    this.camera = camera;
    this.rtt = new RenderTargetTexture(
      "inkGbuf",
      { ratio: 1 },
      scene,
      false,
      true,
      Constants.TEXTURETYPE_HALF_FLOAT,
      false,
      Texture.NEAREST_SAMPLINGMODE,
    );
    this.rtt.clearColor = new Color4(0, 0, 0, 0);
    this.rtt.activeCamera = camera;
    this.rtt.renderListPredicate = (m) => this.tracked.has(m);
    this.gbufMat = new ShaderMaterial(
      "inkGbufMat",
      scene,
      { vertex: "nstInkGbuf", fragment: "nstInkGbuf" },
      { attributes: ["position", "normal"], uniforms: ["world", "view", "viewProjection"] },
    );
  }

  /** Đưa một lưới (lưới gốc của instance cũng được) vào lượt vẽ dò cạnh. */
  track(mesh: AbstractMesh): void {
    if (this.tracked.has(mesh)) return;
    this.tracked.add(mesh);
    this.rtt.setMaterialForRendering(mesh, this.gbufMat);
    mesh.onDisposeObservable.addOnce(() => this.tracked.delete(mesh));
  }

  setActive(on: boolean): void {
    if (on === this.active) return;
    this.active = on;
    const targets = this.scene.customRenderTargets;
    if (on) {
      targets.push(this.rtt);
      this.post = new PostProcess("inkPost", "nstInkPost", ["texel", "inkColor", "thick"], ["inkSampler"], 1, this.camera, Texture.BILINEAR_SAMPLINGMODE, this.scene.getEngine());
      this.post.samples = 4;
      this.post.onApply = (effect) => {
        effect.setTexture("inkSampler", this.rtt);
        const p = this.post!;
        effect.setFloat2("texel", 1 / p.width, 1 / p.height);
        effect.setColor4("inkColor", this.color, this.color.a);
        effect.setFloat("thick", this.thickness);
      };
    } else {
      const i = targets.indexOf(this.rtt);
      if (i >= 0) targets.splice(i, 1);
      this.post?.dispose(this.camera);
      this.post = null;
    }
  }

  dispose(): void {
    this.setActive(false);
    this.rtt.dispose();
    this.gbufMat.dispose();
  }
}
