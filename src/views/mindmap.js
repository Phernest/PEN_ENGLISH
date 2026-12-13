import { db, ensureDatasets } from "../core/data-loader.js";
import { appState, uiState, appHooks } from "../core/store.js";
import { speakEnglish, playKeyClick } from "../core/audio.js";
import { escapeHtml, showToast } from "../core/dom.js";

// ============================================================================
// INTERACTIVE MIND MAP (SVG CANVAS) & CROSS-UNIT KNOWLEDGE TREE
// ============================================================================

const STATUS_META = {
  mastered: {
    label: "Đã vững",
    dot: "#3F8E4F",
    bg: "#EEF9F1",
    border: "#B7E4C2",
    text: "#256034"
  },
  learning: {
    label: "Đang học",
    dot: "#F28C28",
    bg: "#FFF6E8",
    border: "#FBD594",
    text: "#B45A08"
  },
  weak: {
    label: "Đang hổng",
    dot: "#DC3553",
    bg: "#FFF1F3",
    border: "#FECDD5",
    text: "#BE123C"
  },
  unstarted: {
    label: "Chưa học",
    dot: "#9CA59A",
    bg: "#F6F3EC",
    border: "#E2D9C8",
    text: "#5E685D"
  }
};

export function computeUnitMastery(unitNum) {
  const uSum = (db.UNIT_SUMMARY || []).find(u => u.unit === unitNum);
  const quizIds = uSum?.quizIds || [];
  const vocabIds = uSum?.vocabIds || [];
  const readIds = uSum?.readingQIds || [];

  let qAttempted = 0;
  let qCorrect = 0;
  quizIds.forEach(id => {
    const p = appState.quizProgress?.[id];
    if (p) {
      qAttempted++;
      if (p.correct) qCorrect++;
    }
  });

  let rAttempted = 0;
  let rCorrect = 0;
  readIds.forEach(id => {
    const p = appState.readingProgress?.[id];
    if (p) {
      rAttempted++;
      if (p.correct) rCorrect++;
    }
  });

  const vLearned = vocabIds.filter(id => !!(appState.srs?.[id]?.lastReviewed)).length;
  const diagWeak = Array.isArray(appState.diagnosticResult?.weakUnits) && appState.diagnosticResult.weakUnits.includes(unitNum);

  const totalItems = Math.max(1, quizIds.length + vocabIds.length + readIds.length);
  const doneItems = qCorrect + vLearned + rCorrect;
  const pct = Math.round((doneItems / totalItems) * 100);

  const attemptedTotal = qAttempted + rAttempted;
  const accuracy = attemptedTotal > 0 ? Math.round(((qCorrect + rCorrect) / attemptedTotal) * 100) : null;

  let status = "unstarted";
  if (pct >= 75 && (accuracy === null || accuracy >= 75)) {
    status = "mastered";
  } else if ((diagWeak && pct < 60) || (attemptedTotal >= 3 && accuracy !== null && accuracy < 55)) {
    status = "weak";
  } else if (doneItems > 0 || attemptedTotal > 0) {
    status = "learning";
  }

  return {
    unit: unitNum,
    status,
    pct,
    accuracy,
    qCorrect,
    qTotal: quizIds.length || 50,
    vLearned,
    vTotal: vocabIds.length || 27,
    rCorrect,
    rTotal: readIds.length || 4,
    diagWeak
  };
}

function getGroupsAndFilteredNodes(graph, mm) {
  const q = (mm.search || "").trim().toLowerCase();
  const unitMasteryCache = {};
  for (let u = 1; u <= 10; u++) unitMasteryCache[u] = computeUnitMastery(u);

  const clusterMap = Object.fromEntries((graph.clusters || []).map(c => [c.id, c]));
  const unitMetaMap = Object.fromEntries((graph.units || []).map(u => [u.unit, u]));

  const allNodes = (graph.nodes || []).map(n => {
    const m = unitMasteryCache[n.unit] || { status: "unstarted", pct: 0 };
    const clusterObj = clusterMap[n.cluster] || graph.clusters[0];
    const searchMatch = !q ||
      n.title.toLowerCase().includes(q) ||
      n.shortLabel.toLowerCase().includes(q) ||
      n.formula.toLowerCase().includes(q) ||
      n.mindset.toLowerCase().includes(q) ||
      n.trap.toLowerCase().includes(q) ||
      `unit ${n.unit}`.includes(q) ||
      `u${n.unit}` === q;
    const statusMatch = mm.statusFilter === "all" || m.status === mm.statusFilter;
    return { ...n, mastery: m, clusterObj, searchMatch, statusMatch, visible: searchMatch && statusMatch };
  });

  const groups = mm.groupBy === "clusters"
    ? (graph.clusters || []).map(c => ({
        id: c.id,
        title: c.title,
        shortTitle: c.shortTitle,
        subtitle: c.desc,
        color: c.color,
        softBg: c.softBg,
        border: c.border,
        ink: c.ink,
        nodes: allNodes.filter(n => n.cluster === c.id && n.visible)
      }))
    : (graph.units || []).map((u, idx) => {
        const palette = (graph.clusters || [])[idx % (graph.clusters?.length || 1)];
        const um = unitMasteryCache[u.unit];
        return {
          id: `unit_${u.unit}`,
          unit: u.unit,
          title: `Unit ${u.unit}: ${u.title}`,
          shortTitle: u.short,
          subtitle: `Tiến độ ${um.pct}% • ${um.vLearned}/${um.vTotal} từ • ${um.qCorrect}/${um.qTotal} Quiz`,
          color: palette.color,
          softBg: palette.softBg,
          border: palette.border,
          ink: palette.ink,
          mastery: um,
          nodes: allNodes.filter(n => n.unit === u.unit && n.visible)
        };
      });

  return { allNodes, groups, clusterMap, unitMetaMap, unitMasteryCache };
}

function buildInteractiveSvgMindMap(graph, groups, mm, selectedNodeId) {
  const nonEmptyGroups = groups.filter(g => g.nodes.length > 0);
  if (!nonEmptyGroups.length) {
    return `<div class="h-[480px] flex flex-col items-center justify-center text-center p-8 text-ink-500 space-y-2">
      <svg class="w-10 h-10 text-ink-300" aria-hidden="true"><use href="#i-network"/></svg>
      <div class="font-extrabold text-ink-800">Không có nhánh kiến thức nào khớp bộ lọc hiện tại</div>
      <p class="text-xs">Hãy đổi bộ lọc trạng thái về "Tất cả" hoặc xóa từ khóa tìm kiếm.</p>
    </div>`;
  }

  // Compute clean horizontal tree layout (Left Root -> Mid Group Nodes -> Right Leaf Knowledge Nodes)
  const rootX = 28;
  const rootW = 204;
  const rootH = 72;
  const groupX = 296;
  const groupW = 224;
  const groupH = 46;
  const leafX = 592;
  const leafW = 352;
  const leafH = 44;
  const leafGap = 10;
  const groupGap = 22;

  let curY = 28;
  const laidGroups = nonEmptyGroups.map(g => {
    const isCollapsed = !!mm.collapsedGroups?.[g.id];
    const visibleLeaves = isCollapsed ? [] : g.nodes;
    const blockH = visibleLeaves.length
      ? visibleLeaves.length * leafH + (visibleLeaves.length - 1) * leafGap
      : groupH;
    const gY = curY + Math.max(0, (blockH - groupH) / 2);
    const leaves = visibleLeaves.map((n, li) => ({
      node: n,
      x: leafX,
      y: curY + li * (leafH + leafGap)
    }));
    const item = { group: g, x: groupX, y: gY, isCollapsed, leaves };
    curY += Math.max(blockH, groupH) + groupGap;
    return item;
  });

  const totalH = Math.max(480, curY + 24);
  const totalW = leafX + leafW + 46;
  const rootY = Math.round((totalH - rootH) / 2);

  const cubicPath = (x1, y1, x2, y2) => {
    const mx = Math.round((x1 + x2) / 2);
    return `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`;
  };

  const pathsHtml = [];
  const nodesHtml = [];

  // Root node
  nodesHtml.push(`
    <g class="mm-root-node">
      <rect x="${rootX}" y="${rootY}" width="${rootW}" height="${rootH}" rx="20" fill="#1E241E" stroke="#363F36" stroke-width="1.5" />
      <text x="${rootX + 18}" y="${rootY + 29}" fill="#FFFFFF" font-size="14" font-weight="800" font-family="Be Vietnam Pro, sans-serif">${escapeHtml(graph.rootTitle)}</text>
      <text x="${rootX + 18}" y="${rootY + 49}" fill="#FBD594" font-size="11" font-weight="700" font-family="Be Vietnam Pro, sans-serif">${escapeHtml(graph.rootSubtitle)}</text>
    </g>
  `);

  laidGroups.forEach(lg => {
    const g = lg.group;
    const gx1 = rootX + rootW;
    const gy1 = rootY + rootH / 2;
    const gx2 = lg.x;
    const gy2 = lg.y + groupH / 2;

    pathsHtml.push(`<path d="${cubicPath(gx1, gy1, gx2, gy2)}" fill="none" stroke="${g.color}" stroke-width="2.4" stroke-opacity="0.72" />`);

    // Group pill node (clickable to collapse/expand)
    const countLabel = `${g.nodes.length}`;
    nodesHtml.push(`
      <g class="mm-node-group mm-group-toggle" data-mm-group="${escapeHtml(g.id)}">
        <rect class="mm-node-rect" x="${lg.x}" y="${lg.y}" width="${groupW}" height="${groupH}" rx="14" fill="${g.softBg}" stroke="${g.color}" stroke-width="1.6" />
        <circle cx="${lg.x + 15}" cy="${lg.y + groupH / 2}" r="4.5" fill="${g.color}" />
        <text x="${lg.x + 27}" y="${lg.y + 27.5}" fill="${g.ink}" font-size="13.5" font-weight="800" font-family="Be Vietnam Pro, sans-serif">${escapeHtml(g.shortTitle.slice(0, 26))}</text>
        <rect x="${lg.x + groupW - 34}" y="${lg.y + 13}" width="24" height="20" rx="10" fill="#FFFFFF" stroke="${g.border}" stroke-width="1" />
        <text x="${lg.x + groupW - 22}" y="${lg.y + 26.5}" text-anchor="middle" fill="${g.ink}" font-size="11" font-weight="800" font-family="Be Vietnam Pro, sans-serif">${lg.isCollapsed ? "+" + countLabel : countLabel}</text>
      </g>
    `);

    lg.leaves.forEach(lf => {
      const n = lf.node;
      const st = STATUS_META[n.mastery.status] || STATUS_META.unstarted;
      const isSelected = n.id === selectedNodeId;
      const lx1 = lg.x + groupW;
      const ly1 = lg.y + groupH / 2;
      const lx2 = lf.x;
      const ly2 = lf.y + leafH / 2;

      pathsHtml.push(`<path d="${cubicPath(lx1, ly1, lx2, ly2)}" fill="none" stroke="${isSelected ? g.color : "#CFC5B2"}" stroke-width="${isSelected ? 2.6 : 1.7}" stroke-dasharray="${n.mastery.status === "unstarted" ? "4 3" : "none"}" />`);

      nodesHtml.push(`
        <g class="mm-node-group mm-leaf-node" data-mm-node="${escapeHtml(n.id)}">
          ${isSelected ? `<rect x="${lf.x - 3}" y="${lf.y - 3}" width="${leafW + 6}" height="${leafH + 6}" rx="16" fill="none" stroke="${g.color}" stroke-width="2" stroke-opacity="0.45" />` : ""}
          <rect class="mm-node-rect" x="${lf.x}" y="${lf.y}" width="${leafW}" height="${leafH}" rx="13" fill="${isSelected ? g.softBg : "#FFFFFF"}" stroke="${isSelected ? g.color : st.border}" stroke-width="${isSelected ? 2 : 1.25}" />
          <circle cx="${lf.x + 15}" cy="${lf.y + leafH / 2}" r="5" fill="${st.dot}" />
          <rect x="${lf.x + 26}" y="${lf.y + 11}" width="32" height="22" rx="7" fill="${g.softBg}" />
          <text x="${lf.x + 42}" y="${lf.y + 26}" text-anchor="middle" fill="${g.ink}" font-size="11" font-weight="800" font-family="Be Vietnam Pro, sans-serif">U${n.unit}</text>
          <text x="${lf.x + 66}" y="${lf.y + 26.5}" fill="#1E241E" font-size="13.5" font-weight="700" font-family="Be Vietnam Pro, sans-serif">${escapeHtml(n.shortLabel.slice(0, 40))}</text>
        </g>
      `);
    });
  });

  return `
    <div id="mmCanvasViewport" class="mindmap-canvas-wrap relative h-[540px] lg:h-[600px] overflow-hidden rounded-b-[21px] cursor-grab active:cursor-grabbing">
      <svg id="mmSvgCanvas" viewBox="0 0 ${totalW} ${totalH}" class="w-full h-full" preserveAspectRatio="xMinYMid meet">
        <g id="mmViewportTransform" transform="translate(${mm.panX || 0}, ${mm.panY || 0}) scale(${mm.zoom || 1})">
          ${pathsHtml.join("")}
          ${nodesHtml.join("")}
        </g>
      </svg>

      <!-- Floating Zoom & Fit Controls -->
      <div class="absolute bottom-3.5 right-3.5 flex items-center gap-1 bg-white/95 border border-cream-border rounded-full p-1 shadow-nyan-pill">
        <button id="mmZoomOutBtn" type="button" title="Thu nhỏ" aria-label="Thu nhỏ sơ đồ" class="w-8 h-8 rounded-full hover:bg-cream-bg text-ink-800 inline-flex items-center justify-center transition">
          <svg class="w-4 h-4" aria-hidden="true"><use href="#i-zoom-out"/></svg>
        </button>
        <span id="mmZoomLabel" class="px-1.5 text-[11px] font-extrabold font-mono text-ink-700 tabular-nums">${Math.round((mm.zoom || 1) * 100)}%</span>
        <button id="mmZoomInBtn" type="button" title="Phóng to" aria-label="Phóng to sơ đồ" class="w-8 h-8 rounded-full hover:bg-cream-bg text-ink-800 inline-flex items-center justify-center transition">
          <svg class="w-4 h-4" aria-hidden="true"><use href="#i-zoom-in"/></svg>
        </button>
        <span class="w-px h-4 bg-cream-border"></span>
        <button id="mmZoomResetBtn" type="button" title="Vừa khung màn hình" aria-label="Đặt lại khung nhìn" class="px-2.5 h-8 rounded-full hover:bg-cream-bg text-[11px] font-extrabold text-ink-800 inline-flex items-center gap-1 transition">
          <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-maximize-2"/></svg> Fit
        </button>
      </div>

      <!-- Subtle Drag Hint -->
      <div class="hidden sm:flex absolute bottom-3.5 left-3.5 items-center gap-2 bg-white/90 border border-cream-border rounded-full px-3 py-1.5 text-[11px] font-bold text-ink-500 shadow-xs pointer-events-none">
        <span>Kéo để di chuyển • Bấm nhóm để đóng/mở • Bấm nút để xem công thức</span>
      </div>
    </div>
  `;
}

function buildVerticalKnowledgeTree(groups, mm, selectedNodeId, allNodesMap) {
  const nonEmptyGroups = groups.filter(g => g.nodes.length > 0);
  if (!nonEmptyGroups.length) {
    return `<div class="p-10 text-center text-ink-500 space-y-2">
      <div class="font-extrabold text-ink-800">Không có nhánh kiến thức nào khớp bộ lọc</div>
      <p class="text-xs">Hãy chọn "Tất cả" hoặc xóa từ khóa tìm kiếm để xem đủ 10 Unit.</p>
    </div>`;
  }

  return `
    <div class="p-4 sm:p-5 space-y-4 max-h-[680px] overflow-y-auto custom-scroll">
      ${nonEmptyGroups.map(g => {
        const isCollapsed = !!mm.collapsedGroups?.[g.id];
        const masteredCnt = g.nodes.filter(n => n.mastery.status === "mastered").length;
        const weakCnt = g.nodes.filter(n => n.mastery.status === "weak").length;
        return `
          <div class="rounded-2xl border overflow-hidden transition" style="border-color:${g.border};background:#FFFFFF;">
            <button type="button" data-mm-group="${escapeHtml(g.id)}" class="mm-group-toggle w-full text-left px-4 py-3.5 flex items-center justify-between gap-3 transition" style="background:${g.softBg}">
              <div class="flex items-center gap-3 min-w-0">
                <span class="w-3 h-3 rounded-full shrink-0" style="background:${g.color}"></span>
                <div class="min-w-0">
                  <div class="font-extrabold text-sm sm:text-[15px] truncate" style="color:${g.ink}">${escapeHtml(g.title)}</div>
                  <div class="text-xs text-ink-600 truncate mt-0.5">${escapeHtml(g.subtitle)}</div>
                </div>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                ${weakCnt > 0 ? `<span class="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10.5px] font-extrabold">${weakCnt} hổng</span>` : ""}
                <span class="px-2.5 py-0.5 rounded-full bg-white border text-[11px] font-extrabold tabular-nums" style="border-color:${g.border};color:${g.ink}">${masteredCnt}/${g.nodes.length} vững</span>
                <svg class="w-4 h-4 text-ink-500 transition-transform ${isCollapsed ? "-rotate-90" : ""}" aria-hidden="true"><use href="#i-chevron-down"/></svg>
              </div>
            </button>

            ${!isCollapsed ? `
              <div class="p-3.5 pl-6 sm:pl-7 relative space-y-2.5">
                <span class="absolute left-[18px] sm:left-[22px] top-3 bottom-5 w-0.5 rounded-full" style="background:${g.border}"></span>
                ${g.nodes.map(n => {
                  const st = STATUS_META[n.mastery.status] || STATUS_META.unstarted;
                  const active = n.id === selectedNodeId;
                  return `
                    <div class="relative pl-4">
                      <span class="absolute left-0 top-5 w-3.5 h-0.5 rounded-full" style="background:${g.border}"></span>
                      <button type="button" data-mm-node="${escapeHtml(n.id)}"
                        class="mm-leaf-node w-full text-left p-3.5 rounded-2xl border transition flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                          active ? "shadow-nyan-sm ring-2 ring-honey-400/35" : "hover:bg-cream-bg/70"
                        }"
                        style="background:${active ? g.softBg : "#FFFFFF"};border-color:${active ? g.color : "#E8E0D0"}">
                        <div class="space-y-1 min-w-0">
                          <div class="flex flex-wrap items-center gap-1.5">
                            <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${st.dot}"></span>
                            <span class="px-2 py-0.5 rounded-md text-[10.5px] font-extrabold" style="background:${g.softBg};color:${g.ink}">Unit ${n.unit}</span>
                            <span class="font-extrabold text-sm text-ink-900">${escapeHtml(n.title)}</span>
                          </div>
                          <div class="text-xs font-mono font-semibold text-ink-600 truncate">${escapeHtml(n.formula)}</div>
                          ${(n.relatedIds || []).length ? `
                            <div class="flex flex-wrap items-center gap-1 pt-0.5">
                              <span class="text-[10.5px] font-bold text-ink-400 inline-flex items-center gap-0.5"><svg class="w-3 h-3" aria-hidden="true"><use href="#i-link-2"/></svg> Liên kết:</span>
                              ${n.relatedIds.slice(0, 3).map(rid => {
                                const rel = allNodesMap[rid];
                                return rel ? `<span class="px-1.5 py-0.5 rounded-md bg-cream-bg border border-cream-border text-[10px] font-bold text-ink-600">U${rel.unit} • ${escapeHtml(rel.shortLabel.slice(0, 18))}</span>` : "";
                              }).join("")}
                            </div>
                          ` : ""}
                        </div>
                        <span class="px-2.5 py-1 rounded-full text-[11px] font-extrabold border shrink-0 self-start sm:self-center" style="background:${st.bg};border-color:${st.border};color:${st.text}">
                          ${st.label}
                        </span>
                      </button>
                    </div>
                  `;
                }).join("")}
              </div>
            ` : ""}
          </div>
        `;
      }).join("")}
    </div>
  `;
}

function buildInspectorPanelHtml(node, allNodesMap) {
  if (!node) {
    return `
      <div class="bento-card p-6 text-center space-y-2 text-ink-500">
        <svg class="w-9 h-9 mx-auto text-ink-300" aria-hidden="true"><use href="#i-mouse-pointer-click"/></svg>
        <div class="font-extrabold text-ink-800">Chọn một nhánh trên sơ đồ</div>
        <p class="text-xs leading-relaxed">Bấm vào bất kỳ điểm kiến thức nào để xem công thức nhanh, ví dụ, bẫy thi và nhảy thẳng tới bài luyện tương ứng.</p>
      </div>
    `;
  }

  const st = STATUS_META[node.mastery.status] || STATUS_META.unstarted;
  const cl = node.clusterObj;
  const relatedNodes = (node.relatedIds || []).map(id => allNodesMap[id]).filter(Boolean);

  return `
    <aside id="mmInspectorPanel" class="bento-card overflow-hidden xl:sticky xl:top-20 animate-fade-slide">
      <!-- Top Color Strip & Header -->
      <div class="p-5 border-b border-cream-border space-y-2.5" style="background:${cl.softBg}">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-1.5">
            <span class="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold text-white" style="background:${cl.color}">Unit ${node.unit}</span>
            <span class="px-2.5 py-0.5 rounded-full bg-white/90 text-[11px] font-extrabold border" style="border-color:${cl.border};color:${cl.ink}">${escapeHtml(cl.shortTitle)}</span>
          </div>
          <span class="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border inline-flex items-center gap-1.5" style="background:${st.bg};border-color:${st.border};color:${st.text}">
            <span class="w-2 h-2 rounded-full" style="background:${st.dot}"></span>
            ${st.label} (${node.mastery.pct}%)
          </span>
        </div>
        <h2 class="text-base sm:text-lg font-extrabold text-ink-900 leading-snug">${escapeHtml(node.title)}</h2>
      </div>

      <div class="p-5 space-y-4">
        <!-- Formula Block -->
        <div class="theory-formula-card p-3.5 space-y-1.5">
          <div class="text-[10.5px] font-extrabold uppercase tracking-wider text-honey-700">Công thức cốt lõi</div>
          <div class="font-mono text-xs sm:text-[13px] font-bold text-ink-900 leading-relaxed break-words">${escapeHtml(node.formula)}</div>
        </div>

        <!-- 5-Second Mental Model -->
        <div class="space-y-1">
          <div class="text-[11px] font-extrabold uppercase tracking-wider text-ink-500">Tư duy nhớ nhanh 5 giây</div>
          <p class="text-xs sm:text-[13.5px] text-ink-700 leading-relaxed font-medium">${escapeHtml(node.mindset)}</p>
        </div>

        <!-- 2 Spoken Examples -->
        <div class="space-y-2">
          <div class="text-[11px] font-extrabold uppercase tracking-wider text-ink-500">Ví dụ chuẩn (bấm loa để nghe)</div>
          <div class="space-y-2">
            ${(node.examples || []).map(ex => `
              <div class="p-3 rounded-xl bg-cream-bg border border-cream-border flex items-start gap-2.5">
                <button type="button" data-mm-speak="${escapeHtml(ex.en)}" aria-label="Nghe câu ví dụ" class="mm-speak-btn w-7 h-7 rounded-full bg-honey-100 hover:bg-honey-500 text-honey-700 hover:text-white inline-flex items-center justify-center shrink-0 mt-0.5 transition">
                  <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-volume-2"/></svg>
                </button>
                <div class="min-w-0">
                  <div class="text-xs sm:text-[13px] font-bold text-ink-900 leading-snug">${escapeHtml(ex.en)}</div>
                  <div class="text-[11.5px] text-ink-500 mt-0.5">${escapeHtml(ex.vi)}</div>
                </div>
              </div>
            `).join("")}
          </div>
        </div>

        <!-- Exam Trap Alert -->
        <div class="theory-trap-box p-3.5 space-y-1">
          <div class="text-[11px] font-extrabold uppercase tracking-wider text-rose-700 flex items-center gap-1.5">
            <svg class="w-3.5 h-3.5" aria-hidden="true"><use href="#i-alert-triangle"/></svg> Bẫy thi hay gặp
          </div>
          <p class="text-xs sm:text-[13px] text-rose-900 font-semibold leading-relaxed">${escapeHtml(node.trap)}</p>
        </div>

        <!-- Cross-Unit Related Links -->
        ${relatedNodes.length ? `
          <div class="space-y-2 pt-1 border-t border-dashed border-cream-border">
            <div class="text-[11px] font-extrabold uppercase tracking-wider text-ink-500 flex items-center gap-1.5">
              <svg class="w-3.5 h-3.5 text-skysoft-600" aria-hidden="true"><use href="#i-link-2"/></svg> Liên kết nhanh kiến thức liên quan
            </div>
            <div class="flex flex-wrap gap-1.5">
              ${relatedNodes.map(rel => `
                <button type="button" data-mm-jump-node="${escapeHtml(rel.id)}" class="mm-related-btn min-h-[34px] px-2.5 py-1 rounded-full bg-skysoft-50 hover:bg-skysoft-100 border border-skysoft-100 text-[11.5px] font-extrabold text-skysoft-600 transition inline-flex items-center gap-1">
                  <span>U${rel.unit}: ${escapeHtml(rel.shortLabel)}</span>
                  <span>→</span>
                </button>
              `).join("")}
            </div>
          </div>
        ` : ""}

        <!-- 3 Instant Study Actions -->
        <div class="pt-3 border-t border-cream-border space-y-2">
          <button type="button" id="mmGoQuizBtn" data-unit="${node.unit}" data-qtype="${escapeHtml(node.quizFilterType || "all")}"
            class="w-full py-2.5 px-4 rounded-xl tactile-btn-honey text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2">
            <svg class="w-4 h-4" aria-hidden="true"><use href="#i-check-square"/></svg> Làm Quiz Unit ${node.unit} ngay →
          </button>
          <div class="grid grid-cols-2 gap-2">
            <button type="button" id="mmGoVocabBtn" data-unit="${node.unit}"
              class="py-2.5 px-3 rounded-xl tactile-btn text-xs font-extrabold text-ink-900 flex items-center justify-center gap-1.5">
              <svg class="w-3.5 h-3.5 text-honey-600" aria-hidden="true"><use href="#i-layers"/></svg> Từ vựng U${node.unit}
            </button>
            <button type="button" id="mmGoTheoryBtn" data-unit="${node.unit}" data-tsub="${escapeHtml(node.theorySubTab || "core")}"
              class="py-2.5 px-3 rounded-xl tactile-btn text-xs font-extrabold text-ink-900 flex items-center justify-center gap-1.5">
              <svg class="w-3.5 h-3.5 text-skysoft-600" aria-hidden="true"><use href="#i-book-open"/></svg> Lý thuyết U${node.unit}
            </button>
          </div>
        </div>
      </div>
    </aside>
  `;
}

export function renderMindMap() {
  const el = document.getElementById("view-mindmap");
  if (!el) return;

  const graph = db.KNOWLEDGE_GRAPH;
  if (!graph) {
    el.innerHTML = `<div class="bento-card p-10 text-center text-sm font-bold text-ink-500">Đang tải Sơ đồ tư duy & Cây kiến thức PEN301...</div>`;
    ensureDatasets(["knowledge-graph", "theory", "study-plan"]).then(() => renderMindMap());
    return;
  }

  const mm = uiState.mindmapState;
  const { allNodes, groups } = getGroupsAndFilteredNodes(graph, mm);
  const allNodesMap = Object.fromEntries(allNodes.map(n => [n.id, n]));

  // Ensure selected node is valid
  let selectedNode = allNodesMap[mm.selectedNodeId];
  if (!selectedNode || !selectedNode.visible) {
    selectedNode = allNodes.find(n => n.visible) || allNodes[0] || null;
    if (selectedNode) mm.selectedNodeId = selectedNode.id;
  }

  // Overall heatmap counts
  const cntMastered = allNodes.filter(n => n.mastery.status === "mastered").length;
  const cntLearning = allNodes.filter(n => n.mastery.status === "learning").length;
  const cntWeak = allNodes.filter(n => n.mastery.status === "weak").length;
  const cntUnstarted = allNodes.filter(n => n.mastery.status === "unstarted").length;

  el.innerHTML = `
    <!-- UNIFIED THEORY TOP SWITCHER (Sách 2 trang | Đọc dọc | Sơ đồ tư duy | 12 Bẫy thi) -->
    <div class="flex flex-wrap items-center justify-between gap-2.5">
      <div class="inline-flex flex-wrap items-center p-1 rounded-xl bg-white border border-cream-border shadow-xs">
        <button type="button" id="mmBackBookBtn" class="min-h-[34px] px-3 py-1 rounded-lg text-xs font-extrabold text-ink-600 hover:bg-cream-bg transition">Sách 2 trang</button>
        <button type="button" id="mmGoScrollBtn" class="min-h-[34px] px-3 py-1 rounded-lg text-xs font-extrabold text-ink-600 hover:bg-cream-bg transition">Đọc dọc</button>
        <button type="button" class="min-h-[34px] px-3 py-1 rounded-lg text-xs font-extrabold bg-honey-500 text-white shadow-xs">Sơ đồ tư duy</button>
        <button type="button" id="mmGoCheatsheetBtn" class="min-h-[34px] px-3 py-1 rounded-lg text-xs font-extrabold text-ink-600 hover:bg-cream-bg transition">12 Bẫy thi</button>
      </div>
      <div class="relative w-full sm:w-72">
        <svg class="w-4 h-4 text-ink-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true"><use href="#i-search"/></svg>
        <input id="mmSearchInput" type="text" value="${escapeHtml(mm.search || "")}" placeholder="Tìm điểm ngữ pháp, bẫy, Unit..."
          class="w-full pl-10 pr-4 py-2 rounded-full border border-cream-border bg-white shadow-xs text-sm text-ink-900 focus:outline-none focus:border-honey-500" />
      </div>
    </div>

    <!-- UNIFIED CONTROL BENTO BAR -->
    <div class="bento-card p-3 sm:p-3.5 flex flex-wrap items-center justify-between gap-2.5">
      <div class="flex flex-wrap items-center gap-2">
        <!-- View Mode: SVG Mind Map vs Vertical Tree -->
        <div class="inline-flex rounded-full bg-cream-bg p-1 border border-cream-border">
          <button type="button" data-mm-mode="canvas" class="mm-mode-btn min-h-[34px] px-3.5 py-1 rounded-full text-xs font-extrabold inline-flex items-center gap-1.5 transition ${
            mm.mode === "canvas" ? "bg-white text-ink-900 shadow-nyan-pill" : "text-ink-600 hover:text-ink-900"
          }"><svg class="w-3.5 h-3.5 text-skysoft-600" aria-hidden="true"><use href="#i-network"/></svg> Sơ đồ Mind Map</button>
          <button type="button" data-mm-mode="tree" class="mm-mode-btn min-h-[34px] px-3.5 py-1 rounded-full text-xs font-extrabold inline-flex items-center gap-1.5 transition ${
            mm.mode === "tree" ? "bg-white text-ink-900 shadow-nyan-pill" : "text-ink-600 hover:text-ink-900"
          }"><svg class="w-3.5 h-3.5 text-honey-600" aria-hidden="true"><use href="#i-git-branch"/></svg> Cây kiến thức</button>
        </div>

        <!-- Grouping: 5 Cross-Unit Clusters vs 10 Units -->
        <div class="inline-flex rounded-full bg-cream-bg p-1 border border-cream-border">
          <button type="button" data-mm-group-by="clusters" class="mm-groupby-btn min-h-[34px] px-3 py-1 rounded-full text-xs font-extrabold transition ${
            mm.groupBy === "clusters" ? "bg-ink-900 text-white shadow-xs" : "text-ink-600 hover:text-ink-900"
          }">5 Cụm liên kết</button>
          <button type="button" data-mm-group-by="units" class="mm-groupby-btn min-h-[34px] px-3 py-1 rounded-full text-xs font-extrabold transition ${
            mm.groupBy === "units" ? "bg-ink-900 text-white shadow-xs" : "text-ink-600 hover:text-ink-900"
          }">10 Unit</button>
        </div>
      </div>

      <!-- Mastery Heatmap Filter Pills (100% consistent labels with legend below) -->
      <div class="flex flex-wrap items-center gap-1.5">
        ${[
          ["all", `Tất cả (${allNodes.length})`, "#1E241E"],
          ["weak", `Đang hổng (${cntWeak})`, "#DC3553"],
          ["learning", `Đang học (${cntLearning})`, "#F28C28"],
          ["mastered", `Đã vững (${cntMastered})`, "#3F8E4F"]
        ].map(([val, lbl, dot]) => `
          <button type="button" data-mm-status="${val}" class="mm-status-btn min-h-[34px] px-3 py-1 rounded-full text-xs font-extrabold border inline-flex items-center gap-1.5 transition ${
            mm.statusFilter === val
              ? "bg-ink-900 text-white border-ink-900 shadow-xs"
              : "bg-white text-ink-700 border-cream-border hover:bg-cream-bg"
          }">
            ${val !== "all" ? `<span class="w-2 h-2 rounded-full" style="background:${dot}"></span>` : ""}
            <span>${lbl}</span>
          </button>
        `).join("")}
      </div>
    </div>

    <!-- MAIN 12-COL BENTO SPLIT: 8-COL MAP/TREE | 4-COL LIVE INSPECTOR -->
    <div class="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      <div class="xl:col-span-8 bento-card overflow-hidden">
        <!-- Map Sub-header Bar -->
        <div class="px-4 py-3 border-b border-cream-border bg-cream-warm/65 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div class="font-extrabold text-ink-800 flex items-center gap-2">
            <span>${mm.mode === "canvas" ? "Sơ đồ tư duy tương tác (SVG)" : "Cây phân nhánh kiến thức"}</span>
            <span class="text-ink-400">•</span>
            <span class="text-ink-500 font-bold">${mm.groupBy === "clusters" ? "Gom theo 5 nhóm ngữ pháp xuyên suốt 10 Unit" : "Sắp xếp tuần tự Unit 1 → Unit 10"}</span>
          </div>
          <div class="flex flex-wrap items-center gap-3 text-[11px] font-bold text-ink-600">
            <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-[#3F8E4F]"></span> Đã vững (${cntMastered})</span>
            <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-[#F28C28]"></span> Đang học (${cntLearning})</span>
            <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-[#DC3553]"></span> Đang hổng (${cntWeak})</span>
            <span class="hidden sm:inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-[#9CA59A]"></span> Chưa học (${cntUnstarted})</span>
          </div>
        </div>

        ${mm.mode === "canvas"
          ? buildInteractiveSvgMindMap(graph, groups, mm, selectedNode?.id)
          : buildVerticalKnowledgeTree(groups, mm, selectedNode?.id, allNodesMap)}
      </div>

      <div class="xl:col-span-4 min-w-0">
        ${buildInspectorPanelHtml(selectedNode, allNodesMap)}
      </div>
    </div>
  `;

  // Bind controls
  el.querySelectorAll(".mm-mode-btn").forEach(btn => btn.addEventListener("click", () => {
    mm.mode = btn.dataset.mmMode;
    renderMindMap();
  }));
  el.querySelectorAll(".mm-groupby-btn").forEach(btn => btn.addEventListener("click", () => {
    mm.groupBy = btn.dataset.mmGroupBy;
    mm.panX = 0; mm.panY = 0; mm.zoom = 1;
    renderMindMap();
  }));
  el.querySelectorAll(".mm-status-btn").forEach(btn => btn.addEventListener("click", () => {
    mm.statusFilter = btn.dataset.mmStatus;
    renderMindMap();
  }));

  const searchEl = document.getElementById("mmSearchInput");
  if (searchEl) {
    searchEl.addEventListener("keydown", e => { if (e.key.length === 1 || e.key === "Backspace" || e.key === " ") playKeyClick(e.key); });
    searchEl.addEventListener("input", e => {
      mm.search = e.target.value;
      renderMindMap();
      const inp = document.getElementById("mmSearchInput");
      if (inp) { inp.focus(); inp.selectionStart = inp.selectionEnd = inp.value.length; }
    });
  }

  // Group collapse/expand
  el.querySelectorAll(".mm-group-toggle").forEach(gEl => gEl.addEventListener("click", () => {
    const gid = gEl.dataset.mmGroup;
    if (!mm.collapsedGroups) mm.collapsedGroups = {};
    mm.collapsedGroups[gid] = !mm.collapsedGroups[gid];
    renderMindMap();
  }));

  // Leaf selection
  el.querySelectorAll(".mm-leaf-node").forEach(nEl => nEl.addEventListener("click", () => {
    mm.selectedNodeId = nEl.dataset.mmNode;
    renderMindMap();
  }));

  // Cross-unit related node jump!
  el.querySelectorAll(".mm-related-btn").forEach(btn => btn.addEventListener("click", () => {
    const targetId = btn.dataset.mmJumpNode;
    const targetNode = allNodesMap[targetId];
    if (!targetNode) return;
    mm.statusFilter = "all";
    mm.search = "";
    if (mm.collapsedGroups) {
      delete mm.collapsedGroups[targetNode.cluster];
      delete mm.collapsedGroups[`unit_${targetNode.unit}`];
    }
    mm.selectedNodeId = targetId;
    renderMindMap();
    showToast(`Đã liên kết sang Unit ${targetNode.unit}: ${targetNode.shortLabel}`, "info");
  }));

  // Inspector audio & cross-tab action buttons
  el.querySelectorAll(".mm-speak-btn").forEach(btn => btn.addEventListener("click", () => {
    speakEnglish(btn.dataset.mmSpeak);
  }));

  document.getElementById("mmGoQuizBtn")?.addEventListener("click", e => {
    const u = String(e.currentTarget.dataset.unit || "1");
    const t = e.currentTarget.dataset.qtype || "all";
    uiState.quizFilter = { unit: u, type: t, set: "all" };
    uiState.quizCurrentIdx = 0;
    appHooks.switchTab("quiz");
  });

  document.getElementById("mmGoVocabBtn")?.addEventListener("click", e => {
    const u = Number(e.currentTarget.dataset.unit || 1);
    uiState.fcState.deckFilter = `unit_${u}`;
    uiState.fcState.subView = "study";
    appHooks.buildFlashcardQueue(true);
    appHooks.switchTab("flashcards");
  });

  document.getElementById("mmBackBookBtn")?.addEventListener("click", () => {
    playKeyClick();
    uiState.theoryViewMode = "book";
    appHooks.switchTab("theory");
  });
  document.getElementById("mmGoScrollBtn")?.addEventListener("click", () => {
    playKeyClick();
    uiState.theoryViewMode = "scroll";
    appHooks.switchTab("theory");
  });
  document.getElementById("mmGoCheatsheetBtn")?.addEventListener("click", () => {
    playKeyClick();
    uiState.theoryViewMode = "cheatsheet";
    appHooks.switchTab("theory");
  });
  document.getElementById("mmGoTheoryBtn")?.addEventListener("click", e => {
    const u = Number(e.currentTarget.dataset.unit || 1);
    uiState.activeTheoryUnit = u;
    uiState.theoryViewMode = "book";
    uiState.theorySubTab = e.currentTarget.dataset.tsub || "core";
    appHooks.switchTab("theory");
  });

  // Interactive Pan & Zoom on SVG Canvas
  const viewport = document.getElementById("mmCanvasViewport");
  const tfGroup = document.getElementById("mmViewportTransform");
  const zoomLabel = document.getElementById("mmZoomLabel");
  if (viewport && tfGroup) {
    const applyTransform = () => {
      tfGroup.setAttribute("transform", `translate(${mm.panX || 0}, ${mm.panY || 0}) scale(${mm.zoom || 1})`);
      if (zoomLabel) zoomLabel.textContent = `${Math.round((mm.zoom || 1) * 100)}%`;
    };

    document.getElementById("mmZoomInBtn")?.addEventListener("click", () => {
      mm.zoom = Math.min(1.85, +((mm.zoom || 1) + 0.15).toFixed(2));
      applyTransform();
    });
    document.getElementById("mmZoomOutBtn")?.addEventListener("click", () => {
      mm.zoom = Math.max(0.55, +((mm.zoom || 1) - 0.15).toFixed(2));
      applyTransform();
    });
    document.getElementById("mmZoomResetBtn")?.addEventListener("click", () => {
      mm.zoom = 1; mm.panX = 0; mm.panY = 0;
      applyTransform();
    });

    let dragging = false;
    let startX = 0, startY = 0, origPanX = 0, origPanY = 0;
    viewport.addEventListener("pointerdown", ev => {
      if (ev.target.closest(".mm-node-group") || ev.target.closest("button")) return;
      dragging = true;
      startX = ev.clientX;
      startY = ev.clientY;
      origPanX = mm.panX || 0;
      origPanY = mm.panY || 0;
      viewport.setPointerCapture?.(ev.pointerId);
    });
    viewport.addEventListener("pointermove", ev => {
      if (!dragging) return;
      mm.panX = origPanX + (ev.clientX - startX);
      mm.panY = origPanY + (ev.clientY - startY);
      applyTransform();
    });
    const endDrag = () => { dragging = false; };
    viewport.addEventListener("pointerup", endDrag);
    viewport.addEventListener("pointercancel", endDrag);
  }
}

// Helper: Open Mind Map focused directly on a specific Unit from Dashboard / Theory
export function openMindMapForUnit(unitNum) {
  uiState.mindmapState.groupBy = "units";
  uiState.mindmapState.statusFilter = "all";
  uiState.mindmapState.search = "";
  const firstOfUnit = (db.KNOWLEDGE_GRAPH?.nodes || []).find(n => n.unit === unitNum);
  if (firstOfUnit) uiState.mindmapState.selectedNodeId = firstOfUnit.id;
  if (uiState.mindmapState.collapsedGroups) delete uiState.mindmapState.collapsedGroups[`unit_${unitNum}`];
  appHooks.switchTab("mindmap");
}
