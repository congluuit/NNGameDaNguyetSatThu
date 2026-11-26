// Chuỗi đánh thường attack_1..4 và chiêu Nguyệt Trảm (skill_crescent).
// Mỗi clip ba pha: lấy đà, ra đòn, thu đòn. Mốc thời gian khớp với bảng HERO_CLIP_EVENTS.
import { type ClipDef, key } from "./clipKeys";
import { guardPose } from "./clipsMove";
import type { PoseParams } from "./pose";

const G = guardPose();
const k = (t: number, over: Partial<PoseParams>, ease?: Parameters<typeof key>[3]): ReturnType<typeof key> => key(t, over, G, ease);

/** attack_1: hai kiếm bắt chéo trước mặt rồi chém chéo từ trong ra ngoài, vẽ thành chữ X. */
const attack1: ClipDef = {
  name: "attack_1",
  duration: 0.4,
  loop: false,
  autoEdge: true,
  keys: [
    k(0, {}),
    // Lấy đà: hai cổ tay vắt chéo trước mặt (tay phải ở trên), mũi kiếm chĩa lên chéo qua vai đối diện.
    k(0.11, {
      armFrame: 1,
      hipsOff: [0, -0.06, -0.03],
      hipsRot: [-2, 0, 0],
      spineRot: [-4, 0, 0],
      lHand: [-0.35, 0.12, 0.5],
      rHand: [-0.35, 0.2, 0.45],
      lBlade: [-0.6, 0.75, -0.2],
      rBlade: [-0.6, 0.75, -0.2],
      lPole: [0.8, -0.5, 0],
      rPole: [0.8, -0.5, 0],
    }),
    // Ra đòn: hai lưỡi quét chéo xuống, cắt qua trước ngực rồi bung ra hai bên thấp.
    k(0.16, {
      armFrame: 1,
      hipsOff: [0, -0.1, 0.06],
      hipsRot: [4, 0, 0],
      spineRot: [8, 0, 0],
      lHand: [0.15, -0.12, 0.8],
      rHand: [0.15, -0.08, 0.8],
      lBlade: [0.4, 0.05, 0.9],
      rBlade: [0.4, 0.05, 0.9],
      lPole: [0.8, -0.3, -0.3],
      rPole: [0.8, -0.3, -0.3],
      lFoot: [0.06, 0.03, 0.24],
    }),
    k(0.21, {
      armFrame: 1,
      hipsOff: [0, -0.15, 0.12],
      hipsRot: [8, 0, 0],
      spineRot: [16, 0, 0],
      lHand: [0.68, -0.5, 0.38],
      rHand: [0.68, -0.5, 0.38],
      lBlade: [0.8, -0.45, 0.4],
      rBlade: [0.8, -0.45, 0.4],
      lPole: [0.6, 0.3, -0.6],
      rPole: [0.6, 0.3, -0.6],
      lFoot: [0.06, 0, 0.32],
    }),
    k(0.27, {
      armFrame: 1,
      hipsOff: [0, -0.15, 0.12],
      hipsRot: [8, 0, 0],
      spineRot: [14, 0, 0],
      lHand: [0.7, -0.58, 0.3],
      rHand: [0.7, -0.58, 0.3],
      lBlade: [0.8, -0.55, 0.25],
      rBlade: [0.8, -0.55, 0.25],
      lPole: [0.6, 0.3, -0.6],
      rPole: [0.6, 0.3, -0.6],
      lFoot: [0.06, 0, 0.32],
    }),
    k(0.4, {}),
  ],
};

/** attack_2: hai kiếm cùng quét ngang từ phải sang trái, thân vặn theo. Tay và kiếm soạn theo trục model. */
const attack2: ClipDef = {
  name: "attack_2",
  duration: 0.4,
  loop: false,
  autoEdge: true,
  keys: [
    k(0, {}),
    // Lấy đà: vặn người sang phải, hai tay dồn về bên phải, hai mũi kiếm chĩa ra sau bên phải.
    k(0.13, {
      hipsOff: [0, -0.08, -0.02],
      hipsRot: [2, -20, 0],
      spineRot: [4, -30, 0],
      rHand: [0.65, -0.15, -0.05],
      lHand: [-0.35, -0.1, 0.5],
      rBlade: [0.55, 0.05, -0.85],
      lBlade: [-0.8, 0.05, -0.6],
      rPole: [0.3, -1, -0.2],
      lPole: [0.2, -1, 0],
      rFoot: [0.08, 0, -0.2],
    }),
    // Ra đòn: hai lưỡi quét qua trước mặt, mũi kiếm trễ sau tay theo chiều quét.
    k(0.18, {
      hipsOff: [0, -0.1, 0.05],
      hipsRot: [4, 5, 0],
      spineRot: [6, 10, 0],
      rHand: [0.1, -0.2, 0.8],
      lHand: [0.1, -0.15, 0.8],
      rBlade: [0.35, 0, 0.95],
      lBlade: [-0.35, 0, 0.95],
      rPole: [0.3, -1, -0.3],
      lPole: [0.3, -1, -0.3],
      lFoot: [0.1, 0, 0.22],
    }),
    k(0.24, {
      hipsOff: [0, -0.12, 0.08],
      hipsRot: [4, 25, 0],
      spineRot: [6, 35, 0],
      lHand: [0.7, -0.2, 0.05],
      rHand: [-0.3, -0.2, 0.55],
      lBlade: [0.9, -0.05, 0.4],
      rBlade: [-0.9, -0.05, 0.4],
      lPole: [0.2, -1, -0.2],
      rPole: [0.2, -1, 0],
      lFoot: [0.1, 0, 0.25],
    }),
    k(0.29, {
      hipsOff: [0, -0.12, 0.08],
      hipsRot: [4, 28, 0],
      spineRot: [6, 38, 0],
      lHand: [0.72, -0.28, -0.05],
      rHand: [-0.25, -0.25, 0.5],
      lBlade: [0.9, -0.1, 0.15],
      rBlade: [-0.95, -0.1, 0.2],
      lPole: [0.2, -1, -0.2],
      rPole: [0.2, -1, 0],
      lFoot: [0.1, 0, 0.25],
    }),
    k(0.4, {}),
  ],
};

/** attack_3: bật nhẹ và xoay trọn một vòng sang trái, hai tay dang, hai kiếm vẽ vòng tròn quanh người. */
const spinArms: Partial<PoseParams> = {
  armFrame: 1,
  lHand: [0.9, 0.02, 0.15],
  rHand: [0.9, -0.05, 0.15],
  lBlade: [0.85, 0.05, 0.5],
  rBlade: [0.85, -0.05, -0.5],
  lPole: [0, -1, -0.3],
  rPole: [0, -1, 0.3],
};
const attack3: ClipDef = {
  name: "attack_3",
  duration: 0.55,
  loop: false,
  autoEdge: true,
  keys: [
    k(0, {}),
    k(0.12, { ...spinArms, spin: -35, hipsOff: [0, -0.16, 0], spineRot: [8, -10, 0] }),
    k(0.2, { ...spinArms, spin: 60, hipsOff: [0, -0.04, 0.03], lFoot: [0.06, 0.08, 0.12], rFoot: [0.06, 0.08, -0.12] }, "in"),
    k(0.3, { ...spinArms, spin: 200, hipsOff: [0, 0.02, 0.05], lFoot: [0.06, 0.12, 0.12], rFoot: [0.06, 0.12, -0.12] }, "linear"),
    k(0.4, { ...spinArms, spin: 345, hipsOff: [0, -0.14, 0.05] }, "linear"),
    k(0.55, { spin: 360 }),
  ],
};

/** attack_4: đòn kết chuỗi, bật lên giơ hai kiếm qua đầu rồi bổ cả hai xuống phía trước. */
const attack4: ClipDef = {
  name: "attack_4",
  duration: 0.65,
  loop: false,
  autoEdge: true,
  keys: [
    k(0, {}),
    // Nhún xuống lấy đà, hai tay vung ra sau, mũi kiếm chúc xuống phía sau.
    k(0.08, {
      hipsOff: [0, -0.2, 0],
      hipsRot: [12, 0, 0],
      spineRot: [10, 0, 0],
      lHand: [0.35, -0.7, -0.25],
      rHand: [0.35, -0.7, -0.25],
      lBlade: [0.35, -0.55, -0.75],
      rBlade: [0.35, -0.55, -0.75],
      lPole: [0.8, 0, 0.3],
      rPole: [0.8, 0, 0.3],
    }),
    // Bật lên, hai tay giơ cao qua đầu, kiếm ngả ra sau.
    k(0.24, {
      hipsOff: [0, 0.18, 0.05],
      hipsRot: [-6, 0, 0],
      spineRot: [-14, 0, 0],
      headRot: [8, 0, 0],
      lHand: [0.25, 0.85, 0.02],
      rHand: [0.25, 0.85, 0.02],
      lBlade: [0.2, 0.25, -0.95],
      rBlade: [0.2, 0.25, -0.95],
      lPole: [0.6, 0, 0.6],
      rPole: [0.6, 0, 0.6],
      lFoot: [0.06, 0.18, 0.15],
      rFoot: [0.06, 0.24, -0.2],
      lFootRot: [30, 10, 0],
      rFootRot: [40, 10, 0],
    }),
    // Đang rơi, hai kiếm vung qua đỉnh đầu ra trước.
    k(0.3, {
      hipsOff: [0, 0.08, 0.08],
      hipsRot: [2, 0, 0],
      spineRot: [2, 0, 0],
      lHand: [0.22, 0.6, 0.5],
      rHand: [0.22, 0.6, 0.5],
      lBlade: [0.15, 0.95, 0.25],
      rBlade: [0.15, 0.95, 0.25],
      lPole: [0.7, -0.3, 0.2],
      rPole: [0.7, -0.3, 0.2],
      lFoot: [0.06, 0.1, 0.25],
      rFoot: [0.06, 0.14, -0.25],
      lFootRot: [20, 10, 0],
      rFootRot: [30, 10, 0],
    }),
    // Bổ xuống, tiếp đất khuỵu gối.
    k(
      0.36,
      {
        hipsOff: [0, -0.22, 0.12],
        hipsRot: [14, 0, 0],
        spineRot: [18, 0, 0],
        headRot: [-14, 0, 0],
        lHand: [0.2, -0.42, 0.78],
        rHand: [0.2, -0.42, 0.78],
        lBlade: [0.15, -0.5, 0.85],
        rBlade: [0.15, -0.5, 0.85],
        lPole: [0.8, 0.2, -0.3],
        rPole: [0.8, 0.2, -0.3],
        lFoot: [0.08, 0, 0.32],
        rFoot: [0.08, 0, -0.3],
        rFootRot: [25, 15, 0],
      },
      "out",
    ),
    k(0.46, {
      hipsOff: [0, -0.22, 0.12],
      hipsRot: [13, 0, 0],
      spineRot: [16, 0, 0],
      headRot: [-14, 0, 0],
      lHand: [0.24, -0.5, 0.72],
      rHand: [0.24, -0.5, 0.72],
      lBlade: [0.2, -0.6, 0.75],
      rBlade: [0.2, -0.6, 0.75],
      lFoot: [0.08, 0, 0.32],
      rFoot: [0.08, 0, -0.3],
      rFootRot: [25, 15, 0],
    }),
    k(0.65, {}),
  ],
};

/** skill_crescent: hai kiếm bắt chéo trước ngực rồi vung mạnh ra ngoài và lên trên, phóng sóng kiếm. */
const crescent: ClipDef = {
  name: "skill_crescent",
  duration: 0.5,
  loop: false,
  autoEdge: true,
  keys: [
    k(0, {}),
    k(0.17, {
      armFrame: 1,
      hipsOff: [0, -0.14, -0.03],
      hipsRot: [6, 0, 0],
      spineRot: [10, 0, 0],
      lHand: [-0.3, -0.35, 0.55],
      rHand: [-0.3, -0.3, 0.55],
      lBlade: [-0.5, 0.75, 0.3],
      rBlade: [-0.5, 0.75, 0.3],
      lPole: [0.8, -0.4, 0],
      rPole: [0.8, -0.4, 0],
    }),
    k(
      0.26,
      {
        armFrame: 1,
        hipsOff: [0, -0.06, 0.1],
        hipsRot: [-4, 0, 0],
        spineRot: [-10, 0, 0],
        headRot: [4, 0, 0],
        lHand: [0.75, 0.22, 0.5],
        rHand: [0.75, 0.22, 0.5],
        lBlade: [0.7, 0.5, 0.5],
        rBlade: [0.7, 0.5, 0.5],
        lPole: [0.4, -0.9, -0.2],
        rPole: [0.4, -0.9, -0.2],
        lFoot: [0.06, 0, 0.28],
      },
      "out",
    ),
    k(0.33, {
      armFrame: 1,
      hipsOff: [0, -0.06, 0.1],
      hipsRot: [-4, 0, 0],
      spineRot: [-10, 0, 0],
      lHand: [0.78, 0.18, 0.4],
      rHand: [0.78, 0.18, 0.4],
      lBlade: [0.75, 0.45, 0.35],
      rBlade: [0.75, 0.45, 0.35],
      lPole: [0.4, -0.9, -0.2],
      rPole: [0.4, -0.9, -0.2],
      lFoot: [0.06, 0, 0.28],
    }),
    k(0.5, {}),
  ],
};

export const ATTACK_CLIPS: ClipDef[] = [attack1, attack2, attack3, attack4, crescent];
