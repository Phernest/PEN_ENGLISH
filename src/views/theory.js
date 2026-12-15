import { db, ensureDatasets } from "../core/data-loader.js";
import { appState, uiState, appHooks, getAllVocabCards, touchStreak, saveState, saveStateDebounced } from "../core/store.js";
import { playKeyClick, playCorrectSound, playWrongSound, playStageCompleteSound, playFlipSound, speakEnglish } from "../core/audio.js";
import { escapeHtml, stripHtml, showToast, renderLoadingSkeleton, normalizeSentence, getAcceptedSentences, highlightWordInSentence } from "../core/dom.js";
import { renderWorkbookView, flipWorkbookPage, handleWorkbookEnter } from "./workbook.js";

export { flipWorkbookPage, handleWorkbookEnter };

const CHEATSHEET_MATRIX = [
  {
    "pair": "V-ing vs. to-V sau 'to'",
    "rule": "'to' là giới từ (look forward to, object to, be used to) → V-ing; động từ nguyên mẫu chỉ mục đích → to-V",
    "ex": "look forward to seeing  ≠  decide to see"
  },
  {
    "pair": "would like vs. would rather",
    "rule": "would like + TO-V (lịch sự) vs. would rather + V-bare (ưu tiên chọn, phủ định: rather NOT + V)",
    "ex": "I'd like to watch  ≠  I'd rather watch"
  },
  {
    "pair": "Simple Past vs. Present Perfect",
    "rule": "Mốc quá khứ xác định → Simple Past; trải nghiệm / kéo dài đến hiện tại → Present Perfect",
    "ex": "went last year  ≠  have been twice"
  },
  {
    "pair": "before / already / yet / never",
    "rule": "before (cuối câu khẳng định); already (trước V3 khẳng định); yet (cuối câu phủ định/hỏi); cấm haven't never",
    "ex": "✓ I've been there before  |  ✗ I've ever been (hỏi: Have you ever been...?)"
  },
  {
    "pair": "Present Perfect vs. PP Continuous",
    "rule": "Động từ trạng thái (be, have, know, need) → Đơn; nhấn mạnh quá trình liên tục → Tiếp diễn",
    "ex": "have needed since May  ≠  have been driving"
  },
  {
    "pair": "Conditionals Loại 0 / 1 / 2",
    "rule": "Sự thật (If + V1, V1) • Tương lai có thật (If + V1, will + V) • Giả định hiện tại (If + V2/were, would + V)",
    "ex": "If it rains, I'll stay  ≠  If I were you, I'd go"
  },
  {
    "pair": "used to vs. be/get used to vs. would",
    "rule": "used to + V (bỏ -d sau did); be/get used to + N/V-ing (giữ -d); would + V (chỉ động từ hành động)",
    "ex": "didn't use to eat  ≠  wasn't used to eating"
  },
  {
    "pair": "fewer / many vs. less / much",
    "rule": "Đếm được số nhiều: many, too many, fewer • Không đếm được: much, too much, less",
    "ex": "fewer brands / too many cars  ≠  less makeup"
  },
  {
    "pair": "drop the car off vs. drop it off",
    "rule": "Danh từ đứng giữa hoặc sau đều được; Đại từ (it/them) BẮT BUỘC đứng giữa và nhấn vào tiểu từ",
    "ex": "✓ drop it OFF  |  ✗ drop off it"
  },
  {
    "pair": "don't have to vs. must not",
    "rule": "don't have to = không cần làm (tùy chọn); must not = CẤM tuyệt đối không được làm",
    "ex": "don't have to reserve  ≠  must not steal"
  },
  {
    "pair": "Transitive vs. Intransitive (Passive)",
    "rule": "Chỉ ngoại động từ mới có bị động (be + V3); 15 nội động từ (happen, arrive, die, live, seem...) CẤM chia bị động",
    "ex": "✓ The package arrived  |  ✗ was arrived"
  },
  {
    "pair": "to / in order to vs. for (Purpose)",
    "rule": "Mục đích với động từ dùng to-V / in order to + V; dùng for + Danh từ / V-ing (CẤM for to-V)",
    "ex": "to ask a question  |  for streaming movies"
  }
];

const EXAM_CHECKLIST_ITEMS = [
  { id: "c1", text: "KHÔNG dùng will / would trong mệnh đề If và KHÔNG dùng phủ định sau Unless." },
  { id: "c2", text: "KHÔNG viết tắt câu trả lời ngắn khẳng định (✓ Yes, I have. | ✗ Yes, I've.)." },
  { id: "c3", text: "KHÔNG dùng phủ định kép với no one / nothing (✓ didn't see anyone | ✗ didn't see no one)." },
  { id: "c4", text: "Giữ Cấu trúc song song (Parallel Structure) khi liệt kê; tránh lỗi Run-on, Comma Splice, Fragment." },
  { id: "c5", text: "Đọc kỹ từ khóa bẫy Reading (NOT / EXCEPT, beneficial ↔ harmful, figure = think, dấu ngoặc kép giả định)." }
];

/* ============================================================================
   REDESIGNED THEORY STUDY SHEET (CLEAN 5-TAB EDITORIAL LAYOUT — EASY TO SCAN!)
   ============================================================================ */
// ============================================================================
// V5 REFINED THEORY ENGINE:
// - Accurate semantic badges (+ / - / ? / → / ★) — ZERO mislabeled "?" cards!
// - Warm parchment formula cards (no harsh black terminal look!)
// - Zero box-in-box fatigue (clean hairline-divided study points!)
// - Zero 4-layer repetition (quick recap moved to end right above CTA bar!)
// - Balanced Trap Grid (odd last item spans 2 cols cleanly!)
// - Personal per-Unit Take-Note notepad saved in localStorage!
// ============================================================================
const UNIT_SENTENCE_STRUCTURES = {
  1: [
    { kind: "+", label: "Khẳng định (V-ing / to-V)", formula: "S + V(enjoy/avoid/mind...) + V-ing  |  S + V(decide/want/hope...) + to-V", ex: "She avoids eating fast food. / They decided to move." },
    { kind: "-", label: "Phủ định trực tiếp", formula: "S + V + NOT / NEVER + V-ing  |  S + V + NOT / NEVER + to-V", ex: "He told me not to be late. / They complained about not having time." },
    { kind: "→", label: "Sau Giới từ (Bắt buộc V-ing)", formula: "S + Verb/Be+Adj + Prep (in/on/at/of/about/to...) + V-ing", ex: "I'm looking forward to seeing you. / She's tired of waiting." },
    { kind: "★", label: "Cấu trúc song song (Parallel)", formula: "V-ing, V-ing, and V-ing  |  to V, V, and V (hoặc lặp 'to' ở mọi động từ)", ex: "She likes to sing, dance, and play guitar." }
  ],
  2: [
    { kind: "+", label: "Khẳng định: SP vs. PP", formula: "SP: S + V2/ed (mốc xác định)  |  PP: S + have/has + V3/ed (trải nghiệm)", ex: "I went to Japan in 2022. / I have been to Japan twice." },
    { kind: "-", label: "Phủ định (−)", formula: "SP: S + didn't + V-bare  |  PP: S + haven't/hasn't + V3/ed (+ yet)", ex: "I didn't see him yesterday. / I haven't tried sushi yet." },
    { kind: "?", label: "Nghi vấn (?)", formula: "SP: Did + S + V-bare?  |  PP: Have/Has + S + (ever) + V3/ed (+ before/yet)?", ex: "Have you ever climbed a mountain? — Yes, I have. (✗ Yes, I've.)" },
    { kind: "★", label: "Tính từ phân từ (−ing vs. −ed)", formula: "V-ing = Nguyên nhân GÂY cảm giác  |  V-ed = Cảm xúc NGƯỜI cảm thấy", ex: "The hike was exhausting, so we felt exhausted." }
  ],
  3: [
    { kind: "+", label: "HTHT với For / Since (+)", formula: "S + have/has + V3/ed + FOR (khoảng tg) / SINCE (mốc tg / S + V2)", ex: "We have lived here for 5 years / since I was eight." },
    { kind: "-", label: "Would rather (+ / −)", formula: "(+) S + 'd rather + V-bare (than V-bare)  |  (−) S + 'd rather NOT + V-bare", ex: "I'd rather stay home than go out. / I'd rather not see a horror film." },
    { kind: "?", label: "Câu hỏi Wh- & Would rather (?)", formula: "Wh- + have/has + S + V3?  |  Would + S + rather + V-bare (or V-bare)?", ex: "Who has won the most Oscars? / Would you rather watch a comedy?" },
    { kind: "★", label: "Phân biệt Would like vs. Rather", formula: "would like + TO-V / N  ≠  would rather + V-bare", ex: "I'd like to watch an action movie. / I'd rather watch a comedy." }
  ],
  4: [
    { kind: "+", label: "Tương lai: Will vs. Be going to", formula: "S + will ('ll) + V-bare (tức thì)  |  S + am/is/are going to + V-bare (kế hoạch)", ex: "I'll call housekeeping right away. / We're going to stay at a resort." },
    { kind: "-", label: "Phủ định & Khả năng tương lai", formula: "S + won't + V-bare  |  S + won't be able to + V-bare (CẤM 'won't can')", ex: "Sorry, I won't be able to check in early." },
    { kind: "→", label: "Điều kiện có thực (Type 0 & 1)", formula: "Type 0: If/When + S + V1, S + V1  |  Type 1: If + S + V1, S + will/be going to + V-bare", ex: "If you book early, you'll get a free breakfast. (✗ If you will book)" },
    { kind: "★", label: "Tránh lỗi Fragment với Because", formula: "Mệnh đề chính + because/since + S + V (KHÔNG đứng lẻ 1 mình!)", ex: "✓ We left early because it rained. | ✗ Because it rained." }
  ],
  5: [
    { kind: "+", label: "Lượng từ khẳng định", formula: "Đếm được số nhiều: many / a few / several  |  Không đếm được: much / a little", ex: "I have a few combs and a little shampoo left." },
    { kind: "-", label: "Phủ định & Nghi vấn (Any)", formula: "(−) S + don't/doesn't + V + ANY + N  |  (?) Do/Is there + ANY + N?", ex: "I don't have any lotion. / Do you need any help? (Mời: Would you like some...?)" },
    { kind: "→", label: "Đại từ bất định (Indefinite)", formula: "Someone / Everyone / Anyone / Nothing / Everything + V(SỐ ÍT)", ex: "Everyone loves inner beauty. / Is there anything interesting here?" },
    { kind: "★", label: "Vị trí tính từ sau Đại từ", formula: "Indefinite Pronoun + ADJECTIVE (Tính từ luôn đứng SAU)", ex: "✓ something special / someone kind  |  ✗ special something" }
  ],
  6: [
    { kind: "+", label: "Thói quen quá khứ (Used to)", formula: "(+) S + used to + V-bare  |  (−) S + didn't use to + V-bare  |  (?) Did + S + use to + V-bare?", ex: "I used to hate broccoli, but now I love it." },
    { kind: "?", label: "Câu hỏi Yes/No Phủ định (?)", formula: "Isn't / Aren't / Don't / Doesn't / Didn't / Hasn't + S + ...?", ex: "Don't you like spicy food? — Yes, I do (Có thích) / No, I don't (Không thích)." },
    { kind: "→", label: "Be/Get used to vs. Would", formula: "be/get used to + N / V-ing (quen với)  |  would + V-bare (chỉ hành động lặp quá khứ)", ex: "She is used to waking up early. / ✓ used to live (✗ would live)." },
    { kind: "★", label: "Quy tắc trả lời theo SỰ THẬT", formula: "Sự thật CÓ → Yes  |  Sự thật KHÔNG → No (bất kể câu hỏi là phủ định)", ex: "Aren't you vegetarian? — No, I'm not. (Tôi ăn thịt bình thường)" }
  ],
  7: [
    { kind: "+", label: "HTHT Tiếp diễn (+ / − / ?)", formula: "(+) S + have/has + been + V-ing  |  (?) Have/Has + S + been + V-ing?", ex: "I have been driving for three hours." },
    { kind: "→", label: "Quá khứ tiếp diễn + QKĐ", formula: "S + was/were + V-ing + WHEN + S + V2/ed  |  WHILE + S + was/were + V-ing", ex: "I was texting when the car stopped suddenly." },
    { kind: "→", label: "Cụm động từ tách được", formula: "V + N + Particle = V + Particle + N  |  ĐẠI TỪ: V + it/them + Particle", ex: "✓ drop off the car = drop the car off = drop it off  |  ✗ drop off it" },
    { kind: "★", label: "Liên từ mạch viết Writing", formula: "Bổ sung: In addition, / Furthermore,  |  Kết quả: Therefore, / As a result,", ex: "Speeding is dangerous. Therefore, always obey the speed limit." }
  ],
  8: [
    { kind: "+", label: "Điều kiện loại 2 (+)", formula: "If + S + V2/ed (be → WERE), S + would ('d) / could + V-bare", ex: "If I found a wallet, I would return it to the owner." },
    { kind: "-", label: "Điều kiện loại 2 Phủ định (−)", formula: "If + S + didn't + V-bare (weren't), S + wouldn't / couldn't + V-bare", ex: "If I were you, I wouldn't keep the extra change." },
    { kind: "?", label: "Whose / Đại từ sở hữu (?)", formula: "Whose + N + is/are...?  |  mine / yours / his / hers / ours / theirs (KHÔNG kèm N)", ex: "Whose keys are these? — They are mine. (✗ mine keys)" },
    { kind: "★", label: "Thang Modals Đạo đức & Nghĩa vụ", formula: "should / ought to < be supposed to < had better (có hậu quả xấu) < must/have to", ex: "You'd better tell the truth, or you'll lose their trust." }
  ],
  9: [
    { kind: "+", label: "Câu bị động Khẳng định (+)", formula: "S + BE (chia theo thì) + V3/ed (+ by Agent)", ex: "The painting was created by Picasso in 1937." },
    { kind: "-", label: "Câu bị động Phủ định (−)", formula: "S + BE + NOT + V3/ed  |  Modal: S + modal + not + be + V3/ed", ex: "Photography isn't allowed inside this gallery." },
    { kind: "?", label: "Câu hỏi Yes/No Bị động (?)", formula: "Đảo trợ động từ ĐẦU TIÊN lên trước S: Is/Was/Has/Can + S + (been/be) + V3/ed?", ex: "Has this sculpture been restored? / Was it made in Vietnam?" },
    { kind: "★", label: "Nội động từ CẤM chia bị động", formula: "Intransitive (arrive, happen, die, exist, appear, seem...) → KHÔNG có bị động!", ex: "✓ The accident happened yesterday.  |  ✗ was happened" }
  ],
  10: [
    { kind: "+", label: "Chỉ mục đích (+)", formula: "S + V + TO + V-bare = IN ORDER TO + V-bare  |  FOR + Noun / V-ing", ex: "I use this app (in order) to learn vocabulary. / It's great for taking notes." },
    { kind: "-", label: "Mục đích Phủ định (−)", formula: "S + V + IN ORDER NOT TO + V-bare (KHÔNG dùng 'not to' đứng lẻ)", ex: "Turn off notifications in order not to get distracted." },
    { kind: "→", label: "So sánh ngang bằng (as...as)", formula: "(just) as + Adj/Adv + as  |  almost as...as  |  not quite as...as  |  not nearly as...as", ex: "This laptop is just as fast as the new one, and not nearly as expensive." },
    { kind: "★", label: "So sánh Trạng từ (Adverbs)", formula: "Adv đuôi -ly → more / most + Adv  |  Bất quy tắc: well → better, badly → worse", ex: "This browser loads pages more quickly than my old one." }
  ]
};

function formatTheoryRichText(raw) {
  if (!raw) return "";
  let s = String(raw);
  s = s.replace(/✓/g, '<span class="hl-green">✓</span>');
  s = s.replace(/✗/g, '<span class="hl-rose">✗</span>');
  s = s.replace(/★/g, '<span class="inline-flex items-center justify-center px-1 py-0 rounded bg-honey-100 text-honey-700 font-extrabold text-[11px] leading-tight align-baseline mr-0.5">★</span>');
  s = s.replace(/<code>(.*?)<\/code>/g, '<code class="theory-code">$1</code>');
  s = s.replace(/(^|>|\s)(→|↔|≠)(?=\s|$|<)/g, '$1<span class="text-honey-600 font-extrabold mx-0.5">$2</span>');
  return s;
}

function formatFormulaLine(line) {
  let esc = String(line || "").trim();
  const tokenRe = /\b(S \+|V-ing|to-V|V-bare|V2\/ed|V3\/ed|V1|have\/has|haven't\/hasn't|didn't|was\/were|won't be able to|be going to|would rather|would like|used to|be\/get used to|in order not to|in order to|as\.\.\.as|as \.\.\. as|had better|be supposed to|ought to|NOT \/ NEVER|NOT|NEVER|FOR|SINCE|WHEN|WHILE|ANY|SOME|IF|If\/When|If|BE|Prep|Adj|Adv|Noun|N)\b/g;
  esc = esc
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/→/g, '<span class="text-honey-600 font-extrabold mx-1">→</span>')
    .replace(/≠/g, '<span class="text-rose-600 font-extrabold mx-1">≠</span>')
    .replace(tokenRe, '<span class="formula-tok">$1</span>');
  return esc;
}

function renderFormulaBoard(formulaStr) {
  if (!formulaStr) return "";
  const parts = formulaStr.split(/\s*\|\s*/).filter(Boolean);
  return `
    <div class="theory-formula-card rounded-2xl px-4 py-3.5 sm:px-5 sm:py-4 space-y-2">
      <div class="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-honey-700">
        <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-sigma"/></svg>
        <span>Công thức trọng tâm</span>
      </div>
      <div class="space-y-1.5">
        ${parts.map(p => `
          <div class="text-[13.5px] sm:text-[14.5px] font-semibold leading-relaxed text-ink-900 bg-white/85 border border-[#E6D9BD] rounded-xl px-3.5 py-2 overflow-x-auto">
            ${formatFormulaLine(p)}
          </div>
        `).join("")}
      </div>
    </div>
  `;
}

function splitCommAndWriting(unitObj) {
  return {
    conv: Array.isArray(unitObj?.speaking) ? unitObj.speaking : [],
    soft: Array.isArray(unitObj?.softSkill) ? unitObj.softSkill : [],
    pron: Array.isArray(unitObj?.pronunciation) ? unitObj.pronunciation : [],
    writing: Array.isArray(unitObj?.writingTip) ? unitObj.writingTip : []
  };
}

function renderCoreMindsetCard(cm, compact = false) {
  if (!cm) return "";
  const cols = Array.isArray(cm.columns) && cm.columns.length === 3
    ? cm.columns
    : ["Tiêu chí", "Nhóm A", "Nhóm B"];

  return `
    <section id="theoryCoreMindsetSection" class="rounded-3xl border-2 border-[#E4CFA0] bg-gradient-to-b from-[#FFFDF7] to-[#FCF8EE] shadow-nyan-sm overflow-hidden space-y-0">
      <!-- Mindset Header -->
      <div class="px-5 sm:px-6 py-4 bg-gradient-to-r from-[#FDF1D6] via-[#FBF5E6] to-[#F4F8EF] border-b border-[#E7D5AC] space-y-1.5">
        <div class="flex flex-wrap items-center gap-2">
          <span class="px-3 py-1 rounded-full bg-honey-500 text-white text-[11px] sm:text-xs font-extrabold uppercase tracking-wide inline-flex items-center gap-1.5 shadow-xs">
            <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-sparkles"/></svg>
            <span>${escapeHtml(cm.badge || "Bước 1 • Tư duy gốc 10 giây")}</span>
          </span>
          <span class="text-[11px] sm:text-xs font-bold text-honey-700">Hiểu bản chất để tự suy luận — không học vẹt</span>
        </div>
        <h3 class="${compact ? 'text-lg' : 'text-xl sm:text-2xl'} font-extrabold text-ink-900 leading-snug">${escapeHtml(cm.title)}</h3>
        ${cm.subtitle ? `<p class="text-xs sm:text-sm font-medium text-ink-600 leading-relaxed">${escapeHtml(cm.subtitle)}</p>` : ""}
      </div>

      <div class="p-4 sm:p-6 space-y-4">
        <!-- 3-Column Essence Comparison Table (Switches to Stacked Cards in Compact/Parallel Mode!) -->
        ${Array.isArray(cm.rows) && cm.rows.length ? (compact ? `
          <div class="space-y-3">
            ${cm.rows.map(r => `
              <div class="rounded-2xl border border-[#E2D6BE] bg-white overflow-hidden">
                <div class="px-3.5 py-2 bg-[#F6EFE0] border-b border-[#E5D9BF] text-xs font-extrabold uppercase tracking-wider text-ink-700">${escapeHtml(r.label)}</div>
                <div class="p-3.5 space-y-2.5 text-[13.5px] leading-[1.68] theory-prose">
                  <div class="p-3 rounded-xl bg-[#F4FAF2] border border-[#CFE6C7] space-y-1">
                    <div class="text-xs font-extrabold text-leaf-700">${escapeHtml(cols[1])}</div>
                    <div class="text-ink-800">${formatTheoryRichText(r.left)}</div>
                  </div>
                  <div class="p-3 rounded-xl bg-[#FFFBF0] border border-[#EFE0B8] space-y-1">
                    <div class="text-xs font-extrabold text-[#8F5A12]">${escapeHtml(cols[2])}</div>
                    <div class="text-ink-800">${formatTheoryRichText(r.right)}</div>
                  </div>
                </div>
              </div>
            `).join("")}
          </div>
        ` : `
          <div class="overflow-x-auto rounded-2xl border border-[#E2D6BE] bg-white">
            <table class="w-full text-left border-collapse text-[13.5px] sm:text-[14.5px]">
              <thead>
                <tr class="border-b border-[#DFD2B5]">
                  <th class="px-3.5 sm:px-4 py-3 font-extrabold text-xs uppercase tracking-wider text-ink-600 bg-[#F6EFE0] w-[18%] min-w-[115px]">${escapeHtml(cols[0])}</th>
                  <th class="px-3.5 sm:px-4 py-3 font-extrabold text-xs sm:text-sm text-leaf-700 bg-[#EEF7EA] w-[41%]">${escapeHtml(cols[1])}</th>
                  <th class="px-3.5 sm:px-4 py-3 font-extrabold text-xs sm:text-sm text-[#8F5A12] bg-[#FEF4E1] w-[41%]">${escapeHtml(cols[2])}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-[#ECE3CE]">
                ${cm.rows.map(r => `
                  <tr class="hover:bg-[#FFFDF8] transition-colors">
                    <td class="px-3.5 sm:px-4 py-3 align-top font-extrabold text-ink-900 bg-[#FAF5E9]/70">${escapeHtml(r.label)}</td>
                    <td class="px-3.5 sm:px-4 py-3 align-top text-ink-800 leading-[1.68] bg-[#F7FBF5]/60 theory-prose">${formatTheoryRichText(r.left)}</td>
                    <td class="px-3.5 sm:px-4 py-3 align-top text-ink-800 leading-[1.68] bg-[#FFFBF2]/65 theory-prose">${formatTheoryRichText(r.right)}</td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        `) : ""}

        <!-- Why-Rule Causal Explanation + Honest Exceptions Callout -->
        <div class="grid grid-cols-1 ${compact ? '' : 'lg:grid-cols-12'} gap-3.5">
          ${cm.whyRule ? `
            <div class="${compact ? '' : 'lg:col-span-7'} rounded-2xl bg-[#EFF7F9] border border-[#CBE0E8] p-4 sm:p-5 space-y-2.5">
              <div class="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-[#1E5972]">
                <span class="w-6 h-6 rounded-lg bg-[#2A7B9B] text-white inline-flex items-center justify-center shrink-0 text-xs">?</span>
                <span>${escapeHtml(cm.whyRule.title)}</span>
              </div>
              <ul class="space-y-2 text-[13.5px] sm:text-[14.5px] text-ink-800 leading-[1.68] theory-prose">
                ${(cm.whyRule.points || []).map(pt => `
                  <li class="flex items-start gap-2">
                    <span class="w-1.5 h-1.5 rounded-full bg-[#2A7B9B] mt-2.5 shrink-0"></span>
                    <span>${formatTheoryRichText(pt)}</span>
                  </li>
                `).join("")}
              </ul>
            </div>
          ` : ""}

          ${cm.exceptions ? `
            <div class="${compact ? '' : 'lg:col-span-5'} rounded-2xl bg-[#FFF7E3] border border-[#EED290] p-4 sm:p-5 space-y-2 flex flex-col justify-between">
              <div class="space-y-2">
                <div class="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-[#8A540E]">
                  <span class="w-6 h-6 rounded-lg bg-honey-500 text-white inline-flex items-center justify-center shrink-0 text-xs">★</span>
                  <span>${escapeHtml(cm.exceptions.title)}</span>
                </div>
                <p class="text-[13.5px] sm:text-[14.5px] text-ink-800 leading-[1.68] theory-prose">${formatTheoryRichText(cm.exceptions.text)}</p>
              </div>
              <div class="pt-2 border-t border-dashed border-[#E6C87E] text-[11.5px] font-bold text-[#8A540E]/90">
                Mẹo thi: Nắm bản chất trước, chỉ cần khoanh nhớ vài từ có dấu ★ này!
              </div>
            </div>
          ` : ""}
        </div>
      </div>
    </section>
  `;
}

const UNIT_VOCAB_FALLBACK_COUNTS = { 1: 43, 2: 43, 3: 33, 4: 38, 5: 42, 6: 38, 7: 36, 8: 34, 9: 40, 10: 40 };

export function buildTheoryUnitMarkup(unitObj, compact = false, sectionMode = "all") {
  const unitVocab = (typeof getAllVocabCards === "function" ? getAllVocabCards() : db.VOCAB_CARDS).filter(v => v.unit === unitObj.unit);
  const customUnitVocabCnt = (Array.isArray(appState.customVocab) ? appState.customVocab : []).filter(v => v.unit === unitObj.unit).length;
  const unitVocabCount = db.VOCAB_CARDS.length > 0
    ? unitVocab.length
    : (UNIT_VOCAB_FALLBACK_COUNTS[unitObj.unit] || 0) + customUnitVocabCnt;
  const unitQuizCnt = db.QUIZ_QUESTIONS.length > 0
    ? db.QUIZ_QUESTIONS.filter(q => q.unit === unitObj.unit).length
    : 50;
  const blocks = splitCommAndWriting(unitObj);
  const structRows = UNIT_SENTENCE_STRUCTURES[unitObj.unit] || [];
  const mode = sectionMode === "all" ? "all" : sectionMode;

  const showCore = mode === "core" || mode === "overview" || mode === "grammar" || mode === "all";
  const showComm = mode === "comm" || mode === "all";
  const showWriting = mode === "writing" || mode === "all";
  const showVocab = mode === "vocab" || mode === "all";

  const kindMeta = {
    "+": { badge: "bg-leaf-500 text-white", border: "border-leaf-500/30 bg-leaf-50/40", tag: "+" },
    "-": { badge: "bg-rose-500 text-white", border: "border-rose-300/70 bg-rose-50/35", tag: "−" },
    "?": { badge: "bg-[#3A7BB8] text-white", border: "border-[#B9D7F0] bg-[#EEF6FC]/60", tag: "?" },
    "→": { badge: "bg-[#6D56AD] text-white", border: "border-[#D8CEEA] bg-[#F5F1FB]/70", tag: "→" },
    "★": { badge: "bg-honey-500 text-white", border: "border-honey-200 bg-honey-50/65", tag: "★" }
  };

  const userNote = (appState.theoryNotes && appState.theoryNotes[unitObj.unit]) || "";
  const nextUnitNum = unitObj.unit < 10 ? unitObj.unit + 1 : null;

  return `
    <div class="space-y-7">
      <!-- 1. EDITORIAL UNIT HEADER -->
      <div class="rounded-3xl bg-gradient-to-br from-[#FFFDF8] via-[#FAF4E8] to-[#F3E9D4] border border-[#E4D7BC] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div class="space-y-1.5 min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <span class="px-3 py-1 rounded-xl bg-ink-900 text-white text-xs font-extrabold uppercase tracking-wider">${unitObj.code}</span>
            <span class="px-2.5 py-0.5 rounded-full bg-white border border-cream-border text-ink-700 text-xs font-bold">${unitObj.grammar.length} chuyên đề</span>
            <span class="px-2.5 py-0.5 rounded-full bg-leaf-50 border border-leaf-100 text-leaf-600 text-xs font-bold">${unitVocabCount} từ IPA</span>
            <span class="px-2.5 py-0.5 rounded-full bg-honey-50 border border-honey-200 text-honey-700 text-xs font-bold">5 đề Writing</span>
          </div>
          <h2 class="${compact ? 'text-xl' : 'text-2xl sm:text-[28px]'} font-extrabold text-ink-900 tracking-tight leading-tight">${unitObj.title}</h2>
          <p class="text-sm sm:text-[15px] text-ink-600 leading-relaxed font-medium">${unitObj.subtitle}</p>
        </div>
        ${!compact ? `
          <div class="flex flex-wrap gap-2 shrink-0">
            <button type="button" data-go-quiz-unit="${unitObj.unit}" class="go-quiz-unit-btn tactile-btn-honey px-4 py-2 rounded-2xl text-xs sm:text-sm font-extrabold">Quiz (${unitQuizCnt})</button>
            <button type="button" data-go-fc-unit="${unitObj.unit}" class="go-fc-unit-btn tactile-btn px-4 py-2 rounded-2xl text-ink-900 text-xs sm:text-sm font-extrabold">Từ vựng</button>
            <button type="button" data-go-write-unit="${unitObj.unit}" class="go-write-unit-btn tactile-btn px-4 py-2 rounded-2xl text-[#4E3B8A] text-xs sm:text-sm font-extrabold">Writing</button>
          </div>
        ` : ''}
      </div>

      ${showCore ? `
        <!-- STEP 1: CORE MINDSET (10-SECOND PRINCIPLE-FIRST THINKING!) -->
        ${renderCoreMindsetCard(unitObj.coreMindset, compact)}

        <!-- STEP 2: APPLIED GRAMMAR & QUICK REFERENCE TABLES (WITH ★ EXCEPTIONS) -->
        <section class="space-y-5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <span class="w-8 h-8 rounded-xl bg-ink-900 text-white inline-flex items-center justify-center"><svg class="w-4 h-4 text-honey-400" aria-hidden="true"><use href="#i-book-open-check"/></svg></span>
              <h3 class="text-base sm:text-lg font-extrabold text-ink-900">Bước 2 — Áp dụng thực chiến &amp; Bảng tra cứu nhanh</h3>
            </div>
            <span class="text-xs font-bold text-ink-500">${unitObj.grammar.length} chuyên đề cốt lõi • Đánh dấu ★ ngoại lệ</span>
          </div>

          ${unitObj.grammar.map((sec, sIdx) => `
            <article class="rounded-3xl border border-[#E2D6BE] bg-white overflow-hidden shadow-nyan-sm">
              <div class="px-5 sm:px-6 py-3.5 bg-[#F9F4E8] border-b border-[#E7DCC4] flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-3 min-w-0">
                  <span class="w-7 h-7 rounded-xl bg-honey-500 text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center shrink-0">${sIdx + 1}</span>
                  <h4 class="font-extrabold text-ink-900 text-base sm:text-[17.5px] leading-snug">${sec.heading.replace(/^\d+\.\s*/, "")}</h4>
                </div>
                ${sec.stepTag ? `<span class="px-2.5 py-0.5 rounded-full bg-white border border-[#DFD2B5] text-[11px] font-extrabold text-honey-700 shrink-0">${escapeHtml(sec.stepTag)}</span>` : ""}
              </div>

              <div class="p-5 sm:p-6 space-y-4">
                ${renderFormulaBoard(sec.formula)}

                ${sec.points && sec.points.length ? `
                  <ul class="divide-y divide-dashed divide-[#EAE0CB]">
                    ${sec.points.map(pt => `
                      <li class="py-3 first:pt-1 last:pb-1 text-[15px] sm:text-[15.5px] text-ink-800 leading-[1.72] flex items-start gap-3">
                        <span class="w-2 h-2 rounded-full bg-honey-500 mt-2.5 shrink-0"></span>
                        <div class="min-w-0 theory-prose">${formatTheoryRichText(pt)}</div>
                      </li>
                    `).join("")}
                  </ul>
                ` : ''}

                ${sec.spellingNote ? `
                  <div class="rounded-2xl bg-[#FFFBF0] border border-[#F0D9A3] px-4 py-3.5 space-y-2">
                    <div class="text-xs font-extrabold uppercase tracking-wider text-honey-700 flex items-center gap-1.5">
                      <svg class="w-4 h-4" aria-hidden="true"><use href="#i-spell-check"/></svg> ${sec.spellingNote.title}
                    </div>
                    <ul class="space-y-1.5 text-[14px] sm:text-[14.5px] text-ink-800 leading-relaxed theory-prose">
                      ${sec.spellingNote.rules.map(r => `<li class="flex items-start gap-2"><span class="text-honey-600 font-extrabold">•</span><span>${formatTheoryRichText(r)}</span></li>`).join("")}
                    </ul>
                  </div>
                ` : ''}

                ${sec.table ? (compact ? `
                  <div class="space-y-2.5 pt-1">
                    ${sec.table.rows.map(r => `
                      <div class="rounded-2xl border border-[#E2D6BE] bg-[#FCF9F2] p-3.5 space-y-2 text-[13.5px] leading-relaxed theory-prose">
                        <div class="font-extrabold text-ink-900 text-sm pb-1.5 border-b border-dashed border-[#DFD2B5]">${formatTheoryRichText(r[0])}</div>
                        ${r.slice(1).map((cell, ci) => `
                          <div>
                            ${sec.table.headers[ci + 1] ? `<div class="text-[11px] font-extrabold uppercase tracking-wider text-honey-700">${sec.table.headers[ci + 1]}</div>` : ""}
                            <div class="text-ink-800">${formatTheoryRichText(cell)}</div>
                          </div>
                        `).join("")}
                      </div>
                    `).join("")}
                  </div>
                ` : `
                  <div class="overflow-x-auto pt-1 rounded-2xl border border-[#E2D6BE]">
                    <table class="w-full text-left border-collapse text-sm sm:text-[14.5px] bg-white">
                      <thead>
                        <tr class="bg-[#F3E9D4] text-ink-900 border-b border-[#DFD2B5]">
                          ${sec.table.headers.map(h => `<th class="px-4 py-3 font-extrabold tracking-wide text-xs sm:text-sm uppercase">${h}</th>`).join("")}
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-cream-border">
                        ${sec.table.rows.map((r, ri) => `
                          <tr class="${ri % 2 === 1 ? 'bg-[#FCF9F2]' : 'bg-white'} hover:bg-honey-50/40 transition-colors">
                            ${r.map((cell, ci) => `
                              <td class="px-4 py-3 align-top leading-relaxed ${ci === 0 ? 'font-extrabold text-ink-900 bg-[#F8F2E4]/55 whitespace-nowrap' : 'text-ink-800'}">
                                ${formatTheoryRichText(cell)}
                              </td>
                            `).join("")}
                          </tr>
                        `).join("")}
                      </tbody>
                    </table>
                  </div>
                `) : ''}
              </div>
            </article>
          `).join("")}
        </section>

        <!-- STEP 3: QUICK SENTENCE STRUCTURE BLUEPRINT & EXAM TRAPS -->
        ${structRows.length ? `
          <section class="space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h3 class="text-base sm:text-lg font-extrabold text-ink-900 flex items-center gap-2">
                <span class="w-8 h-8 rounded-xl bg-honey-100 text-honey-700 inline-flex items-center justify-center"><svg class="w-4 h-4" aria-hidden="true"><use href="#i-layout-list"/></svg></span>
                <span>Bước 3 — Tóm tắt Khung Công thức Câu (${unitObj.code})</span>
              </h3>
              <span class="text-xs font-bold text-ink-500">Tra cứu nhanh trước khi làm Quiz</span>
            </div>
            <div class="grid grid-cols-1 ${compact ? '' : 'md:grid-cols-2'} gap-3">
              ${structRows.map(row => {
                const km = kindMeta[row.kind] || kindMeta["★"];
                return `
                  <div class="rounded-2xl border p-4 space-y-2.5 ${km.border}">
                    <div class="flex items-center gap-2.5">
                      <span class="w-7 h-7 rounded-lg ${km.badge} text-sm font-extrabold inline-flex items-center justify-center shrink-0">${km.tag}</span>
                      <div class="font-extrabold text-ink-900 text-sm sm:text-[15px]">${row.label}</div>
                    </div>
                    <div class="text-[13px] sm:text-[14px] font-semibold bg-white/90 border border-[#E5D9BF] text-ink-900 rounded-xl px-3.5 py-2 leading-relaxed overflow-x-auto">
                      ${formatFormulaLine(row.formula)}
                    </div>
                    <div class="text-[13.5px] sm:text-sm text-ink-700 italic leading-relaxed pl-3 border-l-2 border-honey-400/75">
                      ${formatTheoryRichText(row.ex)}
                    </div>
                  </div>
                `;
              }).join("")}
            </div>
          </section>
        ` : ''}

        <!-- 4. EXAM TRAPS (AUTO-BALANCED GRID — ODD LAST CARD SPANS 2 COLS!) -->
        <section class="theory-trap-box rounded-3xl p-5 sm:p-6 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2.5">
              <span class="w-8 h-8 rounded-xl bg-rose-600 text-white inline-flex items-center justify-center shrink-0"><svg class="w-4 h-4" aria-hidden="true"><use href="#i-alert-triangle"/></svg></span>
              <div>
                <h3 class="text-base sm:text-lg font-extrabold text-rose-800">Lưu ý Quan trọng & Bẫy thi dễ mất điểm (${unitObj.traps.length})</h3>
                <p class="text-xs font-semibold text-rose-700/80">Đối chiếu kỹ <span class="hl-green">✓ Đúng</span> và <span class="hl-rose">✗ Sai</span></p>
              </div>
            </div>
          </div>
          <div class="grid grid-cols-1 ${compact ? '' : 'md:grid-cols-2'} gap-3">
            ${unitObj.traps.map((t, ti) => {
              const isOddLast = !compact && unitObj.traps.length % 2 === 1 && ti === unitObj.traps.length - 1;
              return `
                <div class="${isOddLast ? 'md:col-span-2' : ''} p-4 rounded-2xl bg-white border border-rose-200/90 text-[14.5px] sm:text-[15px] text-ink-800 leading-[1.68] flex items-start gap-3">
                  <span class="w-6 h-6 rounded-lg bg-rose-100 text-rose-700 font-extrabold text-xs inline-flex items-center justify-center shrink-0 mt-0.5">${ti + 1}</span>
                  <div class="min-w-0 theory-prose">${formatTheoryRichText(t)}</div>
                </div>
              `;
            }).join("")}
          </div>
        </section>
      ` : ''}

      ${showComm ? `
        <!-- 5. CONVERSATION, SOFT SKILLS, PRONUNCIATION (SEPARATED CLEANLY FROM READING SUMMARY!) -->
        <div class="grid grid-cols-1 ${compact ? '' : 'md:grid-cols-2'} gap-4">
          ${blocks.conv.length || blocks.soft.length ? `
            <div class="rounded-3xl bg-[#EEF6FC] border border-[#CFE1F0] p-5 sm:p-6 space-y-3.5">
              <div class="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[#235687] flex items-center gap-2">
                <svg class="w-4 h-4" aria-hidden="true"><use href="#i-message-circle"/></svg> Mẫu câu Giao tiếp & Soft Skills
              </div>
              <div class="space-y-3 text-[14.5px] sm:text-[15px] text-ink-800 leading-[1.7] theory-prose">
                ${[...blocks.conv, ...blocks.soft].map(x => `<div class="p-4 rounded-2xl bg-white border border-[#CFE1F0]">${formatTheoryRichText(x)}</div>`).join("")}
              </div>
            </div>
          ` : ''}
          ${blocks.pron.length ? `
            <div class="rounded-3xl bg-[#F4F0FA] border border-[#DDD4F2] p-5 sm:p-6 space-y-3.5 flex flex-col justify-between">
              <div class="space-y-3.5">
                <div class="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[#5A4496] flex items-center gap-2">
                  <svg class="w-4 h-4" aria-hidden="true"><use href="#i-audio-lines"/></svg> Phát âm chuẩn (Pronunciation)
                </div>
                <div class="space-y-3 text-[14.5px] sm:text-[15px] text-ink-800 leading-[1.7] theory-prose">
                  ${blocks.pron.map(x => `<div class="p-4 rounded-2xl bg-white border border-[#DDD4F2]">${formatTheoryRichText(x)}</div>`).join("")}
                </div>
              </div>
              ${!compact ? `
                <button type="button" data-go-read-unit="${unitObj.unit}" class="go-read-unit-btn w-full py-2.5 px-4 rounded-2xl bg-white hover:bg-leaf-50 border border-[#DDD4F2] text-xs sm:text-sm font-extrabold text-leaf-600 flex items-center justify-center gap-1.5 transition">
                  <svg class="w-4 h-4" aria-hidden="true"><use href="#i-book-open-text"/></svg> Mở bài Đọc hiểu Unit ${unitObj.unit} (có tóm tắt & dẫn chứng) →
                </button>
              ` : ''}
            </div>
          ` : ''}
        </div>
      ` : ''}

      ${showWriting ? `
        <!-- 6. WRITING HANDBOOK & DIRECT JUMP TO 5 WRITING TOPICS -->
        <div class="rounded-3xl bg-[#FFFDF8] border-2 border-[#DFD2B5] p-5 sm:p-6 space-y-4 shadow-nyan-sm">
          <div class="flex flex-wrap items-center justify-between gap-3 border-b border-dashed border-cream-border pb-4">
            <div class="flex items-center gap-2.5 text-base sm:text-lg font-extrabold text-ink-900">
              <span class="w-9 h-9 rounded-xl bg-honey-100 text-honey-700 inline-flex items-center justify-center"><svg class="w-5 h-5" aria-hidden="true"><use href="#i-pen-tool"/></svg></span>
              <span>Writing Handbook & Kỹ thuật viết — ${unitObj.code}</span>
            </div>
            ${!compact ? `
              <button type="button" data-go-write-unit="${unitObj.unit}" class="go-write-unit-btn tactile-btn-honey px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-extrabold flex items-center gap-1.5">
                Mở Vở Luyện Viết (5 đề ${unitObj.code}) →
              </button>
            ` : ''}
          </div>
          <div class="space-y-3 text-[15px] sm:text-[15.5px] text-ink-800 leading-[1.72] theory-prose">
            ${(blocks.writing.length ? blocks.writing : ["Áp dụng đúng cấu trúc ngữ pháp và từ vựng trọng tâm của Unit này, kiểm tra lỗi chính tả và dấu câu."]).map(x => `
              <div class="p-4 sm:p-5 rounded-2xl bg-[#FAF6EC] border border-[#E5D9BE]">${formatTheoryRichText(x)}</div>
            `).join("")}
          </div>
        </div>
      ` : ''}

      ${showVocab ? `
        <!-- 7. CLEAN 2-COLUMN IPA VOCABULARY REFERENCE -->
        <div class="space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="font-extrabold text-ink-900 text-lg flex items-center gap-2">
              <svg class="w-5 h-5 text-honey-600" aria-hidden="true"><use href="#i-languages"/></svg>
              <span>Bảng từ vựng chuẩn IPA — ${unitObj.code} (${unitVocab.length} từ)</span>
            </h3>
            <span class="text-xs font-bold text-ink-500">Bấm IPA hoặc loa để nghe phát âm (${appState.accent === 'en-GB' ? 'UK' : 'US'})</span>
          </div>
          <div class="grid grid-cols-1 ${compact ? '' : 'md:grid-cols-2'} gap-3">
            ${unitVocab.map(v => `
              <div class="p-4 rounded-2xl border border-cream-border bg-white hover:border-honey-400 transition space-y-1.5">
                <div class="flex items-start justify-between gap-2">
                  <div class="flex items-center gap-2.5 min-w-0">
                    <button type="button" data-speak="${escapeHtml(v.en)}" class="speak-btn p-2 rounded-full bg-honey-50 text-honey-600 hover:bg-honey-100 transition shrink-0" title="Nghe phát âm">
                      <svg class="w-4 h-4" aria-hidden="true"><use href="#i-volume-2"/></svg>
                    </button>
                    <div class="min-w-0">
                      <div class="font-extrabold text-ink-900 text-base truncate">${escapeHtml(v.en)}${v.pos ? ` <span class="text-xs font-bold text-honey-700">(${escapeHtml(v.pos)})</span>` : ""}</div>
                      <button type="button" data-speak="${escapeHtml(v.en)}" class="speak-btn inline-block mt-0.5 px-2.5 py-0.5 rounded-full bg-honey-50 hover:bg-honey-100 border border-honey-200 text-xs text-honey-700 font-mono font-semibold transition" title="Nghe phát âm IPA">${escapeHtml(v.ipa)}</button>
                    </div>
                  </div>
                  <span class="px-2.5 py-0.5 rounded-full bg-[#E5EBFA] text-[#45569B] text-[11px] font-bold shrink-0">${escapeHtml(v.cat)}</span>
                </div>
                <div class="text-sm sm:text-[15px] font-bold text-leaf-600 pl-11">${escapeHtml(v.vi)}</div>
                <div class="text-[13.5px] text-ink-600 italic pl-11 leading-relaxed">${highlightWordInSentence(getAcceptedSentences(v.ex)[0], v.en)}</div>
              </div>
            `).join("")}
          </div>
        </div>
      ` : ''}

      ${!compact ? `
        <!-- 8. PERSONAL UNIT TAKE-NOTE BOX (SAVED TO LOCALSTORAGE) -->
        <section class="rounded-3xl bg-[#FFFDF7] border border-[#E3D5B7] p-5 sm:p-6 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <label for="theoryUnitNoteInput" class="text-sm sm:text-base font-extrabold text-ink-900 flex items-center gap-2">
              <span class="w-7 h-7 rounded-xl bg-honey-100 text-honey-700 inline-flex items-center justify-center"><svg class="w-4 h-4" aria-hidden="true"><use href="#i-sticky-note"/></svg></span>
              <span>Ghi chú cá nhân của bạn — ${unitObj.code}</span>
            </label>
            <span id="theoryNoteSavedBadge" class="text-xs font-bold text-leaf-600">${userNote ? '✓ Đã tự lưu tại máy' : 'Tự lưu vào máy khi bạn gõ'}</span>
          </div>
          <textarea id="theoryUnitNoteInput" data-note-unit="${unitObj.unit}" rows="3"
            placeholder="Ghi lại mẹo nhớ riêng, câu hay nhầm hoặc ví dụ tự đặt cho ${unitObj.code}..."
            class="w-full rounded-2xl border border-cream-border bg-white px-4 py-3 text-sm sm:text-[15px] text-ink-900 leading-relaxed focus:outline-none focus:border-honey-500 resize-y">${escapeHtml(userNote)}</textarea>
        </section>

        <!-- 9. END-OF-LESSON QUICK RECAP + ACTION CTA BAR (RIGHT BEFORE QUIZ!) -->
        <section class="theory-note-box rounded-3xl p-5 sm:p-6 space-y-4">
          ${unitObj.quickFormulas && unitObj.quickFormulas.length ? `
            <div class="space-y-2">
              <div class="text-xs font-extrabold uppercase tracking-wider text-honey-700 flex items-center gap-1.5">
                <svg class="w-4 h-4" aria-hidden="true"><use href="#i-bookmark-check"/></svg>
                <span>Chốt nhanh 30 giây trước khi vào làm bài — ${unitObj.code}</span>
              </div>
              <ul class="space-y-1.5 text-sm text-ink-900 font-semibold">
                ${unitObj.quickFormulas.map((f, i) => `
                  <li class="flex items-start gap-2">
                    <span class="w-5 h-5 rounded-md bg-honey-500 text-white text-[11px] font-extrabold inline-flex items-center justify-center shrink-0 mt-0.5">${i + 1}</span>
                    <span>${formatTheoryRichText(f)}</span>
                  </li>
                `).join("")}
              </ul>
            </div>
          ` : ''}
          <div class="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-dashed border-[#E6CE96]">
            <div class="flex flex-wrap gap-2">
              <button type="button" data-go-quiz-unit="${unitObj.unit}" class="go-quiz-unit-btn tactile-btn-honey px-5 py-2.5 rounded-2xl text-sm font-extrabold inline-flex items-center gap-1.5">
                <svg class="w-4 h-4" aria-hidden="true"><use href="#i-check-square"/></svg> Làm Quiz ${unitObj.code} (${unitQuizCnt} câu)
              </button>
              <button type="button" data-go-fc-unit="${unitObj.unit}" class="go-fc-unit-btn tactile-btn px-4 py-2.5 rounded-2xl text-ink-900 text-sm font-extrabold inline-flex items-center gap-1.5">
                <svg class="w-4 h-4 text-honey-600" aria-hidden="true"><use href="#i-layers"/></svg> Học Từ vựng
              </button>
              <button type="button" data-go-write-unit="${unitObj.unit}" class="go-write-unit-btn tactile-btn px-4 py-2.5 rounded-2xl text-[#4E3B8A] text-sm font-extrabold inline-flex items-center gap-1.5">
                <svg class="w-4 h-4" aria-hidden="true"><use href="#i-pen-tool"/></svg> Luyện Writing
              </button>
            </div>
            ${nextUnitNum ? `
              <button type="button" data-jump-unit="${nextUnitNum}" class="jump-unit-btn px-4 py-2.5 rounded-2xl bg-white hover:bg-honey-50 border border-[#DFC78D] text-sm font-extrabold text-ink-900 inline-flex items-center gap-1.5 transition">
                <span>Sang Unit ${nextUnitNum}</span> <svg class="w-4 h-4 text-honey-600" aria-hidden="true"><use href="#i-arrow-right"/></svg>
              </button>
            ` : ''}
          </div>
        </section>
      ` : ''}
    </div>
  `;
}

function renderCheatsheetMarkup() {
  return `
    <div class="space-y-7 animate-fade-slide">
      <!-- 1. 8-Pair Confusion Matrix Sheet -->
      <div class="paper-card p-6 sm:p-8 space-y-5 mt-2">
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-cream-border pb-4">
          <div>
            <span class="px-3 py-1 rounded-full bg-honey-100 text-honey-600 text-xs font-extrabold uppercase">Cheatsheet Tổng kết 1 trang</span>
            <h2 class="text-2xl sm:text-3xl font-extrabold text-ink-900 mt-1">Ma trận ${CHEATSHEET_MATRIX.length} cặp cấu trúc <span class="italic text-honey-500">dễ nhầm nhất.</span></h2>
          </div>
          <span class="text-xs sm:text-sm font-bold text-ink-500">Đọc lướt 3 phút trước giờ vào phòng thi</span>
        </div>

        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-sm sm:text-base bg-white rounded-2xl overflow-hidden border border-cream-border">
            <thead>
              <tr class="bg-[#272E26] text-white">
                <th class="p-3.5 font-extrabold">Cặp cấu trúc dễ nhầm</th>
                <th class="p-3.5 font-extrabold">Phân biệt cốt lõi trong 1 câu</th>
                <th class="p-3.5 font-extrabold">Ví dụ chốt nhớ</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-cream-border">
              ${CHEATSHEET_MATRIX.map((row, i) => `
                <tr class="${i % 2 === 1 ? 'bg-cream-bg/70' : 'bg-white'}">
                  <td class="p-3.5 font-extrabold text-ink-900 whitespace-nowrap">${row.pair}</td>
                  <td class="p-3.5 text-ink-700 leading-relaxed">${row.rule}</td>
                  <td class="p-3.5 font-mono text-xs sm:text-sm font-bold text-leaf-600">${formatTheoryRichText(row.ex)}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>

      <!-- 2. 10-Unit Compact Formula Sheet Grid (2 columns) -->
      <div class="space-y-4">
        <h3 class="text-xl sm:text-2xl font-extrabold text-ink-900 flex items-center gap-2">
          <svg class="w-6 h-6 text-honey-500" aria-hidden="true"><use href="#i-zap"/></svg> Tóm tắt Công thức Vàng — Full 10 Unit
        </h3>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          ${db.THEORY_UNITS.map(u => `
            <div class="bg-[#FCFBF7] rounded-3xl border border-cream-border p-5 shadow-nyan-sm space-y-3 hover:border-honey-400 transition">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2.5">
                  <span class="w-8 h-8 rounded-xl bg-[#D9C394] text-[#4A3D22] font-extrabold text-sm flex items-center justify-center shrink-0">${u.unit}</span>
                  <div>
                    <div class="font-extrabold text-ink-900 text-sm sm:text-base">${u.code}: ${u.title}</div>
                  </div>
                </div>
                <button type="button" data-jump-unit="${u.unit}" class="jump-unit-btn text-xs font-extrabold text-honey-600 hover:underline shrink-0">Mở bài →</button>
              </div>
              <ul class="space-y-1.5 text-xs sm:text-sm text-ink-700">
                ${(u.quickFormulas || []).map(f => `<li class="px-3 py-1.5 rounded-xl bg-cream-bg border border-cream-border/70 font-semibold text-ink-900">${f}</li>`).join("")}
              </ul>
            </div>
          `).join("")}
        </div>
      </div>

      <!-- 3. Interactive 5-Error Exam Checklist + 7-Day Cram Strategy -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div class="lg:col-span-7 paper-card-tan p-6 space-y-4">
          <div class="flex items-center gap-2">
            <svg class="w-5 h-5 text-rose-600" aria-hidden="true"><use href="#i-shield-alert"/></svg>
            <h3 class="font-extrabold text-lg text-ink-900">Checklist 5 lỗi sai tuyệt đối tránh</h3>
          </div>
          <div class="space-y-2.5">
            ${EXAM_CHECKLIST_ITEMS.map(it => {
              const checked = !!(appState.cramChecks && appState.cramChecks[it.id]);
              return `
                <label class="flex items-start gap-3 p-3.5 rounded-2xl bg-white/95 border border-cream-border cursor-pointer hover:border-honey-400 transition">
                  <input type="checkbox" data-cram="${it.id}" ${checked ? 'checked' : ''} class="cram-check mt-1 w-4 h-4 rounded accent-leaf-600 shrink-0" />
                  <span class="text-sm sm:text-base ${checked ? 'line-through text-ink-400' : 'text-ink-900 font-semibold'} leading-snug">${it.text}</span>
                </label>
              `;
            }).join("")}
          </div>
        </div>

        <div class="lg:col-span-5 paper-card-sky p-6 space-y-4">
          <div class="flex items-center gap-2">
            <svg class="w-5 h-5 text-[#2A5E8F]" aria-hidden="true"><use href="#i-calendar-clock"/></svg>
            <h3 class="font-extrabold text-lg text-ink-900">Chiến lược ôn 7 ngày nước rút</h3>
          </div>
          <div class="space-y-2.5 text-sm text-ink-900">
            <div class="p-3.5 rounded-2xl bg-white/90 border border-[#CFE1F0]"><strong class="text-honey-600">Ngày 1–2:</strong> Chốt chắc Unit 1–4 (Gerund/Infinitive, Past Simple vs. PP, would rather, Will/Be going to & Cond. 1).</div>
            <div class="p-3.5 rounded-2xl bg-white/90 border border-[#CFE1F0]"><strong class="text-honey-600">Ngày 3–4:</strong> Luyện sâu Unit 5–6 (Quantifiers, Đại từ bất định, Câu hỏi phủ định, used to / would) + 2 bài Reading.</div>
            <div class="p-3.5 rounded-2xl bg-white/90 border border-[#CFE1F0]"><strong class="text-honey-600">Ngày 5–6:</strong> Chinh phục Unit 7–10 (PPC, Past Continuous, Phrasal Verbs, Cond. 2, Passive Voice, as...as, to-V) + 2 bài Reading.</div>
            <div class="p-3.5 rounded-2xl bg-white/90 border border-[#CFE1F0]"><strong class="text-leaf-600">Ngày 7 (Tổng duyệt):</strong> Vào <strong>Phòng Thi Ảo</strong> làm đề 45 phút (30 Vocab/Grammar + 2 Reading), rà Ma trận ${CHEATSHEET_MATRIX.length} bẫy thi & ôn SRS.</div>
          </div>
        </div>
      </div>
    </div>
  `;
}

// ============================================================================
// V6 STEPPED MICRO-LEARNING ENGINE (30 GUIDED MODULES: GRAMMAR / VOCAB / STRUCTURE)
// + 4 CLEAN INTERACTIVE WIDGETS (inline_fill, contrast_pair, chunk_builder, audio_check)
// ============================================================================

function sanitizeGuidedMarkup(str) {
  // Safely escape all HTML first, then restore ONLY <u>...</u> and <del>...</del>
  const escaped = escapeHtml(str || "");
  return escaped
    .replace(/&lt;u&gt;/g, '<span class="guided-hl-u">')
    .replace(/&lt;\/u&gt;/g, "</span>")
    .replace(/&lt;del&gt;/g, '<span class="guided-hl-del">')
    .replace(/&lt;\/del&gt;/g, "</span>");
}

function getGuidedModule(unit, track) {
  return (
    db.GUIDED_MODULES.find(m => m.unit === unit && m.track === track) ||
    db.GUIDED_MODULES.find(m => m.unit === unit) ||
    db.GUIDED_MODULES[0]
  );
}

function getGuidedModState(modId) {
  if (!appState.guidedProgress) appState.guidedProgress = {};
  if (!appState.guidedProgress[modId]) {
    appState.guidedProgress[modId] = {
      stepIdx: 0,
      completedSteps: [],
      miniAnswers: {},
      finalAnswers: {},
      finalBestScore: 0,
      completed: false
    };
  }
  return appState.guidedProgress[modId];
}

function getDeterministicShuffleOrder(len, seedStr) {
  const arr = Array.from({ length: len }, (_, i) => i);
  if (len <= 1) return arr;
  let seed = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    seed ^= seedStr.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  for (let i = len - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  // Ensure the shuffled tray is never identical to exact sorted order when len > 1
  if (arr.every((v, idx) => v === idx)) {
    [arr[0], arr[len - 1]] = [arr[len - 1], arr[0]];
  }
  return arr;
}

function getGuidedUnitCompletion(unit) {
  const mods = db.GUIDED_MODULES.filter(m => m.unit === unit);
  const done = mods.filter(m => appState.guidedProgress?.[m.id]?.completed).length;
  return { done, total: mods.length };
}

function renderGuidedWidget(q, wKey, savedAns, isFinal) {
  const answered = !!(savedAns && savedAns.answered);
  const isRight = !!(savedAns && savedAns.correct);

  // 0. MCQ_BLOCK (CLEAN STACKED FULL-SENTENCE OPTIONS — ZERO OVERFLOW / ZERO STRAY PUNCTUATION!)
  if (q.type === "mcq_block") {
    return `
      <div class="guided-widget space-y-3.5" data-wkey="${escapeHtml(wKey)}">
        <div class="text-xs font-extrabold uppercase tracking-wider text-honey-700 flex items-center gap-1.5">
          <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-list-checks"/></svg>
          <span>${escapeHtml(q.prompt || "Chọn phương án đúng nhất:")}</span>
        </div>
        ${q.stem ? `<div class="p-3.5 sm:p-4 rounded-2xl bg-[#FFFDF8] border border-[#E6DAC0] text-[15px] sm:text-[16px] font-bold text-ink-900 leading-relaxed">${escapeHtml(q.stem)}</div>` : ""}
        <div class="space-y-2.5">
          ${q.options.map((opt, oi) => {
            let cls = "bg-white border-[#E4D8BE] hover:border-honey-500 hover:bg-honey-50/40 text-ink-900";
            let badge = `<span class="w-7 h-7 rounded-full bg-cream-sand text-ink-700 text-xs font-extrabold inline-flex items-center justify-center shrink-0">${["A","B","C","D"][oi]}</span>`;
            if (answered) {
              if (oi === q.answer) {
                cls = "bg-leaf-50/90 border-leaf-500 text-ink-900";
                badge = `<span class="w-7 h-7 rounded-full bg-leaf-500 text-white text-xs font-extrabold inline-flex items-center justify-center shrink-0">✓</span>`;
              } else if (oi === savedAns.chosen) {
                cls = "bg-rose-50/90 border-rose-400 text-rose-900";
                badge = `<span class="w-7 h-7 rounded-full bg-rose-500 text-white text-xs font-extrabold inline-flex items-center justify-center shrink-0">✗</span>`;
              } else {
                cls = "bg-white/70 border-cream-border text-ink-400 opacity-65";
              }
            }
            return `
              <button type="button" data-gw-act="mcq_block" data-wkey="${escapeHtml(wKey)}" data-opt="${oi}" ${answered ? "disabled" : ""}
                class="gw-btn w-full text-left p-4 rounded-2xl border-2 transition flex items-start gap-3 ${cls} ${answered ? "cursor-default" : "cursor-pointer"}">
                ${badge}
                <span class="text-[15px] sm:text-[16px] font-bold leading-relaxed whitespace-pre-line">${escapeHtml(opt)}</span>
              </button>
            `;
          }).join("")}
        </div>
        ${answered ? `
          <div class="px-4 py-3 rounded-2xl text-sm font-semibold flex items-start gap-2.5 animate-fade-slide ${isRight ? "bg-leaf-50 text-leaf-600 border border-leaf-500/35" : "bg-rose-50 text-rose-800 border border-rose-200"}">
            <svg class="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true"><use href="#i-${isRight ? "check-circle-2" : "x-circle"}"/></svg>
            <span>${escapeHtml(q.explain)}</span>
          </div>
        ` : ""}
      </div>
    `;
  }

  // 1. INLINE TAP-TO-FILL
  if (q.type === "inline_fill") {
    const chosenText = answered ? q.options[savedAns.chosen] : "______";
    const slotCls = !answered
      ? "bg-honey-50 border-honey-400 text-honey-700"
      : isRight
      ? "bg-leaf-100 border-leaf-500 text-leaf-600"
      : "bg-rose-100 border-rose-400 text-rose-700 line-through";
    return `
      <div class="guided-widget space-y-4" data-wkey="${escapeHtml(wKey)}">
        <div class="text-xs font-extrabold uppercase tracking-wider text-honey-700 flex items-center gap-1.5">
          <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-mouse-pointer-click"/></svg>
          <span>${escapeHtml(q.prompt || "Bấm chọn đáp án đúng điền vào chỗ trống:")}</span>
        </div>
        <div class="p-4 sm:p-5 rounded-2xl bg-[#FFFDF8] border border-[#E6DAC0] text-[16.5px] sm:text-[18px] font-bold text-ink-900 leading-relaxed">
          <span>${escapeHtml(q.before || "")}</span><span class="inline-block px-3 py-0.5 mx-1 rounded-xl border-2 font-extrabold transition ${slotCls}">${escapeHtml(chosenText)}</span>${answered && !isRight ? `<span class="inline-block px-2.5 py-0.5 mx-0.5 rounded-xl bg-leaf-100 border border-leaf-500 text-leaf-600 text-sm font-extrabold">✓ ${escapeHtml(q.options[q.answer])}</span>` : ""}<span>${escapeHtml(q.after || "")}</span>
        </div>
        <div class="flex flex-wrap gap-2.5">
          ${q.options.map((opt, oi) => {
            let cls = "bg-white border-[#DDD0B3] text-ink-900 hover:border-honey-500 hover:bg-honey-50/70";
            if (answered) {
              if (oi === q.answer) cls = "bg-leaf-500 border-leaf-500 text-white shadow-sm";
              else if (oi === savedAns.chosen) cls = "bg-rose-500 border-rose-500 text-white";
              else cls = "bg-cream-bg border-cream-border text-ink-400 opacity-60";
            }
            return `
              <button type="button" data-gw-act="inline" data-wkey="${escapeHtml(wKey)}" data-opt="${oi}" ${answered ? "disabled" : ""}
                class="gw-btn px-4 sm:px-5 py-2.5 rounded-full border-2 text-sm sm:text-[15px] font-extrabold transition ${cls} ${answered ? "cursor-default" : "cursor-pointer active:scale-95"}">
                ${escapeHtml(opt)}
              </button>
            `;
          }).join("")}
        </div>
        ${answered ? `
          <div class="px-4 py-3 rounded-2xl text-sm font-semibold flex items-start gap-2.5 animate-fade-slide ${isRight ? "bg-leaf-50 text-leaf-600 border border-leaf-500/35" : "bg-rose-50 text-rose-800 border border-rose-200"}">
            <svg class="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true"><use href="#i-${isRight ? "check-circle-2" : "x-circle"}"/></svg>
            <span>${escapeHtml(q.explain)}</span>
          </div>
        ` : ""}
      </div>
    `;
  }

  // 2. CONTRAST PAIR (ĐỐI CHIẾU ĐÚNG / SAI SONG SONG)
  if (q.type === "contrast_pair") {
    return `
      <div class="guided-widget space-y-3.5" data-wkey="${escapeHtml(wKey)}">
        <div class="text-xs font-extrabold uppercase tracking-wider text-honey-700 flex items-center gap-1.5">
          <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-git-compare"/></svg>
          <span>${escapeHtml(q.prompt || "Bấm chọn câu viết ĐÚNG:")}</span>
        </div>
        <div class="space-y-2.5">
          ${q.sentences.map((s, si) => {
            const isCorrectRow = si === q.answer;
            const isPicked = answered && savedAns.chosen === si;
            let rowCls = "bg-white border-[#E4D8BE] hover:border-honey-500 hover:bg-honey-50/40";
            let badge = `<span class="w-7 h-7 rounded-full bg-cream-sand text-ink-700 text-xs font-extrabold inline-flex items-center justify-center shrink-0">${si === 0 ? "A" : "B"}</span>`;
            if (answered) {
              if (isCorrectRow) {
                rowCls = "bg-leaf-50/85 border-leaf-500";
                badge = `<span class="w-7 h-7 rounded-full bg-leaf-500 text-white text-xs font-extrabold inline-flex items-center justify-center shrink-0">✓</span>`;
              } else if (isPicked) {
                rowCls = "bg-rose-50/85 border-rose-400";
                badge = `<span class="w-7 h-7 rounded-full bg-rose-500 text-white text-xs font-extrabold inline-flex items-center justify-center shrink-0">✗</span>`;
              } else {
                rowCls = "bg-white/75 border-cream-border opacity-80";
                badge = `<span class="w-7 h-7 rounded-full bg-rose-100 text-rose-700 text-xs font-extrabold inline-flex items-center justify-center shrink-0">✗</span>`;
              }
            }
            const body = answered ? sanitizeGuidedMarkup(s.marked || s.text) : escapeHtml(s.text);
            return `
              <button type="button" data-gw-act="contrast" data-wkey="${escapeHtml(wKey)}" data-opt="${si}" ${answered ? "disabled" : ""}
                class="gw-btn w-full text-left p-4 rounded-2xl border-2 transition flex items-center gap-3.5 ${rowCls} ${answered ? "cursor-default" : "cursor-pointer"}">
                ${badge}
                <span class="text-[15.5px] sm:text-[16.5px] font-bold text-ink-900 leading-relaxed whitespace-pre-line guided-prose">${body}</span>
              </button>
            `;
          }).join("")}
        </div>
        ${answered ? `
          <div class="px-4 py-3 rounded-2xl text-sm font-semibold flex items-start gap-2.5 animate-fade-slide ${isRight ? "bg-leaf-50 text-leaf-600 border border-leaf-500/35" : "bg-rose-50 text-rose-800 border border-rose-200"}">
            <svg class="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true"><use href="#i-${isRight ? "check-circle-2" : "x-circle"}"/></svg>
            <span>${escapeHtml(q.explain)}</span>
          </div>
        ` : ""}
      </div>
    `;
  }

  // 3. CHUNK BUILDER (GHÉP MẢNH CẤU TRÚC CÂU)
  if (q.type === "chunk_builder") {
    if (!uiState.guidedUiState.chunkDrafts) uiState.guidedUiState.chunkDrafts = {};
    const order = getDeterministicShuffleOrder(q.chunks.length, wKey + q.chunks.join("|"));
    const draft = answered ? (savedAns.pickedOrder || []) : (uiState.guidedUiState.chunkDrafts[wKey] || []);
    const allPlaced = draft.length === q.chunks.length;
    const trayCls = !answered
      ? "bg-[#FFFDF8] border-[#DFD2B5]"
      : isRight
      ? "bg-leaf-50/70 border-leaf-500"
      : "bg-rose-50/70 border-rose-400";

    return `
      <div class="guided-widget space-y-3.5" data-wkey="${escapeHtml(wKey)}">
        <div class="text-xs font-extrabold uppercase tracking-wider text-honey-700 flex items-center gap-1.5">
          <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-puzzle"/></svg>
          <span>${escapeHtml(q.prompt || "Xếp các mảnh thành câu tiếng Anh đúng:")}</span>
        </div>
        <div class="text-[15px] sm:text-base font-bold text-ink-800 bg-cream-bg/90 border border-cream-border rounded-2xl px-4 py-2.5">
          “${escapeHtml(q.vi || "")}”
        </div>

        <!-- Sentence Assembly Tray -->
        <div class="min-h-[60px] p-3.5 rounded-2xl border-2 border-dashed flex flex-wrap items-center gap-2 transition ${trayCls}">
          ${draft.length === 0 ? `<span class="text-sm font-medium text-ink-400 select-none">Bấm từng thẻ bên dưới để ghép thành câu hoàn chỉnh...</span>` : ""}
          ${draft.map((origIdx, pos) => `
            <button type="button" data-gw-act="chunk_remove" data-wkey="${escapeHtml(wKey)}" data-pos="${pos}" ${answered ? "disabled" : ""}
              class="gw-btn px-3.5 py-2 rounded-xl border-2 text-sm sm:text-[15px] font-extrabold transition ${
                answered
                  ? (isRight ? "bg-leaf-500 border-leaf-500 text-white" : "bg-rose-500 border-rose-500 text-white")
                  : "bg-white border-honey-400 text-ink-900 hover:bg-rose-50 hover:border-rose-300 shadow-xs"
              }">
              ${escapeHtml(q.chunks[origIdx] || "")}
            </button>
          `).join("")}
        </div>

        <!-- Source Chunk Chips -->
        ${!answered ? `
          <div class="flex flex-wrap gap-2">
            ${order.map(origIdx => {
              const used = draft.includes(origIdx);
              return `
                <button type="button" data-gw-act="chunk_add" data-wkey="${escapeHtml(wKey)}" data-cidx="${origIdx}" ${used ? "disabled" : ""}
                  class="gw-btn px-3.5 py-2 rounded-xl border-2 text-sm sm:text-[15px] font-extrabold transition ${
                    used
                      ? "bg-cream-sand/60 border-dashed border-cream-border text-transparent select-none cursor-default"
                      : "bg-white border-[#D6C6A4] text-ink-900 hover:border-honey-500 hover:bg-honey-50 shadow-xs active:scale-95"
                  }">
                  ${escapeHtml(q.chunks[origIdx])}
                </button>
              `;
            }).join("")}
          </div>
          <div class="flex flex-wrap items-center gap-2 pt-1">
            <button type="button" data-gw-act="chunk_submit" data-wkey="${escapeHtml(wKey)}" ${!allPlaced ? "disabled" : ""}
              class="gw-btn px-5 py-2 rounded-xl text-sm font-extrabold transition ${
                !allPlaced
                  ? "bg-[#E5E0D5] text-[#5B554A] border border-[#CBC2B0] cursor-not-allowed"
                  : "tactile-btn-honey"
              }">
              Kiểm tra câu
            </button>
            ${draft.length > 0 ? `
              <button type="button" data-gw-act="chunk_reset" data-wkey="${escapeHtml(wKey)}"
                class="gw-btn px-3.5 py-2 rounded-xl bg-cream-sand hover:bg-[#E7DEC9] text-xs font-extrabold text-ink-700 transition">
                Xếp lại
              </button>
            ` : ""}
          </div>
        ` : `
          ${!isRight ? `
            <div class="px-4 py-2.5 rounded-xl bg-leaf-50 border border-leaf-500/40 text-sm font-bold text-leaf-600">
              ✓ Câu đúng: <span class="text-ink-900 font-extrabold">${escapeHtml(q.chunks.join(" "))}</span>
            </div>
          ` : ""}
          <div class="px-4 py-3 rounded-2xl text-sm font-semibold flex items-start gap-2.5 animate-fade-slide ${isRight ? "bg-leaf-50 text-leaf-600 border border-leaf-500/35" : "bg-rose-50 text-rose-800 border border-rose-200"}">
            <svg class="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true"><use href="#i-${isRight ? "check-circle-2" : "x-circle"}"/></svg>
            <span>${escapeHtml(q.explain)}</span>
          </div>
        `}
      </div>
    `;
  }

  // 4. AUDIO-FIRST CHECK (NGHE LOA CAM LỚN CHỌN TỪ / NGHĨA ĐÚNG)
  if (q.type === "audio_check") {
    const chosenText = answered ? q.options[savedAns.chosen] : "______";
    const slotCls = !answered
      ? "bg-honey-50 border-honey-400 text-honey-700"
      : isRight
      ? "bg-leaf-100 border-leaf-500 text-leaf-600"
      : "bg-rose-100 border-rose-400 text-rose-700 line-through";
    return `
      <div class="guided-widget space-y-4" data-wkey="${escapeHtml(wKey)}">
        <div class="text-xs font-extrabold uppercase tracking-wider text-honey-700 flex items-center gap-1.5">
          <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-headphones"/></svg>
          <span>${escapeHtml(q.prompt || "Nghe phát âm và chọn đáp án đúng:")}</span>
        </div>
        <div class="p-4 sm:p-5 rounded-2xl bg-[#FFFDF8] border border-[#E6DAC0] flex flex-col sm:flex-row sm:items-center gap-4">
          <div class="flex items-center gap-2 shrink-0">
            <button type="button" data-gw-speak="${escapeHtml(q.speak || q.speakWord || "")}" data-gw-rate="0.95"
              class="gw-speak-btn tactile-btn-honey w-12 h-12 rounded-2xl inline-flex items-center justify-center shrink-0" title="Nghe phát âm chuẩn">
              <svg class="w-5 h-5" aria-hidden="true"><use href="#i-volume-2"/></svg>
            </button>
            <button type="button" data-gw-speak="${escapeHtml(q.speakWord || q.speak || "")}" data-gw-rate="0.68"
              class="gw-speak-btn tactile-btn px-3 h-12 rounded-2xl text-xs font-extrabold text-ink-700 inline-flex items-center gap-1 shrink-0" title="Nghe chậm 0.7x">
              <svg class="w-4 h-4 text-leaf-600" aria-hidden="true"><use href="#i-turtle"/></svg> 0.7x
            </button>
          </div>
          <div class="text-[16px] sm:text-[17.5px] font-bold text-ink-900 leading-relaxed min-w-0">
            <span>${escapeHtml(q.before || "")}</span><span class="inline-block px-3 py-0.5 mx-1 rounded-xl border-2 font-extrabold transition ${slotCls}">${escapeHtml(chosenText)}</span>${answered && !isRight ? `<span class="inline-block px-2.5 py-0.5 mx-0.5 rounded-xl bg-leaf-100 border border-leaf-500 text-leaf-600 text-sm font-extrabold">✓ ${escapeHtml(q.options[q.answer])}</span>` : ""}<span>${escapeHtml(q.after || "")}</span>
          </div>
        </div>
        <div class="flex flex-wrap gap-2.5">
          ${q.options.map((opt, oi) => {
            let cls = "bg-white border-[#DDD0B3] text-ink-900 hover:border-honey-500 hover:bg-honey-50/70";
            if (answered) {
              if (oi === q.answer) cls = "bg-leaf-500 border-leaf-500 text-white shadow-sm";
              else if (oi === savedAns.chosen) cls = "bg-rose-500 border-rose-500 text-white";
              else cls = "bg-cream-bg border-cream-border text-ink-400 opacity-60";
            }
            return `
              <button type="button" data-gw-act="audio" data-wkey="${escapeHtml(wKey)}" data-opt="${oi}" ${answered ? "disabled" : ""}
                class="gw-btn px-4 sm:px-5 py-2.5 rounded-full border-2 text-sm sm:text-[15px] font-extrabold transition ${cls} ${answered ? "cursor-default" : "cursor-pointer active:scale-95"}">
                ${escapeHtml(opt)}
              </button>
            `;
          }).join("")}
        </div>
        ${answered ? `
          <div class="px-4 py-3 rounded-2xl text-sm font-semibold flex items-start gap-2.5 animate-fade-slide ${isRight ? "bg-leaf-50 text-leaf-600 border border-leaf-500/35" : "bg-rose-50 text-rose-800 border border-rose-200"}">
            <svg class="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true"><use href="#i-${isRight ? "check-circle-2" : "x-circle"}"/></svg>
            <span>${escapeHtml(q.explain)}</span>
          </div>
        ` : ""}
      </div>
    `;
  }
  return "";
}

function renderGuidedMicroLearningMarkup() {
  if (!uiState.guidedUiState.activeTrack) uiState.guidedUiState.activeTrack = "grammar";
  if (!uiState.guidedUiState.chunkDrafts) uiState.guidedUiState.chunkDrafts = {};
  const mod = getGuidedModule(uiState.activeTheoryUnit, uiState.guidedUiState.activeTrack);
  const st = getGuidedModState(mod.id);
  const totalSteps = mod.steps.length; // Final quiz is at index === totalSteps
  const totalStepsAll = totalSteps + 1; // Unified denominator (teaching steps + Final Quiz)
  if (st.stepIdx > totalSteps) st.stepIdx = totalSteps;
  if (st.stepIdx < 0) st.stepIdx = 0;

  const isFinalStep = st.stepIdx === totalSteps;
  const curStep = !isFinalStep ? mod.steps[st.stepIdx] : null;
  const trackMeta = [
    { key: "grammar", label: "1. Ngữ pháp", icon: "book-open-check", color: "honey" },
    { key: "vocab", label: "2. Từ vựng ngữ cảnh", icon: "languages", color: "leaf" },
    { key: "structure", label: "3. Cấu trúc câu", icon: "puzzle", color: "purple" }
  ];

  // Count completed overall across 30 modules
  const totalModsDone = db.GUIDED_MODULES.filter(m => appState.guidedProgress?.[m.id]?.completed).length;

  // Build right-column card content
  let rightCardHtml = "";
  if (!isFinalStep && curStep) {
    const miniKey = `${mod.id}::mini::${st.stepIdx}`;
    const miniAns = st.miniAnswers?.[st.stepIdx] || null;
    const needsMini = !!curStep.miniCheck && !(miniAns && miniAns.answered);
    const isLastTeaching = st.stepIdx === totalSteps - 1;

    rightCardHtml = `
      <div class="paper-card p-6 sm:p-9 space-y-6 animate-fade-slide">
        <!-- 1. Small Step Label -->
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span id="guidedStepBadge" class="px-3 py-1 rounded-full bg-honey-100 text-honey-700 text-xs font-extrabold tracking-wide">
            Bước ${st.stepIdx + 1}/${totalStepsAll} • ${escapeHtml(curStep.label)}
          </span>
          <span class="text-xs font-bold text-ink-400">Unit ${mod.unit} • ${escapeHtml(mod.title)}</span>
        </div>

        <!-- 2. Large Clean Title -->
        <h2 class="text-2xl sm:text-[30px] font-extrabold text-ink-900 tracking-tight leading-snug">
          ${escapeHtml(curStep.heading)}
        </h2>

        <!-- 3. 2-3 Everyday Vietnamese Sentences -->
        <p class="text-[15.5px] sm:text-[16.5px] text-ink-700 leading-[1.78] font-medium">
          ${escapeHtml(curStep.explain)}
        </p>

        <!-- 4. Standardized Examples List (Warm Orange Speaker + Underlined Grammar + Gray VI) -->
        ${curStep.examples && curStep.examples.length ? `
          <div class="pt-1">
            <div class="text-[11px] font-extrabold uppercase tracking-wider text-ink-400 mb-2">Ví dụ minh họa (bấm loa để nghe)</div>
            <div class="divide-y divide-[#EDE4D2] border-t border-b border-[#EDE4D2]">
              ${curStep.examples.map(ex => `
                <div class="py-3.5 flex items-start gap-3.5">
                  <button type="button" data-gw-speak="${escapeHtml(ex.speak || "")}" data-gw-rate="0.94"
                    class="gw-speak-btn w-9 h-9 rounded-full bg-honey-50 hover:bg-honey-100 border border-honey-200/80 text-honey-600 inline-flex items-center justify-center shrink-0 mt-0.5 transition" title="Nghe phát âm câu ví dụ">
                    <svg class="w-4 h-4" aria-hidden="true"><use href="#i-volume-2"/></svg>
                  </button>
                  <div class="min-w-0 space-y-0.5">
                    <div class="text-[16px] sm:text-[17px] font-bold text-ink-900 leading-relaxed whitespace-pre-line guided-prose">${sanitizeGuidedMarkup(ex.en)}</div>
                    <div class="text-sm text-ink-500 leading-relaxed">${escapeHtml(ex.vi)}</div>
                  </div>
                </div>
              `).join("")}
            </div>
          </div>
        ` : ""}

        <!-- Optional Inline Mini-Check Practice -->
        ${curStep.miniCheck ? `
          <div class="pt-3 border-t border-dashed border-[#E2D6BE]">
            ${renderGuidedWidget(curStep.miniCheck, miniKey, miniAns, false)}
          </div>
        ` : ""}

        <!-- Single Primary Continue Button (Enter) -->
        <div class="flex items-center justify-between gap-3 pt-4 border-t border-cream-border/80">
          ${st.stepIdx > 0 ? `
            <button type="button" id="guidedPrevStepBtn" class="px-4 py-2.5 rounded-2xl text-sm font-bold text-ink-500 hover:text-ink-900 hover:bg-cream-sand/60 transition">
              ← Bước trước
            </button>
          ` : `<span></span>`}

          <button type="button" id="guidedContinueBtn" ${needsMini ? "disabled" : ""}
            class="px-6 py-3 rounded-2xl text-sm sm:text-base font-extrabold inline-flex items-center gap-2 transition ${
              needsMini
                ? "bg-[#E5E0D5] text-[#5B554A] border border-[#CBC2B0] cursor-not-allowed shadow-none"
                : "tactile-btn-honey"
            }">
            <span>${needsMini ? "Trả lời câu thực hành để đi tiếp" : isLastTeaching ? "Vào Kiểm tra cuối (5 câu)" : "Tiếp tục"}</span>
            ${!needsMini ? `<span class="keycap !bg-white/20 !border-white/40 !text-white">↵</span>` : ""}
          </button>
        </div>
      </div>
    `;
  } else {
    // FINAL QUIZ: 5 QUESTIONS, ZERO HINTS, ZERO THEORY BOX!
    const fQuiz = mod.finalQuiz || [];
    const answeredCount = fQuiz.filter((_, i) => st.finalAnswers?.[i]?.answered).length;
    const correctCount = fQuiz.filter((_, i) => st.finalAnswers?.[i]?.correct).length;
    const showSummary = uiState.guidedUiState.finalIdx >= fQuiz.length || (answeredCount === fQuiz.length && uiState.guidedUiState.finalIdx === fQuiz.length);

    if (showSummary) {
      const passed = correctCount >= 4;
      const trackOrder = ["grammar", "vocab", "structure"];
      const nextTrackIdx = trackOrder.indexOf(mod.track) + 1;
      const nextMod = nextTrackIdx < trackOrder.length
        ? getGuidedModule(mod.unit, trackOrder[nextTrackIdx])
        : (mod.unit < 10 ? getGuidedModule(mod.unit + 1, "grammar") : null);

      rightCardHtml = `
        <div class="paper-card p-6 sm:p-9 space-y-6 animate-fade-slide">
          <div class="text-center space-y-3 py-2">
            <div class="w-16 h-16 rounded-full mx-auto flex items-center justify-center ${passed ? "bg-leaf-100 text-leaf-600" : "bg-honey-100 text-honey-700"}">
              <svg class="w-8 h-8" aria-hidden="true"><use href="#i-${passed ? "trophy" : "rotate-cw"}"/></svg>
            </div>
            <span class="inline-block px-3.5 py-1 rounded-full text-xs font-extrabold uppercase ${passed ? "bg-leaf-100 text-leaf-600" : "bg-honey-100 text-honey-700"}">
              Kết quả Kiểm tra cuối • ${escapeHtml(mod.title)}
            </span>
            <h2 class="text-3xl sm:text-4xl font-extrabold text-ink-900">${correctCount}/${fQuiz.length} câu đúng</h2>
            <p class="text-sm sm:text-base text-ink-600 max-w-lg mx-auto">
              ${passed ? "Xuất sắc! Bạn đã nắm chắc chặng này mà không cần nhìn gợi ý." : "Bạn đã nắm được phần lớn kiến thức — hãy xem nhanh câu sai và thử lại để đạt 4–5/5 nhé!"}
            </p>
          </div>

          <div class="divide-y divide-[#ECE3D0] border-t border-b border-[#ECE3D0]">
            ${fQuiz.map((q, qi) => {
              const a = st.finalAnswers?.[qi];
              const ok = !!(a && a.correct);
              return `
                <div class="py-3 flex items-start gap-3 text-sm">
                  <span class="w-6 h-6 rounded-full text-xs font-extrabold inline-flex items-center justify-center shrink-0 mt-0.5 ${ok ? "bg-leaf-500 text-white" : "bg-rose-500 text-white"}">${ok ? "✓" : "✗"}</span>
                  <div class="min-w-0">
                    <div class="font-bold text-ink-900">Câu ${qi + 1}: ${escapeHtml(q.explain)}</div>
                  </div>
                </div>
              `;
            }).join("")}
          </div>

          <div class="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button type="button" id="guidedRetryFinalBtn" class="tactile-btn px-5 py-2.5 rounded-2xl text-sm font-extrabold text-ink-900 inline-flex items-center gap-1.5">
              <svg class="w-4 h-4" aria-hidden="true"><use href="#i-rotate-ccw"/></svg> Làm lại 5 câu
            </button>
            ${nextMod ? `
              <button type="button" id="guidedNextModuleBtn" data-next-unit="${nextMod.unit}" data-next-track="${nextMod.track}"
                class="tactile-btn-honey px-6 py-3 rounded-2xl text-sm sm:text-base font-extrabold inline-flex items-center gap-2">
                <span>Học tiếp: U${nextMod.unit} • ${escapeHtml(nextMod.title)}</span>
                <span class="keycap !bg-white/20 !border-white/40 !text-white">↵</span>
              </button>
            ` : ""}
          </div>
        </div>
      `;
    } else {
      const fIdx = Math.max(0, Math.min(fQuiz.length - 1, uiState.guidedUiState.finalIdx));
      const fQ = fQuiz[fIdx];
      const fKey = `${mod.id}::final::${fIdx}`;
      const fAns = st.finalAnswers?.[fIdx] || null;
      const isAnswered = !!(fAns && fAns.answered);

      rightCardHtml = `
        <div class="paper-card p-6 sm:p-9 space-y-6 animate-fade-slide">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span id="guidedStepBadge" class="px-3 py-1 rounded-full bg-ink-900 text-white text-xs font-extrabold">
              Bước ${totalStepsAll}/${totalStepsAll} • Kiểm tra cuối • Câu ${fIdx + 1}/${fQuiz.length} (Không gợi ý)
            </span>
            <div class="flex items-center gap-1.5">
              ${fQuiz.map((_, qi) => {
                const qa = st.finalAnswers?.[qi];
                let dotCls = "bg-cream-sand border-cream-border text-ink-500";
                if (qa?.answered) dotCls = qa.correct ? "bg-leaf-500 border-leaf-500 text-white" : "bg-rose-500 border-rose-500 text-white";
                if (qi === fIdx) dotCls += " ring-2 ring-honey-500 ring-offset-1";
                return `<button type="button" data-jump-fidx="${qi}" class="gw-fjump-btn w-7 h-7 rounded-full border text-[11px] font-extrabold transition ${dotCls}">${qi + 1}</button>`;
              }).join("")}
            </div>
          </div>

          ${renderGuidedWidget(fQ, fKey, fAns, true)}

          <div class="flex items-center justify-between gap-3 pt-4 border-t border-cream-border/80">
            <button type="button" id="guidedBackToStepsBtn" class="px-3.5 py-2 rounded-xl text-xs font-bold text-ink-500 hover:text-ink-900 hover:bg-cream-sand/60 transition">
              ← Xem lại bài học
            </button>
            <button type="button" id="guidedFinalNextBtn" ${!isAnswered ? "disabled" : ""}
              class="px-6 py-3 rounded-2xl text-sm sm:text-base font-extrabold inline-flex items-center gap-2 transition ${
                !isAnswered
                  ? "bg-[#E5E0D5] text-[#5B554A] border border-[#CBC2B0] cursor-not-allowed shadow-none"
                  : "tactile-btn-honey"
              }">
              <span>${fIdx < fQuiz.length - 1 ? "Câu tiếp theo" : "Xem kết quả 5/5"}</span>
              ${isAnswered ? `<span class="keycap !bg-white/20 !border-white/40 !text-white">↵</span>` : ""}
            </button>
          </div>
        </div>
      `;
    }
  }

  return `
    <div class="space-y-5 animate-fade-slide">
      <!-- Compact Unit 1-10 Strip + 3 Track Switcher (Grammar / Vocab / Structure) -->
      <div class="bg-[#FCFBF7] rounded-3xl border border-cream-border p-4 sm:p-5 shadow-nyan-sm space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-ink-800">
            <span class="px-2.5 py-1 rounded-xl bg-honey-100 text-honey-700">30 bài học từng bước</span>
            <span class="text-ink-500 font-bold">Đã xong <strong class="text-leaf-600">${totalModsDone}/${db.GUIDED_MODULES.length}</strong> bài</span>
          </div>
          <span class="text-xs font-bold text-ink-400">Nhấn Enter (↵) để chuyển bước nhanh</span>
        </div>

        <!-- 10 Unit Pills -->
        <div class="flex items-center gap-1.5 overflow-x-auto pb-1 custom-scroll">
          ${db.THEORY_UNITS.map(u => {
            const active = u.unit === uiState.activeTheoryUnit;
            const comp = getGuidedUnitCompletion(u.unit);
            return `
              <button type="button" data-gunit="${u.unit}" class="guided-unit-btn shrink-0 px-3.5 py-2 rounded-2xl text-xs font-extrabold border transition flex items-center gap-1.5 ${
                active ? "bg-honey-500 text-white border-honey-500 shadow-sm" : "bg-white text-ink-700 border-cream-border hover:bg-honey-50"
              }">
                <span>Unit ${u.unit}</span>
                ${comp.done > 0 ? `<span class="text-[10px] px-1.5 py-0.5 rounded-full ${active ? "bg-white/25 text-white" : comp.done === comp.total ? "bg-leaf-100 text-leaf-600" : "bg-honey-50 text-honey-700"}">${comp.done}/${comp.total}</span>` : ""}
              </button>
            `;
          }).join("")}
        </div>

        <!-- 3 Tracks for Active Unit: Grammar | Vocab | Structure -->
        <div class="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          ${trackMeta.map(tm => {
            const m = getGuidedModule(uiState.activeTheoryUnit, tm.key);
            const ms = getGuidedModState(m.id);
            const active = uiState.guidedUiState.activeTrack === tm.key;
            const ringCls = active
              ? (tm.key === "grammar" ? "bg-honey-50 border-honey-500 ring-2 ring-honey-400/25" : tm.key === "vocab" ? "bg-leaf-50 border-leaf-500 ring-2 ring-leaf-500/20" : "bg-[#F5F1FB] border-[#6D56AD] ring-2 ring-[#6D56AD]/20")
              : "bg-white border-cream-border hover:border-[#D6C5A0]";
            return `
              <button type="button" data-gtrack="${tm.key}" class="guided-track-btn text-left p-3.5 rounded-2xl border-2 transition space-y-1 ${ringCls}">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-[11px] font-extrabold uppercase tracking-wider ${active ? "text-ink-900" : "text-ink-500"} flex items-center gap-1.5">
                    <svg class="w-3.5 h-3.5 ${tm.key === "grammar" ? "text-honey-600" : tm.key === "vocab" ? "text-leaf-600" : "text-[#6D56AD]"}" aria-hidden="true"><use href="#i-${tm.icon}"/></svg>
                    ${tm.label}
                  </span>
                  ${ms.completed
                    ? `<span class="px-2 py-0.5 rounded-full bg-leaf-100 text-leaf-600 text-[10px] font-extrabold">✓ ${ms.finalBestScore}/5</span>`
                    : `<span class="text-[10px] font-bold text-ink-400">Bước ${Math.min(ms.stepIdx + 1, m.steps.length + 1)}/${m.steps.length + 1}</span>`}
                </div>
                <div class="font-extrabold text-sm text-ink-900 truncate">${escapeHtml(m.title)}</div>
              </button>
            `;
          }).join("")}
        </div>
      </div>

      <!-- 2-COLUMN STEPPED MICRO-LEARNING CANVAS -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <!-- Mobile Compact Stepper Strip -->
        <div class="lg:hidden flex items-center gap-1.5 overflow-x-auto pb-1 custom-scroll">
          ${mod.steps.map((s, si) => {
            const done = (st.completedSteps || []).includes(si);
            const active = st.stepIdx === si;
            return `
              <button type="button" data-gstep="${si}" class="guided-step-btn shrink-0 px-3 py-1.5 rounded-full text-xs font-extrabold border transition flex items-center gap-1.5 ${
                active ? "bg-honey-500 text-white border-honey-500" : done ? "bg-leaf-50 text-leaf-600 border-leaf-500/40" : "bg-white text-ink-600 border-cream-border"
              }">
                <span>${done && !active ? "✓" : si + 1}</span>
                <span>${escapeHtml(s.label)}</span>
              </button>
            `;
          }).join("")}
          <button type="button" data-gstep="${totalSteps}" class="guided-step-btn shrink-0 px-3 py-1.5 rounded-full text-xs font-extrabold border transition flex items-center gap-1.5 ${
            isFinalStep ? "bg-ink-900 text-white border-ink-900" : st.completed ? "bg-leaf-50 text-leaf-600 border-leaf-500/40" : "bg-white text-ink-600 border-cream-border"
          }">
            <span>${st.completed ? "✓" : "★"}</span>
            <span>Kiểm tra (5 câu)</span>
          </button>
        </div>

        <!-- Desktop Left Progress Stepper Sidebar -->
        <aside class="hidden lg:block lg:col-span-4 xl:col-span-4 lg:sticky lg:top-24">
          <div class="bg-[#FCFBF7] rounded-3xl border border-cream-border p-4 shadow-nyan-sm space-y-3">
            <div class="px-2 pb-2 border-b border-dashed border-cream-border">
              <div class="text-[11px] font-extrabold uppercase tracking-wider text-ink-400">Tiến độ bài học (${totalStepsAll} bước)</div>
              <div class="font-extrabold text-sm text-ink-900 mt-0.5 leading-snug">${escapeHtml(mod.title)}</div>
            </div>

            <div class="space-y-1">
              ${mod.steps.map((s, si) => {
                const done = (st.completedSteps || []).includes(si);
                const active = st.stepIdx === si;
                const dotCls = active
                  ? "bg-honey-500 border-honey-500 text-white ring-4 ring-honey-100"
                  : done
                  ? "bg-leaf-500 border-leaf-500 text-white"
                  : "bg-white border-[#D6C8AC] text-ink-500";
                return `
                  <button type="button" data-gstep="${si}" class="guided-step-btn w-full text-left px-2.5 py-2.5 rounded-2xl transition flex items-start gap-2.5 ${
                    active ? "bg-honey-50/90 text-ink-900 font-extrabold" : "hover:bg-cream-sand/60 text-ink-700 font-semibold"
                  }">
                    <span class="w-6 h-6 rounded-full border-2 text-[11px] font-extrabold inline-flex items-center justify-center shrink-0 mt-0.5 transition ${dotCls}">
                      ${done && !active ? "✓" : si + 1}
                    </span>
                    <span class="text-[13px] leading-snug break-words flex-1">${escapeHtml(s.label)}</span>
                    ${s.miniCheck ? `<span class="text-[10px] font-bold mt-1 shrink-0 ${st.miniAnswers?.[si]?.answered ? "text-leaf-600" : "text-ink-400"}">●</span>` : ""}
                  </button>
                `;
              }).join("")}

              <div class="pt-1.5 mt-1.5 border-t border-dashed border-cream-border">
                <button type="button" data-gstep="${totalSteps}" class="guided-step-btn w-full text-left px-2.5 py-2.5 rounded-2xl transition flex items-start gap-2.5 ${
                  isFinalStep ? "bg-ink-900 text-white font-extrabold shadow-sm" : "hover:bg-cream-sand/60 text-ink-800 font-bold"
                }">
                  <span class="w-6 h-6 rounded-full border-2 text-[11px] font-extrabold inline-flex items-center justify-center shrink-0 mt-0.5 ${
                    isFinalStep ? "bg-honey-500 border-honey-500 text-white" : st.completed ? "bg-leaf-500 border-leaf-500 text-white" : "bg-white border-ink-400 text-ink-600"
                  }">${st.completed ? "✓" : totalStepsAll}</span>
                  <div class="min-w-0 flex-1">
                    <div class="text-[13px] leading-snug">Kiểm tra cuối</div>
                    <div class="text-[11px] ${isFinalStep ? "text-white/75" : "text-ink-400"} font-medium">5 câu • Không gợi ý</div>
                  </div>
                </button>
              </div>
            </div>
          </div>
        </aside>

        <!-- Right Spacious Single-Card Micro-Learning View -->
        <div class="lg:col-span-8 xl:col-span-8 min-w-0">
          ${rightCardHtml}
        </div>
      </div>
    </div>
  `;
}

export function advanceGuidedContinue() {
  const mod = getGuidedModule(uiState.activeTheoryUnit, uiState.guidedUiState.activeTrack);
  const st = getGuidedModState(mod.id);
  const totalSteps = mod.steps.length;

  if (st.stepIdx < totalSteps) {
    const curStep = mod.steps[st.stepIdx];
    if (curStep.miniCheck && !st.miniAnswers?.[st.stepIdx]?.answered) return;
    if (!st.completedSteps.includes(st.stepIdx)) st.completedSteps.push(st.stepIdx);
    st.stepIdx += 1;
    if (st.stepIdx === totalSteps) {
      // Entering Final Quiz -> find first unanswered or 0
      const firstOpen = (mod.finalQuiz || []).findIndex((_, i) => !st.finalAnswers?.[i]?.answered);
      uiState.guidedUiState.finalIdx = firstOpen >= 0 ? firstOpen : (mod.finalQuiz || []).length;
    }
    playFlipSound();
    touchStreak();
    saveState();
    renderTheory();
  } else {
    // Inside Final Quiz
    const fQuiz = mod.finalQuiz || [];
    if (uiState.guidedUiState.finalIdx < fQuiz.length) {
      if (!st.finalAnswers?.[uiState.guidedUiState.finalIdx]?.answered) return;
      uiState.guidedUiState.finalIdx += 1;
      if (uiState.guidedUiState.finalIdx >= fQuiz.length) {
        const correctCnt = fQuiz.filter((_, i) => st.finalAnswers?.[i]?.correct).length;
        st.finalBestScore = Math.max(st.finalBestScore || 0, correctCnt);
        st.completed = true;
        playStageCompleteSound();
        touchStreak();
        saveState();
      } else {
        playFlipSound();
      }
      renderTheory();
    } else {
      const nextBtn = document.getElementById("guidedNextModuleBtn");
      if (nextBtn) nextBtn.click();
    }
  }
}

function bindGuidedEvents(el) {
  if (!uiState.guidedUiState.activeTrack) uiState.guidedUiState.activeTrack = "grammar";
  if (!uiState.guidedUiState.chunkDrafts) uiState.guidedUiState.chunkDrafts = {};
  const mod = getGuidedModule(uiState.activeTheoryUnit, uiState.guidedUiState.activeTrack);
  const st = getGuidedModState(mod.id);

  el.querySelectorAll(".guided-unit-btn").forEach(btn => btn.addEventListener("click", () => {
    uiState.activeTheoryUnit = Number(btn.dataset.gunit);
    uiState.guidedUiState.finalIdx = 0;
    playKeyClick();
    renderTheory();
  }));

  el.querySelectorAll(".guided-track-btn").forEach(btn => btn.addEventListener("click", () => {
    uiState.guidedUiState.activeTrack = btn.dataset.gtrack;
    uiState.guidedUiState.finalIdx = 0;
    playKeyClick();
    renderTheory();
  }));

  el.querySelectorAll(".guided-step-btn").forEach(btn => btn.addEventListener("click", () => {
    st.stepIdx = Number(btn.dataset.gstep);
    if (st.stepIdx === mod.steps.length) {
      const firstOpen = (mod.finalQuiz || []).findIndex((_, i) => !st.finalAnswers?.[i]?.answered);
      uiState.guidedUiState.finalIdx = firstOpen >= 0 ? firstOpen : 0;
    }
    saveState();
    playFlipSound();
    renderTheory();
  }));

  el.querySelectorAll(".gw-speak-btn").forEach(btn => btn.addEventListener("click", () => {
    const rate = btn.dataset.gwRate ? Number(btn.dataset.gwRate) : undefined;
    speakEnglish(btn.dataset.gwSpeak, appState.accent, rate);
  }));

  const resolveWidgetTarget = (wKey) => {
    const parts = wKey.split("::");
    const kind = parts[1]; // "mini" | "final"
    const idx = Number(parts[2]);
    const q = kind === "mini" ? mod.steps[idx]?.miniCheck : mod.finalQuiz?.[idx];
    return { kind, idx, q };
  };

  const commitAnswer = (kind, idx, record) => {
    if (kind === "mini") {
      if (!st.miniAnswers) st.miniAnswers = {};
      st.miniAnswers[idx] = record;
      if (!st.completedSteps.includes(idx)) st.completedSteps.push(idx);
    } else {
      if (!st.finalAnswers) st.finalAnswers = {};
      st.finalAnswers[idx] = record;
    }
    if (record.correct) playCorrectSound();
    else playWrongSound();
    touchStreak();
    saveState();
    renderTheory();
  };

  el.querySelectorAll(".gw-btn").forEach(btn => btn.addEventListener("click", () => {
    const act = btn.dataset.gwAct;
    const wKey = btn.dataset.wkey;
    const { kind, idx, q } = resolveWidgetTarget(wKey);
    if (!q) return;

    if (act === "inline" || act === "contrast" || act === "audio" || act === "mcq_block") {
      const opt = Number(btn.dataset.opt);
      commitAnswer(kind, idx, { answered: true, chosen: opt, correct: opt === q.answer });
    } else if (act === "chunk_add") {
      const cidx = Number(btn.dataset.cidx);
      if (!uiState.guidedUiState.chunkDrafts[wKey]) uiState.guidedUiState.chunkDrafts[wKey] = [];
      if (!uiState.guidedUiState.chunkDrafts[wKey].includes(cidx)) {
        uiState.guidedUiState.chunkDrafts[wKey].push(cidx);
        playKeyClick("a");
        renderTheory();
      }
    } else if (act === "chunk_remove") {
      const pos = Number(btn.dataset.pos);
      if (uiState.guidedUiState.chunkDrafts[wKey]) {
        uiState.guidedUiState.chunkDrafts[wKey].splice(pos, 1);
        playKeyClick("Backspace");
        renderTheory();
      }
    } else if (act === "chunk_reset") {
      uiState.guidedUiState.chunkDrafts[wKey] = [];
      playKeyClick("Backspace");
      renderTheory();
    } else if (act === "chunk_submit") {
      const draft = uiState.guidedUiState.chunkDrafts[wKey] || [];
      if (draft.length !== q.chunks.length) return;
      const built = draft.map(i => q.chunks[i]).join(" ").trim();
      const target = q.chunks.join(" ").trim();
      const ok = normalizeSentence(built) === normalizeSentence(target);
      commitAnswer(kind, idx, { answered: true, pickedOrder: draft.slice(), correct: ok });
    }
  }));

  el.querySelectorAll(".gw-fjump-btn").forEach(btn => btn.addEventListener("click", () => {
    uiState.guidedUiState.finalIdx = Number(btn.dataset.jumpFidx);
    renderTheory();
  }));

  const prevBtn = document.getElementById("guidedPrevStepBtn");
  if (prevBtn) prevBtn.addEventListener("click", () => {
    if (st.stepIdx > 0) {
      st.stepIdx -= 1;
      saveState();
      playFlipSound();
      renderTheory();
    }
  });

  const contBtn = document.getElementById("guidedContinueBtn");
  if (contBtn) contBtn.addEventListener("click", advanceGuidedContinue);

  const fNextBtn = document.getElementById("guidedFinalNextBtn");
  if (fNextBtn) fNextBtn.addEventListener("click", advanceGuidedContinue);

  const backSteps = document.getElementById("guidedBackToStepsBtn");
  if (backSteps) backSteps.addEventListener("click", () => {
    st.stepIdx = 0;
    saveState();
    renderTheory();
  });

  const retryFinal = document.getElementById("guidedRetryFinalBtn");
  if (retryFinal) retryFinal.addEventListener("click", () => {
    st.finalAnswers = {};
    uiState.guidedUiState.finalIdx = 0;
    Object.keys(uiState.guidedUiState.chunkDrafts).forEach(k => { if (k.startsWith(`${mod.id}::final::`)) delete uiState.guidedUiState.chunkDrafts[k]; });
    saveState();
    playFlipSound();
    renderTheory();
  });

  const nextModBtn = document.getElementById("guidedNextModuleBtn");
  if (nextModBtn) nextModBtn.addEventListener("click", () => {
    uiState.activeTheoryUnit = Number(nextModBtn.dataset.nextUnit);
    uiState.guidedUiState.activeTrack = nextModBtn.dataset.nextTrack;
    uiState.guidedUiState.finalIdx = 0;
    playFlipSound();
    renderTheory();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
}


export function renderTheory() {
  if (!db.WORKBOOK_UNITS?.length || !db.THEORY_UNITS?.length) {
    const el = document.getElementById("view-theory");
    if (el) el.innerHTML = `<div class="p-10 text-center text-sm font-bold text-stone-500">Đang tải Lý thuyết &amp; Thực hành PEN301...</div>`;
    ensureDatasets(["workbook", "theory"]).then(() => renderTheory());
    return;
  }
  renderWorkbookView();
}

export function renderTheoryLegacy() {
  const el = document.getElementById("view-theory");
  const currentObj = db.THEORY_UNITS.find(u => u.unit === uiState.activeTheoryUnit) || db.THEORY_UNITS[0];
  const q = uiState.theorySearch.trim().toLowerCase();
  if (!["core", "comm", "writing", "vocab", "all"].includes(uiState.theorySubTab)) uiState.theorySubTab = "core";

  let mainContentHtml = "";

  if (uiState.theoryViewMode === "guided" && !q) {
    if (!db.GUIDED_MODULES.length) {
      mainContentHtml = '<div class="paper-card p-10 text-center text-sm font-bold text-ink-500">Đang tải 30 bài học từng bước...</div>';
      ensureDatasets(["guided"]).then(() => renderTheory());
    } else {
      mainContentHtml = renderGuidedMicroLearningMarkup();
    }
  } else if (uiState.theoryViewMode === "cheatsheet") {
    mainContentHtml = renderCheatsheetMarkup();
  } else if (uiState.theoryViewMode === "allsheet" || q) {
    const hasPlainMatch = (val) => stripHtml(val).toLowerCase().includes(q);
    const matchedUnits = db.THEORY_UNITS.filter(u =>
      !q ||
      hasPlainMatch(u.title) ||
      hasPlainMatch(u.subtitle) ||
      u.traps.some(hasPlainMatch) ||
      (u.quickFormulas || []).some(hasPlainMatch) ||
      [...(u.speaking || []), ...(u.softSkill || []), ...(u.pronunciation || []), ...(u.writingTip || [])].some(hasPlainMatch) ||
      u.grammar.some(g => hasPlainMatch(g.heading) || (g.formula && hasPlainMatch(g.formula)) || g.points.some(hasPlainMatch))
    );
    const matchedVocab = q ? getAllVocabCards().filter(v => v.en.toLowerCase().includes(q) || v.vi.toLowerCase().includes(q) || (v.cat || "").toLowerCase().includes(q)) : [];
    mainContentHtml = `
      <div class="space-y-5 animate-fade-slide">
        ${q ? `
          <div class="paper-card p-6 space-y-4 mt-2">
            <div class="flex items-center justify-between gap-2">
              <h2 class="font-extrabold text-ink-900 text-lg">Kết quả cho "<span class="text-honey-600">${escapeHtml(uiState.theorySearch)}</span>" (${matchedUnits.length} Unit • ${matchedVocab.length} từ vựng)</h2>
              <button id="clearTheorySearchBtn" type="button" class="text-sm font-bold text-honey-600 hover:underline shrink-0">Xóa từ khóa</button>
            </div>
            ${matchedVocab.length > 0 ? `
              <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                ${matchedVocab.map(v => `
                  <div class="p-3.5 rounded-2xl border border-cream-border bg-white flex items-center justify-between gap-2">
                    <div class="min-w-0">
                      <div class="font-extrabold text-ink-900 text-base">${escapeHtml(v.en)} <span class="text-xs font-mono text-honey-700 font-semibold">${escapeHtml(v.ipa)}</span></div>
                      <div class="text-sm font-bold text-leaf-600">${escapeHtml(v.vi)}</div>
                    </div>
                    <button type="button" data-speak="${escapeHtml(v.en)}" class="speak-btn p-2 rounded-full bg-honey-50 text-honey-600 hover:bg-honey-100 shrink-0"><svg class="w-4 h-4" aria-hidden="true"><use href="#i-volume-2"/></svg></button>
                  </div>
                `).join("")}
              </div>
            ` : ''}
          </div>
        ` : ''}
        ${matchedUnits.map(u => `<div class="paper-card p-5 sm:p-8 mt-4">${buildTheoryUnitMarkup(u, false, "all")}</div>`).join("") || `<div class="paper-card p-10 text-center text-ink-500">Không tìm thấy nội dung phù hợp.</div>`}
      </div>
    `;
  } else {
    mainContentHtml = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <!-- Mobile Horizontal Compact Unit Strip -->
        <div class="lg:hidden flex items-center gap-2 overflow-x-auto pb-1.5 custom-scroll -mx-1 px-1">
          ${db.THEORY_UNITS.map(u => {
            const active = u.unit === currentObj.unit;
            return `
              <button type="button" data-tunit="${u.unit}" class="theory-unit-btn shrink-0 px-3.5 py-2 rounded-2xl text-xs font-extrabold border transition flex items-center gap-1.5 ${
                active ? 'bg-honey-500 text-white border-honey-500 shadow-sm' : 'bg-white text-ink-700 border-cream-border hover:bg-honey-50'
              }">
                <span>Unit ${u.unit}</span>
              </button>
            `;
          }).join("")}
        </div>

        <!-- Desktop Left Sticky 10-Unit Sidebar -->
        <aside class="hidden lg:block lg:col-span-3 lg:sticky lg:top-24">
          <div class="bg-white rounded-[26px] border border-cream-border p-3 shadow-nyan-sm space-y-1">
            <div class="px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-ink-400">Danh mục 10 Unit</div>
            ${db.THEORY_UNITS.map(u => {
              const active = u.unit === currentObj.unit;
              const hasNote = !!(appState.theoryNotes && appState.theoryNotes[u.unit]?.trim());
              return `
                <button type="button" data-tunit="${u.unit}" class="theory-unit-btn w-full text-left px-3 py-2.5 rounded-2xl transition flex items-center gap-2.5 ${
                  active ? 'bg-honey-500 text-white font-extrabold shadow-sm' : 'text-ink-700 hover:bg-cream-sand/70 font-semibold'
                }">
                  <span class="w-7 h-7 rounded-xl text-xs font-extrabold inline-flex items-center justify-center shrink-0 tabular-nums ${
                    active ? 'bg-white/25 text-white' : 'bg-skysoft-50 text-skysoft-600 border border-skysoft-100'
                  }">${u.unit}</span>
                  <span class="text-[13.5px] truncate flex-1">${u.title}</span>
                  ${hasNote ? `<span title="Có ghi chú cá nhân" class="w-2 h-2 rounded-full shrink-0 ${active ? 'bg-white' : 'bg-honey-500'}"></span>` : ''}
                </button>
              `;
            }).join("")}
          </div>
        </aside>

        <!-- Right Spacious Academic Notebook Sheet -->
        <div class="lg:col-span-9 min-w-0 space-y-4">
          ${(() => {
            const unitNodes = (db.KNOWLEDGE_GRAPH?.nodes || []).filter(n => n.unit === currentObj.unit);
            if (!unitNodes.length) return "";
            return `
              <div class="bento-card px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
                <div class="flex flex-wrap items-center gap-1.5 min-w-0">
                  <span class="text-[11px] font-extrabold uppercase tracking-wider text-skysoft-600 inline-flex items-center gap-1 mr-1 shrink-0">
                    <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-git-branch"/></svg> Cây nhanh U${currentObj.unit}:
                  </span>
                  ${unitNodes.map(n => `
                    <button type="button" data-theory-mm-node="${escapeHtml(n.id)}" class="theory-mm-node-btn min-h-[30px] px-2.5 py-0.5 rounded-full bg-skysoft-50 hover:bg-skysoft-600 hover:text-white border border-skysoft-100 text-[11.5px] font-extrabold text-skysoft-600 transition">
                      ${escapeHtml(n.shortLabel)}
                    </button>
                  `).join("")}
                </div>
                <button type="button" data-theory-mm-unit="${currentObj.unit}" class="theory-mm-open-btn text-xs font-extrabold text-honey-700 hover:underline whitespace-nowrap shrink-0">
                  Mở Sơ đồ tư duy →
                </button>
              </div>
            `;
          })()}

          <div class="flex flex-wrap items-center gap-2 bg-white p-2 rounded-2xl border border-cream-border shadow-xs">
            ${[
              ["core", "Công thức, Ngữ pháp & Bẫy thi"],
              ["comm", "Giao tiếp & Phát âm"],
              ["writing", "Kỹ năng Viết"],
              ["vocab", "Từ vựng IPA"],
              ["all", "Xem trọn bài"]
            ].map(([val, lbl]) => `
              <button type="button" data-tsub="${val}" class="tsub-btn min-h-[38px] px-3.5 py-2 rounded-xl text-xs sm:text-[13.5px] font-extrabold transition ${
                uiState.theorySubTab === val ? 'bg-ink-900 text-white shadow-sm' : 'text-ink-700 hover:bg-cream-sand/70'
              }">${lbl}</button>
            `).join("")}
          </div>

          <div class="paper-card p-5 sm:p-8 mt-2 overflow-hidden">
            ${buildTheoryUnitMarkup(currentObj, false, uiState.theorySubTab)}
          </div>
        </div>
      </div>
    `;
  }

  el.innerHTML = `
    <div class="space-y-5">
      <div class="studio-page-header">
        <div>
          <h1 class="text-2xl sm:text-3xl font-extrabold text-ink-900 tracking-tight">Giáo trình &amp; <span class="italic text-honey-500">Sổ tay Lý thuyết.</span></h1>
          <p class="text-xs sm:text-sm text-ink-600 mt-1 leading-relaxed">Trọn bộ <strong>Connectivity 2 (Unit 1–10)</strong> trình bày rõ <span class="hl-yellow">Công thức câu</span>, ngữ pháp mở rộng, <span class="hl-green">✓ Mẫu đúng</span>, <span class="hl-rose">✗ Bẫy thi</span> &amp; ghi chú cá nhân.</p>
        </div>
        <div class="relative w-full lg:w-72">
          <svg class="w-4 h-4 text-ink-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true"><use href="#i-search"/></svg>
          <input id="theorySearchInput" type="text" value="${escapeHtml(uiState.theorySearch)}" placeholder="Tìm công thức, bẫy thi, từ vựng..."
            class="w-full pl-10 pr-4 py-2 rounded-full border border-cream-border bg-white shadow-xs text-sm text-ink-900 focus:outline-none focus:border-honey-500" />
        </div>
      </div>

      <!-- Clear Role-Separated Mode Bar (Warm Playful Pill Track) -->
      <div class="flex flex-wrap items-center gap-2 pb-1">
        <button type="button" data-tvmode="unit" class="tvmode-btn min-h-[42px] px-4 py-2 rounded-full text-xs sm:text-sm font-extrabold border transition flex items-center gap-2 ${
          uiState.theoryViewMode === 'unit' && !q ? 'bg-honey-500 text-white border-honey-500 shadow-nyan-pill' : 'bg-white text-ink-700 border-cream-border hover:bg-honey-50 shadow-xs'
        }"><svg class="w-4 h-4" aria-hidden="true"><use href="#i-book-open"/></svg> Ôn cấp tốc 24–48h (Sổ tay + Bẫy)</button>
        <button type="button" data-tvmode="guided" class="tvmode-btn min-h-[42px] px-4 py-2 rounded-full text-xs sm:text-sm font-extrabold border transition flex items-center gap-2 ${
          uiState.theoryViewMode === 'guided' && !q ? 'bg-lavender-600 text-white border-lavender-600 shadow-nyan-pill' : 'bg-white text-ink-700 border-cream-border hover:bg-lavender-50 shadow-xs'
        }"><svg class="w-4 h-4" aria-hidden="true"><use href="#i-footprints"/></svg> Học sâu khi hổng gốc (30 bài)</button>
        <button type="button" data-tvmode="cheatsheet" class="tvmode-btn min-h-[42px] px-4 py-2 rounded-full text-xs sm:text-sm font-extrabold border transition flex items-center gap-2 ${
          uiState.theoryViewMode === 'cheatsheet' && !q ? 'bg-leaf-500 text-white border-leaf-500 shadow-nyan-pill' : 'bg-white text-ink-700 border-cream-border hover:bg-leaf-50 shadow-xs'
        }"><svg class="w-4 h-4" aria-hidden="true"><use href="#i-zap"/></svg> Cheatsheet 1 trang</button>
        <button type="button" data-tvmode="allsheet" class="tvmode-btn min-h-[42px] px-4 py-2 rounded-full text-xs sm:text-sm font-extrabold border transition flex items-center gap-2 ${
          uiState.theoryViewMode === 'allsheet' && !q ? 'bg-ink-900 text-white border-ink-900 shadow-nyan-pill' : 'bg-white text-ink-700 border-cream-border hover:bg-cream-sand shadow-xs'
        }"><svg class="w-4 h-4" aria-hidden="true"><use href="#i-files"/></svg> Xem trọn 10 Unit</button>
      </div>
    </div>

    ${mainContentHtml}
  `;

  document.getElementById("theorySearchInput").addEventListener("keydown", e => { if (e.key.length === 1 || e.key === "Backspace" || e.key === " ") playKeyClick(e.key); });
  document.getElementById("theorySearchInput").addEventListener("input", async e => {
    uiState.theorySearch = e.target.value;
    if (uiState.theorySearch.trim() && !db.VOCAB_CARDS.length) await ensureDatasets(["vocab"]);
    renderTheory();
    const inp = document.getElementById("theorySearchInput");
    if (inp) { inp.focus(); inp.selectionStart = inp.selectionEnd = inp.value.length; }
  });
  const clearBtn = document.getElementById("clearTheorySearchBtn");
  if (clearBtn) clearBtn.addEventListener("click", () => { uiState.theorySearch = ""; renderTheory(); });

  const noteInput = document.getElementById("theoryUnitNoteInput");
  if (noteInput) {
    noteInput.addEventListener("keydown", e => { if (e.key.length === 1 || e.key === "Backspace" || e.key === " ") playKeyClick(e.key); });
    noteInput.addEventListener("input", e => {
      if (!appState.theoryNotes) appState.theoryNotes = {};
      appState.theoryNotes[Number(noteInput.dataset.noteUnit)] = e.target.value;
      saveStateDebounced(200);
      const b = document.getElementById("theoryNoteSavedBadge");
      if (b) b.textContent = "✓ Đã tự lưu tại máy";
    });
  }

  if (uiState.theoryViewMode === "guided" && !q) bindGuidedEvents(el);

  el.querySelectorAll(".tvmode-btn").forEach(btn => btn.addEventListener("click", async () => {
    uiState.theorySearch = "";
    uiState.theoryViewMode = btn.dataset.tvmode;
    if (uiState.theoryViewMode === "guided" && !db.GUIDED_MODULES.length) {
      renderLoadingSkeleton(el, "Đang tải 30 bài Học từng bước...");
      await ensureDatasets(["guided"]);
    } else if (uiState.theoryViewMode === "allsheet" && !db.VOCAB_CARDS.length) {
      await ensureDatasets(["vocab"]);
    }
    renderTheory();
  }));
  el.querySelectorAll(".theory-unit-btn").forEach(btn => btn.addEventListener("click", () => {
    uiState.activeTheoryUnit = Number(btn.dataset.tunit);
    renderTheory();
  }));
  el.querySelectorAll(".tsub-btn").forEach(btn => btn.addEventListener("click", async () => {
    uiState.theorySubTab = btn.dataset.tsub;
    if ((uiState.theorySubTab === "vocab" || uiState.theorySubTab === "all") && !db.VOCAB_CARDS.length) {
      await ensureDatasets(["vocab"]);
    }
    renderTheory();
  }));
  el.querySelectorAll(".jump-unit-btn").forEach(btn => btn.addEventListener("click", () => {
    uiState.activeTheoryUnit = Number(btn.dataset.jumpUnit);
    uiState.theoryViewMode = "unit";
    uiState.theorySubTab = "core";
    renderTheory();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }));
  el.querySelectorAll(".cram-check").forEach(cb => cb.addEventListener("change", () => {
    if (!appState.cramChecks) appState.cramChecks = {};
    appState.cramChecks[cb.dataset.cram] = cb.checked;
    uiState.cramChecks[cb.dataset.cram] = cb.checked;
    saveState();
    renderTheory();
  }));
  el.querySelectorAll(".speak-btn").forEach(btn => btn.addEventListener("click", () => speakEnglish(btn.dataset.speak)));
  el.querySelectorAll(".go-quiz-unit-btn").forEach(btn => btn.addEventListener("click", () => { uiState.quizFilter = { unit: btn.dataset.goQuizUnit, type: "all", set: "all" }; uiState.quizCurrentIdx = 0; uiState.quizListPage = 0; appHooks.switchTab("quiz"); }));
  el.querySelectorAll(".go-fc-unit-btn").forEach(btn => btn.addEventListener("click", () => { uiState.fcState.deckFilter = `unit_${btn.dataset.goFcUnit}`; uiState.fcState.subView = "study"; appHooks.buildFlashcardQueue(true); appHooks.switchTab("flashcards"); }));
  el.querySelectorAll(".go-write-unit-btn").forEach(btn => btn.addEventListener("click", () => { const u = Number(btn.dataset.goWriteUnit || 1); uiState.activeWritingUnit = u; const wu = db.WRITING_UNITS.find(x => x.unit === u); const us = db.UNIT_SUMMARY.find(x => x.unit === u); uiState.activeWritingTopicId = wu ? wu.topics[0].id : (us ? us.firstWritingTopicId : `w${u}_1`); appHooks.switchTab("writing"); }));
  el.querySelectorAll(".go-read-unit-btn").forEach(btn => btn.addEventListener("click", () => { const u = Number(btn.dataset.goReadUnit || 1); const rp = db.READING_PASSAGES.find(p => p.unit === u); const us = db.UNIT_SUMMARY.find(x => x.unit === u); uiState.activePassageId = rp ? rp.id : (us?.readingId || `r${u}`); appHooks.switchTab("reading"); }));
  el.querySelectorAll(".theory-mm-node-btn").forEach(btn => btn.addEventListener("click", () => {
    uiState.mindmapState.groupBy = "units";
    uiState.mindmapState.statusFilter = "all";
    uiState.mindmapState.search = "";
    uiState.mindmapState.selectedNodeId = btn.dataset.theoryMmNode;
    appHooks.switchTab("mindmap");
  }));
  el.querySelectorAll(".theory-mm-open-btn").forEach(btn => btn.addEventListener("click", () => {
    const u = Number(btn.dataset.theoryMmUnit || 1);
    uiState.mindmapState.groupBy = "units";
    uiState.mindmapState.statusFilter = "all";
    uiState.mindmapState.search = "";
    uiState.mindmapState.selectedNodeId = `u${u}_g1`;
    appHooks.switchTab("mindmap");
  }));
}

function renderTheoryDrawer() {
  const pills = document.getElementById("drawerUnitPills");
  const content = document.getElementById("drawerContent");
  const uObj = db.THEORY_UNITS.find(u => u.unit === uiState.drawerUnit) || db.THEORY_UNITS[0];

  pills.innerHTML = db.THEORY_UNITS.map(u => `
    <button type="button" data-dunit="${u.unit}" class="drawer-u-btn min-h-[36px] px-3 py-1.5 rounded-full text-xs font-extrabold transition ${
      u.unit === uObj.unit ? 'bg-honey-500 text-white shadow-sm' : 'bg-cream-sand text-ink-700 hover:bg-[#E7DEC9]'
    }">U${u.unit}</button>
  `).join("");
  content.innerHTML = buildTheoryUnitMarkup(uObj, true, "all");
  pills.querySelectorAll(".drawer-u-btn").forEach(btn => btn.addEventListener("click", () => { uiState.drawerUnit = Number(btn.dataset.dunit); renderTheoryDrawer(); }));
  content.querySelectorAll(".speak-btn").forEach(btn => btn.addEventListener("click", () => speakEnglish(btn.dataset.speak)));
}

export function openTheoryDrawer(unit = 1) {
  uiState.drawerUnit = db.THEORY_UNITS.some(u => u.unit === unit) ? unit : 1;
  renderTheoryDrawer();
  document.getElementById("theoryDrawerBackdrop").classList.remove("hidden");
  const dr = document.getElementById("theoryDrawer");
  dr.classList.remove("invisible", "pointer-events-none", "translate-x-full");
}

export function closeTheoryDrawer() {
  document.getElementById("theoryDrawerBackdrop").classList.add("hidden");
  const dr = document.getElementById("theoryDrawer");
  dr.classList.add("translate-x-full", "invisible", "pointer-events-none");
}

