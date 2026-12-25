(() => {
  "use strict";

  const STORAGE_KEY = "kyotsu-test-nav:v1";
  const BIN_SIZE = 5;
  const SVG_NS = "http://www.w3.org/2000/svg";

  const state = {
    manifest: null,
    yearCache: new Map(),
    year: null,
    subjectId: null,
    score: null,
    sortMode: "section",
    selectedBinIndex: null,
    scoresByKey: {},
    currentBins: [],
  };

  const els = {
    headerSubtitle: document.getElementById("header-subtitle"),
    yearTabs: document.getElementById("year-tabs"),
    subjectSelect: document.getElementById("subject-select"),
    maxScoreLabel: document.getElementById("max-score-label"),
    avgBtn: document.getElementById("avg-btn"),
    clearBtn: document.getElementById("clear-btn"),
    stepDown: document.getElementById("step-down"),
    stepUp: document.getElementById("step-up"),
    scoreInput: document.getElementById("score-input"),
    scoreSlider: document.getElementById("score-slider"),
    sliderMid: document.getElementById("slider-mid"),
    sliderMax: document.getElementById("slider-max"),
    scoreHint: document.getElementById("score-hint"),
    statusBanner: document.getElementById("status-banner"),
    resultCard: document.getElementById("result-card"),
    metricDeviation: document.getElementById("metric-deviation"),
    metricScoreRate: document.getElementById("metric-score-rate"),
    metricDiff: document.getElementById("metric-diff"),
    metricTopPct: document.getElementById("metric-top-pct"),
    metricTopNote: document.getElementById("metric-top-note"),
    metricRank: document.getElementById("metric-rank"),
    metricRankNote: document.getElementById("metric-rank-note"),
    metricStage: document.getElementById("metric-stage"),
    stageMiniBar: document.getElementById("stage-mini-bar"),
    metricQuintile: document.getElementById("metric-quintile"),
    metricQuintileNote: document.getElementById("metric-quintile-note"),
    statMean: document.getElementById("stat-mean"),
    statSd: document.getElementById("stat-sd"),
    statCount: document.getElementById("stat-count"),
    statRange: document.getElementById("stat-range"),
    binInspector: document.getElementById("bin-inspector"),
    chartContainer: document.getElementById("chart-container"),
    quintileStrip: document.getElementById("quintile-strip"),
    stageTableBody: document.querySelector("#stage-table tbody"),
    questionsSummary: document.getElementById("questions-summary"),
    sortTabs: document.getElementById("sort-tabs"),
    questionsBody: document.getElementById("questions-body"),
  };

  function loadStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        state.scoresByKey = parsed.scoresByKey && typeof parsed.scoresByKey === "object" ? parsed.scoresByKey : {};
        if (parsed.sortMode === "section" || parsed.sortMode === "asc" || parsed.sortMode === "desc") {
          state.sortMode = parsed.sortMode;
        }
        return parsed;
      }
    } catch (_) {
      // localStorage が無効な環境でも動作を継続する
    }
    return null;
  }

  function saveStorage() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          year: state.year,
          subjectId: state.subjectId,
          sortMode: state.sortMode,
          scoresByKey: state.scoresByKey,
        })
      );
    } catch (_) {
      // ignore quota or privacy errors
    }
  }

  function scoreKey(year, subjectId) {
    return `${year}:${subjectId}`;
  }

  function showError(message) {
    els.statusBanner.textContent = message;
    els.statusBanner.hidden = false;
  }

  function hideError() {
    els.statusBanner.hidden = true;
    els.statusBanner.textContent = "";
  }

  function fmtInt(n) {
    return Number(n).toLocaleString("ja-JP");
  }

  function fmtFixed(n, digits = 1) {
    return Number(n).toFixed(digits);
  }

  function fmtPct(ratio, digits = 1) {
    if (ratio === null || ratio === undefined || Number.isNaN(ratio)) return "—";
    return `${(ratio * 100).toFixed(digits)}%`;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getCurrentYearData() {
    return state.yearCache.get(state.year) || null;
  }

  function getCurrentSubject() {
    const yd = getCurrentYearData();
    if (!yd) return null;
    return yd.subjects.find((s) => s.id === state.subjectId) || yd.subjects[0] || null;
  }

  async function fetchJson(path) {
    const res = await fetch(path);
    if (!res.ok) {
      throw new Error(`${path} の読み込みに失敗しました（HTTP ${res.status}）`);
    }
    return res.json();
  }

  async function ensureYearData(year) {
    if (state.yearCache.has(year)) {
      return state.yearCache.get(year);
    }
    const meta = state.manifest.years.find((y) => y.year === year);
    if (!meta) throw new Error(`${year}年度のデータ情報が見つかりません`);
    const data = await fetchJson(`./${meta.file}`);
    state.yearCache.set(year, data);
    return data;
  }

  function renderYearTabs() {
    els.yearTabs.innerHTML = "";
    for (const y of state.manifest.years) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `year-tab${y.year === state.year ? " is-active" : ""}`;
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", y.year === state.year ? "true" : "false");
      btn.innerHTML = `<span>${y.year}年度</span><span class="tab-era">${escapeHtml(y.label)}</span>`;
      btn.addEventListener("click", () => selectYear(y.year));
      els.yearTabs.appendChild(btn);
    }
  }

  function renderSubjectOptions(yearData) {
    els.subjectSelect.innerHTML = "";
    const groups = [];
    const groupMap = new Map();

    for (const subj of yearData.subjects) {
      const cat = subj.category || "その他";
      if (!groupMap.has(cat)) {
        const list = [];
        groupMap.set(cat, list);
        groups.push([cat, list]);
      }
      groupMap.get(cat).push(subj);
    }

    for (const [cat, list] of groups) {
      const optgroup = document.createElement("optgroup");
      optgroup.label = cat;
      for (const subj of list) {
        const opt = document.createElement("option");
        opt.value = subj.id;
        opt.textContent = `${subj.name}（${subj.maxScore}点）`;
        optgroup.appendChild(opt);
      }
      els.subjectSelect.appendChild(optgroup);
    }

    const exists = yearData.subjects.some((s) => s.id === state.subjectId);
    if (!exists) {
      state.subjectId = yearData.subjects[0].id;
    }
    els.subjectSelect.value = state.subjectId;
  }

  function computeMetrics(subj, score) {
    const deviation = subj.sd > 0 ? 50 + (10 * (score - subj.mean)) / subj.sd : 50;
    const diff = score - subj.mean;
    const scoreRate = subj.maxScore > 0 ? score / subj.maxScore : 0;

    let atOrAbove = 0;
    for (let s = score; s <= subj.maxScore; s += 1) {
      atOrAbove += subj.dist[s] || 0;
    }
    const sameScoreCount = subj.dist[score] || 0;
    const strictlyAbove = atOrAbove - sameScoreCount;
    const topRatio = subj.count > 0 ? atOrAbove / subj.count : 0;

    // 同点者がいる場合は「上からの順位（同点最上位〜最下位）」も把握できるようにする
    const bestRank = strictlyAbove + 1;
    const worstRank = atOrAbove;

    const stageObj =
      subj.stages.find((st) => st.min !== null && st.max !== null && score >= st.min && score <= st.max) || null;

    const [f1, f2, f3, f4] = subj.quintiles;
    let quintileLabel = "";
    let quintileRange = "";
    if (score >= f4) {
      quintileLabel = "F4 以上（上位20%圏）";
      quintileRange = `${f4}点〜${subj.maxScore}点`;
    } else if (score >= f3) {
      quintileLabel = "F3〜F4（上位40%圏）";
      quintileRange = `${f3}点〜${f4 - 1}点`;
    } else if (score >= f2) {
      quintileLabel = "F2〜F3（中位層）";
      quintileRange = `${f2}点〜${f3 - 1}点`;
    } else if (score >= f1) {
      quintileLabel = "F1〜F2（下位40%圏）";
      quintileRange = `${f1}点〜${f2 - 1}点`;
    } else {
      quintileLabel = "F1 未満（下位20%圏）";
      quintileRange = `0点〜${f1 - 1}点`;
    }

    return {
      deviation,
      diff,
      scoreRate,
      atOrAbove,
      sameScoreCount,
      bestRank,
      worstRank,
      topRatio,
      stageObj,
      quintileLabel,
      quintileRange,
    };
  }

  function buildBins(subj) {
    const bins = [];
    for (let start = 0; start <= subj.maxScore; start += BIN_SIZE) {
      const end = Math.min(start + BIN_SIZE - 1, subj.maxScore);
      let count = 0;
      for (let s = start; s <= end; s += 1) {
        count += subj.dist[s] || 0;
      }
      bins.push({
        index: bins.length,
        start,
        end,
        count,
        ratio: subj.count > 0 ? count / subj.count : 0,
        cumulativeTop: 0,
      });
    }

    let running = 0;
    for (let i = bins.length - 1; i >= 0; i -= 1) {
      running += bins[i].count;
      bins[i].cumulativeTop = subj.count > 0 ? running / subj.count : 0;
    }
    return bins;
  }

  function syncScoreControls(subj) {
    els.maxScoreLabel.textContent = `/ ${subj.maxScore}点`;
    els.scoreInput.max = String(subj.maxScore);
    els.scoreInput.placeholder = `0〜${subj.maxScore}`;
    els.scoreSlider.max = String(subj.maxScore);
    els.sliderMid.textContent = String(Math.round(subj.maxScore / 2));
    els.sliderMax.textContent = String(subj.maxScore);

    if (state.score === null) {
      els.scoreInput.value = "";
      els.scoreSlider.value = String(Math.round(subj.mean));
    } else {
      els.scoreInput.value = String(state.score);
      els.scoreSlider.value = String(state.score);
    }
    els.scoreHint.textContent = "";
  }

  function renderResult(subj) {
    els.statMean.textContent = `${fmtFixed(subj.mean, 2)}点`;
    els.statSd.textContent = fmtFixed(subj.sd, 2);
    els.statCount.textContent = `${fmtInt(subj.count)}人`;
    els.statRange.textContent = `${subj.highest} / ${subj.lowest}`;

    const stageNumsPresent = new Set(subj.stages.map((s) => s.stage));

    if (state.score === null) {
      els.resultCard.classList.add("is-empty");
      els.metricDeviation.textContent = "—";
      els.metricScoreRate.textContent = "—";
      els.metricDiff.textContent = "—";
      els.metricTopPct.textContent = "—";
      els.metricTopNote.textContent = "得点を入力すると算出";
      els.metricRank.textContent = "—";
      els.metricRankNote.textContent = `${fmtInt(subj.count)}人中`;
      els.metricStage.textContent = "—";
      els.metricQuintile.textContent = "—";
      els.metricQuintileNote.textContent = "F1〜F4で判定";
      els.stageMiniBar.innerHTML = Array.from({ length: 9 }, (_, idx) => {
        const s = idx + 1;
        return `<span class="${stageNumsPresent.has(s) ? "" : "is-empty-stage"}"></span>`;
      }).join("");
      return;
    }

    const m = computeMetrics(subj, state.score);
    els.resultCard.classList.remove("is-empty");
    els.metricDeviation.textContent = fmtFixed(m.deviation, 1);
    els.metricScoreRate.textContent = fmtPct(m.scoreRate, 1);
    els.metricDiff.textContent = `${m.diff >= 0 ? "+" : ""}${fmtFixed(m.diff, 2)}点`;
    els.metricTopPct.textContent = `上位 ${fmtFixed(m.topRatio * 100, 1)}%`;
    els.metricTopNote.textContent = `同点以上 ${fmtInt(m.atOrAbove)}人`;

    // 推定順位：同点含む最上位〜同点人数を併記（同点者が複数なら範囲ではなく代表値＋注記で直感的に）
    els.metricRank.textContent = `約 ${fmtInt(m.atOrAbove)}位`;
    if (m.sameScoreCount > 0) {
      els.metricRankNote.textContent = `${fmtInt(subj.count)}人中（同点 ${fmtInt(m.sameScoreCount)}人）`;
    } else {
      els.metricRankNote.textContent = `${fmtInt(subj.count)}人中（該当点 0人）`;
    }

    if (m.stageObj) {
      els.metricStage.textContent = `${m.stageObj.stage} 段階`;
    } else {
      els.metricStage.textContent = "—";
    }

    els.stageMiniBar.innerHTML = Array.from({ length: 9 }, (_, idx) => {
      const s = idx + 1;
      const cls = [];
      if (!stageNumsPresent.has(s)) cls.push("is-empty-stage");
      if (m.stageObj && s === m.stageObj.stage) cls.push("is-current");
      return `<span class="${cls.join(" ")}"></span>`;
    }).join("");

    els.metricQuintile.textContent = m.quintileLabel;
    els.metricQuintileNote.textContent = `目安: ${m.quintileRange}`;
  }

  function renderReferenceDetails(subj) {
    const [f1, f2, f3, f4] = subj.quintiles;
    const labels = [
      ["F1 (20%)", f1],
      ["F2 (40%)", f2],
      ["F3 (60%)", f3],
      ["F4 (80%)", f4],
    ];
    els.quintileStrip.innerHTML = labels
      .map(([lbl, val]) => `<div class="q-chip"><span>${lbl}</span><strong>${val}点</strong></div>`)
      .join("");

    const activeStage =
      state.score !== null
        ? subj.stages.find((st) => st.min !== null && st.max !== null && state.score >= st.min && state.score <= st.max)
        : null;

    els.stageTableBody.innerHTML = subj.stages
      .map((st) => {
        const range = st.min === null ? "該当なし" : st.min === st.max ? `${st.min}点` : `${st.min}〜${st.max}点`;
        const isCurrent = activeStage && activeStage.stage === st.stage;
        return `
          <tr class="${isCurrent ? "is-current-row" : ""}">
            <td>${st.stage}段階</td>
            <td>${range}</td>
            <td class="num">${fmtInt(st.count)}人</td>
            <td class="num">${fmtFixed(st.ratio, 2)}%</td>
          </tr>
        `;
      })
      .join("");
  }

  function updateBinInspector(bin) {
    if (!bin) {
      els.binInspector.textContent = "棒をタップ（またはホバー）すると得点帯の人数・比率を表示します";
      return;
    }
    const label = bin.start === bin.end ? `${bin.start}点` : `${bin.start}〜${bin.end}点`;
    els.binInspector.innerHTML =
      `<span><strong>${label}</strong>：${fmtInt(bin.count)}人（${fmtFixed(bin.ratio * 100, 2)}%） ／ この得点帯以上 <strong>${fmtFixed(bin.cumulativeTop * 100, 1)}%</strong></span>`;
  }

  function createSvgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  }

  function renderChart(subj) {
    const bins = buildBins(subj);
    state.currentBins = bins;

    if (state.selectedBinIndex === null && state.score !== null) {
      state.selectedBinIndex = Math.floor(state.score / BIN_SIZE);
    } else if (state.selectedBinIndex !== null && state.selectedBinIndex >= bins.length) {
      state.selectedBinIndex = null;
    }

    const userBinIndex = state.score !== null ? Math.floor(state.score / BIN_SIZE) : null;
    const activeBin = state.selectedBinIndex !== null ? bins[state.selectedBinIndex] : null;
    updateBinInspector(activeBin);

    const width = 640;
    const height = 236;
    const pad = { top: 24, right: 16, bottom: 32, left: 42 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const maxRatio = Math.max(...bins.map((b) => b.ratio), 0.01);
    const niceMax = Math.ceil((maxRatio * 100) / 2) * 2 / 100 || 0.02;
    const scaleMax = Math.max(niceMax, maxRatio * 1.08);

    const svg = createSvgEl("svg", {
      viewBox: `0 0 ${width} ${height}`,
      class: "chart-svg",
      role: "img",
      "aria-label": `${subj.name}の5点刻み得点分布グラフ`,
    });

    // Y軸グリッド線
    const yTicks = 4;
    for (let i = 0; i <= yTicks; i += 1) {
      const val = (scaleMax * i) / yTicks;
      const y = pad.top + plotH - (val / scaleMax) * plotH;
      svg.appendChild(
        createSvgEl("line", {
          x1: pad.left,
          x2: width - pad.right,
          y1: y,
          y2: y,
          stroke: "var(--border)",
          "stroke-width": i === 0 ? 1.2 : 1,
        })
      );
      const txt = createSvgEl("text", {
        x: pad.left - 6,
        y: y + 3.5,
        "text-anchor": "end",
        fill: "var(--text-muted)",
        "font-size": "10",
      });
      txt.textContent = `${(val * 100).toFixed(val * 100 >= 10 ? 0 : 1)}%`;
      svg.appendChild(txt);
    }

    // ヒストグラム棒と座標系を単一のルールで統一する
    const barSlot = plotW / bins.length;
    const gap = Math.max(1, Math.min(3, barSlot * 0.14));
    const barWidth = Math.max(1.5, barSlot - gap);
    const binLeftX = (idx) => pad.left + idx * barSlot + gap / 2;

    const xForScore = (s, { isDiscrete = false } = {}) => {
      const clamped = Math.max(0, Math.min(subj.maxScore, s));
      const binIndex = Math.floor(clamped / BIN_SIZE);
      const bin = bins[binIndex];
      // 満点単独ビン（例: 50, 100, 200）は棒の中央に配置する
      if (bin.start === bin.end) {
        return binLeftX(binIndex) + barWidth / 2;
      }
      const offset = isDiscrete ? clamped - bin.start + 0.5 : clamped - bin.start;
      const frac = Math.max(0, Math.min(1, offset / BIN_SIZE));
      return binLeftX(binIndex) + frac * barWidth;
    };

    const xForBoundary = (s) => {
      const binIndex = Math.floor(Math.max(0, Math.min(subj.maxScore, s)) / BIN_SIZE);
      return pad.left + binIndex * barSlot;
    };

    // 5分値 F1〜F4 の補助線
    subj.quintiles.forEach((qv, idx) => {
      const x = xForScore(qv, { isDiscrete: true });
      svg.appendChild(
        createSvgEl("line", {
          x1: x,
          x2: x,
          y1: pad.top,
          y2: pad.top + plotH,
          stroke: "var(--q-line)",
          "stroke-width": 1,
          "stroke-dasharray": "2 3",
          opacity: "0.75",
        })
      );
      const qlbl = createSvgEl("text", {
        x,
        y: pad.top + plotH + 28,
        "text-anchor": "middle",
        fill: "var(--text-muted)",
        "font-size": "8.5",
      });
      qlbl.textContent = `F${idx + 1}`;
      svg.appendChild(qlbl);
    });

    // ヒストグラム棒
    bins.forEach((bin) => {
      const barH = (bin.ratio / scaleMax) * plotH;
      const x = binLeftX(bin.index);
      const w = barWidth;
      const y = pad.top + plotH - barH;

      const classes = ["chart-bar"];
      if (userBinIndex === bin.index) classes.push("is-user");
      if (state.selectedBinIndex === bin.index) classes.push("is-selected");

      const rect = createSvgEl("rect", {
        x,
        y,
        width: w,
        height: Math.max(barH, bin.count > 0 ? 1.5 : 0),
        rx: 2,
        class: classes.join(" "),
        "data-bin-index": bin.index,
      });

      const handlePick = () => {
        state.selectedBinIndex = bin.index;
        svg.querySelectorAll(".chart-bar.is-selected").forEach((el) => el.classList.remove("is-selected"));
        rect.classList.add("is-selected");
        updateBinInspector(bin);
      };

      rect.addEventListener("click", handlePick);
      rect.addEventListener("pointerenter", (e) => {
        if (e.pointerType === "mouse") handlePick();
      });

      svg.appendChild(rect);

      // ヒットエリア（背の低い棒でもスマホでタップしやすくする）
      const hitRect = createSvgEl("rect", {
        x: pad.left + bin.index * barSlot,
        y: pad.top,
        width: barSlot,
        height: plotH,
        fill: "transparent",
        cursor: "pointer",
      });
      hitRect.addEventListener("click", handlePick);
      hitRect.addEventListener("pointerenter", (e) => {
        if (e.pointerType === "mouse") handlePick();
      });
      svg.appendChild(hitRect);
    });

    // X軸ラベル
    const xStep = subj.maxScore === 200 ? 40 : subj.maxScore === 100 ? 20 : 10;
    for (let s = 0; s <= subj.maxScore; s += xStep) {
      const isMax = s === subj.maxScore;
      const x = isMax ? binLeftX(bins.length - 1) + barWidth / 2 : xForBoundary(s);
      const lbl = createSvgEl("text", {
        x,
        y: pad.top + plotH + 15,
        "text-anchor": s === 0 ? "start" : "middle",
        fill: "var(--text-muted)",
        "font-size": "10",
      });
      lbl.textContent = String(s);
      svg.appendChild(lbl);
    }

    // 平均点ライン
    const meanX = xForScore(subj.mean, { isDiscrete: false });
    svg.appendChild(
      createSvgEl("line", {
        x1: meanX,
        x2: meanX,
        y1: pad.top - 4,
        y2: pad.top + plotH,
        stroke: "var(--mean-line)",
        "stroke-width": 2,
        "stroke-dasharray": "4 3",
      })
    );
    const meanLabelX = Math.max(pad.left + 26, Math.min(width - pad.right - 26, meanX));
    const meanText = createSvgEl("text", {
      x: meanLabelX,
      y: pad.top - 9,
      "text-anchor": "middle",
      fill: "var(--mean-line)",
      "font-size": "10",
      "font-weight": "700",
    });
    meanText.textContent = `平均 ${fmtFixed(subj.mean, 1)}`;
    svg.appendChild(meanText);

    // 自分の得点ライン
    if (state.score !== null) {
      const userX = xForScore(state.score, { isDiscrete: true });
      svg.appendChild(
        createSvgEl("line", {
          x1: userX,
          x2: userX,
          y1: pad.top,
          y2: pad.top + plotH,
          stroke: "var(--user)",
          "stroke-width": 2.2,
        })
      );
      svg.appendChild(
        createSvgEl("circle", {
          cx: userX,
          cy: pad.top,
          r: 4,
          fill: "var(--user)",
        })
      );
      const tooCloseToMean = Math.abs(userX - meanX) < 62;
      const userLabelX = Math.max(pad.left + 22, Math.min(width - pad.right - 22, userX));
      if (tooCloseToMean) {
        const bgRect = createSvgEl("rect", {
          x: userLabelX - 20,
          y: pad.top + 3,
          width: 40,
          height: 14,
          rx: 4,
          fill: "var(--surface)",
          opacity: "0.9",
        });
        svg.appendChild(bgRect);
      }
      const userText = createSvgEl("text", {
        x: userLabelX,
        y: tooCloseToMean ? pad.top + 13.5 : pad.top - 9,
        "text-anchor": "middle",
        fill: "var(--user)",
        "font-size": "10",
        "font-weight": "800",
      });
      userText.textContent = `${state.score}点`;
      svg.appendChild(userText);
    }

    els.chartContainer.innerHTML = "";
    els.chartContainer.appendChild(svg);
  }

  function accuracyTier(rate) {
    if (rate === null || rate === undefined) return "mid";
    if (rate >= 0.7) return "high";
    if (rate >= 0.4) return "mid";
    return "low";
  }

  function renderQuestionRow(item, sectionNumber = null) {
    const rate = item.accuracyRate;
    const tier = accuracyTier(rate);
    const pctWidth = rate !== null ? Math.max(0, Math.min(100, rate * 100)) : 0;
    const showScoreRateDiff =
      item.scoreRate !== null &&
      item.accuracyRate !== null &&
      Math.abs(item.scoreRate - item.accuracyRate) >= 0.002;

    const daiBadge = sectionNumber !== null ? `<span class="q-dai-badge">第${sectionNumber}問</span>` : "";
    const metaParts = [];
    if (item.maxPoints !== null) metaParts.push(`配点${item.maxPoints}`);
    if (item.avg !== null) metaParts.push(`平均${fmtFixed(item.avg, 2)}`);

    return `
      <div class="q-row${sectionNumber !== null ? " q-row-flat" : ""}">
        <div class="q-id-col">
          <div class="q-no-line">${daiBadge}<span>${escapeHtml(item.no)}</span></div>
          <div class="q-meta">${metaParts.join(" / ")}</div>
        </div>
        <div class="q-bar-col">
          <div class="q-bar-track">
            <div class="q-bar-fill is-${tier}" style="width:${pctWidth.toFixed(1)}%"></div>
          </div>
          ${showScoreRateDiff ? `<div class="q-sub-rate">得点率 ${fmtPct(item.scoreRate, 1)}</div>` : ""}
        </div>
        <div class="q-pct-col is-${tier}">${fmtPct(rate, 1)}</div>
      </div>
    `;
  }

  function renderQuestions(subj) {
    els.sortTabs.querySelectorAll(".sort-btn").forEach((btn) => {
      const active = btn.dataset.sort === state.sortMode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });

    if (!subj.questions || !subj.questions.sections.length) {
      els.questionsSummary.textContent = "設問別正答率データがありません";
      els.questionsBody.innerHTML = `<p class="empty-note">この科目の設問別正答率データは収録されていません。</p>`;
      return;
    }

    els.questionsSummary.textContent = `科目全体の平均正答率：${fmtPct(subj.questions.overallAccuracy, 1)}`;

    if (state.sortMode === "section") {
      els.questionsBody.innerHTML = subj.questions.sections
        .map((sec) => {
          const stats = [];
          if (sec.maxPoints !== null) stats.push(`配点${sec.maxPoints}`);
          if (sec.avg !== null) stats.push(`平均${fmtFixed(sec.avg, 1)}`);
          if (sec.scoreRate !== null) stats.push(`得点率${fmtPct(sec.scoreRate, 1)}`);
          if (sec.accuracyRate !== null) stats.push(`正答率${fmtPct(sec.accuracyRate, 1)}`);

          return `
            <div class="q-section-card">
              <div class="q-section-header">
                <div class="q-section-title">第${sec.number}問</div>
                <div class="q-section-stats">${stats.map((t) => `<span>${t}</span>`).join("")}</div>
              </div>
              <div class="q-list">
                ${sec.items.map((item) => renderQuestionRow(item)).join("")}
              </div>
            </div>
          `;
        })
        .join("");
      return;
    }

    const flat = [];
    for (const sec of subj.questions.sections) {
      for (const item of sec.items) {
        flat.push({ sectionNumber: sec.number, item });
      }
    }

    flat.sort((a, b) => {
      const ra = a.item.accuracyRate ?? -1;
      const rb = b.item.accuracyRate ?? -1;
      if (ra !== rb) {
        return state.sortMode === "asc" ? ra - rb : rb - ra;
      }
      return a.sectionNumber - b.sectionNumber;
    });

    els.questionsBody.innerHTML = flat
      .map((entry) => renderQuestionRow(entry.item, entry.sectionNumber))
      .join("");
  }

  function renderAll() {
    const subj = getCurrentSubject();
    if (!subj) return;
    renderResult(subj);
    renderChart(subj);
    renderReferenceDetails(subj);
    renderQuestions(subj);
  }

  function setScore(newScore, { updateInput = true, updateSlider = true } = {}) {
    const subj = getCurrentSubject();
    if (!subj) return;

    if (newScore === null) {
      state.score = null;
      state.selectedBinIndex = null;
      els.scoreHint.textContent = "";
      delete state.scoresByKey[scoreKey(state.year, subj.id)];
    } else {
      const clamped = Math.max(0, Math.min(subj.maxScore, Math.round(newScore)));
      state.score = clamped;
      state.selectedBinIndex = Math.floor(clamped / BIN_SIZE);
      els.scoreHint.textContent = "";
      state.scoresByKey[scoreKey(state.year, subj.id)] = clamped;
    }

    if (updateInput) {
      els.scoreInput.value = state.score === null ? "" : String(state.score);
    }
    if (updateSlider) {
      els.scoreSlider.value = state.score === null ? String(Math.round(subj.mean)) : String(state.score);
    }

    saveStorage();
    renderResult(subj);
    renderChart(subj);
    renderReferenceDetails(subj);
  }

  function restoreScoreForCurrentSubject() {
    const subj = getCurrentSubject();
    if (!subj) return;
    const saved = state.scoresByKey[scoreKey(state.year, subj.id)];
    if (typeof saved === "number" && Number.isFinite(saved)) {
      state.score = Math.max(0, Math.min(subj.maxScore, Math.round(saved)));
    } else {
      state.score = null;
    }
    state.selectedBinIndex = state.score !== null ? Math.floor(state.score / BIN_SIZE) : null;
    syncScoreControls(subj);
  }

  async function selectYear(year) {
    hideError();
    try {
      const yd = await ensureYearData(year);
      state.year = year;
      renderYearTabs();
      renderSubjectOptions(yd);
      restoreScoreForCurrentSubject();
      saveStorage();
      renderAll();
    } catch (err) {
      showError(err instanceof Error ? err.message : String(err));
    }
  }

  function selectSubject(subjectId) {
    state.subjectId = subjectId;
    restoreScoreForCurrentSubject();
    saveStorage();
    renderAll();
  }

  function bindEvents() {
    els.subjectSelect.addEventListener("change", (e) => {
      selectSubject(e.target.value);
    });

    els.scoreInput.addEventListener("input", () => {
      const subj = getCurrentSubject();
      if (!subj) return;
      const raw = els.scoreInput.value.trim();
      if (raw === "") {
        setScore(null, { updateInput: false, updateSlider: true });
        return;
      }
      const val = Number(raw);
      if (!Number.isFinite(val)) {
        els.scoreHint.textContent = "数値を入力してください。";
        return;
      }
      if (val < 0 || val > subj.maxScore) {
        setScore(val, { updateInput: false, updateSlider: true });
        els.scoreHint.textContent = `0〜${subj.maxScore}の範囲で入力してください（自動で収めます）。`;
        return;
      }
      setScore(val, { updateInput: false, updateSlider: true });
    });

    els.scoreInput.addEventListener("blur", () => {
      if (state.score !== null) {
        els.scoreInput.value = String(state.score);
        els.scoreHint.textContent = "";
      }
    });

    els.scoreSlider.addEventListener("input", () => {
      const val = Number(els.scoreSlider.value);
      setScore(val, { updateInput: true, updateSlider: false });
    });

    els.stepDown.addEventListener("click", () => {
      const subj = getCurrentSubject();
      if (!subj) return;
      const base = state.score !== null ? state.score : Math.round(subj.mean);
      setScore(base - 1);
    });

    els.stepUp.addEventListener("click", () => {
      const subj = getCurrentSubject();
      if (!subj) return;
      const base = state.score !== null ? state.score : Math.round(subj.mean);
      setScore(base + 1);
    });

    els.avgBtn.addEventListener("click", () => {
      const subj = getCurrentSubject();
      if (!subj) return;
      setScore(Math.round(subj.mean));
    });

    els.clearBtn.addEventListener("click", () => {
      setScore(null);
    });

    els.sortTabs.addEventListener("click", (e) => {
      const btn = e.target.closest(".sort-btn");
      if (!btn) return;
      const mode = btn.dataset.sort;
      if (!mode || mode === state.sortMode) return;
      state.sortMode = mode;
      saveStorage();
      const subj = getCurrentSubject();
      if (subj) renderQuestions(subj);
    });
  }

  async function init() {
    const saved = loadStorage();
    bindEvents();

    try {
      const manifest = await fetchJson("./data/manifest.json");
      state.manifest = manifest;
      if (!manifest.years || !manifest.years.length) {
        throw new Error("利用可能な年度データがありません。");
      }

      const yearsAsc = [...manifest.years].map((y) => y.year).sort((a, b) => a - b);
      els.headerSubtitle.textContent = `本試験 科目別データ（${yearsAsc[0]}〜${yearsAsc[yearsAsc.length - 1]}年度）`;

      const initialYear =
        saved && manifest.years.some((y) => y.year === saved.year)
          ? saved.year
          : manifest.years[0].year;

      if (saved && typeof saved.subjectId === "string") {
        state.subjectId = saved.subjectId;
      }

      await selectYear(initialYear);
    } catch (err) {
      showError(
        `データの読み込みに失敗しました。ローカルで開く場合は簡易HTTPサーバー（例: python -m http.server）経由でアクセスしてください。(${err instanceof Error ? err.message : err})`
      );
    }
  }

  init();
})();
