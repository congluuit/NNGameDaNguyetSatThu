// Clip di chuyển và thế đứng: idle_combat, run, dash, skill_whirl.
import { type ClipDef, bothHands, key } from "./clipKeys";
import { type PoseParams, basePose } from "./pose";

/** Thế thủ: hai chân mở, gối chùng, hai kiếm hạ thấp hai bên, mũi kiếm chếch ra trước. b = 0..1 là nhịp thở. */
export function guardPose(b = 0): PoseParams {
  return {
    ...basePose(),
    hipsOff: [0, -0.08 - 0.012 * b, 0],
    hipsRot: [4, 8, 0],
    spineRot: [6 + 2 * b, -8, 0],
    headRot: [-6 - 1.5 * b, 0, 0],
    look: 0.9,
    lHand: [0.32, -0.8 + 0.02 * b, 0.22],
    rHand: [0.32, -0.8 + 0.02 * b, 0.22],
    lBlade: [0.45, -0.5, 0.74],
    rBlade: [0.45, -0.5, 0.74],
    lPole: [0.8, 0, -0.6],
    rPole: [0.8, 0, -0.6],
    lFoot: [0.06, 0, 0.16],
    rFoot: [0.06, 0, -0.16],
    lFootRot: [0, 12, 0],
    rFootRot: [0, 25, 0],
    kneeOut: 0.25,
  };
}

const idle: ClipDef = {
  name: "idle_combat",
  duration: 2.0,
  loop: true,
  keys: [
    { t: 0, pose: guardPose(0) },
    { t: 1.0, pose: guardPose(1) },
    { t: 2.0, pose: guardPose(0) },
  ],
};

/** Thế đứng nghỉ ở trại lửa: người thẳng, hai chân khép vừa, tay buông, kiếm xuôi ra sau. b = 0..1 là nhịp thở. */
export function restPose(b = 0): PoseParams {
  return {
    ...basePose(),
    hipsOff: [0, -0.015 - 0.006 * b, 0],
    hipsRot: [0, 0, 0],
    spineRot: [-2 + 1.5 * b, 0, 0],
    headRot: [-2 - 1 * b, 0, 0],
    look: 0.5,
    lHand: [0.2, -0.93 + 0.012 * b, 0.02],
    rHand: [0.2, -0.93 + 0.012 * b, 0.02],
    lBlade: [0.08, -0.7, -0.7],
    rBlade: [0.08, -0.7, -0.7],
    lEdge: [0.3, -1, 0],
    rEdge: [0.3, -1, 0],
    lPole: [0.5, -0.1, -0.85],
    rPole: [0.5, -0.1, -0.85],
    lFoot: [0.03, 0, 0.02],
    rFoot: [0.03, 0, -0.02],
    lFootRot: [0, 12, 0],
    rFootRot: [0, 12, 0],
    kneeOut: 0.08,
  };
}

const rest: ClipDef = {
  name: "idle_rest",
  duration: 3.2,
  loop: true,
  keys: [
    { t: 0, pose: restPose(0) },
    { t: 1.6, pose: restPose(1) },
    { t: 3.2, pose: restPose(0) },
  ],
};

/**
 * Chạy kiểu ninja: hông và hai chân lấy từ clip Running của Meshy, thân trên chúi về trước, hai tay
 * duỗi ra sau lưng, hai lưỡi kiếm chĩa về sau và hơi chếch ra ngoài.
 */
const RUN_LEN = 0.633;
function runPose(t: number): PoseParams {
  const w = Math.cos((2 * Math.PI * t) / RUN_LEN);
  return {
    ...basePose(),
    spineRot: [32, 0, 0],
    headRot: [-12, 0, 0],
    look: 0.4,
    armFrame: 0,
    ...bothHands([0.25, -0.6, -0.7], [0.35, 0.12, -0.93], [0.6, 0.3, 0.2]),
    lEdge: [0.3, -1, 0],
    rEdge: [0.3, -1, 0],
    lHand: [0.25, -0.6 - 0.03 * w, -0.7],
    rHand: [0.25, -0.6 + 0.03 * w, -0.7],
  };
}

const run: ClipDef = { name: "run", duration: RUN_LEN, loop: true, fn: runPose, legsFrom: "Running" };

/** Lướt: rạp người lao thấp về trước, chân trước gập sâu, chân sau duỗi, hai kiếm kéo sau lưng. */
const dashLow: Partial<PoseParams> = {
  hipsOff: [0, -0.26, 0.08],
  hipsRot: [24, 0, 0],
  spineRot: [22, 0, 0],
  headRot: [-14, 0, 0],
  look: 0.3,
  ...bothHands([0.3, -0.45, -0.8], [0.4, 0.2, -0.9], [0.6, 0.4, 0]),
  lFoot: [0.04, 0, 0.42],
  rFoot: [0.06, 0.03, -0.55],
  lFootRot: [0, 5, 0],
  rFootRot: [35, 10, 0],
  lEdge: [0.3, -1, 0],
  rEdge: [0.3, -1, 0],
};
const dash: ClipDef = {
  name: "dash",
  duration: 0.28,
  loop: false,
  keys: [
    key(0, {}, guardPose()),
    key(0.08, dashLow, guardPose()),
    key(0.2, { ...dashLow, hipsOff: [0, -0.24, 0.1] }, guardPose()),
    key(0.28, { ...dashLow, hipsOff: [0, -0.18, 0.04], hipsRot: [16, 0, 0], spineRot: [16, 0, 0] }, guardPose()),
  ],
};

/**
 * Loạn Vũ: xoay liên tục quanh trục đứng, hai tay dang ngang, hai lưỡi kiếm chĩa ra ngoài hơi kéo
 * sau theo chiều quay, một thanh cao một thanh thấp. Hai chân thay nhau nhón lên theo nhịp xoay.
 */
export const WHIRL_LEN = 0.375;
function whirlPose(t: number): PoseParams {
  const u = t / WHIRL_LEN;
  const lift = (ph: number): number => Math.max(0, Math.sin(2 * Math.PI * (u + ph))) * 0.07;
  return {
    ...guardPose(),
    spin: 360 * u,
    hipsOff: [0, -0.1, 0],
    hipsRot: [0, 0, -4],
    spineRot: [4, 0, 6],
    headRot: [-4, 0, 0],
    look: 0,
    armFrame: 1,
    lHand: [0.92, 0.02, 0.1],
    rHand: [0.92, -0.08, 0.1],
    lBlade: [0.95, 0.05, 0.3],
    rBlade: [0.95, -0.05, -0.3],
    lPole: [0, -1, -0.3],
    rPole: [0, -1, 0.3],
    lFoot: [0.08, lift(0), 0.06],
    rFoot: [0.08, lift(0.5), -0.06],
    lFootRot: [0, 10, 0],
    rFootRot: [0, 10, 0],
  };
}
const whirl: ClipDef = { name: "skill_whirl", duration: WHIRL_LEN, loop: true, fn: whirlPose, autoEdge: true };

export const MOVE_CLIPS: ClipDef[] = [idle, rest, run, dash, whirl];
