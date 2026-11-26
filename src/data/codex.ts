/**
 * Codex quái: tên hiển thị và mô tả của từng loại quái (khóa là archetype trong src/data/enemies.ts).
 * Mô tả (desc) và mẹo (tip) mỗi thứ 1 đến 2 câu.
 */

export type EnemyRank = "normal" | "elite" | "boss";

export interface CodexEnemy {
  /** Archetype trong ENEMIES. */
  id: string;
  chapter: number;
  rank: EnemyRank;
  name: string;
  desc: string;
  /** Một dòng mẹo đánh, hiện khi đã hạ đủ số con (CODEX_TUNING). */
  tip: string;
}

export const CODEX_TUNING = {
  /** Hạ chừng này con thì mở dòng mẹo. Tinh anh và boss: 1 lần. */
  tipKills: 30,
};

export const CODEX_ENEMIES: CodexEnemy[] = [
  // Chapter 1: Rừng Rễ Đen
  {
    id: "swarm",
    chapter: 1,
    rank: "normal",
    name: "Cốt Binh",
    desc: "Xương lính cũ được rễ đen khâu lại thành hình người. Chúng không nhớ mình từng theo ai, chỉ nhớ cách vây quanh.",
    tip: "Chúng vây thành vòng rồi thay phiên lao vào cắn. Đứng giữa vòng mà quét liềm, cả bầy vỡ rất nhanh.",
  },
  {
    id: "shooter",
    chapter: 1,
    rank: "normal",
    name: "Cốt Pháp Sư",
    desc: "Bộ xương ngậm một đốm lửa nấm trong hốc mắt. Nó thích đứng xa, nhìn kẻ khác chết trước.",
    tip: "Nó gồng một nhịp rồi bắn theo một vạch báo thẳng. Bước ngang khỏi vạch rồi lướt tới, áp sát thì nó yếu.",
  },
  {
    id: "charger",
    chapter: 1,
    rank: "normal",
    name: "Cốt Đao Thủ",
    desc: "Đao thủ chết đứng, rễ mọc xuyên qua giáp làm gân. Khi nó cúi đầu, cả rừng như nín thở.",
    tip: "Vạch báo dài hiện ra là nó sắp lao. Né ngang rồi vòng ra sau lưng, nó thu đòn rất chậm.",
  },
  {
    id: "spore",
    chapter: 1,
    rank: "normal",
    name: "Nấm Nổ",
    desc: "Nấm mọc trên xác, ăn no rồi tự bứt rễ đi tìm xác mới. Bên trong là bào tử độc chờ được thả ra.",
    tip: "Nó chạy thẳng tới rồi phồng lên. Thấy nó phồng thì lướt ra xa, hoặc hạ nó trước khi nó tới gần.",
  },
  {
    id: "elite",
    chapter: 1,
    rank: "elite",
    name: "Cốt Tướng",
    desc: "Tướng của một đạo quân không còn tên, vẫn mặc nguyên giáp chỉ huy. Rễ đen giữ nó đứng thẳng như giữ một cây cột.",
    tip: "Giáp dày nhưng xoay người chậm. Lướt ra sau lưng mà chém, vỡ giáp thì nó đứng choáng một lúc.",
  },
  {
    id: "boss",
    chapter: 1,
    rank: "boss",
    name: "Mộc Ma",
    desc: "Kẻ canh cổng xuống tầng hai, thân cây cổ thụ quấn quanh một bộ giáp cũ. Rễ của nó nhớ mùi máu đã đổ trong rừng.",
    tip: "Rễ đâm theo một đường thẳng dài, đừng đứng lâu trước mặt nó. Khi máu xuống thấp, nó bắn gai tỏa tròn và xông thẳng.",
  },
  // Chapter 2: Hang Tinh Thể
  {
    id: "crawler",
    chapter: 2,
    rank: "normal",
    name: "Nhện Tinh Thể",
    desc: "Nhện nhỏ mang lưng tinh thể sắc như kính vỡ. Một con thì vô hại, cả đàn thì như mưa đá.",
    tip: "Chúng tới nhanh và đông nhưng máu mỏng. Đứng vững mà quét liềm, bỏ chạy chỉ kéo cả đàn theo sau.",
  },
  {
    id: "shardling",
    chapter: 2,
    rank: "normal",
    name: "Tinh Linh Vỡ",
    desc: "Một mảnh hồn kẹt trong tinh thể, vỡ ra rồi tự ghép lại sai chỗ. Nó ném chính những mảnh vỡ của mình.",
    tip: "Ba mảnh xòe ra như nan quạt. Bước ngang khỏi hướng nó nhìn thay vì lùi thẳng, rồi áp sát.",
  },
  {
    id: "leaper",
    chapter: 2,
    rank: "normal",
    name: "Thú Vồ",
    desc: "Thú săn mù sống trong khe đá, nghe tiếng bước chân mà đoán chỗ con mồi. Nó vồ trước, ngửi sau.",
    tip: "Nó nhảy vào đúng chỗ ngươi đang đứng. Thấy nó nhún thì lướt đi, chém lúc nó vừa đáp đất.",
  },
  {
    id: "golem",
    chapter: 2,
    rank: "normal",
    name: "Thạch Nhân",
    desc: "Đá hang tự đứng dậy quanh một lõi tinh thể. Nó chậm, nặng, và chưa từng biết đau.",
    tip: "Đừng đứng đỡ đòn của nó. Đánh vỡ giáp đá rồi dồn đòn trong lúc nó còn choáng.",
  },
  {
    id: "geomancer",
    chapter: 2,
    rank: "normal",
    name: "Thầy Địa Mạch",
    desc: "Kẻ từng đọc mạch đá cho hội, giờ đá đọc ngược lại hắn. Hắn khiến đất dưới chân người lạ mọc gai.",
    tip: "Gai tinh thể trồi lên đúng chỗ ngươi đứng. Đừng đứng yên, và hạ hắn trước những con khác.",
  },
  {
    id: "elite2",
    chapter: 2,
    rank: "elite",
    name: "Tinh Vệ",
    desc: "Hiệp sĩ tinh thể canh những hành lang hẹp nhất. Giáp sáng tới mức kẻ địch thấy bóng mình trước khi thấy lưỡi kiếm.",
    tip: "Khi nó nhảy lên, lướt ra khỏi vòng báo. Lúc nó vừa đáp là lúc đâm lưng.",
  },
  {
    id: "boss2",
    chapter: 2,
    rank: "boss",
    name: "Ảnh Sát Vô Danh",
    desc: "Sát thủ cũ của Nguyệt Ảnh Hội, ấn đã ăn mất tên và cả gương mặt. Hắn vẫn gõ dao hai lần trước mỗi nhát chém.",
    tip: "Hai tiếng gõ là lời báo. Lao chéo vào khi hắn phóng quạt dao, và đừng đứng yên khi bóng chém rơi xuống.",
  },
  // Chapter 3: Thành Chìm
  {
    id: "drowned",
    chapter: 3,
    rank: "normal",
    name: "Xác Chìm",
    desc: "Lính gác chết đuối từ lâu, vẫn mặc nguyên quân phục ướt sũng. Chúng đi thành hàng như còn nhớ giờ đổi ca.",
    tip: "Chúng dồn tới thành bầy. Dọn từ rìa vào, đừng để bị khép vòng.",
  },
  {
    id: "harpooner",
    chapter: 3,
    rank: "normal",
    name: "Lính Lao",
    desc: "Lính phóng lao trên tường thành, mắt đã mục mà tay vẫn chuẩn. Tiếng lao xé nước nghe như tiếng còi.",
    tip: "Lao bay nhanh và xa nhưng nó phải ngắm một nhịp. Thấy vạch báo thì bước ngang, đừng chạy dọc theo đường lao.",
  },
  {
    id: "shieldGuard",
    chapter: 3,
    rank: "normal",
    name: "Vệ Binh Khiên",
    desc: "Vệ binh cầm khiên đồng khắc hình trăng tròn, thứ dấu hội đã bỏ từ lâu. Nó chưa từng quay lưng với kẻ địch.",
    tip: "Khiên chặn mọi đòn từ phía trước. Lướt xuyên qua nó rồi chém vào lưng.",
  },
  {
    id: "bloater",
    chapter: 3,
    rank: "normal",
    name: "Xác Trương",
    desc: "Xác ngâm nước lâu ngày, phình to vì khí độc. Nó đi chậm, nhưng không ai muốn đứng gần khi nó dừng lại.",
    tip: "Đánh vài nhát rồi lùi ngay. Thấy nó phồng lên thì lướt thật xa, vụ nổ rộng hơn ngươi nghĩ.",
  },
  {
    id: "tidecaller",
    chapter: 3,
    rank: "normal",
    name: "Kẻ Gọi Triều",
    desc: "Tư tế của thành chìm, vẫn hát lời cầu triều cho một bến cảng không còn thuyền. Nước nghe lời hắn hơn nghe lời trăng.",
    tip: "Sóng chạy thẳng về phía ngươi. Bước ngang khỏi đường nước rồi áp sát hắn.",
  },
  {
    id: "elite3",
    chapter: 3,
    rank: "elite",
    name: "Đội Trưởng Gác Thành",
    desc: "Đội trưởng gác cổng, khiên một tay, giáo một tay, vẫn hô khẩu lệnh cho một đội quân đã chìm. Nghe nói lão còn nợ ai đó ba cây nến.",
    tip: "Mũi giáo đâm thẳng và xa. Né sang bên rồi vòng ra sau lưng, đừng đánh vào mặt khiên.",
  },
  {
    id: "boss3",
    chapter: 3,
    rank: "boss",
    name: "Người Canh Thành",
    desc: "Hiệp sĩ khổng lồ giáp nặng, kích dài, gác tòa tháp cao nhất của thành chìm. Hắn đã thề đợi một đoàn tiếp viện không bao giờ tới.",
    tip: "Chuông vang là đòn lớn sắp tới, rời chỗ đứng ngay. Khi hắn xông, đừng đứng thẳng hàng với mũi kích.",
  },
];

export const CODEX_ENEMY: Record<string, CodexEnemy> = Object.fromEntries(CODEX_ENEMIES.map((e) => [e.id, e]));

/** Tên hiển thị của một loại quái (thanh máu boss, codex). Không có thì trả về chính khóa. */
export function enemyName(archetype: string): string {
  return CODEX_ENEMY[archetype]?.name ?? archetype;
}
