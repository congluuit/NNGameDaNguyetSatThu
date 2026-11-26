/**
 * Bộ "juice" của giao diện: chuyển động có lực, hạt 2D, hình mực, hào quang độ hiếm, cut-in.
 * Các màn chỉ cần import từ đây. Mọi hiệu ứng tự tắt khi người dùng xin giảm chuyển động hoặc trang thử ở ?still.
 */
import "./juice.css";

export { AURA_HOST, auraHtml, hasAura } from "./aura";
export { JUICE_COLORS, fxGain, fxReveal, fxStamp, fxUnlock, fxUpgrade } from "./fx";
export type { UpgradeTier } from "./fx";
export { brushStrokeSvg, inkSplatSvg } from "./ink";
export {
  EASE_BACK,
  EASE_IN,
  EASE_OUT,
  Sequence,
  centerOf,
  countUp,
  flashScreen,
  floatText,
  flyTo,
  popIn,
  punch,
  reducedMotion,
  riseIn,
  shake,
  slam,
} from "./motion";
export { burst, burstAt, clearParticles, ring, ringAt } from "./particles";
export type { BurstOpts, ParticleKind, RingOpts } from "./particles";
