/**
 * Màn cây Nguyệt Ấn của trại lửa. Trái: bảng vẽ mạng nút (board.ts), chiếm gần hết màn. Phải: thẻ cạnh hẹp.
 * Chưa chọn nút: tổng số nét đã khắc, danh sách nhánh một cột (chạm nhánh để chọn nút nên khắc tiếp),
 * hiệu quả cả cây đang cho và một câu dẫn truyện. Chọn nút: tên, nhánh, cấp, chỉ số đang cho và cấp kế,
 * giá, điều kiện mở và nút "Khắc ấn" (giữ để khắc liên tục). Hàng tiêu đề chỉ còn số mảnh ấn cho thoáng.
 * Chỉ gọi MetaApi, vẽ lại khi meta.onChange phát hoặc đổi ngôn ngữ.
 */
import "../equipment/kit";
import "./strings";
import "./sigil.css";
import { BRANCH_INFO, SIGIL_NODES, SIGILS, type SigilBranch, type SigilNode } from "../../../data/sigils";
import type { StatKey, StatSheet } from "../../../data/metaStats";
import type { MetaApi } from "../../../meta/types";
import { onLangChange, t, tData } from "../../i18n";
import { glyphArtHtml, preloadArt } from "../art";
import type { CampScreen, CampScreenDeps, CampScreenFactory } from "../types";
import {
  ICON,
  costHtml,
  createFrame,
  esc,
  failText,
  fmtNum,
  holdRepeat,
  nonZeroStats,
  pillHtml,
  setHtml,
  statName,
  statValue,
  type Frame,
} from "../equipment/kit";
import { SigilBoard, canEngrave, nodeState } from "./board";
import { BRANCH_GLYPH } from "./glyphs";

function nodeName(n: SigilNode): string {
  return tData("sigil", n.id, "name", n.name);
}

function branchName(n: SigilNode): string {
  return branchLabel(n.branch);
}

function branchLabel(b: SigilBranch): string {
  return tData("branch", b, "name", BRANCH_INFO[b].name);
}

const BRANCHES: SigilBranch[] = ["core", "attack", "defense", "vitality", "recovery", "special"];
const BRANCH_NODES = Object.fromEntries(BRANCHES.map((b) => [b, SIGIL_NODES.filter((n) => n.branch === b)])) as Record<
  SigilBranch,
  SigilNode[]
>;
const TOTAL_MAX = SIGIL_NODES.reduce((a, n) => a + n.maxLevel, 0);

/** Ký hiệu của nút: ảnh vẽ (nếu có), SVG nhánh dự phòng. */
function glyphHtml(n: SigilNode): string {
  return `${glyphArtHtml(n.id)}${BRANCH_GLYPH[n.branch]}`;
}

/** Tổng chỉ số cây đang cho (cấp nhân phần mỗi cấp, cộng theo StatKey). */
function treeSheet(meta: MetaApi): StatSheet {
  const s: StatSheet = {};
  for (const n of SIGIL_NODES) {
    const lv = meta.sigilLevel(n.id);
    if (lv > 0) s[n.stat] = (s[n.stat] ?? 0) + lv * n.perLevel;
  }
  return s;
}

class SigilScreen implements CampScreen {
  private readonly meta: MetaApi;
  private readonly f: Frame;
  private readonly board: SigilBoard;
  private readonly side: HTMLElement;
  private readonly sideBody: HTMLElement;
  private readonly bEngrave: HTMLButtonElement;
  private readonly bDeselect: HTMLButtonElement;
  private readonly stopHold: () => void;
  private readonly unsubs: (() => void)[] = [];
  private selected: string | null = null;
  private lastLevel = -1;

  constructor(deps: CampScreenDeps) {
    this.meta = deps.ctx.meta;
    this.f = createFrame(deps.host, "nst-sg-screen", () => deps.requestClose());
    this.board = new SigilBoard(this.f.body, (id) => this.pick(id));
    this.board.el.classList.add("nst-eq-panel");

    const side = document.createElement("aside");
    side.className = "nst-sg-side nst-eq-panel";
    side.innerHTML = `<button type="button" class="nst-sg-desel">${ICON.close}</button>
      <div class="nst-sg-sbody nst-eq-scroll"></div>
      <div class="nst-sg-acts"><button type="button" class="nst-eq-btn main nst-sg-engrave"></button></div>`;
    this.f.body.appendChild(side);
    this.side = side;
    this.sideBody = side.querySelector(".nst-sg-sbody") as HTMLElement;
    this.bEngrave = side.querySelector(".nst-sg-engrave") as HTMLButtonElement;
    this.bDeselect = side.querySelector(".nst-sg-desel") as HTMLButtonElement;
    this.bDeselect.addEventListener("click", () => this.pick(null));
    this.sideBody.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>("[data-branch]");
      if (b?.dataset.branch) this.pickBranch(b.dataset.branch as SigilBranch);
    });
    this.stopHold = holdRepeat(this.bEngrave, () => this.engrave());
    preloadArt();

    this.unsubs.push(this.meta.onChange(() => this.changed()));
    this.unsubs.push(onLangChange(() => this.changed()));
  }

  open(): void {
    this.f.setOpen(true);
    this.render();
  }

  close(): void {
    this.f.setOpen(false);
    this.stopHold();
    this.selected = null;
    this.lastLevel = -1;
  }

  isOpen(): boolean {
    return this.f.isOpen();
  }

  dispose(): void {
    for (const u of this.unsubs) u();
    this.unsubs.length = 0;
    this.stopHold();
    this.board.dispose();
    this.f.root.remove();
  }

  private changed(): void {
    if (this.f.isOpen()) this.render();
  }

  private pick(id: string | null): void {
    if (id !== this.selected) {
      this.stopHold();
      this.lastLevel = -1;
    }
    // Chạm lại nút đang chọn thì bỏ chọn.
    this.selected = id === this.selected ? null : id;
    this.render();
  }

  /** Chạm một nhánh ở thẻ giới thiệu: chọn nút nên khắc tiếp của nhánh đó. */
  private pickBranch(b: SigilBranch): void {
    const nodes = BRANCH_NODES[b];
    const pick =
      nodes.find((n) => nodeState(this.meta, n) !== "max" && canEngrave(this.meta, n)) ??
      nodes.find((n) => {
        const st = nodeState(this.meta, n);
        return st === "open" || st === "has";
      }) ??
      nodes[0];
    if (pick) this.pick(pick.id);
  }

  private engrave(): boolean {
    if (!this.selected) return false;
    const id = this.selected;
    const r = this.meta.upgradeSigil(id);
    if (!r.ok) {
      this.f.toast.show(failText(r));
      return false;
    }
    const n = SIGILS[id];
    if (n && this.meta.sigilLevel(id) >= n.maxLevel) this.f.toast.show(t("sg.maxedToast", { name: nodeName(n) }), "good");
    return true;
  }

  private render(): void {
    const meta = this.meta;
    if (this.f.title.textContent !== t("sg.title")) this.f.title.textContent = t("sg.title");
    this.f.close.setAttribute("aria-label", t("campkit.close"));
    this.bDeselect.setAttribute("aria-label", t("sg.closeDetail"));
    setHtml(this.f.pills, pillHtml("shard", fmtNum(meta.data.shard, 0), t("campkit.shard")));
    this.board.update(meta, this.selected);
    this.renderSide();
  }

  /** Thẻ cạnh khi chưa chọn nút: tiến độ chung, nhánh, hiệu quả cả cây, dẫn truyện. */
  private overviewHtml(): string {
    const meta = this.meta;
    let total = 0;
    let rows = "";
    for (const b of BRANCHES) {
      const nodes = BRANCH_NODES[b];
      let lv = 0;
      let max = 0;
      let can = false;
      for (const m of nodes) {
        lv += meta.sigilLevel(m.id);
        max += m.maxLevel;
        if (!can && nodeState(meta, m) !== "max" && canEngrave(meta, m)) can = true;
      }
      total += lv;
      const first = nodes[0];
      if (!first) continue;
      rows += `<button type="button" class="nst-sg-br${can ? " can" : ""}${lv >= max ? " full" : ""}" data-branch="${b}" style="--bc:${BRANCH_INFO[b].color};--p:${((lv / max) * 100).toFixed(1)}">
          <span class="nst-sg-bric">${glyphHtml(first)}</span>
          <span class="nst-sg-brnm">${esc(branchLabel(b))}</span>
          <b class="nst-sg-brn">${lv}<i>/${max}</i></b>
        </button>`;
    }
    const totals = nonZeroStats(treeSheet(meta));
    const fx =
      totals.length === 0
        ? `<p class="nst-sg-none">${esc(t("sg.totalNone"))}</p>`
        : `<dl class="nst-sg-sum">${totals.map(([k, v]) => `<div><dt>${esc(statName(k))}</dt><dd>${statValue(k, v)}</dd></div>`).join("")}</dl>`;
    const core = SIGILS.core;
    return `<div class="nst-sg-intro">
        <div class="nst-sg-ihead">
          <span class="nst-sg-crest">${core ? glyphHtml(core) : BRANCH_GLYPH.core}</span>
          <div class="nst-sg-itext"><div class="nst-sg-sname">${esc(t("sg.loreTitle"))}</div>
          <div class="nst-sg-prog">${esc(t("sg.progress", { n: total, m: TOTAL_MAX }))}</div>
          <span class="nst-sg-bar"><i style="width:${((total / TOTAL_MAX) * 100).toFixed(1)}%"></i></span></div>
        </div>
        <div class="nst-sg-sec">${esc(t("sg.branches"))}</div>
        <div class="nst-sg-brs">${rows}</div>
        <div class="nst-sg-sec">${esc(t("sg.effects"))}</div>
        ${fx}
        <p class="nst-sg-lore">${esc(t("sg.lore"))}</p>
      </div>`;
  }

  private renderSide(): void {
    const n = this.selected ? SIGILS[this.selected] : undefined;
    this.side.classList.toggle("has", !!n);
    if (!n) {
      this.side.style.removeProperty("--bc");
      setHtml(this.sideBody, this.overviewHtml());
      return;
    }
    const meta = this.meta;
    const color = BRANCH_INFO[n.branch].color;
    if (this.side.style.getPropertyValue("--bc") !== color) this.side.style.setProperty("--bc", color);
    const lv = meta.sigilLevel(n.id);
    const st = nodeState(meta, n);
    const cost = meta.sigilCost(n.id);
    const bump = this.lastLevel >= 0 && lv > this.lastLevel;
    this.lastLevel = lv;
    const stat: StatKey = n.stat;
    const next = st === "max" ? "" : `<span class="nx">${esc(t("sg.next", { v: statValue(stat, n.perLevel * (lv + 1)) }))}</span>`;
    const effect = `<div class="nst-sg-fx">
        <div class="nst-sg-fxrow"><span class="k">${esc(statName(stat))}</span><b class="v${bump ? " bump" : ""}">${statValue(stat, n.perLevel * lv)}</b>${next}</div>
        <div class="nst-sg-per">${esc(t("sg.per", { per: statValue(stat, n.perLevel) }))}</div>
      </div>`;

    let html = `<div class="nst-sg-dhead">
        <span class="nst-sg-dorb${n.id === "core" ? " core" : ""}">${glyphHtml(n)}</span>
        <div class="nst-sg-dtext">
          <div class="nst-sg-sname">${esc(nodeName(n))}</div>
          <div class="nst-sg-branch">${esc(t("sg.branch", { name: branchName(n) }))}</div>
        </div>
      </div>
      <div class="nst-sg-lvrow"><b class="${bump ? "bump" : ""}">${esc(t("sg.level", { lv, max: n.maxLevel }))}</b>
        <span class="nst-sg-bar"><i style="width:${((lv / n.maxLevel) * 100).toFixed(1)}%"></i></span></div>
      ${effect}`;
    if (st === "locked") {
      const need = n.requires.filter((id) => meta.sigilLevel(id) <= 0).map((id) => SIGILS[id]);
      const names = need.map((m) => (m ? nodeName(m) : "")).filter(Boolean).join(", ");
      html += `<p class="nst-sg-req">${ICON.lock}<span>${esc(t("sg.requires", { names }))}</span></p>`;
    }
    if (st !== "max") {
      html += `<div class="nst-sg-cost"><span>${esc(t("sg.nextCost"))}</span>${costHtml("shard", cost, meta.data.shard < cost)}</div>`;
    }
    setHtml(this.sideBody, html);

    setHtml(
      this.bEngrave,
      st === "max" ? `<span>${esc(t("sg.max"))}</span>` : `<span>${esc(t("sg.engrave"))}</span>${costHtml("shard", cost, meta.data.shard < cost)}`,
    );
    this.bEngrave.classList.toggle("dim", st === "max" || !canEngrave(meta, n));
  }
}

export const createSigilScreen: CampScreenFactory = (deps) => new SigilScreen(deps);
