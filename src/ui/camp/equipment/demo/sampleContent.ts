/**
 * CHỈ CHO TRANG THỬ (sandbox/camp-demo.html?fill): điền chữ mẫu vào những chỗ còn rỗng của src/data/{codex,memories,story}.ts
 * ngay lúc chạy (không ghi file), kèm bản tiếng Anh, để thử bố cục khi dữ liệu đầy. Chỗ nào đã có nội dung
 * thì giữ nguyên. Chữ ở đây là chữ giữ chỗ, không phải nội dung thật của game.
 */
import { CODEX_ENEMIES } from "../../../../data/codex";
import { MEMORY_LIST } from "../../../../data/memories";
import { DIALOGUES, NPC_LIST, STORY_PANELS } from "../../../../data/story";
import { registerStrings } from "../../../i18n";

export function fillSampleContent(): void {
  const en: Record<string, string> = {};
  for (const e of CODEX_ENEMIES) {
    if (!e.desc) {
      e.desc = `Mẫu mô tả ${e.name}: thường đi theo bầy, lao tới khi thấy ánh trăng đỏ trên lưỡi liềm. Câu thứ hai dài hơn một chút để thử xuống dòng.`;
      en[`data.codexEnemy.${e.id}.desc`] = `Sample note on this creature: it hunts in packs and charges at the glint of a red moon on a blade. A second, longer sentence tests wrapping.`;
    }
    if (!e.tip) {
      e.tip = "Mẫu mẹo: lướt qua sau lưng rồi chém, đừng đứng yên khi nó gồng.";
      en[`data.codexEnemy.${e.id}.tip`] = "Sample tip: dash behind it and strike, never stand still while it winds up.";
    }
  }
  MEMORY_LIST.forEach((m, i) => {
    if (!m.title) {
      m.title = `Mẫu ký ức ${i + 1}: Đêm trăng đỏ`;
      en[`data.memory.${m.id}.title`] = `Sample memory ${i + 1}: Red moon night`;
    }
    if (m.text.length === 0) {
      m.text = [
        "Đoạn mẫu thứ nhất. Hội gửi ta xuống Vực vào đêm trăng đỏ, chỉ với đôi liềm và một cái tên không phải của ta.",
        "Đoạn mẫu thứ hai. Dưới này không ai hỏi ta từ đâu tới. Chúng chỉ hỏi ta còn chém được bao lâu nữa.",
      ];
      en[`data.memory.${m.id}.text0`] = "First sample paragraph. The guild sent me into the Abyss on a red moon night, with two sickles and a name that was not mine.";
      en[`data.memory.${m.id}.text1`] = "Second sample paragraph. Down here no one asks where I came from. They only ask how long I can keep cutting.";
    }
  });
  for (const p of STORY_PANELS) {
    if (!p.title) {
      p.title = p.id === "prologue" ? "Mẫu: Lời thề dưới trăng" : `Mẫu: ${p.id}`;
      en[`data.story.${p.id}.title`] = p.id === "prologue" ? "Sample: Oath under the moon" : `Sample: ${p.id}`;
    }
    if (p.pages.length === 0) {
      p.pages = [
        "Trang mẫu một. Trăng đỏ treo trên miệng Vực như một vết chém chưa khô.",
        "Trang mẫu hai. Dạ Liêm buộc lại dây liềm, bước xuống bậc đá đầu tiên. Phía dưới, rễ cây đen đang thở.",
        "Trang mẫu ba, ngắn.",
      ];
      en[`data.story.${p.id}.page0`] = "Sample page one. The red moon hangs over the Abyss like a wound that never dried.";
      en[`data.story.${p.id}.page1`] = "Sample page two. Da Liem ties the sickle cords and takes the first stone step. Below, the black roots are breathing.";
      en[`data.story.${p.id}.page2`] = "Sample page three, short.";
    }
  }
  for (const n of NPC_LIST) {
    if (n.idle.length === 0) {
      n.idle = [`Câu vu vơ mẫu của ${n.name}: lửa hôm nay cháy đều.`, `Câu vu vơ mẫu thứ hai của ${n.name}.`];
      en[`data.npc.${n.id}.idle0`] = "Sample idle line: the fire burns steady tonight.";
      en[`data.npc.${n.id}.idle1`] = "Second sample idle line.";
    }
  }
  if (DIALOGUES.length === 0) {
    DIALOGUES.push(
      {
        id: "smith1",
        npc: "smith",
        after: "",
        lines: [
          { who: "npc", text: "Thoại mẫu. Lưỡi liềm của ngươi mẻ cả rồi. Ở dưới đó ngươi chém đá à?" },
          { who: "hero", text: "Chém thứ cứng hơn đá." },
          { who: "npc", text: "Đưa đây. Lão rèn lại cho, nhưng vàng thì ngươi tự lo." },
        ],
      },
      { id: "keeper1", npc: "keeper", after: "2-3", lines: [{ who: "npc", text: "Thoại mẫu chưa mở, cần thắng 2-3." }] },
      {
        id: "merchant1",
        npc: "merchant",
        after: "1-1",
        lines: [
          { who: "npc", text: "Thoại mẫu. Tinh thể dưới Vực đổi được nhiều thứ hơn ngươi nghĩ, nhóc ạ." },
          { who: "hero", text: "Ví dụ?" },
          { who: "npc", text: "Ví dụ cái rương này. Mở ra rồi biết." },
        ],
      },
    );
    en["data.dialogue.smith1.line0"] = "Sample line. Your sickles are chipped. Were you cutting rocks down there?";
    en["data.dialogue.smith1.line1"] = "Something harder than rock.";
    en["data.dialogue.smith1.line2"] = "Hand them over. I will reforge them, but the gold is on you.";
    en["data.dialogue.merchant1.line0"] = "Sample line. Abyss crystals buy more than you think, kid.";
    en["data.dialogue.merchant1.line1"] = "Like what?";
    en["data.dialogue.merchant1.line2"] = "Like this chest. Open it and see.";
  }
  registerStrings("en", en);
}

/** CHỈ CHO TRANG THỬ (sandbox/camp-demo.html?blank): xóa chữ nội dung lúc chạy để thử giao diện khi dữ liệu còn rỗng (xem bằng tiếng Việt). */
export function blankContent(): void {
  for (const e of CODEX_ENEMIES) {
    e.desc = "";
    e.tip = "";
  }
  for (const m of MEMORY_LIST) {
    m.title = "";
    m.text = [];
  }
  for (const p of STORY_PANELS) {
    p.title = "";
    p.pages = [];
  }
  for (const n of NPC_LIST) n.idle = [];
  DIALOGUES.length = 0;
}
