import "./cutIn.css";
import { playUi } from "../audio/index";
import { registerStrings } from "./i18n";
import {
  EASE_OUT,
  JUICE_COLORS,
  Sequence,
  brushStrokeSvg,
  flashScreen,
  fxStamp,
  inkSplatSvg,
  popIn,
  reducedMotion,
  riseIn,
  shake,
  slam,
} from "./juice";
import { probeImage } from "./storyText";

registerStrings("vi", {
  "cut.kicker": "Nguy hiểm cận kề",
  "cut.tag.boss": "Chúa tể tầng",
  "cut.tag.elite": "Tinh anh",
  "cut.tag.enrage": "Cuồng nộ",
});
registerStrings("en", {
  "cut.kicker": "Danger close",
  "cut.tag.boss": "Floor warden",
  "cut.tag.elite": "Elite",
  "cut.tag.enrage": "Enraged",
});

export type CutInVariant = "boss" | "elite" | "enrage";

export interface CutInData {
  variant: CutInVariant;
  /** Tên lớn ở giữa (tên quái trong codex). */
  name: string;
  /** Nhãn cọ đỏ trên tên ("Chúa tể tầng", "Tinh anh", "Cuồng nộ"). */
  tag: string;
  /** Dòng nhỏ giãn chữ phía trên ("Nguy hiểm cận kề"). */
  kicker: string;
  /** Dòng nhỏ giãn chữ phía dưới (tên ải, giai đoạn). */
  sub: string;
  /** Ảnh chân dung codex (không có hoặc chưa tải được thì ẩn khung ảnh). */
  portrait?: string | undefined;
}

/** Thời lượng giữ cut-in (ms) trước khi rút ra, theo loại. */
const HOLD_MS: Record<CutInVariant, number> = { boss: 2600, elite: 1700, enrage: 2000 };
const EXIT_MS = 340;

/**
 * Cut-in khi boss hoặc tinh anh xuất hiện, và khi boss nổi giận. Bố cục:
 * dải đen điện ảnh trên dưới, vạch đỏ quét ngang màn, vết mực văng sau tên, tên quái đập xuống như đóng dấu
 * (rung, mực văng, tia lửa), nhãn cọ đỏ, hai dòng chữ nhỏ giãn rộng, chân dung codex trượt vào bên trái.
 * Không chặn điều khiển (pointer-events none), tự rút sau vài giây. Giảm chuyển động thì chỉ hiện chữ rồi tắt.
 */
export class CutIn {
  private readonly root: HTMLDivElement;
  private readonly group: HTMLElement;
  private readonly line: HTMLElement;
  private readonly emblem: HTMLElement;
  private readonly portrait: HTMLElement;
  private readonly portraitImg: HTMLElement;
  private readonly nameEl: HTMLElement;
  private readonly tagEl: HTMLElement;
  private readonly tagText: HTMLElement;
  private readonly kickerEl: HTMLElement;
  private readonly subEl: HTMLElement;
  private readonly bars: HTMLElement[];
  private readonly vig: HTMLElement;
  private readonly seq = new Sequence();
  private shown = false;
  /** Lần phát hiện tại, để ảnh tải chậm của lần cũ không đè lên lần mới. */
  private serial = 0;

  constructor(parent: HTMLElement) {
    this.root = document.createElement("div");
    this.root.className = "nst-cut";
    this.root.setAttribute("aria-live", "polite");
    this.root.innerHTML = `<i class="nst-cut-vig"></i><i class="nst-cut-bar t"></i><i class="nst-cut-bar b"></i>
      <div class="nst-cut-band"><i class="nst-cut-line"></i>
        <div class="nst-cut-group">
          <div class="nst-cut-portrait"><i class="nst-cut-img"></i></div>
          <div class="nst-cut-text">
            <div class="nst-cut-emblem">${inkSplatSvg(7, { spikes: 11, drops: 18, stretch: 1.35 })}</div>
            <div class="nst-cut-kicker"></div>
            <div class="nst-cut-tag">${brushStrokeSvg(3)}<span></span></div>
            <div class="nst-cut-name"></div>
            <div class="nst-cut-sub"></div>
          </div>
        </div>
      </div>`;
    const q = (sel: string): HTMLElement => this.root.querySelector(sel) as HTMLElement;
    this.group = q(".nst-cut-group");
    this.line = q(".nst-cut-line");
    this.emblem = q(".nst-cut-emblem");
    this.portrait = q(".nst-cut-portrait");
    this.portraitImg = q(".nst-cut-img");
    this.nameEl = q(".nst-cut-name");
    this.tagEl = q(".nst-cut-tag");
    this.tagText = q(".nst-cut-tag span");
    this.kickerEl = q(".nst-cut-kicker");
    this.subEl = q(".nst-cut-sub");
    this.bars = Array.from(this.root.querySelectorAll<HTMLElement>(".nst-cut-bar"));
    this.vig = q(".nst-cut-vig");
    parent.appendChild(this.root);
  }

  get playing(): boolean {
    return this.shown;
  }

  play(d: CutInData): void {
    this.seq.cancel(false);
    const id = ++this.serial;
    this.nameEl.textContent = d.name;
    this.tagText.textContent = d.tag;
    this.kickerEl.textContent = d.kicker;
    this.subEl.textContent = d.sub;
    this.root.className = `nst-cut on ${d.variant}`;
    this.shown = true;
    this.setPortrait("");
    if (d.portrait) {
      const url = d.portrait;
      void probeImage(url).then((ok) => {
        if (ok && id === this.serial && this.shown) this.setPortrait(url);
      });
    }

    const hold = HOLD_MS[d.variant];
    this.seq.at(hold, () => this.exit(id));
    if (reducedMotion()) return;

    const accent = d.variant === "elite" ? "#e9a13a" : JUICE_COLORS.crimson;
    const keep = (a: Animation | null): void => void this.seq.keep(a);
    const cinematic = d.variant !== "elite";
    if (d.variant === "boss") playUi("cutBoss");
    else if (d.variant === "elite") playUi("cutElite");

    // Dải đen điện ảnh và tối rìa màn.
    keep(this.vig.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, fill: "both" }));
    if (cinematic) {
      this.bars.forEach((b, i) => {
        keep(b.animate([{ translate: `0 ${i === 0 ? "-100%" : "100%"}` }, { translate: "0 0" }], { duration: 280, easing: EASE_OUT, fill: "both" }));
      });
    }
    // Vạch đỏ quét từ trái sang.
    keep(
      this.line.animate([{ scale: "0 1", opacity: 1 }, { scale: "1 1", opacity: 1 }], {
        duration: 320,
        delay: 60,
        easing: EASE_OUT,
        fill: "both",
      }),
    );
    // Vết mực bung ra sau tên.
    keep(
      this.emblem.animate(
        [
          { scale: "0.2", rotate: "-30deg", opacity: 0 },
          { scale: "1.12", rotate: "4deg", opacity: 0.95, offset: 0.6 },
          { scale: "1", rotate: "0deg", opacity: 0.92 },
        ],
        { duration: 380, delay: 140, easing: "ease-out", fill: "both" },
      ),
    );
    // Chân dung trượt vào rồi trôi chậm.
    keep(
      this.portrait.animate([{ translate: "70px 0", opacity: 0 }, { translate: "0 0", opacity: 1 }], {
        duration: 440,
        delay: 180,
        easing: EASE_OUT,
        fill: "both",
      }),
    );
    keep(this.portraitImg.animate([{ translate: "6px 0", scale: "1.12" }, { translate: "-8px 0", scale: "1.04" }], { duration: hold + EXIT_MS, fill: "both" }));
    // Tên đập xuống, chạm thì rung và văng mực.
    const slamAt = 240;
    const slamMs = d.variant === "elite" ? 380 : 440;
    keep(slam(this.nameEl, { from: 2.3, ms: slamMs, delay: slamAt, rot: d.variant === "enrage" ? -2 : 0 }));
    this.seq.at(slamAt + slamMs * 0.55, () => {
      if (id !== this.serial) return;
      keep(shake(this.group, { amp: d.variant === "elite" ? 5 : 9, ms: 420 }));
      fxStamp(this.nameEl, accent);
      if (d.variant === "enrage") flashScreen(JUICE_COLORS.crimson, 0.32, 460);
    });
    keep(popIn(this.tagEl, slamAt + slamMs * 0.6, 320, 0.5));
    keep(riseIn(this.kickerEl, slamAt + 120, 300, 8));
    keep(riseIn(this.subEl, slamAt + slamMs * 0.7, 340, -8));
    if (d.variant === "enrage") {
      // Nổi giận: tên rung lắc liên tục nhẹ trong lúc giữ.
      this.seq.at(slamAt + slamMs, () => keep(shake(this.nameEl, { amp: 2.5, ms: 900, beats: 18 })));
    }
  }

  /** Tắt ngay (đổi phòng, hết lượt, về trại). */
  hide(): void {
    this.serial++;
    this.seq.cancel(false);
    this.shown = false;
    this.root.className = "nst-cut";
  }

  private exit(id: number): void {
    if (id !== this.serial) return;
    if (reducedMotion()) {
      this.hide();
      return;
    }
    const opts: KeyframeAnimationOptions = { duration: EXIT_MS, easing: "ease-in", fill: "forwards" };
    const keep = (a: Animation | null): void => void this.seq.keep(a);
    keep(this.group.animate([{ opacity: 1, translate: "0 0" }, { opacity: 0, translate: "-46px 0" }], opts));
    keep(this.line.animate([{ scale: "1 1", transformOrigin: "right center" }, { scale: "0 1", transformOrigin: "right center" }], opts));
    keep(this.vig.animate([{ opacity: 1 }, { opacity: 0 }], opts));
    this.bars.forEach((b, i) => {
      keep(b.animate([{ translate: "0 0" }, { translate: `0 ${i === 0 ? "-100%" : "100%"}` }], opts));
    });
    this.seq.at(EXIT_MS + 20, () => {
      if (id === this.serial) this.hide();
    });
  }

  private setPortrait(url: string): void {
    this.portrait.classList.toggle("has", url !== "");
    this.portraitImg.style.backgroundImage = url ? `url("${url}")` : "";
  }
}
