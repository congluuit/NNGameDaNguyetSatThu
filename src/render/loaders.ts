import { RegisterSceneLoaderPlugin } from "@babylonjs/core/Loading/sceneLoader";
import { GLTFFileLoaderMetadata } from "@babylonjs/loaders/glTF/glTFFileLoader.metadata";
import { registerBuiltInGLTFExtensions } from "@babylonjs/loaders/glTF/2.0/Extensions/dynamic";
// glTF cần InstancedMesh. Module này đã nằm trong gói chính (linesMesh dùng tới) nên nạp tĩnh luôn.
import "@babylonjs/core/Meshes/instancedMesh";

let registered = false;

/**
 * Đăng ký riêng loader glTF/GLB theo kiểu nạp động, chép cách làm của
 * registerBuiltInLoaders trong @babylonjs/loaders/dynamic nhưng bỏ FBX, OBJ, SPLAT, USD...
 * để bản build không kéo theo các loader không dùng. Mã loader chỉ tải khi nạp model đầu tiên.
 * Sau khi gọi, dùng LoadAssetContainerAsync hoặc ImportMeshAsync từ Loading/sceneLoader như thường.
 */
export function registerGltfLoader(): void {
  if (registered) return;
  registered = true;
  RegisterSceneLoaderPlugin({
    ...GLTFFileLoaderMetadata,
    createPlugin: async (options) => {
      const { GLTFFileLoader, RegisterGLTF2Loader } = await import("@babylonjs/loaders/glTF/2.0/glTFLoader.pure");
      RegisterGLTF2Loader();
      return new GLTFFileLoader(options[GLTFFileLoaderMetadata.name]);
    },
  });
  registerBuiltInGLTFExtensions();
}
