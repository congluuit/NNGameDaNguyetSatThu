/**
 * Màn diễn mở rương (lớp phủ lên thân màn Rương). Nhịp dựng theo bộ juice:
 *   1. Rương rơi từ trên xuống, đáp đất lún nhẹ rồi nảy, bụi văng, màn rung nhẹ.
 *   2. Nạp: rương rung mỗi lúc một mạnh, khe nắp sáng lên, hạt sáng hút vào rương. Màu sáng leo bậc theo món
 *      hiếm nhất bên trong (đỏ, rồi xanh Hiếm, tím Sử thi, vàng Huyền thoại), mỗi lần leo bậc nảy và vòng sóng.
 *      Có Sử thi trở lên thì thêm một nhịp lặng ngắn trước khi bật nắp.
 *   3. Bật nắp: đổi sang ảnh rương mở, chớp màn, rung, vòng sóng, hạt phun lên, tia sáng xoay mạnh.
 *      Độ mạnh tăng theo độ hiếm.
 *   4. Rương lùi ra sau làm nền, các lá bay ra từ miệng rương về lưới. Lá thường lật ngay khi đáp,
 *      lá Sử thi, Huyền thoại úp lại, mặt lưng ánh màu, đợi lật sau cùng: rung, nạp sáng, lật, bùng.
 *   5. Kết: dòng tổng theo độ hiếm, nút "Nhận" sáng lên, nút mở tiếp.
 * Chạm lúc rương chưa bật nắp: bật nắp ngay và hiện hết lá. Chạm lúc đang lật: lật hết.
 * Giảm chuyển động thì hiện thẳng trạng thái cuối. Mọi hẹn giờ và hoạt ảnh đi qua Sequence, ẩn hiện bằng lớp CSS.
 */
import { playUi } from "../../../audio/index";
import { RARITIES, RARITY } from "../../../data/equipment";
import type { ItemInstance, Rarity } from "../../../data/equipment";
import { registerStrings, t } from "../../i18n";
import { EASE_IN, EASE_OUT, JUICE_COLORS, Sequence, burstAt, centerOf, flashScreen, fxReveal, popIn, punch, reducedMotion, ringAt, shake } from "../../juice";
import { escapeHtml, rarityName } from "../../runText";
import { CAMP_ICONS } from "../campIcons";
import { setText } from "../screenFrame";
import { chestStageHtml, mountChestArt, setStageGlow } from "./art";

registerStrings("vi", {
  "chest.tapSpeed": "Chạm để mở nhanh",
  "chest.salvagedSum": "Túi đầy: {n} món đã phân giải",
});
registerStrings("en", {
  "chest.tapSpeed": "Tap to open now",
  "chest.salvagedSum": "Bag full: {n} salvaged",
});

export interface RevealItem {
  item: ItemInstance;
  gold: number;
  salvaged: boolean;
}

export interface ChestRevealDeps {
  /** Thân màn Rương: lớp diễn gắn vào đây. */
  host: HTMLElement;
  /** Gốc màn (gắn lớp revealing). */
  frameRoot: HTMLElement;
  /** Mặt lá của một món. */
  face(d: RevealItem): string;
}

export interface ChestReveal {
  readonly el: HTMLElement;
  play(items: RevealItem[]): void;
  isOn(): boolean;
  /** Đang diễn (chưa tới bước kết). */
  isRevealing(): boolean;
  /** Chạm trong lúc diễn: tua nhanh hoặc lật hết. */
  tap(): void;
  /** Đóng lớp diễn. animated = các lá bay lên tan đi trước khi đóng. */
  close(animated: boolean): void;
  /** Vẽ lại chữ (đổi ngôn ngữ, đổi số tinh thể). againHtml là nội dung nút mở tiếp. */
  relang(againHtml: string): void;
  dispose(): void;
}

// ---- nhịp (mili giây) ----
const DROP_MS = 420;
const SETTLE_MS = 240;
/** Thời gian nạp theo món hiếm nhất (Thường, Tốt, Hiếm, Sử thi, Huyền thoại). */
const CHARGE_MS = [700, 700, 950, 1300, 1700];
const HOLD_MS = 200;
const AFTER_BURST_MS = 420;
const DEAL_MS = 380;
const DEAL_GAP_MS = 80;
const LAND_FLIP_MS = 70;
const HI_WAIT_MS = 320;
const HI_CHARGE_MS = 540;
const HI_GAP_MS = 560;
/** Âm rương: nắp bật ở khoảng 420 ms (chest_open) và 550 ms (chest_rare) tính từ lúc phát. */
const SOUND_LEAD_MS = { open: 420, rare: 550 };

/** Độ mạnh lúc bật nắp theo món hiếm nhất. */
const FLASH = [0.16, 0.16, 0.22, 0.34, 0.5];
const SHAKE_AMP = [3, 3, 4, 6, 9];
const RING_TO = [150, 150, 190, 240, 320];
const SPARKS = [24, 24, 36, 56, 84];

type Phase = "off" | "intro" | "cards" | "fast" | "ended" | "closing";

function isHi(r: Rarity): boolean {
  return r === "epic" || r === "legend";
}

/** Màu sáng của một bậc: Thường và Tốt dùng đỏ máu của game, còn lại theo màu độ hiếm. */
function glowOf(r: Rarity): string {
  return r === "common" || r === "fine" ? JUICE_COLORS.crimson : RARITY[r].color;
}

export function createChestReveal(deps: ChestRevealDeps): ChestReveal {
  const el = document.createElement("div");
  el.className = "nst-ch-reveal";
  el.innerHTML = `${chestStageHtml("in-reveal")}
    <div class="nst-ch-rhead"><span class="nst-ch-rtitle"></span><span class="nst-ch-rsum"></span><span class="nst-ch-rhint"></span></div>
    <div class="nst-ch-cards"></div>
    <div class="nst-ch-rfoot">
      <button type="button" class="nst-camp-btn ghost nst-ch-again"></button>
      <button type="button" class="nst-camp-btn nst-ch-done"></button>
    </div>`;
  deps.host.appendChild(el);
  const q = <T extends HTMLElement>(sel: string): T => el.querySelector(sel) as T;
  const stage = q<HTMLElement>(".nst-ch-stage");
  const box = q<HTMLElement>(".nst-ch-box");
  const title = q<HTMLElement>(".nst-ch-rtitle");
  const sum = q<HTMLElement>(".nst-ch-rsum");
  const hint = q<HTMLElement>(".nst-ch-rhint");
  const cards = q<HTMLElement>(".nst-ch-cards");
  const again = q<HTMLButtonElement>(".nst-ch-again");
  const done = q<HTMLButtonElement>(".nst-ch-done");
  mountChestArt(stage);

  const seq = new Sequence();
  let phase: Phase = "off";
  let drawn: RevealItem[] = [];
  let best: Rarity = "common";
  let soundPlayed = false;
  let againHtml = "";

  const keep = (a: Animation | null): void => void seq.keep(a);
  const cardEls = (): HTMLElement[] => Array.from(cards.querySelectorAll<HTMLElement>(".nst-ch-card"));
  const setGlow = (c: string): void => setStageGlow(stage, c);

  function renderText(): void {
    setText(title, t("chest.result", { n: drawn.length }));
    setText(hint, phase === "intro" ? t("chest.tapSpeed") : phase === "cards" || phase === "fast" ? t("chest.tapSkip") : "");
    setText(done, t("chest.done"));
    if (again.innerHTML !== againHtml) again.innerHTML = againHtml;
    // Dòng tổng: số món theo độ hiếm, hiếm nhất đứng trước. Chỉ hiện ở bước kết.
    let html = "";
    if (phase === "ended") {
      for (let i = RARITIES.length - 1; i >= 0; i--) {
        const r = RARITIES[i];
        if (!r) continue;
        const n = drawn.filter((d) => d.item.rarity === r).length;
        if (n > 0) html += `<span class="nst-ch-chip nst-camp-rar-${r}"><b>${n}</b>${escapeHtml(rarityName(r))}</span>`;
      }
      const salv = drawn.filter((d) => d.salvaged).length;
      if (salv > 0) html += `<span class="nst-ch-chip salv">${escapeHtml(t("chest.salvagedSum", { n: salv }))}</span>`;
    }
    if (sum.innerHTML !== html) sum.innerHTML = html;
    // Mặt lá đọc chữ theo ngôn ngữ hiện tại.
    cardEls().forEach((c, i) => {
      const d = drawn[i];
      const f = c.querySelector<HTMLElement>(".nst-ch-face");
      if (d && f) f.innerHTML = deps.face(d);
    });
  }

  function setPhase(p: Phase): void {
    phase = p;
    el.dataset.phase = p;
    renderText();
  }

  function resetStage(): void {
    for (const a of box.getAnimations()) a.cancel();
    stage.classList.remove("opened", "charging", "burst", "backdrop");
    setGlow(JUICE_COLORS.crimson);
  }

  function play(items: RevealItem[]): void {
    seq.cancel(false);
    drawn = items;
    soundPlayed = false;
    let bi = 0;
    for (const d of drawn) bi = Math.max(bi, RARITIES.indexOf(d.item.rarity));
    best = RARITIES[bi] ?? "common";
    resetStage();
    el.classList.remove("ended");
    el.classList.toggle("ten", drawn.length > 5);
    cards.innerHTML = drawn
      .map((d) => {
        const r = d.item.rarity;
        return `<div class="nst-ch-card pending nst-camp-rar-${r}${isHi(r) ? " hi" : ""}"><div class="nst-ch-flip">
          <div class="nst-ch-back">${CAMP_ICONS.chestMoon}</div><div class="nst-ch-face"></div></div></div>`;
      })
      .join("");
    el.classList.add("on");
    deps.frameRoot.classList.add("revealing");
    setPhase("intro");
    if (reducedMotion()) {
      finishAll(false);
      return;
    }
    runIntro(bi);
  }

  // ---------------- 1 đến 3: rơi, nạp, bật nắp ----------------
  function runIntro(bi: number): void {
    const hi = isHi(best);
    keep(
      box.animate(
        [
          { translate: "0 -160%", scale: "0.92", opacity: 0 },
          { translate: "0 -20%", scale: "0.96", opacity: 1, offset: 0.55 },
          { translate: "0 0", scale: "1", opacity: 1 },
        ],
        { duration: DROP_MS, easing: EASE_IN, fill: "backwards" },
      ),
    );
    seq.at(DROP_MS, land);

    // Bậc màu leo dần tới món hiếm nhất.
    const steps: string[] = [JUICE_COLORS.crimson];
    for (let i = 2; i <= bi; i++) {
      const r = RARITIES[i];
      if (r) steps.push(RARITY[r].color);
    }
    const c0 = DROP_MS + SETTLE_MS;
    const chargeMs = CHARGE_MS[bi] ?? 700;
    const stepMs = chargeMs / steps.length;
    let cur = steps[0] ?? JUICE_COLORS.crimson;
    seq.at(c0, () => stage.classList.add("charging"));
    steps.forEach((col, i) => {
      const at = c0 + i * stepMs;
      seq.at(at, () => {
        cur = col;
        setGlow(col);
        if (i === 0) return;
        keep(punch(box, { scale: 1.07, ms: 260 }));
        ringAt(box, { color: col, from: 30, to: 120 + i * 30, ms: 460, width: 3 });
        playUi("upgrade", 0.45);
      });
      // Rung mạnh dần qua từng bậc (bắt đầu sau nhịp nảy của bậc đó).
      keep(shake(box, { amp: 1.6 + i * 1.6 + (hi ? 0.6 : 0), ms: stepMs - 40, delay: at + 30, beats: Math.max(6, Math.round(stepMs / 38)) }));
    });
    // Hạt sáng hút vào rương.
    for (let at = c0; at < c0 + chargeMs - 120; at += 170) {
      seq.at(at, () =>
        burstAt(box, { colors: [cur, JUICE_COLORS.paper], count: hi ? 14 : 9, speed: [-470, -330], life: [0.3, 0.4], size: [1.6, 3.4], kinds: ["dot", "spark"], radius: 150, drag: 0 }),
      );
    }
    const holdAt = c0 + chargeMs;
    const burstT = holdAt + (hi ? HOLD_MS : 0);
    // Phồng lên trước khi bật (không giữ trạng thái cuối, nhịp bật nắp nảy đè lên).
    const swell = hi ? HOLD_MS + 140 : 180;
    keep(box.animate([{ scale: "1" }, { scale: hi ? "1.1" : "1.05" }], { duration: swell, delay: burstT - swell, easing: "ease-in" }));
    seq.at(burstT - (hi ? SOUND_LEAD_MS.rare : SOUND_LEAD_MS.open), playChestSound);
    seq.at(burstT, () => {
      burstFx(false);
      setPhase("cards");
    });
    seq.at(burstT + AFTER_BURST_MS, () => dealCards());
  }

  function land(): void {
    keep(
      box.animate(
        [
          { scale: "1.1 0.84" },
          { scale: "0.96 1.06", offset: 0.45 },
          { scale: "1 1" },
        ],
        { duration: SETTLE_MS, easing: "ease-out" },
      ),
    );
    keep(shake(el, { amp: 3, ms: 240 }));
    burstAt(box, { colors: ["#8d8790", "#5a4c48", JUICE_COLORS.paper], count: 16, speed: [90, 260], life: [0.35, 0.6], size: [2, 4.5], kinds: ["dot"], angle: -90, spread: 200, gravity: 380, radius: 40 });
    playUi("stamp", 0.55);
  }

  function playChestSound(): void {
    if (soundPlayed) return;
    soundPlayed = true;
    playUi(isHi(best) ? "chestRare" : "chestOpen");
  }

  /** Bật nắp. fast = chạm để mở nhanh (bớt hạt). */
  function burstFx(fast: boolean): void {
    const bi = RARITIES.indexOf(best);
    const glow = glowOf(best);
    setGlow(glow);
    stage.classList.remove("charging");
    stage.classList.add("opened", "burst");
    playChestSound();
    keep(punch(box, { scale: 1.14 + bi * 0.03, ms: 440, rot: bi >= 3 ? -3 : 0 }));
    flashScreen(isHi(best) ? glow : "#ffd9c0", FLASH[bi] ?? 0.2, 420 + bi * 60);
    keep(shake(el, { amp: SHAKE_AMP[bi] ?? 4, ms: 380 + bi * 40 }));
    ringAt(box, { color: glow, from: 30, to: RING_TO[bi] ?? 180, ms: 640, width: 4 });
    ringAt(box, { color: JUICE_COLORS.paper, from: 20, to: (RING_TO[bi] ?? 180) * 0.6, ms: 420, width: 2 });
    const n = SPARKS[bi] ?? 30;
    burstAt(box, {
      colors: [glow, JUICE_COLORS.gold, JUICE_COLORS.paper],
      count: fast ? Math.round(n * 0.6) : n,
      speed: [280, 760],
      life: [0.55, 1.15],
      size: [2, 5.5],
      kinds: ["spark", "star", "dot", "shard"],
      angle: -90,
      spread: 120,
      gravity: 640,
      radius: 18,
    });
  }

  // ---------------- 4: chia lá ----------------
  function dealCards(): void {
    stage.classList.add("backdrop");
    const list = cardEls();
    const o = centerOf(box);
    const gap = list.length > 1 ? DEAL_GAP_MS : 0;
    const hiList: Array<{ el: HTMLElement; r: Rarity }> = [];
    list.forEach((c, i) => {
      const d = drawn[i];
      if (!d) return;
      const r = d.item.rarity;
      const at = i * gap;
      seq.at(at, () => {
        c.classList.remove("pending");
        const rc = c.getBoundingClientRect();
        const dx = o ? Math.round(o.x - (rc.left + rc.width / 2)) : 0;
        const dy = o ? Math.round(o.y - (rc.top + rc.height / 2)) : 0;
        const tilt = (i % 2 === 0 ? -1 : 1) * 30;
        keep(
          c.animate(
            [
              { translate: `${dx}px ${dy}px`, scale: "0.15", rotate: `${tilt}deg`, opacity: 0 },
              { translate: `${Math.round(dx * 0.45)}px ${Math.round(dy * 0.45) - 46}px`, scale: "0.85", rotate: `${tilt * 0.3}deg`, opacity: 1, offset: 0.55 },
              { translate: "0 0", scale: "1", rotate: "0deg", opacity: 1 },
            ],
            { duration: DEAL_MS, easing: EASE_OUT },
          ),
        );
      });
      if (isHi(r)) {
        // Lá Sử thi trở lên úp lại, mặt lưng ánh màu, lật sau cùng.
        seq.at(at + DEAL_MS, () => c.classList.add("hint"));
        hiList.push({ el: c, r });
        return;
      }
      seq.at(at + DEAL_MS + LAND_FLIP_MS, () => c.classList.add("flipped"));
      seq.at(at + DEAL_MS + LAND_FLIP_MS + 190, () => fxReveal(c, r));
    });

    // Lá hiếm: Sử thi trước, Huyền thoại sau cùng.
    hiList.sort((a, b) => RARITIES.indexOf(a.r) - RARITIES.indexOf(b.r));
    let at = (list.length - 1) * gap + DEAL_MS + (hiList.length ? HI_WAIT_MS : 0);
    // Nhiều lá hiếm thì mỗi nhịp ngắn lại (lá Huyền thoại cuối vẫn đủ nhịp), để mười rương không kéo quá lâu.
    const quick = hiList.length > 2 ? 0.72 : 1;
    hiList.forEach(({ el: c, r }, idx) => {
      const legend = r === "legend";
      const k = legend || idx === hiList.length - 1 ? 1 : quick;
      const c0 = at;
      seq.at(c0, () => {
        c.classList.remove("hint");
        c.classList.add("charge");
        burstAt(c, { colors: [RARITY[r].color, JUICE_COLORS.paper], count: legend ? 18 : 12, speed: [-380, -260], life: [0.3, 0.42], size: [1.6, 3.4], kinds: ["dot", "spark"], radius: 110, drag: 0 });
      });
      const charge = Math.round(HI_CHARGE_MS * k);
      keep(shake(c, { amp: legend ? 4.5 : 3, ms: charge, delay: c0, beats: 16 }));
      at += charge;
      const ft = at;
      // Âm lật lá hiếm đỉnh ở khoảng 300 ms: phát sớm để đỉnh trùng lúc bùng hạt.
      seq.at(ft - 140, () => playUi(legend ? "revealLegend" : "revealEpic", 0.9));
      seq.at(ft, () => {
        c.classList.remove("charge");
        c.classList.add("flipped");
      });
      seq.at(ft + 190, () => fxReveal(c, r, el));
      at += Math.round(HI_GAP_MS * k) + (legend ? 260 : 0);
    });
    seq.at(at + 200, endReveal);
  }

  // ---------------- 5: kết ----------------
  function endReveal(): void {
    seq.cancel(true);
    for (const c of cardEls()) c.classList.remove("pending", "hint", "charge");
    el.classList.add("ended");
    setPhase("ended");
    keep(popIn(done, 0, 360, 0.6));
    keep(popIn(again, 60, 320, 0.6));
  }

  /**
   * Hiện hết lá ngay. pop = chạm khi rương chưa mở: bật nắp nhanh rồi các lá bật vào so le.
   * Lá hiếm nhất chưa lật vẫn được một nhịp bùng riêng.
   */
  function finishAll(pop: boolean): void {
    seq.cancel(true);
    const still = reducedMotion();
    const popAt = 240;
    if (pop && !still) {
      burstFx(true);
      seq.at(popAt, () => stage.classList.add("backdrop"));
    } else {
      stage.classList.remove("charging");
      stage.classList.add("opened", "backdrop");
      setGlow(glowOf(best));
    }
    const list = cardEls();
    let flash: HTMLElement | null = null;
    list.forEach((c, i) => {
      const wasHidden = c.classList.contains("pending");
      const wasFlipped = c.classList.contains("flipped");
      c.classList.remove("pending", "hint", "charge");
      c.classList.add("flipped", "instant");
      if (pop && wasHidden) keep(popIn(c, popAt + i * 28, 300, 0.5));
      const r = drawn[i]?.item.rarity;
      if (!wasFlipped && r && isHi(r) && (!flash || r === "legend")) flash = c;
    });
    if (still) {
      endReveal();
      return;
    }
    setPhase("fast");
    const target = flash as HTMLElement | null;
    const after = pop ? popAt + list.length * 28 + 240 : 60;
    if (target) {
      const r = drawn[list.indexOf(target)]?.item.rarity ?? "epic";
      seq.at(after - 140, () => playUi(r === "legend" ? "revealLegend" : "revealEpic", 0.9));
      seq.at(after, () => fxReveal(target, r, el));
      seq.at(after + 280, endReveal);
      return;
    }
    seq.at(after, endReveal);
  }

  function tap(): void {
    if (phase === "intro") {
      finishAll(true);
      return;
    }
    if (phase === "cards") finishAll(false);
    else if (phase === "fast") endReveal();
  }

  function hardClose(): void {
    seq.cancel(false);
    resetStage();
    el.classList.remove("on", "ended", "ten");
    deps.frameRoot.classList.remove("revealing");
    cards.innerHTML = "";
    drawn = [];
    phase = "off";
    el.dataset.phase = "off";
  }

  function close(animated: boolean): void {
    if (phase === "off" || phase === "closing") return;
    if (!animated || reducedMotion()) {
      hardClose();
      return;
    }
    seq.cancel(true);
    phase = "closing";
    el.dataset.phase = "closing";
    const list = cardEls();
    list.forEach((c, i) => {
      keep(c.animate([{ translate: "0 0", opacity: 1, scale: "1" }, { translate: "0 -36px", opacity: 0, scale: "0.8" }], { duration: 240, delay: i * 22, easing: EASE_IN, fill: "forwards" }));
    });
    keep(el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, delay: 140 + list.length * 22, fill: "forwards" }));
    // Gỡ bằng hẹn giờ, không dựa vào hoạt ảnh giữ trạng thái cuối.
    seq.at(360 + list.length * 22, () => {
      for (const a of el.getAnimations()) a.cancel();
      hardClose();
    });
  }

  return {
    el,
    play,
    isOn: () => phase !== "off",
    isRevealing: () => phase === "intro" || phase === "cards" || phase === "fast",
    tap,
    close,
    relang(html: string): void {
      againHtml = html;
      renderText();
    },
    dispose(): void {
      seq.cancel(false);
      el.remove();
    },
  };
}
