// Danh sách clip tự soạn của nhân vật chính, theo thứ tự hiện trong trang xem thử.
import type { ClipDef } from "./clipKeys";
import { ATTACK_CLIPS } from "./clipsAttack";
import { MOVE_CLIPS } from "./clipsMove";

export const HERO_CLIPS: ClipDef[] = [...MOVE_CLIPS, ...ATTACK_CLIPS];

/** Clip Meshy giữ nguyên dùng trong game (trúng đòn, chết). */
export const HERO_MESHY_KEEP = ["Hit_Reaction", "Dead"] as const;

export { HERO_CLIP_EVENTS } from "./clipEvents";
export type { ClipEvents, HitWindow } from "./clipEvents";
export { buildHeroClips } from "./buildClips";
