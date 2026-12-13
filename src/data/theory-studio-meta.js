// ============================================================================
// PEN301 (Connectivity 2: Unit 1–10) — Structured Vertical Theory & 3-Level Practice Meta
// - Complete 4-form grammar blueprints (+ / - / ? / Contractions & Notes)
// - Spelling / Irregular Verb / Pronunciation boxes per Unit
// - 1–2 Focused Cross-Unit Links (replaces separate Mind Map / Knowledge Tree)
// - 30 Interactive Error-Correction & Rewrite Challenges (3 per Unit)
// ============================================================================

export const THEORY_STUDIO_META = {
  1: {
    forms: [
      { kind: "+", label: "Khẳng định (+)", formula: "S + V(enjoy/avoid/mind) + V-ing  |  S + V(decide/want/hope) + to-V", ex: "She avoids eating fast food. / They decided to move." },
      { kind: "-", label: "Phủ định (−)", formula: "S + V + NOT + V-ing  |  S + V + (O) + NOT + to-V", ex: "He told me not to be late. / She regretted not calling." },
      { kind: "?", label: "Nghi vấn (?)", formula: "Do/Does/Did + S + V(mind/want/plan...) + V-ing / to-V?", ex: "Do you mind opening the window? / Did he agree to help?" },
      { kind: "⚡", label: "Sau giới từ & Viết tắt", formula: "Adj/V + Prep (in/of/about/to) + V-ing  |  I'm looking forward to + V-ing", ex: "I'm tired of waiting. / We're looking forward to seeing you." }
    ],
    spellingBox: {
      title: "Quy tắc chính tả thêm -ing & Parallel Structure",
      items: [
        "Động từ tận cùng <code>-e</code> câm → bỏ <code>-e</code> + <code>-ing</code> (<em>make → making, decide → deciding</em>); giữ <code>-ee</code> (<em>see → seeing</em>).",
        "Động từ 1 âm tiết kết thúc <strong>Phụ + Nguyên + Phụ</strong> → gấp đôi phụ âm cuối (<em>stop → stopping, plan → planning</em>; trừ <code>-w, -x, -y</code>).",
        "Động từ tận cùng <code>-ie</code> → đổi thành <code>-ying</code> (<em>lie → lying, die → dying</em>).",
        "<strong>Cấu trúc song song (Parallel):</strong> Khi nối bằng <code>and / or / but</code>, giữ đồng dạng (<em>likes swimming, reading, and cooking</em> hoặc <em>wants to sing, dance, and travel</em>)."
      ]
    },
    relatedUnits: [
      { unit: 6, title: "Used to vs. Be/Get used to + V-ing", reason: "Phân biệt 'to' là giới từ (+ V-ing) trong be/get used to với used to + V nguyên mẫu." },
      { unit: 10, title: "Chỉ mục đích: to-V vs. for + V-ing", reason: "Mở rộng cách dùng to-V (chỉ mục đích) so với giới từ for + V-ing." }
    ],
    errorFixes: [
      {
        id: "u1_fix_1",
        prompt: "Chọn đoạn bị sai ngữ pháp, sau đó gõ lại dạng đúng:",
        segments: ["I'm really", "looking forward", "to meet", "your new roommate."],
        errorIndex: 2,
        displayFix: "to meeting",
        correctedFull: "I'm really looking forward to meeting your new roommate.",
        acceptedFixes: ["to meeting", "meeting", "i'm really looking forward to meeting your new roommate"],
        ruleRef: "#sec-formulas",
        ruleLabel: "Giới từ + V-ing",
        explanation: "Trong 'look forward to', chữ 'to' là giới từ nên bắt buộc theo sau là V-ing → 'to meeting'."
      },
      {
        id: "u1_fix_2",
        prompt: "Tìm lỗi vị trí 'not' trong dạng phủ định của Infinitive và sửa lại:",
        segments: ["My brother", "promised", "to not be", "late for dinner again."],
        errorIndex: 2,
        displayFix: "not to be",
        correctedFull: "My brother promised not to be late for dinner again.",
        acceptedFixes: ["not to be", "my brother promised not to be late for dinner again"],
        ruleRef: "#sec-formulas",
        ruleLabel: "Phủ định (−)",
        explanation: "Phủ định của Infinitive luôn đặt 'not' TRƯỚC 'to': 'not to + V' (không tách thành 'to not V')."
      },
      {
        id: "u1_fix_3",
        prompt: "Sửa lỗi sai dạng động từ sau 'avoid':",
        segments: ["Introverts", "often avoid", "to go", "to loud crowded parties."],
        errorIndex: 2,
        displayFix: "going",
        correctedFull: "Introverts often avoid going to loud crowded parties.",
        acceptedFixes: ["going", "introverts often avoid going to loud crowded parties"],
        ruleRef: "#sec-mindset",
        ruleLabel: "Nhóm V-ing",
        explanation: "Động từ 'avoid' luôn đi với Gerund (V-ing) → 'avoid going'."
      }
    ]
  },
  2: {
    forms: [
      { kind: "+", label: "Khẳng định (+)", formula: "SP: S + V2/ed  |  PP: S + have/has + V3/ed", ex: "We visited Hue in 2023. / I have been to Hue twice." },
      { kind: "-", label: "Phủ định (−)", formula: "SP: S + didn't + V-bare  |  PP: S + haven't/hasn't + V3/ed (+ yet)", ex: "I didn't see him yesterday. / She hasn't tried sushi yet." },
      { kind: "?", label: "Nghi vấn (?)", formula: "SP: Did + S + V-bare?  |  PP: Have/Has + S + (ever) + V3/ed?", ex: "Did you go last week? / Have you ever ridden a camel?" },
      { kind: "⚡", label: "Dạng viết tắt & Trả lời ngắn", formula: "I've / She's (= She has) / haven't / hasn't  |  ✓ Yes, she has. (✗ Yes, she's.)", ex: "Have you been here before? — Yes, I have. / No, I haven't." }
    ],
    spellingBox: {
      title: "Quy tắc thêm -ed & Bất quy tắc trọng tâm Unit 2",
      items: [
        "Thêm <code>-ed</code>: tận cùng <code>-e</code> chỉ thêm <code>-d</code> (<em>decide → decided</em>); phụ âm + <code>-y</code> đổi thành <code>-ied</code> (<em>try → tried, study → studied</em>); 1 âm tiết P-N-P gấp đôi phụ âm (<em>stop → stopped</em>).",
        "<strong>Bất quy tắc hay thi (V1 – V2 – V3):</strong> <code>be – was/were – been</code> · <code>go – went – gone/been</code> · <code>see – saw – seen</code> · <code>eat – ate – eaten</code> · <code>take – took – taken</code> · <code>ride – rode – ridden</code> · <code>swim – swam – swum</code> · <code>write – wrote – written</code>.",
        "<strong>Phân biệt nhanh:</strong> <code>have been to</code> = đã đi và đã về; <code>have gone to</code> = đi rồi, hiện vẫn chưa về."
      ]
    },
    relatedUnits: [
      { unit: 3, title: "Hiện tại hoàn thành với For / Since", reason: "Mở rộng thì Present Perfect cho hành động kéo dài từ quá khứ đến hiện tại." },
      { unit: 7, title: "Present Perfect Continuous (have been V-ing)", reason: "Phân biệt nhấn mạnh kết quả (PP) với nhấn mạnh quá trình liên tục (PPC)." }
    ],
    errorFixes: [
      {
        id: "u2_fix_1",
        prompt: "Chọn lỗi sai thì khi có mốc thời gian quá khứ xác định và sửa lại:",
        segments: ["I", "have visited", "Istanbul", "with my family in 2022."],
        errorIndex: 1,
        displayFix: "visited",
        correctedFull: "I visited Istanbul with my family in 2022.",
        acceptedFixes: ["visited", "i visited istanbul with my family in 2022"],
        ruleRef: "#sec-mindset",
        ruleLabel: "SP vs. PP",
        explanation: "Có mốc thời gian khép sổ 'in 2022' nên bắt buộc dùng Simple Past → 'visited'."
      },
      {
        id: "u2_fix_2",
        prompt: "Sửa lỗi phủ định kép / trạng từ bất định trong câu Present Perfect:",
        segments: ["She", "hasn't never", "eaten", "raw seafood before."],
        errorIndex: 1,
        displayFix: "has never",
        correctedFull: "She has never eaten raw seafood before.",
        acceptedFixes: ["has never", "hasn't ever", "she has never eaten raw seafood before", "she hasn't ever eaten raw seafood before"],
        ruleRef: "#sec-traps",
        ruleLabel: "Cấm phủ định kép",
        explanation: "Không dùng 'hasn't' cùng 'never' — sửa thành 'has never' (hoặc 'hasn't ever')."
      },
      {
        id: "u2_fix_3",
        prompt: "Sửa lỗi tính từ phân từ (-ing vs. -ed) mô tả cảm xúc con người:",
        segments: ["The hike was", "exhausting,", "so all of us felt", "very exhausting."],
        errorIndex: 3,
        displayFix: "very exhausted",
        correctedFull: "The hike was exhausting, so all of us felt very exhausted.",
        acceptedFixes: ["very exhausted", "exhausted", "the hike was exhausting, so all of us felt very exhausted"],
        ruleRef: "#sec-formulas",
        ruleLabel: "Tính từ -ed / -ing",
        explanation: "Cảm xúc người trải qua dùng đuôi -ed → 'exhausted' (không dùng 'exhausting')."
      }
    ]
  },
  3: {
    forms: [
      { kind: "+", label: "Khẳng định (+)", formula: "S + have/has + V3/ed + FOR (khoảng) / SINCE (mốc / S + V2)", ex: "I've known him for 5 years / since we were in high school." },
      { kind: "-", label: "Phủ định (−)", formula: "S + haven't/hasn't + V3/ed + for/since...  |  S + would rather NOT + V-bare", ex: "We haven't been to a theater since May. / I'd rather not watch horror." },
      { kind: "?", label: "Nghi vấn (?)", formula: "How long + have/has + S + V3?  |  Would + S + rather + V-bare (or V-bare)?", ex: "How long have you lived here? / Would you rather stay home or go out?" },
      { kind: "⚡", label: "Viết tắt & Phân biệt", formula: "I'd rather + V-bare (I'd = I would)  ≠  I'd like + TO-V", ex: "I'd rather watch a comedy than an action film. / I'd like to see Roma." }
    ],
    spellingBox: {
      title: "Mẹo chốt For / Since & Động từ trạng thái (Non-action Verbs)",
      items: [
        "<strong>FOR + độ dài thời gian:</strong> <em>for two hours, for three weeks, for ten years, for a long time</em>.",
        "<strong>SINCE + mốc bắt đầu:</strong> <em>since 7:00, since Monday, since 2018, since I was eight</em> (mệnh đề sau <code>since</code> luôn chia <strong>Simple Past V2</strong>!).",
        "<strong>Non-action / Stative verbs</strong> (<em>know, like, want, be, have, own</em>) dùng Present Perfect với <code>for/since</code> — không chia tiếp diễn."
      ]
    },
    relatedUnits: [
      { unit: 2, title: "Simple Past vs. Present Perfect", reason: "Ôn lại ranh giới giữa hành động đã chấm dứt (V2) và hành động còn kéo dài." },
      { unit: 7, title: "Present Perfect Continuous", reason: "So sánh 'for/since' đi với động từ trạng thái (U3) vs. động từ hành động kéo dài (U7)." }
    ],
    errorFixes: [
      {
        id: "u3_fix_1",
        prompt: "Chọn lỗi dùng sai giữa 'for' và 'since' rồi gõ lại cho đúng:",
        segments: ["They have waited", "in line for tickets", "since", "two hours."],
        errorIndex: 2,
        displayFix: "for",
        correctedFull: "They have waited in line for tickets for two hours.",
        acceptedFixes: ["for", "for two hours", "they have waited in line for tickets for two hours"],
        ruleRef: "#sec-mindset",
        ruleLabel: "For + khoảng thời gian",
        explanation: "'two hours' là khoảng thời gian nên phải dùng 'for', không dùng 'since'."
      },
      {
        id: "u3_fix_2",
        prompt: "Sửa lỗi chia động từ sau 'would rather':",
        segments: ["Honestly,", "I'd rather", "to watch", "a funny comedy tonight."],
        errorIndex: 2,
        displayFix: "watch",
        correctedFull: "Honestly, I'd rather watch a funny comedy tonight.",
        acceptedFixes: ["watch", "honestly, i'd rather watch a funny comedy tonight"],
        ruleRef: "#sec-formulas",
        ruleLabel: "would rather + V-bare",
        explanation: "Sau 'would rather' dùng động từ nguyên mẫu KHÔNG 'to' → 'watch' (khác với 'would like to watch')."
      },
      {
        id: "u3_fix_3",
        prompt: "Sửa lỗi vị trí 'not' với 'would rather':",
        segments: ["She", "wouldn't rather", "see", "a violent horror movie."],
        errorIndex: 1,
        displayFix: "would rather not",
        correctedFull: "She would rather not see a violent horror movie.",
        acceptedFixes: ["would rather not", "'d rather not", "she would rather not see a violent horror movie"],
        ruleRef: "#sec-traps",
        ruleLabel: "Phủ định would rather",
        explanation: "Phủ định của 'would rather' là 'would rather NOT + V-bare' (không nói 'wouldn't rather')."
      }
    ]
  },
  4: {
    forms: [
      { kind: "+", label: "Khẳng định (+)", formula: "S + will ('ll) + V-bare (tức thì)  |  S + am/is/are going to + V-bare (kế hoạch)", ex: "I'll send housekeeping right away. / We're going to book a suite." },
      { kind: "-", label: "Phủ định (−)", formula: "S + won't + V-bare  |  S + am/is/are not going to + V-bare", ex: "I won't forget your wake-up call. / They aren't going to cancel." },
      { kind: "?", label: "Nghi vấn (?)", formula: "Will + S + V-bare?  |  Am/Is/Are + S + going to + V-bare?", ex: "Will you need a rollaway bed? / Are you going to check out early?" },
      { kind: "⚡", label: "Điều kiện Type 0 & 1", formula: "If + S + V1 (hiện tại đơn), S + will / be going to / can + V-bare", ex: "If you book online, you'll get free Wi-Fi. (✗ If you will book)" }
    ],
    spellingBox: {
      title: "Quy tắc Viết tắt tương lai, Khả năng & Tránh Fragment",
      items: [
        "<strong>Viết tắt chuẩn:</strong> <code>will → 'll</code> (<em>I'll, we'll</em>), <code>will not → won't</code>. Không viết <code>will can</code> → luôn dùng <code>will be able to + V</code>.",
        "<strong>Mệnh đề If / When:</strong> Động từ trong vế <code>If</code> luôn chia <strong>Hiện tại đơn</strong> dù nói chuyện tương lai (<em>If it rains tomorrow, we'll stay inside</em>).",
        "<strong>Tránh lỗi câu cụt (Fragment):</strong> Không tách mệnh đề <code>Because ...</code> đứng lẻ thành 1 câu riêng."
      ]
    },
    relatedUnits: [
      { unit: 8, title: "Điều kiện loại 2 (Unreal Conditionals)", reason: "So sánh Điều kiện có thực Type 1 (U4) với giả định không có thật Type 2 (U8)." },
      { unit: 7, title: "Liên từ mạch câu & Run-on", reason: "Kết hợp tránh lỗi Fragment (U4) và lỗi Run-on / Comma Splice khi viết đoạn văn." }
    ],
    errorFixes: [
      {
        id: "u4_fix_1",
        prompt: "Chọn lỗi sai thì trong mệnh đề điều kiện loại 1 và sửa lại:",
        segments: ["If you", "will reserve", "a room early,", "you'll get a 20% discount."],
        errorIndex: 1,
        displayFix: "reserve",
        correctedFull: "If you reserve a room early, you'll get a 20% discount.",
        acceptedFixes: ["reserve", "if you reserve a room early, you'll get a 20% discount"],
        ruleRef: "#sec-traps",
        ruleLabel: "Cấm will trong vế If",
        explanation: "Mệnh đề 'If' trong câu điều kiện loại 1 luôn chia Hiện tại đơn → 'reserve' (không dùng 'will')."
      },
      {
        id: "u4_fix_2",
        prompt: "Sửa lỗi dùng 2 modal verbs liên tiếp ('won't can'):",
        segments: ["Sorry,", "I won't can", "check in", "before 2:00 p.m."],
        errorIndex: 1,
        displayFix: "I won't be able to",
        correctedFull: "Sorry, I won't be able to check in before 2:00 p.m.",
        acceptedFixes: ["i won't be able to", "won't be able to", "sorry, i won't be able to check in before 2:00 p.m"],
        ruleRef: "#sec-formulas",
        ruleLabel: "will be able to",
        explanation: "Không ghép 'will/won't' với 'can' — phải dùng 'won't be able to + V'."
      },
      {
        id: "u4_fix_3",
        prompt: "Sửa lỗi dùng 'will' cho kế hoạch đã chuẩn bị sẵn từ trước:",
        segments: ["Look at my tickets —", "I will", "fly to Da Nang", "this Friday morning!"],
        errorIndex: 1,
        displayFix: "I'm going to",
        correctedFull: "Look at my tickets — I'm going to fly to Da Nang this Friday morning!",
        acceptedFixes: ["i'm going to", "i am going to", "am going to", "look at my tickets — i'm going to fly to da nang this friday morning"],
        ruleRef: "#sec-mindset",
        ruleLabel: "be going to (kế hoạch)",
        explanation: "Đã mua vé sẵn (kế hoạch có dự định trước) nên dùng 'be going to' → 'I'm going to'."
      }
    ]
  },
  5: {
    forms: [
      { kind: "+", label: "Lượng từ khẳng định (+)", formula: "Đếm được số nhiều: many / a few / several / fewer  |  Không đếm được: much / a little / less", ex: "She bought a few brushes and a little lotion." },
      { kind: "-", label: "Phủ định (−)", formula: "S + don't/doesn't + V + ANY + N  |  S + V + NO + N (cấm phủ định kép)", ex: "I don't have any sunscreen. (= I have no sunscreen.)" },
      { kind: "?", label: "Nghi vấn (?)", formula: "Do you have ANY...?  |  Lời mời/đề nghị lịch sự: Would you like SOME...?", ex: "Is there any toothpaste left? / Would you like some tea?" },
      { kind: "⚡", label: "Đại từ bất định + V số ít", formula: "Everyone / Someone / Anyone / Nothing + V(SỐ ÍT)  |  Indef. Pronoun + ADJ", ex: "Everyone wants something special. (✗ special something)" }
    ],
    spellingBox: {
      title: "Danh từ Không đếm được & Đơn vị đong đếm (Containers)",
      items: [
        "<strong>Luôn không đếm được (không thêm -s):</strong> <em>shampoo, conditioner, soap, toothpaste, lotion, makeup, deodorant, sunscreen, advice, information</em>.",
        "<strong>Đơn vị đong đếm chuẩn sách:</strong> <code>a bar of soap</code> · <code>a tube of toothpaste</code> · <code>a bottle of shampoo</code> · <code>a jar of face cream</code> · <code>a can of shaving cream</code>.",
        "<strong>Quy tắc tính từ:</strong> Tính từ luôn đứng <strong>SAU</strong> đại từ bất định (<em>someone kind, anything new</em>)."
      ]
    },
    relatedUnits: [
      { unit: 6, title: "Ăn uống & Thói quen (Eating Well)", reason: "Vận dụng lượng từ (less/fewer/too much/too many) vào chủ đề dinh dưỡng." },
      { unit: 8, title: "Đại từ sở hữu (mine / yours / theirs)", reason: "Mở rộng hệ thống đại từ và tránh lỗi đặt sai danh từ sau đại từ." }
    ],
    errorFixes: [
      {
        id: "u5_fix_1",
        prompt: "Chọn lỗi sai lượng từ trước danh từ đếm được số nhiều và sửa lại:",
        segments: ["This salon", "uses", "less", "chemical products than before."],
        errorIndex: 2,
        displayFix: "fewer",
        correctedFull: "This salon uses fewer chemical products than before.",
        acceptedFixes: ["fewer", "this salon uses fewer chemical products than before"],
        ruleRef: "#sec-mindset",
        ruleLabel: "fewer vs. less",
        explanation: "'products' là danh từ đếm được số nhiều → phải dùng 'fewer' (còn 'less' dùng cho không đếm được)."
      },
      {
        id: "u5_fix_2",
        prompt: "Sửa lỗi hòa hợp chủ ngữ – động từ với đại từ bất định:",
        segments: ["Everyone", "in my class", "agree", "that inner beauty matters most."],
        errorIndex: 2,
        displayFix: "agrees",
        correctedFull: "Everyone in my class agrees that inner beauty matters most.",
        acceptedFixes: ["agrees", "everyone in my class agrees that inner beauty matters most"],
        ruleRef: "#sec-formulas",
        ruleLabel: "Đại từ bất định + V số ít",
        explanation: "'Everyone' luôn chia động từ số ít → 'agrees'."
      },
      {
        id: "u5_fix_3",
        prompt: "Sửa lỗi vị trí tính từ đi với đại từ bất định:",
        segments: ["Did you buy", "special anything", "at the cosmetics", "store today?"],
        errorIndex: 1,
        displayFix: "anything special",
        correctedFull: "Did you buy anything special at the cosmetics store today?",
        acceptedFixes: ["anything special", "did you buy anything special at the cosmetics store today"],
        ruleRef: "#sec-traps",
        ruleLabel: "Indef. Pronoun + Adj",
        explanation: "Tính từ luôn đứng SAU đại từ bất định → 'anything special'."
      }
    ]
  },
  6: {
    forms: [
      { kind: "+", label: "Khẳng định (+)", formula: "S + used to + V-bare (thói quen/trạng thái cũ)  |  S + would + V-bare (chỉ hành động lặp)", ex: "I used to hate vegetables. / We would eat pho every Sunday." },
      { kind: "-", label: "Phủ định (−)", formula: "S + didn't USE to + V-bare (BỎ -d!)  |  S + am/is/are NOT used to + N/V-ing (GIỮ -d)", ex: "I didn't use to drink coffee. / She isn't used to spicy food." },
      { kind: "?", label: "Nghi vấn & Câu hỏi phủ định (?)", formula: "Did + S + USE to + V-bare?  |  Isn't / Don't / Haven't + S + ...?", ex: "Did you use to live here? / Don't you like seafood? — Yes, I do." },
      { kind: "⚡", label: "Trả lời câu hỏi phủ định", formula: "Sự thật CÓ → Yes, S + aux  |  Sự thật KHÔNG → No, S + aux + not", ex: "Aren't you vegetarian? — No, I'm not. (Tôi vẫn ăn thịt bình thường)" }
    ],
    spellingBox: {
      title: "Quy tắc giữ/bỏ -d & Phân biệt used to / be used to / would",
      items: [
        "Sau <code>didn't</code> và <code>Did ...?</code>, <strong>used to</strong> trở về nguyên mẫu <code>use to</code> (bỏ <code>-d</code>).",
        "Trong <code>be/get used to + N/V-ing</code>, chữ <strong>used</strong> là tính từ nên luôn <strong>giữ nguyên -d</strong> ở mọi dạng (+ / − / ?).",
        "<strong>Would</strong> không dùng cho động từ trạng thái quá khứ (<em>✓ used to live / used to love</em> | <em>✗ would live / would love</em>)."
      ]
    },
    relatedUnits: [
      { unit: 1, title: "Giới từ + V-ing (Gerunds)", reason: "Hiểu vì sao 'be/get used to' bắt buộc cộng V-ing (chữ 'to' là giới từ)." },
      { unit: 5, title: "Lượng từ (Quantifiers)", reason: "Dùng chuẩn too much / too many / fewer / less khi nói về chế độ ăn." }
    ],
    errorFixes: [
      {
        id: "u6_fix_1",
        prompt: "Chọn lỗi giữ thừa '-d' sau 'didn't' và sửa lại cho đúng:",
        segments: ["When I was a kid,", "I didn't", "used to", "eat broccoli or spinach."],
        errorIndex: 2,
        displayFix: "use to",
        correctedFull: "When I was a kid, I didn't use to eat broccoli or spinach.",
        acceptedFixes: ["use to", "when i was a kid, i didn't use to eat broccoli or spinach"],
        ruleRef: "#sec-formulas",
        ruleLabel: "didn't use to",
        explanation: "Sau trợ động từ 'didn't', động từ trở về nguyên mẫu không '-d' → 'use to'."
      },
      {
        id: "u6_fix_2",
        prompt: "Sửa lỗi dùng 'would' với động từ trạng thái 'live':",
        segments: ["My grandparents", "would live", "in a small village", "near Hue in the 1990s."],
        errorIndex: 1,
        displayFix: "used to live",
        correctedFull: "My grandparents used to live in a small village near Hue in the 1990s.",
        acceptedFixes: ["used to live", "my grandparents used to live in a small village near hue in the 1990s"],
        ruleRef: "#sec-mindset",
        ruleLabel: "used to vs. would",
        explanation: "'live' là động từ trạng thái (stative) nên chỉ dùng 'used to live', không dùng 'would live'."
      },
      {
        id: "u6_fix_3",
        prompt: "Sửa lỗi động từ sau 'be used to' (quen với việc gì):",
        segments: ["After living in Japan,", "she is used to", "eat", "fresh sushi every week."],
        errorIndex: 2,
        displayFix: "eating",
        correctedFull: "After living in Japan, she is used to eating fresh sushi every week.",
        acceptedFixes: ["eating", "after living in japan, she is used to eating fresh sushi every week"],
        ruleRef: "#sec-traps",
        ruleLabel: "be used to + V-ing",
        explanation: "Cấu trúc 'be used to' (quen với) đi với V-ing/Danh từ → 'eating'."
      }
    ]
  },
  7: {
    forms: [
      { kind: "+", label: "Khẳng định (+)", formula: "PPC: S + have/has + been + V-ing  |  PC + SP: S + was/were + V-ing WHEN S + V2", ex: "I've been driving for 3 hours. / I was texting when the car braked." },
      { kind: "-", label: "Phủ định (−)", formula: "S + haven't/hasn't + been + V-ing  |  S + wasn't/weren't + V-ing", ex: "He hasn't been watching the road. / They weren't speeding." },
      { kind: "?", label: "Nghi vấn (?)", formula: "How long + have/has + S + been + V-ing?  |  Were you + V-ing when...?", ex: "How long have you been waiting for the tow truck?" },
      { kind: "⚡", label: "Cụm động từ tách được", formula: "V + Noun + Particle = V + Particle + Noun  |  ĐẠI TỪ: V + it/them + Particle", ex: "✓ drop off the car = drop the car off = drop it off  |  ✗ drop off it" }
    ],
    spellingBox: {
      title: "Separable Phrasal Verbs trọng tâm Unit 7 (Lái xe & Thuê xe)",
      items: [
        "<strong>6 cụm động từ tách được hay ra thi:</strong> <code>pick up</code> (đón/lấy xe), <code>drop off</code> (trả xe/thả xuống), <code>fill up</code> (đổ đầy bình), <code>turn on / turn off</code> (bật/tắt đèn, điều hòa).",
        "<strong>Quy tắc vàng với Đại từ (it / them):</strong> Đại từ BẮT BUỘC chen vào GIỮA (<em>fill it up, turn them off, drop it off</em> — tuyệt đối cấm <em>drop off it</em>).",
        "<strong>Khi nối 2 hành động quá khứ:</strong> Hành động đang diễn ra dùng <code>was/were + V-ing</code>; hành động bất ngờ xen ngang dùng <code>Simple Past (V2)</code>."
      ]
    },
    relatedUnits: [
      { unit: 3, title: "Present Perfect với For / Since", reason: "Phân biệt Stative verbs (chỉ dùng PP đơn) với Action verbs liên tục (dùng PPC)." },
      { unit: 2, title: "Simple Past (V2/ed)", reason: "Ôn nhanh cách chia động từ bất quy tắc cho hành động xen ngang sau 'when'." }
    ],
    errorFixes: [
      {
        id: "u7_fix_1",
        prompt: "Chọn lỗi đặt sai vị trí đại từ trong cụm động từ tách được và sửa lại:",
        segments: ["The rental car is ready;", "please", "drop off it", "at Terminal 2 before noon."],
        errorIndex: 2,
        displayFix: "drop it off",
        correctedFull: "The rental car is ready; please drop it off at Terminal 2 before noon.",
        acceptedFixes: ["drop it off", "the rental car is ready; please drop it off at terminal 2 before noon"],
        ruleRef: "#sec-traps",
        ruleLabel: "V + đại từ + particle",
        explanation: "Đại từ 'it' bắt buộc đứng GIỮA động từ và tiểu từ → 'drop it off'."
      },
      {
        id: "u7_fix_2",
        prompt: "Sửa lỗi dùng thì tiếp diễn với động từ trạng thái 'need':",
        segments: ["My old sedan", "has been needing", "new brakes", "since last month."],
        errorIndex: 1,
        displayFix: "has needed",
        correctedFull: "My old sedan has needed new brakes since last month.",
        acceptedFixes: ["has needed", "my old sedan has needed new brakes since last month"],
        ruleRef: "#sec-mindset",
        ruleLabel: "Stative Verbs",
        explanation: "'need' là động từ trạng thái (stative), không chia tiếp diễn → dùng Present Perfect đơn 'has needed'."
      },
      {
        id: "u7_fix_3",
        prompt: "Sửa lỗi chia thì ở hành động bất ngờ xen ngang sau 'when':",
        segments: ["She was driving", "too fast on the wet road", "when her car", "was skidding."],
        errorIndex: 3,
        displayFix: "skidded",
        correctedFull: "She was driving too fast on the wet road when her car skidded.",
        acceptedFixes: ["skidded", "she was driving too fast on the wet road when her car skidded"],
        ruleRef: "#sec-formulas",
        ruleLabel: "Past Cont. + when + V2",
        explanation: "Hành động trượt bánh đột ngột xen ngang chia Simple Past → 'skidded'."
      }
    ]
  },
  8: {
    forms: [
      { kind: "+", label: "Điều kiện loại 2 (+)", formula: "If + S + V2/ed (be → WERE), S + would ('d) / could + V-bare", ex: "If I found a wallet, I would return it right away." },
      { kind: "-", label: "Điều kiện loại 2 (−)", formula: "If + S + didn't + V-bare (weren't), S + wouldn't / couldn't + V-bare", ex: "If I were you, I wouldn't keep the extra change." },
      { kind: "?", label: "Nghi vấn & Whose (?)", formula: "What would you do if + S + V2?  |  Whose + N + is/are...?", ex: "What would you do if a cashier undercharged you? / Whose wallet is this?" },
      { kind: "⚡", label: "Đại từ sở hữu & Modals", formula: "mine / yours / his / hers / ours / theirs (KHÔNG kèm N)  |  had better ('d better) + V", ex: "That umbrella is mine. (✗ mine umbrella) / You'd better tell the truth." }
    ],
    spellingBox: {
      title: "Thang Modals nghĩa vụ & Phân biệt Tính từ / Đại từ sở hữu",
      items: [
        "<strong>Tính từ sở hữu (+ Danh từ):</strong> <code>my / your / his / her / our / their + Noun</code> (<em>my keys</em>).",
        "<strong>Đại từ sở hữu (ĐỨNG 1 MÌNH):</strong> <code>mine / yours / his / hers / ours / theirs</code> (<em>They're mine</em> — không bao giờ thêm <code>-s</code> sau <em>mine</em> hay đặt danh từ sau nó).",
        "<strong>Thang mức độ khuyên nhủ:</strong> <code>should / ought to</code> (lời khuyên) < <code>be supposed to</code> (quy định/kỳ vọng) < <code>had better ('d better)</code> (cảnh báo hậu quả xấu) < <code>must / have to</code> (bắt buộc)."
      ]
    },
    relatedUnits: [
      { unit: 4, title: "Điều kiện loại 1 (Real Conditionals)", reason: "Đối chiếu trực tiếp Type 1 (If + V1, will + V) vs. Type 2 (If + V2/were, would + V)." },
      { unit: 5, title: "Đại từ bất định", reason: "Hệ thống hóa nhóm đại từ trong tiếng Anh để tránh lỗi sai loại từ." }
    ],
    errorFixes: [
      {
        id: "u8_fix_1",
        prompt: "Chọn lỗi dùng 'would' trong mệnh đề If loại 2 và sửa lại:",
        segments: ["If I", "would find", "$100 on the street,", "I'd hand it in to the police."],
        errorIndex: 1,
        displayFix: "found",
        correctedFull: "If I found $100 on the street, I'd hand it in to the police.",
        acceptedFixes: ["found", "if i found $100 on the street, i'd hand it in to the police"],
        ruleRef: "#sec-traps",
        ruleLabel: "Cấm would trong vế If",
        explanation: "Mệnh đề 'If' điều kiện loại 2 chia quá khứ giả định (V2/ed), không dùng 'would' → 'found'."
      },
      {
        id: "u8_fix_2",
        prompt: "Sửa lỗi đặt danh từ ngay sau đại từ sở hữu:",
        segments: ["Excuse me,", "is that leather backpack", "yours bag", "or David's?"],
        errorIndex: 2,
        displayFix: "yours",
        correctedFull: "Excuse me, is that leather backpack yours or David's?",
        acceptedFixes: ["yours", "your bag", "excuse me, is that leather backpack yours or david's", "excuse me, is that leather backpack your bag or david's"],
        ruleRef: "#sec-formulas",
        ruleLabel: "Đại từ sở hữu",
        explanation: "'yours' đã thay thế cho 'your bag' nên đứng độc lập (hoặc đổi thành tính từ sở hữu 'your bag')."
      },
      {
        id: "u8_fix_3",
        prompt: "Sửa lỗi nhầm 'don't have to' với 'must not':",
        segments: ["Students", "don't have to", "cheat on the final exam —", "it is strictly forbidden!"],
        errorIndex: 1,
        displayFix: "must not",
        correctedFull: "Students must not cheat on the final exam — it is strictly forbidden!",
        acceptedFixes: ["must not", "mustn't", "students must not cheat on the final exam — it is strictly forbidden"],
        ruleRef: "#sec-mindset",
        ruleLabel: "must not = CẤM",
        explanation: "'don't have to' chỉ là không cần thiết; hành động bị cấm tuyệt đối phải dùng 'must not' (mustn't)."
      }
    ]
  },
  9: {
    forms: [
      { kind: "+", label: "Bị động Khẳng định (+)", formula: "S + BE (is/are / was/were / has been / will be) + V3/ed (+ by Agent)", ex: "The Mona Lisa was painted by Leonardo da Vinci." },
      { kind: "-", label: "Bị động Phủ định (−)", formula: "S + BE + NOT + V3/ed  |  Modal: S + modal + not + be + V3/ed", ex: "Flash photography isn't allowed inside the museum." },
      { kind: "?", label: "Nghi vấn Bị động (?)", formula: "Đảo trợ động từ ĐẦU TIÊN lên trước S: Was / Has / Can + S + (been/be) + V3/ed?", ex: "When was the Louvre opened? / Has this statue been restored?" },
      { kind: "⚡", label: "Nội động từ (Cấm bị động)", formula: "Intransitive (happen, arrive, die, seem, appear, exist, occur) → CHỦ ĐỘNG 100%", ex: "✓ The exhibition opened in May. (✗ was happened / was arrived)" }
    ],
    spellingBox: {
      title: "Bảng chia BE bị động nhanh & 15 Nội động từ cấm bị động",
      items: [
        "<strong>5 thì bị động hay thi nhất:</strong> Hiện tại đơn (<code>is/are + V3</code>) · Quá khứ đơn (<code>was/were + V3</code>) · HTHT (<code>has/have been + V3</code>) · Tương lai (<code>will be + V3</code>) · Modal (<code>can/must be + V3</code>).",
        "<strong>Nhóm Nội động từ KHÔNG CÓ bị động:</strong> <code>arrive, happen, occur, die, live, exist, appear, disappear, seem, sleep, fall, come, go, stay, wait</code>.",
        "Chỉ thêm <code>by + Agent</code> khi tác nhân mang thông tin quan trọng (ví dụ tên nghệ sĩ: <em>painted by Picasso</em>)."
      ]
    },
    relatedUnits: [
      { unit: 2, title: "Động từ bất quy tắc V3/ed", reason: "Câu bị động luôn cần chia đúng quá khứ phân từ V3/ed." },
      { unit: 10, title: "Giới từ & Mục đích (for + V-ing)", reason: "Kết hợp bị động khi mô tả công dụng thiết bị (e.g. 'is used for streaming')." }
    ],
    errorFixes: [
      {
        id: "u9_fix_1",
        prompt: "Chọn lỗi chia bị động sai với nội động từ 'happen' và sửa lại:",
        segments: ["The theft", "at the art gallery", "was happened", "late last night."],
        errorIndex: 2,
        displayFix: "happened",
        correctedFull: "The theft at the art gallery happened late last night.",
        acceptedFixes: ["happened", "the theft at the art gallery happened late last night"],
        ruleRef: "#sec-traps",
        ruleLabel: "Nội động từ cấm bị động",
        explanation: "'happen' là nội động từ không nhận tân ngữ nên tuyệt đối không chia bị động → 'happened'."
      },
      {
        id: "u9_fix_2",
        prompt: "Sửa lỗi thiếu trợ động từ 'be' trong câu bị động:",
        segments: ["This ceramic vase", "made", "by a famous artist", "in 1890."],
        errorIndex: 1,
        displayFix: "was made",
        correctedFull: "This ceramic vase was made by a famous artist in 1890.",
        acceptedFixes: ["was made", "this ceramic vase was made by a famous artist in 1890"],
        ruleRef: "#sec-formulas",
        ruleLabel: "be + V3/ed",
        explanation: "Chủ ngữ 'vase' chịu tác động (có 'by a famous artist' & 'in 1890') nên chia bị động quá khứ đơn → 'was made'."
      },
      {
        id: "u9_fix_3",
        prompt: "Sửa lỗi đảo sai trợ động từ trong câu hỏi bị động HTHT:",
        segments: ["Have been", "these paintings", "restored", "by the museum team?"],
        errorIndex: 0,
        displayFix: "Have these paintings been",
        correctedFull: "Have these paintings been restored by the museum team?",
        acceptedFixes: ["have these paintings been", "have", "have these paintings been restored by the museum team"],
        ruleRef: "#sec-formulas",
        ruleLabel: "Nghi vấn Bị động (?)",
        explanation: "Chỉ đảo trợ động từ ĐẦU TIÊN lên trước chủ ngữ → 'Have these paintings been restored...?'"
      }
    ]
  },
  10: {
    forms: [
      { kind: "+", label: "Chỉ mục đích (+)", formula: "S + V + (in order) TO + V-bare  |  S + V + FOR + Noun / V-ing", ex: "I use this app (in order) to study. / It's great for taking notes." },
      { kind: "-", label: "Mục đích Phủ định (−)", formula: "S + V + IN ORDER NOT TO + V-bare (KHÔNG dùng 'not to' đứng lẻ chỉ mục đích)", ex: "Mute your phone in order not to get distracted." },
      { kind: "?", label: "So sánh ngang bằng (as...as)", formula: "(just / almost) as + Adj/Adv + as  |  not quite / not nearly as + Adj/Adv + as", ex: "Is this laptop just as fast as the new model?" },
      { kind: "⚡", label: "So sánh Trạng từ (Adverbs)", formula: "Adv -ly → more / (the) most + Adv  |  well → better, badly → worse, fast → faster", ex: "This browser loads pages more quickly than my old one." }
    ],
    spellingBox: {
      title: "Mức độ so sánh as...as & Trạng từ bất quy tắc",
      items: [
        "<strong>4 sắc thái as...as:</strong> <code>just as...as</code> (bằng hệt) · <code>almost as...as</code> (gần bằng) · <code>not quite as...as</code> (kém hơn chút ít) · <code>not nearly as...as</code> (kém hơn rất xa).",
        "<strong>Cấm tuyệt đối:</strong> Không bao giờ viết <code>for + to-V</code> (<em>✗ for to stream</em> → <em>✓ to stream / for streaming</em>).",
        "<strong>Trạng từ đặc biệt:</strong> <code>fast → faster</code>, <code>hard → harder</code>, <code>early → earlier</code>, <code>well → better → best</code>, <code>badly → worse → worst</code>."
      ]
    },
    relatedUnits: [
      { unit: 1, title: "Gerund (V-ing) sau giới từ", reason: "Nhớ quy tắc 'for' là giới từ → bắt buộc đi với V-ing hoặc Danh từ." },
      { unit: 9, title: "Câu bị động mô tả công dụng", reason: "Áp dụng mẫu 'be used to + V / be used for + V-ing' khi nói về thiết bị công nghệ." }
    ],
    errorFixes: [
      {
        id: "u10_fix_1",
        prompt: "Chọn lỗi ghép sai 'for + to-V' chỉ mục đích và sửa lại:",
        segments: ["I bought", "a tablet", "for to read", "e-books on the bus."],
        errorIndex: 2,
        displayFix: "to read",
        correctedFull: "I bought a tablet to read e-books on the bus.",
        acceptedFixes: ["to read", "in order to read", "for reading", "i bought a tablet to read e-books on the bus", "i bought a tablet for reading e-books on the bus"],
        ruleRef: "#sec-traps",
        ruleLabel: "to-V vs. for + V-ing",
        explanation: "Không bao giờ ghép 'for to-V' — sửa thành 'to read' (hoặc 'for reading')."
      },
      {
        id: "u10_fix_2",
        prompt: "Sửa lỗi so sánh trạng từ đuôi -ly:",
        segments: ["The new fiber Wi-Fi", "downloads large files", "quicklier", "than our old router."],
        errorIndex: 2,
        displayFix: "more quickly",
        correctedFull: "The new fiber Wi-Fi downloads large files more quickly than our old router.",
        acceptedFixes: ["more quickly", "faster", "the new fiber wi-fi downloads large files more quickly than our old router"],
        ruleRef: "#sec-formulas",
        ruleLabel: "So sánh Trạng từ",
        explanation: "Trạng từ đuôi '-ly' so sánh hơn dùng 'more + Adv' → 'more quickly' (không thêm '-er')."
      },
      {
        id: "u10_fix_3",
        prompt: "Sửa lỗi dùng sai tính từ so sánh hơn bên trong 'as ... as':",
        segments: ["This budget phone", "is not nearly", "as faster as", "the flagship model."],
        errorIndex: 2,
        displayFix: "as fast as",
        correctedFull: "This budget phone is not nearly as fast as the flagship model.",
        acceptedFixes: ["as fast as", "fast", "this budget phone is not nearly as fast as the flagship model"],
        ruleRef: "#sec-mindset",
        ruleLabel: "as + Adj nguyên mẫu + as",
        explanation: "Giữa 'as ... as' luôn giữ tính từ/trạng từ dạng nguyên mẫu → 'as fast as'."
      }
    ]
  }
};
