import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";

export interface CameraRigOptions {
  /** Góc nhìn xuống so với mặt phẳng ngang, độ. */
  pitchDeg: number;
  /** Hướng camera quanh trục Y (alpha của ArcRotateCamera). -PI/2 nghĩa là trên màn hình là +Z. */
  yaw: number;
  /** Khoảng cách từ camera tới điểm nhìn, mét. */
  distance: number;
  /** Góc nhìn dọc, radian. */
  fov: number;
  /** Độ bám: càng lớn càng sát. Đơn vị 1/giây, làm mượt theo hàm mũ nên không phụ thuộc FPS. */
  followSharpness: number;
}

export const DEFAULT_CAMERA_RIG: CameraRigOptions = {
  pitchDeg: 52,
  yaw: -Math.PI / 2,
  distance: 20,
  fov: 0.75,
  followSharpness: 8,
};

/** Tham số rung kiểu trauma: độ rung = trauma^2, trauma giảm tuyến tính theo thời gian. */
export const SHAKE = {
  /** Trauma giảm mỗi giây. */
  decay: 1.6,
  /** Độ dời tối đa của điểm nhìn khi trauma = 1, mét. */
  maxOffset: 0.42,
  /** Độ xoay tối đa (yaw, pitch), radian. */
  maxAngle: 0.022,
  /** Tần số nhiễu, Hz. */
  frequency: 22,
};

/**
 * Khung hình trại lửa: camera gần, thấp, nhìn chếch từ trước mặt nhân vật, điểm nhìn lệch sang phải để
 * nhân vật đứng lệch trái khung (nửa phải màn hình là cột nút). Có trôi chậm như đang thở.
 */
export interface CampFraming {
  pitchDeg: number;
  /** Lệch thêm so với yaw chiến đấu, radian. Âm là camera vòng sang bên trái nhân vật. */
  yawOffset: number;
  distance: number;
  fov: number;
  /** Độ cao điểm nhìn so với sàn, mét. */
  lookHeight: number;
  /** Dời điểm nhìn sang phải màn hình, mét (nhân vật lệch trái). */
  sideOffset: number;
  /** Biên độ trôi: góc ngang, góc dọc (radian), khoảng cách và độ cao (mét). */
  driftYaw: number;
  driftPitch: number;
  driftRadius: number;
  driftHeight: number;
  /** Tốc độ trôi (nhân với thời gian, giây). Nhỏ là chậm. */
  driftSpeed: number;
}

export const CAMP_FRAMING: CampFraming = {
  pitchDeg: 9,
  yawOffset: -0.24,
  distance: 5.9,
  fov: 0.62,
  lookHeight: 1.02,
  sideOffset: 0.78,
  driftYaw: 0.028,
  driftPitch: 0.01,
  driftRadius: 0.12,
  driftHeight: 0.03,
  driftSpeed: 0.32,
};

/**
 * Khung điện ảnh trong trận (màn giới thiệu boss): nhìn vào một điểm khác nhân vật, gần hơn, thấp hơn.
 * Trộn với khung chiến đấu theo trọng số 0..1 (bên gọi tự làm mượt), nên lướt đi và quay về đều liền mạch.
 */
export interface CinematicShot {
  x: number;
  z: number;
  /** Độ cao điểm nhìn so với sàn, mét. */
  height: number;
  distance: number;
  pitchDeg: number;
  /** Lệch thêm so với yaw chiến đấu, radian. */
  yawOffset: number;
}

/** Nhiễu mượt một chiều rẻ tiền: tổng vài sóng sin lệch pha theo hạt giống. */
function wobble(t: number, seed: number): number {
  return (
    Math.sin(t * 1.0 + seed * 12.9) * 0.5 +
    Math.sin(t * 2.31 + seed * 78.2) * 0.3 +
    Math.sin(t * 4.13 + seed * 37.7) * 0.2
  );
}

/**
 * Camera nhìn nghiêng từ trên xuống, bám theo một điểm trên sàn có làm mượt.
 * Dùng ArcRotateCamera của Babylon nhưng không gắn điều khiển chuột, chỉ dời target.
 * Rung camera là phần cộng thêm tính lại mỗi khung, điểm bám gốc giữ riêng nên rung không làm lệch bám.
 */
export class CameraRig {
  readonly camera: ArcRotateCamera;
  private readonly options: CameraRigOptions;
  private readonly baseBeta: number;
  /** Điểm bám (chưa cộng rung). */
  private readonly focus = new Vector3();
  private trauma = 0;
  private time = 0;
  private framing: CampFraming | null = null;
  private shot: CinematicShot | null = null;
  private shotWeight = 0;
  private shotApplied = false;

  constructor(scene: Scene, options: CameraRigOptions = DEFAULT_CAMERA_RIG) {
    this.options = options;
    this.baseBeta = Math.PI / 2 - (options.pitchDeg * Math.PI) / 180;
    this.camera = new ArcRotateCamera("mainCamera", options.yaw, this.baseBeta, options.distance, Vector3.Zero(), scene);
    this.camera.fov = options.fov;
    this.camera.minZ = 0.5;
    this.camera.maxZ = 200;
  }

  /** Nhảy thẳng tới điểm, không làm mượt (lúc vào màn, hồi sinh). */
  snapTo(x: number, z: number): void {
    this.focus.set(x, 0, z);
    this.applyShake();
  }

  /**
   * Bật khung hình trại lửa (null là về kiểu chiến đấu). Điểm bám vẫn là vị trí nhân vật, rung bị bỏ qua.
   */
  setFraming(framing: CampFraming | null): void {
    this.framing = framing;
    if (!framing) {
      this.camera.radius = this.options.distance;
      this.camera.fov = this.options.fov;
    }
    this.applyShake();
  }

  /** Đặt khung điện ảnh và trọng số trộn (0 là khung chiến đấu thường). null để bỏ. */
  setCinematic(shot: CinematicShot | null, weight: number): void {
    this.shot = shot;
    this.shotWeight = shot ? Math.min(1, Math.max(0, weight)) : 0;
  }

  get framingMode(): "combat" | "camp" {
    return this.framing ? "camp" : "combat";
  }

  /** Cộng trauma (0 đến 1), dồn lại và kẹp ở 1. */
  addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + Math.max(0, amount));
  }

  getTrauma(): number {
    return this.trauma;
  }

  /** Gọi mỗi khung hình với vị trí cần bám và thời gian khung (giây). */
  follow(x: number, z: number, dtSeconds: number): void {
    const k = 1 - Math.exp(-this.options.followSharpness * Math.max(0, dtSeconds));
    this.focus.x += (x - this.focus.x) * k;
    this.focus.z += (z - this.focus.z) * k;
  }

  /** Tiến thời gian rung và đặt camera (gọi mỗi khung, sau follow). */
  update(dtSeconds: number): void {
    const dt = Math.max(0, dtSeconds);
    this.time += dt;
    this.trauma = Math.max(0, this.trauma - SHAKE.decay * dt);
    this.applyShake();
  }

  private applyShake(): void {
    if (this.framing) {
      this.applyCamp(this.framing);
      return;
    }
    const s = this.trauma * this.trauma;
    const cam = this.camera;
    const t = this.time * SHAKE.frequency;
    // Khung gốc: bám nhân vật, hoặc trộn sang khung điện ảnh.
    const w = this.shot ? this.shotWeight : 0;
    const shot = this.shot;
    let baseX = this.focus.x;
    let baseZ = this.focus.z;
    let baseY = 0;
    let baseYaw = this.options.yaw;
    let baseBeta = this.baseBeta;
    if (shot && w > 0) {
      baseX += (shot.x - baseX) * w;
      baseZ += (shot.z - baseZ) * w;
      baseY = shot.height * w;
      baseYaw += shot.yawOffset * w;
      baseBeta += (Math.PI / 2 - (shot.pitchDeg * Math.PI) / 180 - baseBeta) * w;
      cam.radius = this.options.distance + (shot.distance - this.options.distance) * w;
      this.shotApplied = true;
    } else if (this.shotApplied) {
      // Chỉ trả khoảng cách khi vừa thoát khung điện ảnh, để công cụ thử tự đặt radius vẫn giữ được.
      cam.radius = this.options.distance;
      this.shotApplied = false;
    }
    if (s <= 0) {
      cam.target.set(baseX, baseY, baseZ);
      cam.alpha = baseYaw;
      cam.beta = baseBeta;
      return;
    }
    // Dời trong mặt phẳng màn hình: trục ngang của camera và hướng "lên màn hình" trên sàn.
    const ox = wobble(t, 1) * SHAKE.maxOffset * s;
    const oy = wobble(t, 2) * SHAKE.maxOffset * s;
    const yaw = this.options.yaw;
    const rx = Math.sin(yaw);
    const rz = -Math.cos(yaw);
    const fx = -Math.cos(yaw);
    const fz = -Math.sin(yaw);
    cam.target.set(baseX + rx * ox + fx * oy, baseY, baseZ + rz * ox + fz * oy);
    cam.alpha = baseYaw + wobble(t, 3) * SHAKE.maxAngle * s;
    cam.beta = baseBeta + wobble(t, 4) * SHAKE.maxAngle * s;
  }

  private applyCamp(f: CampFraming): void {
    const cam = this.camera;
    const t = this.time * f.driftSpeed;
    const yaw = this.options.yaw + f.yawOffset + wobble(t, 5) * f.driftYaw;
    // Trục phải của camera trên sàn: (-sin alpha, cos alpha) với ArcRotateCamera hệ tay trái.
    const rx = -Math.sin(yaw);
    const rz = Math.cos(yaw);
    const y = f.lookHeight + wobble(t * 1.3, 6) * f.driftHeight;
    cam.target.set(this.focus.x + rx * f.sideOffset, y, this.focus.z + rz * f.sideOffset);
    cam.alpha = yaw;
    cam.beta = Math.PI / 2 - (f.pitchDeg * Math.PI) / 180 + wobble(t * 0.8, 7) * f.driftPitch;
    cam.radius = f.distance + wobble(t * 0.7, 8) * f.driftRadius;
    cam.fov = f.fov;
  }

  /** Hướng "lên màn hình" trên mặt phẳng XZ, vector đơn vị. Không tính phần rung. */
  forwardXZ(): { x: number; z: number } {
    const a = this.options.yaw;
    return { x: -Math.cos(a), z: -Math.sin(a) };
  }
}
