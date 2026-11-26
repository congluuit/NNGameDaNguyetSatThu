import type { PresentationContext } from "../game/context";
import { chapterOfStage } from "../data/chapters";

/*
 * Nhạc nền: phát bằng AudioBufferSourceNode lặp (lặp liền mạch, không hở như thẻ <audio>),
 * dùng chung AudioContext với SFX. Nạp lười từng bản lúc cần, chỉ giữ trong bộ nhớ bản đang phát,
 * bản sắp phát và bản đã nạp trước (bản nhạc stereo 2 phút giải mã ra khoảng 45 MB).
 * Mọi lỗi tải, giải mã chỉ làm mất nhạc, không ném lỗi ra ngoài.
 */

export type MusicTrack = "camp" | "forest" | "crystal" | "sunken" | "boss";

/**
 * Bù độ to giữa các file. Bản trại chuẩn hóa ở -23,4 LUFS (bản gốc ít đỉnh, đẩy lên nữa thì loudnorm phải nén),
 * bốn bản chiến đấu ở -20 LUFS. Hệ số 0,7 (khoảng -3 dB) đưa mọi bản về cùng mức, thấp hơn SFX.
 */
const TRACK_GAIN: Record<MusicTrack, number> = { camp: 1, forest: 0.7, crystal: 0.7, sunken: 0.7, boss: 0.7 };

/** Thời gian chuyển bản (giây). */
export const MUSIC_CROSSFADE = 1.2;

interface Playing {
  track: MusicTrack;
  src: AudioBufferSourceNode;
  gain: GainNode;
}

/** Định dạng thử theo thứ tự: OGG Vorbis trước, M4A (AAC) cho trình duyệt không giải mã được OGG. */
function formats(): string[] {
  try {
    const a = document.createElement("audio");
    if (a.canPlayType('audio/ogg; codecs="vorbis"') === "") return ["m4a", "ogg"];
  } catch {
    // Không có DOM (test): giữ thứ tự mặc định.
  }
  return ["ogg", "m4a"];
}

export class MusicPlayer {
  private readonly ctx: AudioContext | null;
  private readonly out: GainNode | null = null;
  private readonly duckNode: GainNode | null = null;
  private readonly cache = new Map<MusicTrack, Promise<AudioBuffer | null>>();
  private readonly exts: string[];
  private current: Playing | null = null;
  private wanted: MusicTrack | null = null;
  private prefetched: MusicTrack | null = null;
  private readonly baseUrl: string;
  private volume = 0.6;
  private disposed = false;

  constructor(ctx: AudioContext | null, baseUrl: string) {
    this.ctx = ctx;
    this.baseUrl = baseUrl;
    this.exts = formats();
    if (!ctx) return;
    try {
      this.out = ctx.createGain();
      this.out.gain.value = this.volume;
      this.duckNode = ctx.createGain();
      this.duckNode.connect(this.out);
      this.out.connect(ctx.destination);
    } catch {
      this.out = null;
      this.duckNode = null;
    }
  }

  /** Bản đang phát (hoặc đang mờ vào), null nếu im. */
  get playing(): MusicTrack | null {
    return this.current?.track ?? null;
  }

  /** Bản được yêu cầu gần nhất (có thể còn đang tải). */
  get requested(): MusicTrack | null {
    return this.wanted;
  }

  /** Âm lượng nhạc 0 đến 1 (settings.musicVolume). Đổi là nghe ngay. */
  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
    const ctx = this.ctx;
    if (ctx && this.out) this.out.gain.setTargetAtTime(this.volume, ctx.currentTime, 0.03);
  }

  /** Hạ nhạc xuống level (0 đến 1) trong seconds giây, ví dụ lúc hiện màn kết quả. 1 là trả về bình thường. */
  setDuck(level: number, seconds: number): void {
    const ctx = this.ctx;
    const g = this.duckNode?.gain;
    if (!ctx || !g) return;
    const t = ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(Math.max(0, Math.min(1, level)), t + Math.max(0.01, seconds));
  }

  /**
   * Chuyển sang bản track (crossfade fade giây), null là tắt nhạc. Gọi lại cùng bản thì không làm gì.
   * Context chưa mở khóa (chưa chạm lần nào) thì nguồn vẫn được xếp lịch và cất tiếng khi context chạy.
   */
  play(track: MusicTrack | null, fade = MUSIC_CROSSFADE): void {
    if (this.disposed) return;
    this.wanted = track;
    if (!track) {
      this.fadeOut(fade);
      this.evict();
      return;
    }
    if (this.current?.track === track) return;
    void this.load(track).then((buf) => {
      if (this.disposed || this.wanted !== track || !buf) return;
      this.start(track, buf, fade);
    });
  }

  /** Nạp trước một bản sắp cần (ví dụ nhạc boss khi gần tới phòng boss) để lúc chuyển không bị trễ. */
  prefetch(track: MusicTrack): void {
    if (this.disposed || !this.ctx) return;
    this.prefetched = track;
    void this.load(track);
  }

  dispose(): void {
    this.disposed = true;
    const cur = this.current;
    this.current = null;
    if (cur) {
      try {
        cur.src.stop();
      } catch {
        // Nguồn đã dừng.
      }
      cur.src.disconnect();
      cur.gain.disconnect();
    }
    this.cache.clear();
    this.out?.disconnect();
    this.duckNode?.disconnect();
  }

  private start(track: MusicTrack, buffer: AudioBuffer, fade: number): void {
    const ctx = this.ctx;
    const bus = this.duckNode;
    if (!ctx || !bus || this.current?.track === track) return;
    this.fadeOut(fade);
    try {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const gain = ctx.createGain();
      const t = ctx.currentTime;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(TRACK_GAIN[track], t + Math.max(0.01, fade));
      src.connect(gain);
      gain.connect(bus);
      src.start(t);
      this.current = { track, src, gain };    } catch {
      this.current = null;
    }
    this.evict();
  }

  private fadeOut(fade: number): void {
    const ctx = this.ctx;
    const cur = this.current;
    this.current = null;
    if (!ctx || !cur) return;
    const t = ctx.currentTime;
    const g = cur.gain.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0, t + Math.max(0.01, fade));
    cur.src.onended = () => {
      cur.src.disconnect();
      cur.gain.disconnect();
    };
    try {
      cur.src.stop(t + Math.max(0.01, fade) + 0.05);
    } catch {
      // Nguồn đã dừng.
    }
  }

  /** Bỏ khỏi bộ nhớ các bản không còn cần. Bản đang mờ ra vẫn giữ buffer qua nguồn phát cho tới khi dừng. */
  private evict(): void {
    for (const key of [...this.cache.keys()]) {
      if (key !== this.current?.track && key !== this.wanted && key !== this.prefetched) this.cache.delete(key);
    }
    if (this.prefetched && this.prefetched === this.current?.track) this.prefetched = null;
  }

  private load(track: MusicTrack): Promise<AudioBuffer | null> {
    let p = this.cache.get(track);
    if (!p) {
      p = this.fetchDecode(track);
      this.cache.set(track, p);
      void p.then((buf) => {
        if (!buf && this.cache.get(track) === p) this.cache.delete(track);
      });
    }
    return p;
  }

  private async fetchDecode(track: MusicTrack): Promise<AudioBuffer | null> {
    for (const ext of this.exts) {
      const ctx = this.ctx;
      if (!ctx || this.disposed) return null;
      try {
        const res = await fetch(`${this.baseUrl}${track}.${ext}`);
        if (!res.ok) continue;
        const data = await res.arrayBuffer();
        if (this.disposed) return null;
        return await ctx.decodeAudioData(data);
      } catch {
        // Không tải được hoặc trình duyệt không giải mã được định dạng này: thử định dạng kế.
      }
    }
    return null;
  }
}

/** Nhạc chiến đấu theo chủ đề chapter của stage. Stage lạ (sân thử) dùng nhạc rừng. */
export function trackForStage(stageId: string): MusicTrack {
  const theme = stageId ? chapterOfStage(stageId)?.theme : undefined;
  return theme === "crystal" || theme === "sunken" ? theme : "forest";
}

/**
 * Tự chọn nhạc theo màn và sự kiện: trại lửa phát nhạc trại, lượt chơi phát nhạc chapter,
 * vào phòng boss chuyển nhạc boss, hết lượt hạ nhạc xuống (về trại thì lên lại với nhạc trại).
 * Âm lượng đọc settings.musicVolume và cập nhật khi file lưu đổi.
 */
export function bindMusic(ctx: PresentationContext, music: MusicPlayer): Array<() => void> {
  const forMode = (mode: string): void => {
    if (mode === "camp") {
      music.setDuck(1, 0.6);
      music.play("camp");
    } else if (mode === "run") {
      music.setDuck(1, 0.6);
      music.play(trackForStage(ctx.app.stageId));
    }
  };
  const applyVolume = (): void => {
    try {
      music.setVolume(ctx.meta.data.settings.musicVolume);
    } catch {
      // File lưu chưa sẵn sàng: giữ âm lượng mặc định.
    }
  };
  applyVolume();
  forMode(ctx.app.mode);
  return [
    ctx.app.onMode(forMode),
    ctx.meta.onChange(applyVolume),
    ctx.bus.on("runStart", (e) => {
      music.setDuck(1, 0.6);
      music.play(trackForStage(e.stageId));
    }),
    ctx.bus.on("roomEnter", (e) => {
      if (e.kind === "boss") music.play("boss");
      else if (e.index + 2 >= e.total) music.prefetch("boss");
    }),
    ctx.bus.on("runEnd", () => {
      music.setDuck(0.3, 1.5);
    }),
  ];
}
