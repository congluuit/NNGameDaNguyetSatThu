/**
 * Màn Rương của trại lửa. Trái: rương vẽ tay đặt trên bệ sáng (thở, khe nắp ánh đỏ, tia sáng xoay chậm,
 * tàn lửa bay), dưới là hai nút Mở 1 và Mở 10 kèm giá tinh thể. Phải: tên, lời tả, số đã mở, bộ đếm bảo hiểm
 * Sử thi, tỉ lệ độ hiếm (thanh chia màu và bảng số), lời bảo đảm khi mở mười.
 * Bấm mở gọi meta.openChest rồi diễn kết quả bằng lớp diễn (chest/reveal.ts): rương rơi xuống, nạp sáng theo
 * món hiếm nhất, bật nắp, các lá bay ra rồi lật. Chạm để tua nhanh. Món bị tự phân giải (túi đầy) ghi rõ số vàng.
 * Thiếu tinh thể thì báo bằng toast. Chỉ gọi MetaApi, vẽ lại khi meta.onChange hoặc đổi ngôn ngữ.
 */
import { playUi } from "../../audio/index";
import "./chest.css";
import "./chestFx.css";
import { CHEST_LIST } from "../../data/chests";
import type { ChestDef } from "../../data/chests";
import { EQUIP_TUNING, RARITIES } from "../../data/equipment";
import type { Rarity } from "../../data/equipment";
import { onLangChange, t } from "../i18n";
import { escapeHtml, groupNumber, itemName, itemSlot, rarityName, slotName } from "../runText";
import { chestDesc, chestName } from "../storyText";
import { AURA_HOST, JUICE_COLORS, auraHtml, burstAt, hasAura, punch, shake } from "../juice";
import { itemArtHtml, preloadArt } from "./art";
import { CAMP_ICONS, SLOT_ICONS } from "./campIcons";
import { chestStageHtml, mountChestArt } from "./chest/art";
import { createChestReveal } from "./chest/reveal";
import type { RevealItem } from "./chest/reveal";
import { createScreenFrame, setText } from "./screenFrame";
import { costHtml, failText } from "./stages";
import type { Toast } from "./toast";
import type { CampScreen, CampScreenDeps } from "./types";

/** Phần trăm gọn: 50%, 2%, 0,5% (dấu thập phân theo ngôn ngữ). */
function pctText(p: number): string {
  const s = p >= 10 || Math.abs(p - Math.round(p)) < 0.05 ? String(Math.round(p)) : p.toFixed(1);
  return `${t("num.decimal") === "," ? s.replace(".", ",") : s}%`;
}

/** Còn chừng này rương là tới bảo hiểm thì thanh bảo hiểm sáng lên. */
const PITY_HOT = 5;

export function createChestScreen(deps: CampScreenDeps, toast: Toast): CampScreen {
  const meta = deps.ctx.meta;
  const f = createScreenFrame(deps.host, "nst-ch", () => deps.requestClose());
  f.body.innerHTML = `<div class="nst-ch-left">
      ${chestStageHtml("idle")}
      <div class="nst-ch-buy">
        <button type="button" class="nst-camp-btn ghost nst-ch-open" data-count="1"></button>
        <button type="button" class="nst-camp-btn nst-ch-open" data-count="10"></button>
      </div>
    </div>
    <div class="nst-camp-card nst-ch-side nst-camp-scroll">
      <div class="nst-ch-tabs"></div>
      <div class="nst-ch-name"></div>
      <div class="nst-ch-desc"></div>
      <div class="nst-ch-opened"></div>
      <div class="nst-ch-pity"></div>
      <div class="nst-ch-rates"></div>
    </div>`;
  const q = <T extends HTMLElement>(sel: string): T => f.body.querySelector(sel) as T;
  const stage = q<HTMLElement>(".nst-ch-stage.idle");
  const stageBox = stage.querySelector(".nst-ch-box") as HTMLElement;
  const tabs = q<HTMLElement>(".nst-ch-tabs");
  const nameEl = q<HTMLElement>(".nst-ch-name");
  const descEl = q<HTMLElement>(".nst-ch-desc");
  const openedEl = q<HTMLElement>(".nst-ch-opened");
  const pity = q<HTMLElement>(".nst-ch-pity");
  const rates = q<HTMLElement>(".nst-ch-rates");
  const openBtns = Array.from(f.body.querySelectorAll<HTMLButtonElement>(".nst-ch-buy .nst-ch-open"));
  preloadArt();
  mountChestArt(stage);

  let chestId = CHEST_LIST[0]?.id ?? "";
  let lastCount = 1;
  const reveal = createChestReveal({ host: f.body, frameRoot: f.root, face: cardFace });

  const chest = (): ChestDef | undefined => CHEST_LIST.find((c) => c.id === chestId) ?? CHEST_LIST[0];
  const cache = new Map<HTMLElement, string>();
  const setHtml = (el: HTMLElement, html: string): void => {
    if (cache.get(el) === html) return;
    cache.set(el, html);
    el.innerHTML = html;
  };
  const costPill = (cost: number): string =>
    costHtml("crystal", cost).replace("nst-camp-cost crystal", `nst-camp-cost crystal${cost > meta.data.crystal ? " short" : ""}`);

  function render(): void {
    const c = chest();
    setText(f.kicker, t("chest.kicker"));
    setText(f.title, t("chest.title"));
    f.close.setAttribute("aria-label", t("set.back"));
    setHtml(
      f.headExtra,
      `<span class="nst-camp-pill crystal nst-ch-have" title="${escapeHtml(t("res.crystal"))}"><span class="nst-camp-pill-icon">${CAMP_ICONS.crystal}</span><b>${groupNumber(meta.data.crystal)}</b></span>`,
    );
    if (!c) {
      setText(nameEl, "");
      return;
    }
    // Nhiều loại rương thì có hàng chọn, một loại thì ẩn.
    setHtml(
      tabs,
      CHEST_LIST.length > 1
        ? CHEST_LIST.map((x) => `<button type="button" class="${x.id === c.id ? "on" : ""}" data-chest="${x.id}">${escapeHtml(chestName(x.id))}</button>`).join("")
        : "",
    );
    tabs.classList.toggle("on", CHEST_LIST.length > 1);
    setText(nameEl, chestName(c.id));
    setText(descEl, chestDesc(c.id));
    setText(openedEl, t("chest.opened", { n: groupNumber(meta.data.chest?.opened ?? 0) }));

    // Bảo hiểm Sử thi.
    const since = Math.max(0, meta.data.chest?.sinceEpic ?? 0);
    const left = Math.max(1, c.pityEpic - since);
    const epic = rarityName("epic");
    const frac = c.pityEpic > 0 ? Math.min(1, since / c.pityEpic) : 0;
    pity.classList.toggle("hot", left <= PITY_HOT);
    setHtml(
      pity,
      `<div class="nst-ch-pityhead"><span class="nst-camp-label">${escapeHtml(t("chest.pityLabel"))}</span><b>${since} / ${c.pityEpic}</b></div>
       <i class="nst-ch-pitybar"><i style="width:${(frac * 100).toFixed(1)}%"></i></i>
       <div class="nst-ch-pitytext nst-camp-rar-epic">${escapeHtml(left <= 1 ? t("chest.pityNext", { rarity: epic }) : t("chest.pity", { n: left, rarity: epic }))}</div>`,
    );

    // Nút mở và giá.
    for (const b of openBtns) {
      const count = Number(b.dataset.count);
      const cost = meta.chestCost(c.id, count);
      setHtml(b, `<span>${escapeHtml(t(count === 10 ? "chest.open10" : "chest.open1"))}</span>${costPill(cost)}`);
      b.classList.toggle("off", cost > meta.data.crystal);
    }

    // Tỉ lệ: thanh chia màu theo trọng số và bảng số hai cột.
    const sum = c.weights.reduce((a, w) => a + Math.max(0, w), 0) || 1;
    let bar = "";
    let rows = "";
    RARITIES.forEach((r, i) => {
      const w = Math.max(0, c.weights[i] ?? 0);
      if (w <= 0) return;
      bar += `<i class="nst-camp-rar-${r}" style="flex:${w} 1 0"></i>`;
      rows += `<div class="nst-ch-rate nst-camp-rar-${r}"><i></i><span class="nst-camp-rar-text">${escapeHtml(rarityName(r))}</span><b>${pctText((w / sum) * 100)}</b></div>`;
    });
    const gRarity: Rarity = RARITIES[Math.max(0, Math.min(4, c.tenGuarantee))] ?? "rare";
    const bagFull = meta.data.items.filter((it) => !meta.isEquipped(it.uid)).length >= EQUIP_TUNING.bagSize;
    setHtml(
      rates,
      `<div class="nst-camp-label">${escapeHtml(t("chest.rates"))}</div><span class="nst-ch-ratebar">${bar}</span><div class="nst-ch-ratelist">${rows}</div>
       <div class="nst-ch-note">${escapeHtml(t("chest.guarantee10", { rarity: rarityName(gRarity) }))}</div>
       ${bagFull ? `<div class="nst-ch-note bad">${escapeHtml(t("chest.bagFull"))}</div>` : ""}`,
    );
    reveal.relang(againHtml());
  }

  function againHtml(): string {
    const c = chest();
    if (!c) return "";
    return `<span>${escapeHtml(t("chest.openN", { n: lastCount }))}</span>${costPill(meta.chestCost(c.id, lastCount))}`;
  }

  function cardFace(d: RevealItem): string {
    const slot = itemSlot(d.item);
    const r = d.item.rarity;
    const sub = d.salvaged
      ? `<em class="nst-ch-salv">${escapeHtml(t("chest.salvaged", { n: groupNumber(d.gold) }))}</em>`
      : `<em>${escapeHtml(slot ? slotName(slot) : "")}</em>`;
    const glow = hasAura(r) && !d.salvaged;
    const shine = r === "epic" || r === "legend" ? `<i class="nst-shine" aria-hidden="true"></i>` : "";
    return `${shine}<span class="nst-camp-item nst-camp-rar-${r}${glow ? ` ${AURA_HOST}` : ""}${d.salvaged ? " salvaged" : ""}">${glow ? auraHtml(r, d.item.uid) : ""}${itemArtHtml(d.item.defId)}${slot ? SLOT_ICONS[slot] : ""}</span>
      <b>${escapeHtml(itemName(d.item))}</b><small class="nst-camp-rar-text">${escapeHtml(rarityName(r))}</small>${sub}`;
  }

  function openChest(count: number): void {
    const c = chest();
    if (!c) return;
    const cost = meta.chestCost(c.id, count);
    if (cost > meta.data.crystal) {
      toast.show(t("chest.short", { n: groupNumber(cost - meta.data.crystal) }), true);
      keep(shake(stageBox, { amp: 4, ms: 300 }));
      return;
    }
    const r = meta.openChest(c.id, count);
    if (!r.ok) {
      toast.show(failText(r.reason), true);
      return;
    }
    lastCount = count;
    const drawn: RevealItem[] = [
      ...r.items.map((item) => ({ item, gold: 0, salvaged: false })),
      ...r.salvaged.map((s) => ({ item: s.item, gold: s.gold, salvaged: true })),
    ];
    reveal.relang(againHtml());
    reveal.play(drawn);
  }

  /** Hoạt ảnh nhỏ ở màn chờ (chạm vào rương, thiếu tinh thể) không cần hủy theo màn diễn. */
  const keep = (a: Animation | null): void => void a;

  /** Chạm vào rương ở màn chờ: rương nảy, lắc, tàn lửa văng ra. Chỉ để vui tay. */
  function pokeChest(): void {
    keep(punch(stageBox, { scale: 1.08, ms: 320, rot: -3 }));
    keep(shake(stageBox, { amp: 3, ms: 320, delay: 80 }));
    burstAt(stageBox, { colors: [JUICE_COLORS.crimson, "#ffb070", JUICE_COLORS.paper], count: 12, speed: [120, 320], life: [0.4, 0.8], size: [1.6, 3.6], kinds: ["spark", "dot"], angle: -90, spread: 140, gravity: 260, radius: 30 });
    playUi("click", 0.5);
  }

  // ---- thao tác ----
  f.body.addEventListener("click", (e) => {
    const el = e.target as HTMLElement;
    if (reveal.isOn()) {
      if (reveal.isRevealing()) {
        reveal.tap();
        return;
      }
      if (el.closest(".nst-ch-done")) {
        playUi("confirm", 0.7);
        reveal.close(true);
      } else if (el.closest(".nst-ch-again")) {
        openChest(lastCount);
      }
      return;
    }
    const tab = el.closest<HTMLElement>("[data-chest]");
    if (tab?.dataset.chest) {
      chestId = tab.dataset.chest;
      render();
      return;
    }
    const b = el.closest<HTMLElement>(".nst-ch-open");
    if (b) {
      openChest(Number(b.dataset.count) || 1);
      return;
    }
    if (el.closest(".nst-ch-stage.idle .nst-ch-box")) pokeChest();
  });

  const offs = [
    meta.onChange(() => {
      if (f.isOpen()) render();
    }),
    onLangChange(() => {
      if (f.isOpen()) render();
    }),
  ];

  return {
    open(): void {
      reveal.close(false);
      render();
      f.setOpen(true);
    },
    close(): void {
      reveal.close(false);
      f.setOpen(false);
    },
    isOpen: () => f.isOpen(),
    dispose(): void {
      reveal.dispose();
      for (const off of offs) off();
      f.root.remove();
    },
  };
}
