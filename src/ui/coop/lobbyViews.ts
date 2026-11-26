/**
 * Khung HTML của từng trạng thái màn Đồng hành. Chỉ dựng lại khi đổi trạng thái, phần đổi liên tục
 * (thành viên, ping, lỗi, nút bận) do lobby.ts ghi vào các phần tử có data-role.
 * Chữ gắn bằng data-t (khóa i18n), lobby.ts điền lại khi đổi ngôn ngữ.
 */
import type { LobbyMember } from "../../net/types";
import { MAX_PLAYERS } from "../../net/types";
import { t } from "../i18n";
import { groupNumber } from "../runText";
import { COOP_ICONS, esc, memberName } from "./util";

export type LobbyView = "home" | "host" | "join" | "answer" | "room";

const steps = (prefix: string): string =>
  `<ol class="nst-coop-steps">${[1, 2, 3].map((i) => `<li><b>${i}</b><span data-t="${prefix}${i}"></span></li>`).join("")}</ol>`;

/** Ô mã chỉ đọc (chọn được) kèm nút chép. */
const codeRow = (labelKey: string): string => `<div class="nst-camp-label" data-t="${labelKey}"></div>
  <div class="nst-coop-coderow">
    <textarea class="nst-coop-code" data-role="code" readonly spellcheck="false" rows="2"></textarea>
    <button type="button" class="nst-camp-btn ghost small" data-act="copy">${COOP_ICONS.copy}<span data-t="coop.copy"></span></button>
  </div>`;

/** Ô dán mã kèm hàng nút. */
const pasteBlock = (labelKey: string, phKey: string, goKey: string, goAct: string): string => `<div class="nst-camp-label" data-t="${labelKey}"></div>
  <textarea class="nst-coop-input" data-role="input" data-ph="${phKey}" spellcheck="false" autocomplete="off" autocapitalize="off" rows="2"></textarea>
  <div class="nst-coop-err" data-role="err" role="alert"></div>
  <div class="nst-coop-btns">
    <button type="button" class="nst-camp-btn ghost small" data-act="back">${COOP_ICONS.back}<span data-t="coop.back"></span></button>
    <button type="button" class="nst-camp-btn ghost small" data-act="scan">${COOP_ICONS.scan}<span data-role="scanLabel"></span></button>
    <button type="button" class="nst-camp-btn small" data-act="${goAct}">${COOP_ICONS.check}<span data-role="goLabel" data-go="${goKey}"></span></button>
  </div>`;

/** Cột trái vuông: mã QR (hoặc chỗ trống) và lớp camera chồng lên khi quét. */
const qrCol = (withQr: boolean): string => `<div class="nst-coop-qrcol${withQr ? "" : " no-qr"}">
    ${withQr ? `<div class="nst-coop-qr" data-role="qr"><span class="nst-coop-spin"></span></div>` : `<div class="nst-coop-camidle">${COOP_ICONS.scan}<span data-t="coop.scanArea"></span></div>`}
    <div class="nst-coop-cam" data-role="cam"><span class="nst-coop-camhint" data-role="camHint"></span><i class="nst-coop-camframe"></i></div>
  </div>`;

export function viewHtml(view: LobbyView): string {
  switch (view) {
    case "home":
      return `<div class="nst-coop-home">
        <div class="nst-camp-card nst-coop-namecard">
          <label class="nst-camp-label" for="nst-coop-name" data-t="coop.name"></label>
          <input id="nst-coop-name" class="nst-coop-name" data-role="name" data-ph="coop.namePh" maxlength="16" spellcheck="false" autocomplete="nickname">
        </div>
        <div class="nst-coop-choices">
          <button type="button" class="nst-coop-choice" data-act="create">
            <span class="nst-coop-choice-disc">${COOP_ICONS.host}</span>
            <span class="nst-coop-choice-text"><b data-t="coop.create"></b><span data-t="coop.createDesc"></span></span>
          </button>
          <button type="button" class="nst-coop-choice" data-act="join">
            <span class="nst-coop-choice-disc">${COOP_ICONS.join}</span>
            <span class="nst-coop-choice-text"><b data-t="coop.join"></b><span data-t="coop.joinDesc"></span></span>
          </button>
        </div>
        <div class="nst-coop-err" data-role="err" role="alert"></div>
      </div>`;
    case "host":
      return `<div class="nst-coop-pair">${qrCol(true)}
        <div class="nst-coop-side nst-camp-scroll">${steps("coop.inviteStep")}${codeRow("coop.inviteCode")}
          ${pasteBlock("coop.answerLabel", "coop.answerPh", "coop.confirm", "accept")}</div></div>`;
    case "join":
      return `<div class="nst-coop-pair">${qrCol(false)}
        <div class="nst-coop-side nst-camp-scroll">${steps("coop.joinStep")}
          ${pasteBlock("coop.inviteLabel", "coop.invitePh", "coop.joinGo", "joinGo")}</div></div>`;
    case "answer":
      return `<div class="nst-coop-pair">${qrCol(true)}
        <div class="nst-coop-side nst-camp-scroll">
          <div class="nst-coop-big" data-t="coop.answerHint"></div>
          ${codeRow("coop.answerCode")}
          <div class="nst-coop-wait" data-role="wait"><span class="nst-coop-spin"></span><span data-t="coop.answerWait"></span></div>
          <div class="nst-coop-err" data-role="err" role="alert"></div>
          <div class="nst-coop-btns">
            <button type="button" class="nst-camp-btn ghost small" data-act="back">${COOP_ICONS.back}<span data-t="coop.back"></span></button>
          </div>
        </div></div>`;
    case "room": {
      let slots = "";
      for (let i = 0; i < MAX_PLAYERS; i++) slots += `<div class="nst-coop-member" data-slot="${i}"></div>`;
      return `<div class="nst-coop-room">
        <div class="nst-coop-members">${slots}</div>
        <div class="nst-camp-card nst-coop-roomside">
          <div class="nst-coop-hint" data-role="hint"></div>
          <div class="nst-coop-err" data-role="err" role="alert"></div>
          <div class="nst-coop-btns col">
            <button type="button" class="nst-camp-btn ghost" data-act="more">${COOP_ICONS.plus}<span data-role="moreLabel"></span></button>
            <button type="button" class="nst-camp-btn danger" data-act="leave">${COOP_ICONS.leave}<span data-role="leaveLabel"></span></button>
          </div>
        </div>
      </div>`;
    }
  }
}

/** Một ô thành viên trong phòng: ấn số thứ tự, tên, nhãn, lực chiến, chỗ ping (lobby.ts ghi), nút mời ra (chủ phòng). */
export function memberHtml(m: LobbyMember, isHost: boolean, kickArm: number): string {
  let tags = "";
  if (m.playerId === 0) tags += `<em class="nst-coop-tag host">${esc(t("coop.host"))}</em>`;
  if (m.local) tags += `<em class="nst-coop-tag you">${esc(t("coop.you"))}</em>`;
  const armed = kickArm === m.playerId;
  const kick =
    isHost && !m.local
      ? `<button type="button" class="nst-camp-btn danger small nst-coop-kick${armed ? " armed" : ""}" data-kick="${m.playerId}">${COOP_ICONS.kick}<span>${esc(t(armed ? "coop.kickArm" : "coop.kick"))}</span></button>`
      : "";
  return `<span class="nst-coop-seal"><b>${m.playerId + 1}</b></span>
    <span class="nst-coop-minfo"><span class="nst-coop-mname">${esc(memberName(m))}</span><span class="nst-coop-tags">${tags}</span>
    <span class="nst-coop-mstats"><span class="nst-coop-power">${esc(t("coop.power"))} <b>${esc(groupNumber(Math.round(m.power)))}</b></span><span class="nst-coop-ping"></span></span></span>${kick}`;
}
