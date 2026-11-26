// Ánh sáng và tông màu theo chủ đề chapter và loại phòng. Chỉ đổi màu đèn, màu nền, màu sương, màu lửa
// đuốc và dải màu của vật liệu phát sáng, không thêm đèn.
//   forest  Rừng Rễ Đen: đêm lạnh ánh trăng bạc, nấm xanh lơ. Tinh anh ánh đỏ, boss trăng máu.
//   crystal Hang Tinh Thể: hang tối lạnh, tinh thể xanh ngọc tự sáng, không đuốc lửa (đèn là cụm tinh thể).
//           Tinh anh tinh thể ngả tím đỏ, boss tinh thể đỏ máu trên nền tím đen.
//   sunken  Thành Chìm: xanh đen dưới nước, đuốc ma xanh lục, nước phản ánh trăng. Tinh anh đuốc đỏ cam,
//           boss nước đen ánh đỏ.
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import type { ChapterTheme } from "../../data/chapters";
import type { RoomKind } from "../../data/stages";
import { FIRE_PALETTES, type FirePalette } from "../fx/fireKit";
import type { Ramp, WaterLook } from "./envShaders";

export interface Mood {
  clear: Color4;
  fogDensity: number;
  hemiDiffuse: Color3;
  hemiGround: Color3;
  hemiIntensity: number;
  sunDiffuse: Color3;
  sunIntensity: number;
  /** Bảng màu lửa đuốc (cùng texture, chỉ đổi màu). */
  firePalette: FirePalette;
  /** Quầng sáng đuốc và cụm phát sáng trên sàn (đã nhân độ đậm). */
  glow: Color3;
  /** Dải màu vật liệu phát sáng (nấm, tinh thể) và cường độ. */
  glowRamp: Ramp;
  glowIntensity: number;
  /** Nhân màu chung cho đạo cụ (ngả tông theo phòng). */
  propTint: Color3;
  /** Màu cổng mở và vệt dẫn đường. */
  door: Color3;
  /** Ánh sáng lấp (nhân màu texture) và viền sáng của đạo cụ vành ngoài (propLight.ts), RGB tuyến tính. */
  propFill: [number, number, number];
  propRim: [number, number, number];
}

/** Màu đỏ trăng máu của cổng mở và vệt dẫn đường (Rừng Rễ Đen). */
export const DOOR_COLOR = new Color3(1, 0.16, 0.12);

const FIRE_GHOST: FirePalette = { edge: [0.0, 0.16, 0.12], mid: [0.12, 0.8, 0.62], core: [0.75, 1.25, 1.05] };

const forest: Record<RoomKind, Mood> = {
  normal: {
    clear: new Color4(0.035, 0.045, 0.058, 1),
    fogDensity: 0.024,
    hemiDiffuse: new Color3(0.62, 0.72, 0.92),
    hemiGround: new Color3(0.1, 0.08, 0.09),
    hemiIntensity: 0.62,
    sunDiffuse: new Color3(1, 0.93, 0.86),
    sunIntensity: 1.05,
    firePalette: FIRE_PALETTES.silver,
    glow: new Color3(0.55, 0.78, 1).scale(0.3),
    glowRamp: { edge: [0.02, 0.1, 0.22], mid: [0.2, 0.62, 1.0], core: [0.85, 1.15, 1.25] },
    glowIntensity: 1,
    propTint: new Color3(1, 1, 1),
    door: DOOR_COLOR,
    propFill: [0.38, 0.4, 0.46],
    propRim: [0.099, 0.144, 0.225],
  },
  elite: {
    clear: new Color4(0.055, 0.032, 0.042, 1),
    fogDensity: 0.026,
    hemiDiffuse: new Color3(0.78, 0.6, 0.68),
    hemiGround: new Color3(0.14, 0.06, 0.07),
    hemiIntensity: 0.6,
    sunDiffuse: new Color3(1, 0.82, 0.76),
    sunIntensity: 1.02,
    firePalette: FIRE_PALETTES.ember,
    glow: new Color3(1, 0.32, 0.2).scale(0.3),
    glowRamp: { edge: [0.2, 0.02, 0.02], mid: [1.0, 0.25, 0.18], core: [1.3, 0.85, 0.6] },
    glowIntensity: 1,
    propTint: new Color3(1.04, 0.96, 0.96),
    door: DOOR_COLOR,
    propFill: [0.4, 0.3, 0.32],
    propRim: [0.225, 0.081, 0.063],
  },
  boss: {
    clear: new Color4(0.07, 0.018, 0.026, 1),
    fogDensity: 0.03,
    hemiDiffuse: new Color3(0.95, 0.66, 0.66),
    hemiGround: new Color3(0.26, 0.1, 0.11),
    hemiIntensity: 0.95,
    sunDiffuse: new Color3(1, 0.82, 0.76),
    sunIntensity: 1.3,
    firePalette: FIRE_PALETTES.blood,
    glow: new Color3(1, 0.14, 0.1).scale(0.34),
    glowRamp: { edge: [0.22, 0.0, 0.02], mid: [1.1, 0.1, 0.08], core: [1.35, 0.6, 0.5] },
    glowIntensity: 1,
    propTint: new Color3(1.05, 0.94, 0.94),
    door: DOOR_COLOR,
    propFill: [0.42, 0.26, 0.26],
    propRim: [0.248, 0.054, 0.045],
  },
};

const crystal: Record<RoomKind, Mood> = {
  normal: {
    clear: new Color4(0.022, 0.04, 0.052, 1),
    fogDensity: 0.026,
    hemiDiffuse: new Color3(0.5, 0.78, 0.86),
    hemiGround: new Color3(0.05, 0.09, 0.1),
    hemiIntensity: 0.6,
    sunDiffuse: new Color3(0.78, 0.94, 1),
    sunIntensity: 0.98,
    firePalette: FIRE_GHOST,
    glow: new Color3(0.2, 0.95, 0.85).scale(0.32),
    glowRamp: { edge: [0.0, 0.12, 0.14], mid: [0.1, 0.85, 0.75], core: [0.75, 1.3, 1.2] },
    glowIntensity: 1.05,
    propTint: new Color3(0.95, 1.0, 1.04),
    door: new Color3(0.2, 1, 0.85),
    propFill: [0.24, 0.4, 0.42],
    propRim: [0.045, 0.203, 0.189],
  },
  elite: {
    clear: new Color4(0.042, 0.026, 0.056, 1),
    fogDensity: 0.027,
    hemiDiffuse: new Color3(0.7, 0.6, 0.86),
    hemiGround: new Color3(0.1, 0.05, 0.1),
    hemiIntensity: 0.6,
    sunDiffuse: new Color3(0.94, 0.84, 1),
    sunIntensity: 1.0,
    firePalette: FIRE_PALETTES.ember,
    glow: new Color3(0.85, 0.3, 0.75).scale(0.3),
    glowRamp: { edge: [0.12, 0.0, 0.14], mid: [0.85, 0.2, 0.8], core: [1.25, 0.8, 1.2] },
    glowIntensity: 1.05,
    propTint: new Color3(1.0, 0.96, 1.04),
    door: new Color3(0.9, 0.3, 1),
    propFill: [0.36, 0.28, 0.42],
    propRim: [0.18, 0.068, 0.203],
  },
  boss: {
    clear: new Color4(0.055, 0.015, 0.035, 1),
    fogDensity: 0.03,
    hemiDiffuse: new Color3(0.9, 0.62, 0.72),
    hemiGround: new Color3(0.2, 0.06, 0.1),
    hemiIntensity: 0.9,
    sunDiffuse: new Color3(1, 0.8, 0.82),
    sunIntensity: 1.25,
    firePalette: FIRE_PALETTES.blood,
    glow: new Color3(1, 0.12, 0.25).scale(0.34),
    glowRamp: { edge: [0.2, 0.0, 0.05], mid: [1.1, 0.08, 0.2], core: [1.35, 0.6, 0.7] },
    glowIntensity: 1.1,
    propTint: new Color3(1.04, 0.94, 0.98),
    door: DOOR_COLOR,
    propFill: [0.4, 0.24, 0.3],
    propRim: [0.225, 0.036, 0.081],
  },
};

const sunken: Record<RoomKind, Mood> = {
  normal: {
    clear: new Color4(0.018, 0.04, 0.046, 1),
    fogDensity: 0.028,
    hemiDiffuse: new Color3(0.5, 0.74, 0.78),
    hemiGround: new Color3(0.04, 0.08, 0.08),
    hemiIntensity: 0.62,
    sunDiffuse: new Color3(0.8, 0.95, 0.96),
    sunIntensity: 1.0,
    firePalette: FIRE_GHOST,
    glow: new Color3(0.25, 0.95, 0.75).scale(0.3),
    glowRamp: { edge: [0.0, 0.12, 0.1], mid: [0.15, 0.85, 0.65], core: [0.8, 1.3, 1.1] },
    glowIntensity: 1,
    propTint: new Color3(0.96, 1.0, 1.0),
    door: new Color3(0.25, 1, 0.8),
    propFill: [0.28, 0.36, 0.35],
    propRim: [0.04, 0.13, 0.11],
  },
  elite: {
    clear: new Color4(0.045, 0.03, 0.035, 1),
    fogDensity: 0.028,
    hemiDiffuse: new Color3(0.74, 0.64, 0.66),
    hemiGround: new Color3(0.1, 0.06, 0.06),
    hemiIntensity: 0.6,
    sunDiffuse: new Color3(1, 0.86, 0.8),
    sunIntensity: 1.0,
    firePalette: FIRE_PALETTES.ember,
    glow: new Color3(1, 0.4, 0.22).scale(0.3),
    glowRamp: { edge: [0.2, 0.04, 0.0], mid: [1.0, 0.35, 0.12], core: [1.3, 0.9, 0.6] },
    glowIntensity: 1,
    propTint: new Color3(1.03, 0.98, 0.96),
    door: DOOR_COLOR,
    propFill: [0.42, 0.32, 0.28],
    propRim: [0.225, 0.108, 0.045],
  },
  boss: {
    clear: new Color4(0.05, 0.016, 0.022, 1),
    fogDensity: 0.03,
    hemiDiffuse: new Color3(0.86, 0.64, 0.66),
    hemiGround: new Color3(0.18, 0.07, 0.08),
    hemiIntensity: 0.9,
    sunDiffuse: new Color3(1, 0.82, 0.78),
    sunIntensity: 1.25,
    firePalette: FIRE_PALETTES.blood,
    glow: new Color3(1, 0.14, 0.12).scale(0.34),
    glowRamp: { edge: [0.2, 0.0, 0.02], mid: [1.05, 0.12, 0.1], core: [1.35, 0.6, 0.5] },
    glowIntensity: 1,
    propTint: new Color3(1.02, 0.95, 0.95),
    door: DOOR_COLOR,
    propFill: [0.4, 0.24, 0.24],
    propRim: [0.225, 0.045, 0.045],
  },
};

export const MOODS: Record<ChapterTheme, Record<RoomKind, Mood>> = { forest, crystal, sunken };

/** Nước của thành chìm (mặt nước ngoài tường) và vũng nước trên sàn, theo loại phòng. */
export function waterLook(theme: ChapterTheme, kind: RoomKind): { outer: WaterLook; puddle: WaterLook } {
  const red = kind === "boss";
  const outer: WaterLook = {
    ramp: red
      ? { edge: [0.02, 0.01, 0.015], mid: [0.08, 0.03, 0.04], core: [0.45, 0.14, 0.12] }
      : { edge: [0.006, 0.02, 0.026], mid: [0.025, 0.07, 0.08], core: [0.12, 0.34, 0.36] },
    a: [1, 0.07, 0.018, 0.9],
    reflect: red ? [0.25, 0.06, 0.06, 0.35] : [0.18, 0.32, 0.38, 0.35],
  };
  const puddle: WaterLook = {
    ramp: theme === "crystal"
      ? { edge: [0.0, 0.03, 0.04], mid: [0.02, 0.1, 0.11], core: [0.25, 0.8, 0.75] }
      : outer.ramp,
    a: [0.8, 0.16, 0.03, 0.8],
    reflect: red ? [0.4, 0.1, 0.1, 0.5] : [0.3, 0.5, 0.55, 0.5],
  };
  return { outer, puddle };
}
