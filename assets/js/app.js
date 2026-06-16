/* EMA Environmental Data Explorer v0.2 — structured workbook edition */

const state = {
  data: null,
  maps: {},
  selectedIndicatorId: null,
  comparisonMode: false,
  compareSelection: new Set(),
  charts: {},
  smallCharts: {},
  currentChartConfig: null,
};

const $ = (id) => document.getElementById(id);
const qsa = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const unique = (arr) => [...new Set(arr.filter(v => v !== null && v !== undefined && v !== ""))];
const sortYear = (a, b) => Number(a.data_year || 0) - Number(b.data_year || 0);

function esc(value) {
  const s = value === null || value === undefined ? "" : String(value);
  return s.replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[m]));
}

function showToast(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.add("show");
  window.setTimeout(() => toast.classList.remove("show"), 2600);
}

function fmt(n, digits = 1) {
  if (!isNum(n)) return "—";
  const abs = Math.abs(n);
  if (abs >= 1000000) return n.toLocaleString(undefined, { maximumFractionDigits: 1 });
  if (abs >= 1000) return n.toLocaleString(undefined, { maximumFractionDigits: 1 });
  return n.toLocaleString(undefined, { maximumFractionDigits: digits });
}

function fmtValue(n, indicator) {
  if (!isNum(n)) return "—";
  const unit = indicator?.unit_symbol || "";
  if (unit === "%") {
    const value = Math.abs(n) <= 1 ? n * 100 : n;
    return `${fmt(value, 2)}%`;
  }
  return `${fmt(n, 2)}${unit ? ` ${unit}` : ""}`;
}

function csvEscape(value) {
  const s = value === null || value === undefined ? "" : String(value);
  return `"${s.replaceAll('"', '""')}"`;
}

function downloadCSV(filename, rows) {
  if (!rows.length) return showToast("No rows available to download.");
  const headers = unique(rows.flatMap(row => Object.keys(row)));
  const csv = [headers.join(","), ...rows.map(r => headers.map(h => csvEscape(r[h])).join(","))].join("\n");
  downloadBlob(filename, csv, "text/csv;charset=utf-8");
}

function downloadBlob(filename, content, type = "application/octet-stream") {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function copyText(text) {
  navigator.clipboard?.writeText(text).then(
    () => showToast("Copied to clipboard."),
    () => showToast("Copy failed. Your browser may block clipboard access.")
  );
}

function normalizeHex(hex, fallback = "#116843") {
  if (!hex) return fallback;
  const clean = String(hex).trim();
  if (/^#[0-9a-f]{6}$/i.test(clean)) return clean;
  if (/^[0-9a-f]{6}$/i.test(clean)) return `#${clean}`;
  return fallback;
}

function hexToRgb(hex) {
  const h = normalizeHex(hex).replace("#", "");
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
  };
}

function rgbToHex({ r, g, b }) {
  const clamp = (x) => Math.max(0, Math.min(255, Math.round(x)));
  return `#${[clamp(r), clamp(g), clamp(b)].map(x => x.toString(16).padStart(2, "0")).join("")}`;
}

function relativeLuminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const vals = [r, g, b].map(v => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * vals[0] + 0.7152 * vals[1] + 0.0722 * vals[2];
}

function contrastRatio(a, b) {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  const high = Math.max(l1, l2);
  const low = Math.min(l1, l2);
  return (high + 0.05) / (low + 0.05);
}

function mix(hex, withHex, amount) {
  const a = hexToRgb(hex);
  const b = hexToRgb(withHex);
  return rgbToHex({
    r: a.r * (1 - amount) + b.r * amount,
    g: a.g * (1 - amount) + b.g * amount,
    b: a.b * (1 - amount) + b.b * amount,
  });
}

function accessibleColor(hex) {
  const base = normalizeHex(hex);
  if (!$("highContrastMode") || !$("highContrastMode").checked) return base;
  if (contrastRatio(base, "#ffffff") >= 2.8) return base;
  let candidate = base;
  for (const amt of [0.18, 0.28, 0.38, 0.5, 0.62]) {
    candidate = mix(base, "#000000", amt);
    if (contrastRatio(candidate, "#ffffff") >= 2.8) return candidate;
  }
  return "#116843";
}

function indicatorColor(indicator) {
  return accessibleColor(indicator?.render_hex || indicator?.base_hex || "#116843");
}

function mean(values) {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}
function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const m = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2;
}
function variance(values, sample = true) {
  if (values.length < (sample ? 2 : 1)) return null;
  const m = mean(values);
  const denom = sample ? values.length - 1 : values.length;
  return values.reduce((sum, v) => sum + Math.pow(v - m, 2), 0) / denom;
}
function sd(values) {
  const v = variance(values, true);
  return v === null ? null : Math.sqrt(v);
}
function skewness(values) {
  if (values.length < 3) return null;
  const m = mean(values);
  const s = sd(values);
  if (!s) return 0;
  const n = values.length;
  const third = values.reduce((sum, v) => sum + Math.pow((v - m) / s, 3), 0);
  return (n / ((n - 1) * (n - 2))) * third;
}
function quantile(values, q) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  return sorted[base];
}
function statProfile(rows) {
  const vals = rows.map(r => Number(r.value_numeric)).filter(isNum);
  const min = vals.length ? Math.min(...vals) : null;
  const max = vals.length ? Math.max(...vals) : null;
  const avg = mean(vals);
  const s = sd(vals);
  return {
    n: vals.length,
    mean: avg,
    median: median(vals),
    variance: variance(vals, true),
    sd: s,
    skewness: skewness(vals),
    min,
    max,
    range: min === null || max === null ? null : max - min,
    q1: quantile(vals, 0.25),
    q3: quantile(vals, 0.75),
    cv: avg ? s / avg : null
  };
}

function buildMaps() {
  const d = state.data;
  state.maps.indicators = Object.fromEntries(d.indicators.map(i => [i.indicator_id, i]));
  state.maps.themes = Object.fromEntries(d.themes.map(t => [t.theme_id, t]));
  state.maps.sources = Object.fromEntries(d.sources.map(s => [s.source_id, s]));
  state.maps.reports = Object.fromEntries(d.reports.map(r => [r.report_id, r]));
  state.maps.units = Object.fromEntries(d.units.map(u => [u.unit_id, u]));
}

function indicatorRows(indicatorId, applyYear = true) {
  let rows = state.data.observations
    .filter(r => r.indicator_id === indicatorId && isNum(Number(r.value_numeric)))
    .map(r => ({ ...r, value_numeric: Number(r.value_numeric), data_year: Number(r.data_year) }))
    .sort(sortYear);
  if (applyYear) {
    const start = Number($("startYear").value);
    const end = Number($("endYear").value);
    if (Number.isFinite(start)) rows = rows.filter(r => r.data_year >= start);
    if (Number.isFinite(end)) rows = rows.filter(r => r.data_year <= end);
  }
  return rows;
}

function activeIndicators() {
  if (!state.comparisonMode) return [state.selectedIndicatorId].filter(Boolean);
  return [state.selectedIndicatorId, ...state.compareSelection].filter(Boolean);
}

function relatedRules(indicatorId) {
  return state.data.compatibility_rules
    .filter(r => r.primary_indicator_id === indicatorId)
    .sort((a, b) => Number(b.compatibility_score || 0) - Number(a.compatibility_score || 0));
}

function ruleFor(primary, other) {
  return state.data.compatibility_rules.find(r => r.primary_indicator_id === primary && r.recommended_indicator_id === other);
}

function coverageBadgeClass(coverageClass) {
  if (/Long/i.test(coverageClass || "")) return "";
  if (/Short|Limited/i.test(coverageClass || "")) return "caution";
  if (/Newly|Baseline/i.test(coverageClass || "")) return "weak";
  return "";
}

function renderStatus() {
  const m = state.data.metadata;
  $("recordCount").textContent = m.observation_count;
  $("indicatorCount").textContent = m.indicator_count;
  $("themeCount").textContent = m.theme_count;
  $("latestYear").textContent = m.latest_reporting_year || "—";
  const counts = m.coverage_counts || {};
  const parts = ["Long-term series", "Medium-term series", "Short series", "Limited series", "Newly reported"]
    .filter(k => counts[k])
    .map(k => `${counts[k]} ${k.replace(" series", "").toLowerCase()}`);
  $("coverageMix").textContent = parts.join(" · ") || "Mixed";
  $("spanNote").textContent = `Full record span: ${m.full_record_span}. Coverage varies by indicator and is based on observed reporting years.`;
}

function populateFilters() {
  const themeOptions = [`<option value="all">All themes</option>`].concat(
    state.data.themes
      .sort((a, b) => Number(a.display_order || 0) - Number(b.display_order || 0))
      .map(t => `<option value="${esc(t.theme_id)}">${esc(t.theme_name)}</option>`)
  );
  $("themeFilter").innerHTML = themeOptions.join("");
  populateIndicatorOptions();
}

function populateIndicatorOptions() {
  const theme = $("themeFilter").value;
  const q = $("searchBox").value.trim().toLowerCase();
  let inds = [...state.data.indicators];
  if (theme !== "all") inds = inds.filter(i => i.theme_id === theme);
  if (q) {
    inds = inds.filter(i => `${i.indicator_name} ${i.short_name} ${i.source_provider} ${i.nep_alignment} ${i.theme_name}`.toLowerCase().includes(q));
  }
  inds.sort((a, b) => String(a.theme_name).localeCompare(b.theme_name) || String(a.indicator_name).localeCompare(b.indicator_name));
  $("indicatorFilter").innerHTML = inds.map(i => `<option value="${esc(i.indicator_id)}">${esc(i.indicator_name)}</option>`).join("");
  if (!inds.some(i => i.indicator_id === state.selectedIndicatorId)) {
    state.selectedIndicatorId = inds[0]?.indicator_id || state.data.metadata.default_indicator_id;
  }
  $("indicatorFilter").value = state.selectedIndicatorId;
}

function syncYearInputsToSelected() {
  const indicator = state.maps.indicators[state.selectedIndicatorId];
  if (!indicator) return;
  $("startYear").value = indicator.first_year || "";
  $("endYear").value = indicator.latest_year || "";
}

function setSelectedIndicator(indicatorId, syncYears = true) {
  state.selectedIndicatorId = indicatorId;
  $("indicatorFilter").value = indicatorId;
  if (syncYears) syncYearInputsToSelected();
  state.compareSelection.delete(indicatorId);
  renderAll();
}

function setComparisonMode(on) {
  state.comparisonMode = on;
  $("singleModeBtn").classList.toggle("active", !on);
  $("compareModeBtn").classList.toggle("active", on);
  $("compareToolbar").classList.toggle("hidden", !on);
  document.body.classList.toggle("comparison", on);
  if (on && !state.compareSelection.size) {
    const best = relatedRules(state.selectedIndicatorId)
      .filter(r => Number(r.compatibility_score || 0) >= 60)
      .slice(0, 1);
    best.forEach(r => state.compareSelection.add(r.recommended_indicator_id));
  }
  renderAll();
}

function updateMode() {
  const audience = $("audienceMode").value;
  const advanced = $("advancedToggle").checked;
  document.body.classList.toggle("internal", audience === "internal");
  document.body.classList.toggle("public", audience === "public");
  document.body.classList.toggle("advanced", advanced);
  document.body.classList.toggle("simple", !advanced);
  const active = document.querySelector(".tab.active");
  if (active?.classList.contains("internal-only") && audience !== "internal") activatePage("overview");
  renderAll();
}

function activatePage(page) {
  qsa(".tab").forEach(btn => btn.classList.toggle("active", btn.dataset.page === page));
  qsa(".page").forEach(p => p.classList.toggle("active", p.id === page));
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function destroyChart(id) {
  if (state.charts[id]) {
    state.charts[id].destroy();
    delete state.charts[id];
  }
}
function destroySmallCharts(targetId) {
  const charts = state.smallCharts[targetId] || [];
  charts.forEach(ch => ch.destroy());
  state.smallCharts[targetId] = [];
}
function makeChart(id, config) {
  destroyChart(id);
  const canvas = $(id);
  if (!canvas || !window.Chart) return null;
  state.charts[id] = new Chart(canvas, config);
  return state.charts[id];
}

function baseOptions({ title = "", subtitle = "", legend = false, yTitle = "", xTitle = "Year", fontSize = 12 } = {}) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    parsing: false,
    plugins: {
      legend: { display: legend, position: "bottom", labels: { boxWidth: 18, font: { size: fontSize } } },
      title: { display: Boolean(title), text: subtitle ? [title, subtitle] : title, font: { size: fontSize + 3, weight: "bold" } },
      tooltip: { mode: "index", intersect: false }
    },
    scales: {
      x: {
        type: "linear",
        title: { display: Boolean(xTitle), text: xTitle, font: { size: fontSize } },
        ticks: { precision: 0, font: { size: fontSize } },
        grid: { display: false }
      },
      y: {
        beginAtZero: false,
        title: { display: Boolean(yTitle), text: yTitle, font: { size: fontSize } },
        ticks: { font: { size: fontSize } },
        grid: { color: "rgba(23,39,28,.11)" }
      }
    }
  };
}

function createSingleDatasets(indicator, rows, chartType = "line") {
  const color = indicatorColor(indicator);
  const pointRadius = $("showPoints")?.checked ? 4 : 0;
  const data = rows.map(r => ({ x: Number(r.data_year), y: Number(r.value_numeric) }));
  const datasets = [{
    label: indicator.indicator_name,
    data,
    borderColor: color,
    backgroundColor: chartType === "area" ? `${color}33` : color,
    pointBackgroundColor: color,
    pointBorderColor: "#ffffff",
    pointBorderWidth: 1.5,
    borderWidth: 3,
    pointRadius,
    tension: chartType === "line" || chartType === "area" ? 0.24 : 0,
    fill: chartType === "area"
  }];
  return datasets;
}

function addOverlays(datasets, indicator, rows) {
  const values = rows.map(r => r.value_numeric).filter(isNum);
  if (!values.length) return datasets;
  const years = rows.map(r => r.data_year);
  const minYear = Math.min(...years);
  const maxYear = Math.max(...years);
  const lineData = (value) => [{ x: minYear, y: value }, { x: maxYear, y: value }];

  if ($("overlayMean")?.checked) {
    const v = mean(values);
    datasets.push({
      label: "Mean",
      data: lineData(v),
      borderColor: "#17271c",
      backgroundColor: "#17271c",
      borderDash: [6, 6],
      pointRadius: 0,
      borderWidth: 2,
      type: "line",
      fill: false
    });
  }
  if ($("overlayMedian")?.checked) {
    const v = median(values);
    datasets.push({
      label: "Median",
      data: lineData(v),
      borderColor: "#607066",
      backgroundColor: "#607066",
      borderDash: [2, 6],
      pointRadius: 0,
      borderWidth: 2,
      type: "line",
      fill: false
    });
  }
  if ($("overlayMovingAverage")?.checked && rows.length >= 3) {
    const ma = rows.map((r, idx) => {
      const subset = rows.slice(Math.max(0, idx - 2), idx + 1).map(x => x.value_numeric).filter(isNum);
      return { x: r.data_year, y: mean(subset) };
    });
    datasets.push({
      label: "3-year moving average",
      data: ma,
      borderColor: "#0f3b2a",
      backgroundColor: "#0f3b2a",
      pointRadius: 0,
      borderWidth: 2,
      type: "line",
      fill: false
    });
  }
  if ($("overlayStdBand")?.checked) {
    const avg = mean(values);
    const s = sd(values);
    if (isNum(avg) && isNum(s)) {
      datasets.push({
        label: "+1 std. dev.",
        data: lineData(avg + s),
        borderColor: "rgba(186,42,89,.7)",
        borderDash: [4, 4],
        pointRadius: 0,
        borderWidth: 1.5,
        type: "line"
      });
      datasets.push({
        label: "-1 std. dev.",
        data: lineData(avg - s),
        borderColor: "rgba(186,42,89,.7)",
        borderDash: [4, 4],
        pointRadius: 0,
        borderWidth: 1.5,
        type: "line"
      });
    }
  }
  if ($("showOutliers")?.checked) {
    const avg = mean(values);
    const s = sd(values);
    if (isNum(avg) && isNum(s) && s > 0) {
      const outliers = rows.filter(r => Math.abs((r.value_numeric - avg) / s) >= 2)
        .map(r => ({ x: r.data_year, y: r.value_numeric }));
      if (outliers.length) {
        datasets.push({
          label: "Possible outliers",
          data: outliers,
          borderColor: "#ba2a59",
          backgroundColor: "#ba2a59",
          pointRadius: 7,
          type: "scatter"
        });
      }
    }
  }
  return datasets;
}

function chartConfigForSingle(targetId, includeOverlays = true) {
  const indicator = state.maps.indicators[state.selectedIndicatorId];
  const rows = indicatorRows(state.selectedIndicatorId);
  const typeSel = $("chartType")?.value || indicator.default_chart || "line";
  const chartType = typeSel === "area" ? "line" : typeSel === "Profile card" ? "bar" : typeSel;
  const title = $("chartTitleInput")?.value || indicator.indicator_name;
  const subtitle = $("chartSubtitleInput")?.value || `${indicator.measurement_type || "Reported value"}, ${indicator.first_year}–${indicator.latest_year}`;
  const fontSize = Number($("chartFontSize")?.value || 12);
  const datasets = createSingleDatasets(indicator, rows, typeSel);
  if (includeOverlays) addOverlays(datasets, indicator, rows);
  const config = {
    type: chartType === "bar" ? "bar" : "line",
    data: { datasets },
    options: baseOptions({
      title,
      subtitle,
      legend: $("showLegend")?.checked || datasets.length > 1,
      yTitle: `${indicator.measurement_type || "Reported value"}${indicator.unit_symbol ? ` (${indicator.unit_symbol})` : ""}`,
      fontSize
    })
  };
  state.currentChartConfig = config;
  return config;
}

function renderTrend() {
  const indicator = state.maps.indicators[state.selectedIndicatorId];
  if (!indicator) return;
  const pill = $("selectedIndicatorPill");
  const compareIds = activeIndicators();
  pill.textContent = state.comparisonMode && compareIds.length > 1 ? `${compareIds.length} indicators` : indicator.short_name || indicator.indicator_name;
  $("trendHeading").textContent = state.comparisonMode ? "Indicator comparison" : "Indicator trend";
  $("trendSubtitle").textContent = state.comparisonMode
    ? "Use compatibility rules to choose raw, indexed, or small-multiple comparison."
    : `${indicator.indicator_name} · ${indicator.first_year}–${indicator.latest_year} · ${indicator.coverage_class}`;

  if (state.comparisonMode && compareIds.length > 1) {
    renderCompareChart("trendChart", "smallMultiples");
  } else {
    $("smallMultiples").classList.add("hidden");
    $("trendChart").classList.remove("hidden");
    makeChart("trendChart", chartConfigForSingle("trendChart", false));
  }
}

function alignRowsForIndicator(indicatorId) {
  return indicatorRows(indicatorId, true);
}

function transformSeries(rows, method) {
  const usable = rows.filter(r => isNum(r.value_numeric));
  if (!usable.length) return [];
  const first = usable[0].value_numeric;
  return usable.map(r => {
    let y = r.value_numeric;
    if (method === "indexed") y = first ? (r.value_numeric / first) * 100 : null;
    if (method === "percent_change") y = first ? ((r.value_numeric - first) / first) * 100 : null;
    return { x: r.data_year, y };
  }).filter(p => isNum(p.y));
}

function recommendedMethod() {
  const ids = activeIndicators();
  if (ids.length <= 1) return "raw";
  const base = ids[0];
  const indicators = ids.map(id => state.maps.indicators[id]);
  const sameUnit = unique(indicators.map(i => i?.unit_id)).length === 1;
  const rules = ids.slice(1).map(id => ruleFor(base, id)).filter(Boolean);
  const rawAllowed = sameUnit && rules.every(r => String(r.raw_comparison_allowed).toLowerCase() === "yes");
  if (rawAllowed) return "raw";
  if (rules.some(r => /small/i.test(String(r.recommended_chart_mode)))) return "small_multiples";
  return "indexed";
}

function renderCompareChart(canvasId = "compareChart", smallTargetId = "compareSmallMultiples") {
  const ids = activeIndicators();
  const methodSelect = $("comparisonMethod").value;
  const method = methodSelect === "auto" ? recommendedMethod() : methodSelect;
  const smallTarget = $(smallTargetId);
  const canvas = $(canvasId);
  destroyChart(canvasId);
  if (smallTarget) smallTarget.innerHTML = "";
  destroySmallCharts(smallTargetId);

  const title = method === "indexed" ? "Indexed comparison" :
    method === "percent_change" ? "Percentage change comparison" :
    method === "small_multiples" ? "Small-multiple comparison" : "Raw value comparison";

  if (method === "small_multiples") {
    if (canvas) canvas.classList.add("hidden");
    if (smallTarget) {
      smallTarget.classList.remove("hidden");
      ids.forEach((id, idx) => {
        const ind = state.maps.indicators[id];
        const rows = alignRowsForIndicator(id);
        const card = document.createElement("div");
        card.className = "small-card";
        const canvasIdLocal = `${smallTargetId}_canvas_${idx}`;
        card.innerHTML = `<h3>${esc(ind.short_name || ind.indicator_name)}</h3><p class="muted">${esc(ind.unit_symbol || ind.unit_name || "")} · ${esc(ind.coverage_class || "")}</p><div class="chart-wrap"><canvas id="${canvasIdLocal}"></canvas></div>`;
        smallTarget.appendChild(card);
        const config = {
          type: "line",
          data: { datasets: createSingleDatasets(ind, rows, "line") },
          options: baseOptions({ title: "", legend: false, yTitle: ind.unit_symbol || ind.unit_name || "Value", fontSize: 11 })
        };
        state.smallCharts[smallTargetId].push(new Chart($(canvasIdLocal), config));
      });
    }
    return;
  }

  if (canvas) canvas.classList.remove("hidden");
  if (smallTarget) smallTarget.classList.add("hidden");

  const datasets = ids.map((id, idx) => {
    const ind = state.maps.indicators[id];
    const rows = alignRowsForIndicator(id);
    const color = indicatorColor(ind);
    return {
      label: ind.short_name || ind.indicator_name,
      data: transformSeries(rows, method),
      borderColor: color,
      backgroundColor: color,
      borderWidth: 3,
      pointRadius: 3,
      pointBorderColor: "#fff",
      tension: 0.24,
      borderDash: idx > 0 && idx % 2 ? [5, 5] : undefined
    };
  });
  const yTitle = method === "indexed" ? "Index (first year = 100)" :
    method === "percent_change" ? "Percent change from first year" :
    "Reported value";
  const config = {
    type: "line",
    data: { datasets },
    options: baseOptions({ title, subtitle: ids.map(id => state.maps.indicators[id]?.short_name || id).join(" vs "), legend: true, yTitle, fontSize: 12 })
  };
  state.currentChartConfig = config;
  makeChart(canvasId, config);
}

function renderWorkspaceChart() {
  if (!state.selectedIndicatorId) return;
  makeChart("workspaceChart", chartConfigForSingle("workspaceChart", true));
  renderAdvancedCharts();
}

function renderAdvancedCharts() {
  const rows = indicatorRows(state.selectedIndicatorId);
  const indicator = state.maps.indicators[state.selectedIndicatorId];
  renderHistogram(rows, indicator, "histogramChart");
  renderBoxplot(rows, indicator, "advancedBoxplotTarget");
}

function histogramBins(values, binCount = 7) {
  if (!values.length) return [];
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (min === max) return [{ label: fmt(min), count: values.length }];
  const bins = Array.from({ length: binCount }, (_, i) => ({
    start: min + ((max - min) / binCount) * i,
    end: min + ((max - min) / binCount) * (i + 1),
    count: 0
  }));
  values.forEach(v => {
    let idx = Math.floor(((v - min) / (max - min)) * binCount);
    if (idx === binCount) idx = binCount - 1;
    bins[idx].count += 1;
  });
  return bins.map(b => ({ label: `${fmt(b.start, 0)}–${fmt(b.end, 0)}`, count: b.count }));
}

function renderHistogram(rows, indicator, chartId = "insightChart") {
  const values = rows.map(r => r.value_numeric).filter(isNum);
  const bins = histogramBins(values, Math.min(8, Math.max(4, Math.ceil(Math.sqrt(values.length || 1)))));
  makeChart(chartId, {
    type: "bar",
    data: {
      labels: bins.map(b => b.label),
      datasets: [{ label: "Frequency", data: bins.map(b => b.count), backgroundColor: indicatorColor(indicator) }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false }, title: { display: true, text: "Distribution of reported values" } },
      scales: {
        x: { ticks: { maxRotation: 45, minRotation: 25 }, grid: { display: false } },
        y: { beginAtZero: true, title: { display: true, text: "Years / records" } }
      }
    }
  });
}

function renderYoY(rows, indicator, chartId = "insightChart") {
  const sorted = [...rows].sort(sortYear);
  const changes = sorted.slice(1).map((r, idx) => ({ year: r.data_year, change: r.value_numeric - sorted[idx].value_numeric }));
  makeChart(chartId, {
    type: "bar",
    data: {
      labels: changes.map(c => c.year),
      datasets: [{ label: "Year-on-year change", data: changes.map(c => c.change), backgroundColor: indicatorColor(indicator) }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false }, title: { display: true, text: "Year-on-year change" } },
      scales: {
        x: { grid: { display: false } },
        y: { title: { display: true, text: `Change (${indicator.unit_symbol || indicator.unit_name || "value"})` } }
      }
    }
  });
}

function renderPortfolioChart(chartId = "insightChart") {
  const counts = state.data.themes.map(t => ({ theme: t.theme_name, count: Number(t.observation_count || 0), color: accessibleColor(t.theme_hex || "#116843") }));
  makeChart(chartId, {
    type: "doughnut",
    data: {
      labels: counts.map(c => c.theme),
      datasets: [{ data: counts.map(c => c.count), backgroundColor: counts.map(c => c.color), borderColor: "#fff", borderWidth: 3 }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: "bottom" }, title: { display: true, text: "Observations by thematic area" } }
    }
  });
}

function renderBoxplot(rows, indicator, targetId = "boxplotTarget") {
  const target = $(targetId);
  if (!target) return;
  const values = rows.map(r => r.value_numeric).filter(isNum);
  const stats = statProfile(rows);
  if (!values.length || stats.min === stats.max) {
    target.innerHTML = `<p class="muted">Not enough variation to draw a boxplot.</p>`;
    return;
  }
  const x = (v) => 40 + ((v - stats.min) / (stats.max - stats.min)) * 440;
  const color = indicatorColor(indicator);
  target.innerHTML = `
    <svg class="boxplot-svg" viewBox="0 0 520 112" role="img" aria-label="Boxplot summary">
      <line x1="${x(stats.min)}" y1="56" x2="${x(stats.max)}" y2="56" stroke="#607066" stroke-width="3" />
      <line x1="${x(stats.min)}" y1="42" x2="${x(stats.min)}" y2="70" stroke="#607066" stroke-width="3" />
      <line x1="${x(stats.max)}" y1="42" x2="${x(stats.max)}" y2="70" stroke="#607066" stroke-width="3" />
      <rect x="${x(stats.q1)}" y="34" width="${Math.max(2, x(stats.q3) - x(stats.q1))}" height="44" rx="8" fill="${color}33" stroke="${color}" stroke-width="3" />
      <line x1="${x(stats.median)}" y1="30" x2="${x(stats.median)}" y2="82" stroke="${color}" stroke-width="4" />
      <text x="40" y="102" font-size="12" fill="#607066">${esc(fmtValue(stats.min, indicator))}</text>
      <text x="470" y="102" font-size="12" text-anchor="end" fill="#607066">${esc(fmtValue(stats.max, indicator))}</text>
    </svg>
    <div class="boxplot-labels"><span>Min</span><span>Q1</span><span>Median</span><span>Q3</span><span>Max</span></div>
  `;
}

function renderInsightPanel() {
  const indicator = state.maps.indicators[state.selectedIndicatorId];
  const rows = indicatorRows(state.selectedIndicatorId);
  const forced = $("insightMode").value;
  const mode = forced !== "auto" ? forced :
    state.comparisonMode && activeIndicators().length > 1 ? "stats" :
    !indicator ? "portfolio" :
    rows.length >= 10 ? "histogram" : "stats";

  destroyChart("insightChart");
  $("boxplotTarget").innerHTML = "";
  $("insightStats").innerHTML = "";
  $("insightText").innerHTML = "";

  if (mode === "portfolio") {
    $("insightHeading").textContent = "Portfolio distribution";
    $("insightText").textContent = "Portfolio views are most useful before selecting an indicator or when reviewing the whole workbook.";
    renderPortfolioChart("insightChart");
    return;
  }

  if (state.comparisonMode && activeIndicators().length > 1 && mode === "stats") {
    $("insightHeading").textContent = "Comparison support";
    const ids = activeIndicators();
    const notes = ids.slice(1).map(id => ruleFor(ids[0], id)).filter(Boolean);
    $("insightText").innerHTML = notes.map(r => `<div class="note ${Number(r.compatibility_score) < 60 ? "caution" : ""}"><strong>${esc(state.maps.indicators[r.recommended_indicator_id]?.short_name || r.recommended_indicator_id)} · score ${esc(r.compatibility_score)}</strong>${esc(r.relationship_class)} · ${esc(r.recommended_chart_mode)}<br>${esc(r.warnings || "No major warnings")}</div>`).join("");
    return;
  }

  if (!indicator) return;

  $("insightHeading").textContent = mode === "histogram" ? "Histogram" :
    mode === "boxplot" ? "Boxplot" :
    mode === "yoy" ? "Year-on-year change" :
    mode === "metadata" ? "Metadata" :
    "Statistical summary";

  if (mode === "histogram") {
    $("insightText").textContent = "Shows how the reported values are distributed across observed years.";
    renderHistogram(rows, indicator, "insightChart");
  } else if (mode === "boxplot") {
    $("insightText").textContent = "Shows median, quartiles and spread. Use cautiously for sparse datasets.";
    renderBoxplot(rows, indicator, "boxplotTarget");
  } else if (mode === "yoy") {
    $("insightText").textContent = "Shows annual changes between consecutive observations.";
    renderYoY(rows, indicator, "insightChart");
  } else if (mode === "metadata") {
    const source = state.maps.sources[indicator.source_id] || {};
    const report = state.maps.reports["ar_series_tbc"] || {};
    $("insightText").innerHTML = `
      <div class="note"><strong>Source provider</strong>${esc(source.source_provider || indicator.source_provider || "To be confirmed")}</div>
      <div class="note"><strong>Reported in</strong>${esc(report.reported_in || "EMA Annual Report series")} · exact section/page to be confirmed</div>
      <div class="note"><strong>NEP alignment</strong>${esc(indicator.nep_alignment || "—")}</div>
      <div class="note"><strong>Coverage</strong>${esc(indicator.first_year)}–${esc(indicator.latest_year)} · ${esc(indicator.usable_record_count)} usable records · ${esc(indicator.coverage_class)}</div>
    `;
  } else {
    const stats = statProfile(rows);
    $("insightText").textContent = `${indicator.coverage_class}. ${indicator.analysis_strength || ""}`;
    $("insightStats").innerHTML = statsCards(stats, indicator, true);
  }
}

function statsCards(stats, indicator, compact = false) {
  const cards = [
    ["Records", fmt(stats.n, 0)],
    ["Mean", fmtValue(stats.mean, indicator)],
    ["Median", fmtValue(stats.median, indicator)],
    ["Std. dev.", fmtValue(stats.sd, indicator)],
    ["Range", fmtValue(stats.range, indicator)],
    ["Skewness", fmt(stats.skewness, 3)]
  ];
  const slice = compact ? cards.slice(0, 4) : cards;
  return slice.map(([label, value]) => `<div class="stat-card"><strong>${esc(value)}</strong><span>${esc(label)}</span></div>`).join("");
}

function renderIndicatorProfile() {
  const indicator = state.maps.indicators[state.selectedIndicatorId];
  if (!indicator) return;
  const source = state.maps.sources[indicator.source_id] || {};
  $("workspaceTitle").textContent = indicator.indicator_name;
  $("workspaceSubtitle").textContent = `${indicator.measurement_type || "Indicator"} · ${indicator.unit_name || indicator.unit_symbol || "unit to confirm"}`;
  $("workspaceCoverage").textContent = indicator.coverage_class || "Unclassified";
  $("workspaceCoverage").className = `pill coverage-badge ${coverageBadgeClass(indicator.coverage_class)}`;
  $("chartTitleInput").value = $("chartTitleInput").value || indicator.indicator_name;
  $("chartSubtitleInput").value = $("chartSubtitleInput").value || `${indicator.first_year}–${indicator.latest_year} · ${indicator.source_provider || source.source_provider || "source to confirm"}`;
  $("indicatorProfile").innerHTML = [
    ["Theme", indicator.theme_name],
    ["Source provider", indicator.source_provider || source.source_provider],
    ["NEP alignment", indicator.nep_alignment],
    ["Coverage", `${indicator.first_year}–${indicator.latest_year}`],
    ["Observed years", `${indicator.usable_record_count} usable of ${indicator.record_count} records`],
    ["Analysis strength", indicator.analysis_strength]
  ].map(([label, value]) => `<div class="profile-item"><span>${esc(label)}</span><strong>${esc(value || "—")}</strong></div>`).join("");
}

function renderQuickStats() {
  const indicator = state.maps.indicators[state.selectedIndicatorId];
  const rows = indicatorRows(state.selectedIndicatorId);
  $("quickStats").innerHTML = statsCards(statProfile(rows), indicator);
}

function renderRecordsTable() {
  const indicator = state.maps.indicators[state.selectedIndicatorId];
  const rows = indicatorRows(state.selectedIndicatorId).slice(0, 80);
  const tbody = $("recordsTable").querySelector("tbody");
  tbody.innerHTML = rows.map(r => {
    const source = state.maps.sources[r.source_id] || {};
    const report = state.maps.reports[r.report_id] || {};
    return `<tr>
      <td>${esc(r.data_year)}</td>
      <td>${esc(fmtValue(r.value_numeric, indicator))}</td>
      <td>${esc(indicator.unit_name || r.unit_original || indicator.unit_symbol || "")}</td>
      <td>${esc(source.source_provider || indicator.source_provider || r.source_id || "")}</td>
      <td>${esc(report.reported_in || "EMA Annual Report series")}</td>
      <td>${esc(r.qa_status || "—")}</td>
    </tr>`;
  }).join("");
}

function renderCatalogue() {
  const theme = $("themeFilter").value;
  const q = $("searchBox").value.trim().toLowerCase();
  let inds = [...state.data.indicators];
  if (theme !== "all") inds = inds.filter(i => i.theme_id === theme);
  if (q) inds = inds.filter(i => `${i.indicator_name} ${i.theme_name} ${i.source_provider} ${i.nep_alignment}`.toLowerCase().includes(q));
  $("catalogueCount").textContent = `${inds.length} indicators`;
  $("indicatorCatalogue").querySelector("tbody").innerHTML = inds.map(i => `
    <tr>
      <td><strong>${esc(i.indicator_name)}</strong><br><span class="muted">${esc(i.measurement_type || "")}</span></td>
      <td>${esc(i.theme_name || "")}</td>
      <td>${esc(i.unit_symbol || i.unit_name || "")}</td>
      <td>${esc(i.first_year)}–${esc(i.latest_year)}<br><span class="muted">${esc(i.usable_record_count)} usable records</span></td>
      <td><span class="coverage-badge ${coverageBadgeClass(i.coverage_class)}">${esc(i.coverage_class || "—")}</span><br><span class="muted">${esc(i.analysis_strength || "")}</span></td>
      <td>${esc(i.source_provider || "")}</td>
      <td><button class="row-action secondary" type="button" data-select="${esc(i.indicator_id)}">Open</button></td>
    </tr>
  `).join("");
  qsa("[data-select]", $("indicatorCatalogue")).forEach(btn => {
    btn.addEventListener("click", () => {
      setSelectedIndicator(btn.dataset.select);
      activatePage("explorer");
    });
  });
}

function renderRecommendations() {
  const indicator = state.maps.indicators[state.selectedIndicatorId];
  if (!indicator) return;
  const rules = relatedRules(state.selectedIndicatorId);
  const top = rules.slice(0, 8);
  $("recommendationList").innerHTML = top.map(r => {
    const rec = state.maps.indicators[r.recommended_indicator_id];
    const score = Number(r.compatibility_score || 0);
    const className = score >= 80 ? "" : score >= 60 ? "contextual" : "caution";
    const scoreClass = score >= 80 ? "" : score >= 60 ? "mid" : "low";
    const selected = state.compareSelection.has(r.recommended_indicator_id);
    return `<div class="recommendation-card ${className}">
      <h3>${esc(rec?.indicator_name || r.recommended_indicator_id)}</h3>
      <div class="recommendation-meta">
        <span class="score ${scoreClass}">Score ${esc(score)}</span> · ${esc(r.relationship_class)} · ${esc(r.recommended_chart_mode)}
      </div>
      <p>${esc(r.auto_reasons || "No reasons recorded.")}</p>
      <p class="muted">${esc(r.warnings || "No major warnings.")}</p>
      <button class="${selected ? "secondary" : ""}" type="button" data-compare="${esc(r.recommended_indicator_id)}">${selected ? "Remove from comparison" : "Add to comparison"}</button>
    </div>`;
  }).join("");
  qsa("[data-compare]", $("recommendationList")).forEach(btn => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.compare;
      if (state.compareSelection.has(id)) state.compareSelection.delete(id);
      else state.compareSelection.add(id);
      setComparisonMode(true);
      renderAll();
    });
  });
}

function renderComparisonBasket() {
  const basket = $("comparisonBasket");
  if (!state.compareSelection.size) {
    basket.innerHTML = `<span class="muted">No comparison indicators selected. Use recommendations below.</span>`;
    return;
  }
  basket.innerHTML = [...state.compareSelection].map(id => {
    const i = state.maps.indicators[id];
    return `<span class="chip">${esc(i?.short_name || i?.indicator_name || id)} <button aria-label="Remove ${esc(i?.short_name || id)}" data-remove="${esc(id)}">×</button></span>`;
  }).join("");
  qsa("[data-remove]", basket).forEach(btn => btn.addEventListener("click", () => {
    state.compareSelection.delete(btn.dataset.remove);
    renderAll();
  }));
}

function renderComparisonPage() {
  const ids = activeIndicators();
  const base = state.maps.indicators[state.selectedIndicatorId];
  $("compareTitle").textContent = ids.length > 1 ? `${base.short_name || base.indicator_name} comparison` : "Select comparison datasets";
  $("compareSubtitle").textContent = ids.length > 1
    ? "Compatibility rules determine whether raw, indexed or small-multiple comparison is safer."
    : "Select one of the recommended datasets to begin.";

  const warnings = [];
  if (ids.length > 1) {
    const units = unique(ids.map(id => state.maps.indicators[id]?.unit_id));
    if (units.length > 1) warnings.push(["warning", "Mixed units", "Raw y-axis comparison is not recommended. Use indexed view or small multiples."]);
    ids.slice(1).forEach(id => {
      const r = ruleFor(ids[0], id);
      if (r?.warnings) warnings.push(["caution", state.maps.indicators[id]?.short_name || id, r.warnings]);
    });
  }
  $("comparisonWarnings").innerHTML = warnings.map(([type, title, text]) => `<div class="note ${type}"><strong>${esc(title)}</strong>${esc(text)}</div>`).join("");
  if (ids.length > 1) renderCompareChart("compareChart", "compareSmallMultiples");
  else destroyChart("compareChart");

  $("compatibilityTable").querySelector("tbody").innerHTML = ids.slice(1).map(id => {
    const r = ruleFor(ids[0], id) || {};
    const ind = state.maps.indicators[id] || {};
    return `<tr>
      <td><strong>${esc(ind.indicator_name || id)}</strong></td>
      <td>${esc(r.compatibility_score || "—")}</td>
      <td>${esc(r.relationship_class || "—")}</td>
      <td>${esc(r.recommended_chart_mode || "—")}</td>
      <td>${esc(r.overlap_year_count ?? "—")} years</td>
      <td>${esc(r.warnings || "")}</td>
    </tr>`;
  }).join("");
}

function renderKnowledgeHub() {
  $("themeDossiers").innerHTML = state.data.themes
    .sort((a, b) => Number(a.display_order || 0) - Number(b.display_order || 0))
    .map(t => {
      const inds = state.data.indicators.filter(i => i.theme_id === t.theme_id);
      const high = inds.filter(i => /Long|Medium/i.test(i.coverage_class || "")).length;
      const low = inds.length - high;
      return `<article class="theme-card" style="border-left-color:${esc(accessibleColor(t.theme_hex || "#116843"))}">
        <header>
          <div>
            <h3>${esc(t.theme_name)}</h3>
            <p><strong>NEP alignment:</strong> ${esc(t.nep_alignment || "—")}</p>
            <p>${esc(t.public_summary || "")}</p>
          </div>
          <span class="pill">${esc(t.latest_year || "—")} latest year</span>
        </header>
        <div class="theme-meta">
          <div><strong>${esc(t.indicator_count)}</strong><span>indicators</span></div>
          <div><strong>${esc(t.observation_count)}</strong><span>observations</span></div>
          <div><strong>${esc(high)}</strong><span>moderate/high</span></div>
          <div><strong>${esc(low)}</strong><span>limited/new</span></div>
        </div>
        <p><strong>Indicators:</strong> ${inds.map(i => esc(i.short_name || i.indicator_name)).join("; ")}</p>
        <p class="muted"><strong>Internal note:</strong> ${esc(t.internal_note || "Use indicator-level coverage before making trend claims.")}</p>
      </article>`;
    }).join("");
}

function renderQA() {
  $("qaCount").textContent = `${state.data.qa_issues.length} issues`;
  $("qaTable").querySelector("tbody").innerHTML = state.data.qa_issues.map(q => `
    <tr>
      <td><span class="coverage-badge ${q.severity === "High" ? "weak" : "caution"}">${esc(q.severity)}</span></td>
      <td>${esc(q.issue_type)}</td>
      <td>${esc(q.record_id)}</td>
      <td>${esc(q.description)}</td>
      <td>${esc(q.recommended_action)}</td>
    </tr>
  `).join("");
  const grouped = {};
  state.data.indicators.forEach(i => {
    grouped[i.coverage_class] = (grouped[i.coverage_class] || 0) + 1;
  });
  $("coverageReview").innerHTML = Object.entries(grouped).map(([k, v]) => `<div class="note ${/Newly|Limited/.test(k) ? "caution" : ""}"><strong>${esc(k)}</strong>${esc(v)} indicator(s). ${k === "Long-term series" ? "Advanced time-series tools are more appropriate here." : "Use descriptive reporting and avoid over-claiming trends."}</div>`).join("");
}

function renderMethods() {
  $("methodNotes").innerHTML = state.data.method_notes.map(m => `
    <article class="method-note">
      <h3>${esc(m.topic)}</h3>
      <p><strong>Public explanation:</strong> ${esc(m.public_explanation)}</p>
      <p class="muted"><strong>Internal use:</strong> ${esc(m.internal_explanation)}</p>
      <p class="muted"><strong>App use:</strong> ${esc(m.app_use)}</p>
    </article>
  `).join("");
}

function renderWorkspace() {
  renderIndicatorProfile();
  renderQuickStats();
  renderWorkspaceChart();
  renderRecordsTable();
}

function renderAll() {
  renderStatus();
  renderCatalogue();
  renderTrend();
  renderWorkspace();
  renderInsightPanel();
  renderRecommendations();
  renderComparisonBasket();
  renderComparisonPage();
  renderKnowledgeHub();
  renderQA();
  renderMethods();
}

function exportChartPng(chartId, filename) {
  const ch = state.charts[chartId];
  if (!ch) return showToast("No chart is available to export.");
  const a = document.createElement("a");
  a.href = ch.toBase64Image("image/png", 1);
  a.download = filename;
  a.click();
}

function svgFromRows(indicatorId) {
  const indicator = state.maps.indicators[indicatorId];
  const rows = indicatorRows(indicatorId);
  if (rows.length < 2) return null;
  const color = indicatorColor(indicator);
  const w = 920, h = 540, pad = 70;
  const xs = rows.map(r => r.data_year);
  const ys = rows.map(r => r.value_numeric);
  const xmin = Math.min(...xs), xmax = Math.max(...xs);
  const ymin = Math.min(...ys), ymax = Math.max(...ys);
  const x = (v) => pad + ((v - xmin) / (xmax - xmin || 1)) * (w - 2 * pad);
  const y = (v) => h - pad - ((v - ymin) / (ymax - ymin || 1)) * (h - 2 * pad);
  const pts = rows.map(r => `${x(r.data_year)},${y(r.value_numeric)}`).join(" ");
  const circles = rows.map(r => `<circle cx="${x(r.data_year)}" cy="${y(r.value_numeric)}" r="4" fill="${color}" />`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <rect width="100%" height="100%" fill="#ffffff"/>
    <text x="${pad}" y="38" font-family="Arial" font-size="24" font-weight="700" fill="#17271c">${esc(indicator.indicator_name)}</text>
    <text x="${pad}" y="62" font-family="Arial" font-size="14" fill="#607066">${esc(indicator.first_year)}–${esc(indicator.latest_year)} · ${esc(indicator.unit_symbol || indicator.unit_name || "")}</text>
    <line x1="${pad}" y1="${h-pad}" x2="${w-pad}" y2="${h-pad}" stroke="#d8e2d8"/>
    <line x1="${pad}" y1="${pad}" x2="${pad}" y2="${h-pad}" stroke="#d8e2d8"/>
    <polyline points="${pts}" fill="none" stroke="${color}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>
    ${circles}
    <text x="${pad}" y="${h-24}" font-family="Arial" font-size="13" fill="#607066">Year</text>
    <text x="18" y="${pad}" font-family="Arial" font-size="13" fill="#607066" transform="rotate(-90 18 ${pad})">Reported value</text>
  </svg>`;
}

function exportSvg(filename) {
  const svg = svgFromRows(state.selectedIndicatorId);
  if (!svg) return showToast("SVG export needs a selected indicator with at least two records.");
  downloadBlob(filename, svg, "image/svg+xml;charset=utf-8");
}

function currentRowsForExport() {
  if (state.comparisonMode) {
    return activeIndicators().flatMap(id => {
      const ind = state.maps.indicators[id];
      return indicatorRows(id).map(r => ({ ...r, indicator_name: ind.indicator_name, unit_symbol: ind.unit_symbol }));
    });
  }
  const ind = state.maps.indicators[state.selectedIndicatorId];
  return indicatorRows(state.selectedIndicatorId).map(r => ({ ...r, indicator_name: ind.indicator_name, unit_symbol: ind.unit_symbol }));
}

function statsRowsForExport() {
  return activeIndicators().map(id => {
    const ind = state.maps.indicators[id];
    const st = statProfile(indicatorRows(id));
    return {
      indicator_id: id,
      indicator_name: ind.indicator_name,
      unit: ind.unit_symbol || ind.unit_name,
      records: st.n,
      mean: st.mean,
      median: st.median,
      standard_deviation: st.sd,
      variance: st.variance,
      skewness: st.skewness,
      min: st.min,
      max: st.max,
      range: st.range,
      q1: st.q1,
      q3: st.q3,
      coefficient_of_variation: st.cv
    };
  });
}

function copySourceNote() {
  const ind = state.maps.indicators[state.selectedIndicatorId];
  const source = state.maps.sources[ind.source_id] || {};
  const report = state.maps.reports["ar_series_tbc"] || {};
  const text = `${ind.indicator_name}\nSource provider: ${source.source_provider || ind.source_provider || "To be confirmed"}\nReported by EMA in: ${report.reported_in || "EMA Annual Report series"}\nCoverage: ${ind.first_year}–${ind.latest_year}; ${ind.usable_record_count} usable records\nNEP alignment: ${ind.nep_alignment || "—"}`;
  copyText(text);
}

async function init() {
  const response = await fetch("data/workbook_data.json");
  if (!response.ok) throw new Error("Could not load data/workbook_data.json");
  state.data = await response.json();
  buildMaps();
  state.selectedIndicatorId = state.data.metadata.default_indicator_id;
  populateFilters();
  syncYearInputsToSelected();
  renderAll();

  qsa(".tab").forEach(btn => btn.addEventListener("click", () => activatePage(btn.dataset.page)));
  $("audienceMode").addEventListener("change", updateMode);
  $("advancedToggle").addEventListener("change", updateMode);
  $("singleModeBtn").addEventListener("click", () => setComparisonMode(false));
  $("compareModeBtn").addEventListener("click", () => setComparisonMode(true));
  $("themeFilter").addEventListener("change", () => { populateIndicatorOptions(); setSelectedIndicator($("indicatorFilter").value); });
  $("indicatorFilter").addEventListener("change", (e) => {
    $("chartTitleInput").value = "";
    $("chartSubtitleInput").value = "";
    setSelectedIndicator(e.target.value);
  });
  $("startYear").addEventListener("input", renderAll);
  $("endYear").addEventListener("input", renderAll);
  $("searchBox").addEventListener("input", () => { populateIndicatorOptions(); renderAll(); });
  $("comparisonMethod").addEventListener("change", renderAll);
  $("insightMode").addEventListener("change", renderInsightPanel);
  $("resetFilters").addEventListener("click", () => {
    $("themeFilter").value = "all";
    $("searchBox").value = "";
    populateIndicatorOptions();
    state.selectedIndicatorId = state.data.metadata.default_indicator_id;
    $("indicatorFilter").value = state.selectedIndicatorId;
    state.compareSelection.clear();
    setComparisonMode(false);
    syncYearInputsToSelected();
    $("chartTitleInput").value = "";
    $("chartSubtitleInput").value = "";
    renderAll();
  });
  $("downloadFiltered").addEventListener("click", () => downloadCSV("ema_filtered_current_view.csv", currentRowsForExport()));
  $("exportTrendPng").addEventListener("click", () => exportChartPng("trendChart", "ema_trend_chart.png"));
  $("exportTrendSvg").addEventListener("click", () => exportSvg("ema_trend_chart.svg"));
  $("exportChartConfig").addEventListener("click", () => downloadBlob("ema_chart_config.json", JSON.stringify(state.currentChartConfig || {}, null, 2), "application/json"));
  $("exportWorkspacePng").addEventListener("click", () => exportChartPng("workspaceChart", "ema_workspace_chart.png"));
  $("exportWorkspaceSvg").addEventListener("click", () => exportSvg("ema_workspace_chart.svg"));
  $("downloadIndicatorStats").addEventListener("click", () => downloadCSV("ema_indicator_statistics.csv", statsRowsForExport()));
  $("downloadIndicatorRows").addEventListener("click", () => downloadCSV("ema_indicator_records.csv", currentRowsForExport()));
  $("copySourceNote").addEventListener("click", copySourceNote);
  ["chartType", "chartTitleInput", "chartSubtitleInput", "chartFontSize", "showLegend", "showPoints", "highContrastMode", "overlayMean", "overlayMedian", "overlayMovingAverage", "overlayStdBand", "showOutliers"].forEach(id => {
    $(id)?.addEventListener("input", renderAll);
    $(id)?.addEventListener("change", renderAll);
  });
}

init().catch(err => {
  console.error(err);
  document.body.innerHTML = `<main class="panel" style="margin:2rem"><h1>Could not load the explorer</h1><p>${esc(err.message)}</p><p>Check that the site was uploaded with the <code>data/workbook_data.json</code> file.</p></main>`;
});
