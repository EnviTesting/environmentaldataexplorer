/* EMA Environmental Data Explorer — GitHub Pages static prototype */
const state = {
  records: [],
  metadata: {},
  filtered: [],
  charts: {},
  compareSelection: new Set(),
  annotations: JSON.parse(localStorage.getItem("emaExplorerAnnotations") || "[]"),
};

const $ = (id) => document.getElementById(id);
const fmt = (n, digits = 2) => {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  const abs = Math.abs(n);
  if (abs >= 1000000) return n.toLocaleString(undefined, { maximumFractionDigits: 1 });
  if (abs >= 1000) return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return Number(n).toLocaleString(undefined, { maximumFractionDigits: digits });
};
const unique = (arr) => [...new Set(arr.filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b)));
const byYear = (a, b) => (a.year ?? 0) - (b.year ?? 0);
const toColor = (r) => r.hex || "#6B7280";

function showToast(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.add("show");
  window.setTimeout(() => toast.classList.remove("show"), 2400);
}

function mean(values) {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}
function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
function variance(values, sample = true) {
  if (values.length < (sample ? 2 : 1)) return null;
  const m = mean(values);
  const denom = sample ? values.length - 1 : values.length;
  return values.reduce((sum, v) => sum + Math.pow(v - m, 2), 0) / denom;
}
function standardDeviation(values) {
  const v = variance(values, true);
  return v === null ? null : Math.sqrt(v);
}
function skewness(values) {
  if (values.length < 3) return null;
  const m = mean(values);
  const sd = standardDeviation(values);
  if (!sd) return 0;
  const n = values.length;
  const third = values.reduce((sum, v) => sum + Math.pow((v - m) / sd, 3), 0);
  return (n / ((n - 1) * (n - 2))) * third;
}
function statProfile(records) {
  const vals = records.map(r => r.value).filter(v => typeof v === "number" && !Number.isNaN(v));
  const min = vals.length ? Math.min(...vals) : null;
  const max = vals.length ? Math.max(...vals) : null;
  const m = mean(vals);
  const sd = standardDeviation(vals);
  return {
    n: vals.length,
    mean: m,
    median: median(vals),
    variance: variance(vals, true),
    sd,
    skewness: skewness(vals),
    min,
    max,
    range: min === null || max === null ? null : max - min,
    cv: m ? sd / m : null
  };
}

function csvEscape(value) {
  const s = value === null || value === undefined ? "" : String(value);
  return `"${s.replaceAll('"', '""')}"`;
}
function downloadCSV(filename, rows) {
  if (!rows.length) return showToast("No rows to download.");
  const headers = Object.keys(rows[0]);
  const csv = [headers.join(","), ...rows.map(r => headers.map(h => csvEscape(r[h])).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function destroyChart(id) {
  if (state.charts[id]) {
    state.charts[id].destroy();
    delete state.charts[id];
  }
}
function makeChart(id, config) {
  destroyChart(id);
  const ctx = $(id);
  if (!ctx || !window.Chart) return;
  state.charts[id] = new Chart(ctx, config);
}
function baseOptions(title = "") {
  return {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { position: "bottom" },
      title: { display: Boolean(title), text: title },
      tooltip: { mode: "index", intersect: false }
    },
    scales: {
      x: { grid: { display: false } },
      y: { beginAtZero: false }
    }
  };
}

async function loadData() {
  const response = await fetch("data/environmental_data.json");
  if (!response.ok) throw new Error("Could not load data/environmental_data.json");
  const payload = await response.json();
  state.metadata = payload.metadata;
  state.records = payload.records.map(r => ({
    ...r,
    year: r.year === null ? null : Number(r.year),
    value: r.value === null ? null : Number(r.value),
    hex: r.hex?.startsWith("#") ? r.hex : `#${r.hex || "6B7280"}`
  }));
  state.filtered = [...state.records];
}

function populateFilters() {
  const themes = unique(state.records.map(r => r.thematic_area));
  const indicators = unique(state.records.map(r => r.indicator));
  const years = state.records.map(r => r.year).filter(Number.isFinite);

  $("themeFilter").innerHTML = `<option value="all">All themes</option>` + themes.map(t => `<option>${t}</option>`).join("");
  $("indicatorFilter").innerHTML = `<option value="all">All indicators</option>` + indicators.map(i => `<option>${i}</option>`).join("");
  $("startYear").value = Math.min(...years);
  $("endYear").value = Math.max(...years);

  const compareBox = $("compareCheckboxes");
  compareBox.innerHTML = indicators.map((indicator, idx) => {
    const rec = state.records.find(r => r.indicator === indicator);
    const checked = idx < 4 ? "checked" : "";
    if (idx < 4) state.compareSelection.add(indicator);
    return `<label style="border-left: 6px solid ${toColor(rec)}">
      <input type="checkbox" value="${indicator.replaceAll('"', '&quot;')}" ${checked}>
      <span>${indicator}</span>
    </label>`;
  }).join("");

  compareBox.querySelectorAll("input").forEach(input => {
    input.addEventListener("change", e => {
      if (e.target.checked) state.compareSelection.add(e.target.value);
      else state.compareSelection.delete(e.target.value);
      renderCompare();
    });
  });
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
  if (active?.classList.contains("advanced-only") && !advanced) activatePage("overview");
}

function applyFilters() {
  const theme = $("themeFilter").value;
  const indicator = $("indicatorFilter").value;
  const start = Number($("startYear").value);
  const end = Number($("endYear").value);
  const q = $("searchBox").value.trim().toLowerCase();

  state.filtered = state.records.filter(r => {
    const inTheme = theme === "all" || r.thematic_area === theme;
    const inIndicator = indicator === "all" || r.indicator === indicator;
    const inYear = (!Number.isFinite(start) || r.year >= start) && (!Number.isFinite(end) || r.year <= end);
    const haystack = `${r.indicator} ${r.source} ${r.nep_alignment} ${r.thematic_area} ${r.unit}`.toLowerCase();
    const inSearch = !q || haystack.includes(q);
    return inTheme && inIndicator && inYear && inSearch;
  }).sort(byYear);

  renderAll();
}

function updateStatus() {
  const meta = state.metadata;
  $("recordCount").textContent = meta.record_count ?? state.records.length;
  $("indicatorCount").textContent = meta.indicator_count ?? unique(state.records.map(r => r.indicator)).length;
  $("themeCount").textContent = meta.thematic_area_count ?? unique(state.records.map(r => r.thematic_area)).length;
  $("yearRange").textContent = `${meta.year_min ?? "—"}–${meta.year_max ?? "—"}`;
  $("filteredCount").textContent = `${state.filtered.length} rows`;
  const ind = $("indicatorFilter").value;
  $("selectedIndicatorPill").textContent = ind === "all" ? "All indicators" : ind;
}

function renderTrend() {
  const selectedIndicator = $("indicatorFilter").value;
  let datasets = [];

  if (selectedIndicator !== "all") {
    const rows = state.filtered.filter(r => r.indicator === selectedIndicator).sort(byYear);
    datasets = [{
      label: selectedIndicator,
      data: rows.map(r => ({ x: r.year, y: r.value })),
      borderColor: toColor(rows[0] || {}),
      backgroundColor: toColor(rows[0] || {}),
      tension: .25
    }];
  } else {
    const groups = unique(state.filtered.map(r => r.indicator)).slice(0, 8);
    datasets = groups.map(indicator => {
      const rows = state.filtered.filter(r => r.indicator === indicator).sort(byYear);
      return {
        label: indicator,
        data: rows.map(r => ({ x: r.year, y: r.value })),
        borderColor: toColor(rows[0] || {}),
        backgroundColor: toColor(rows[0] || {}),
        tension: .25
      };
    });
  }

  makeChart("trendChart", {
    type: "line",
    data: { datasets },
    options: {
      ...baseOptions("Trend preview"),
      parsing: false,
      scales: {
        x: { type: "linear", title: { display: true, text: "Year" }, grid: { display: false }, ticks: { precision: 0 } },
        y: { title: { display: true, text: "Reported value" } }
      }
    }
  });
}

function renderThemeChart() {
  const themes = unique(state.filtered.map(r => r.thematic_area));
  const counts = themes.map(t => state.filtered.filter(r => r.thematic_area === t).length);
  const colors = themes.map(t => toColor(state.filtered.find(r => r.thematic_area === t) || {}));
  makeChart("themeChart", {
    type: "doughnut",
    data: { labels: themes, datasets: [{ data: counts, backgroundColor: colors }] },
    options: baseOptions("Rows by thematic area")
  });
}

function renderBar() {
  const rows = state.filtered.slice().sort(byYear);
  makeChart("barChart", {
    type: "bar",
    data: {
      labels: rows.map(r => `${r.year} · ${r.indicator.slice(0, 28)}${r.indicator.length > 28 ? "…" : ""}`),
      datasets: [{
        label: "Reported value",
        data: rows.map(r => r.value),
        backgroundColor: rows.map(toColor)
      }]
    },
    options: {
      ...baseOptions(),
      scales: { x: { ticks: { maxRotation: 70, minRotation: 45 } }, y: { beginAtZero: true } }
    }
  });
}

function renderTable() {
  const tbody = $("recordsTable").querySelector("tbody");
  tbody.innerHTML = state.filtered.slice(0, 250).map(r => `
    <tr>
      <td>${r.year ?? ""}</td>
      <td><strong>${r.indicator}</strong></td>
      <td>${fmt(r.value)}</td>
      <td>${r.unit}</td>
      <td><span class="pill" style="border-color:${r.hex}; color:${r.hex}">${r.thematic_area}</span></td>
      <td>${r.source}</td>
    </tr>
  `).join("");
}

function renderQuickStats() {
  const profile = statProfile(state.filtered);
  $("quickStats").innerHTML = [
    ["Mean", fmt(profile.mean)],
    ["Median", fmt(profile.median)],
    ["Std. dev.", fmt(profile.sd)],
    ["Range", fmt(profile.range)]
  ].map(([label, value]) => `<div class="metric"><strong>${value}</strong><span>${label}</span></div>`).join("");
}

function renderCompare() {
  const selected = [...state.compareSelection];
  const datasets = selected.map(indicator => {
    const rows = state.records.filter(r => r.indicator === indicator).sort(byYear);
    return {
      label: indicator,
      data: rows.map(r => ({ x: r.year, y: r.value })),
      borderColor: toColor(rows[0] || {}),
      backgroundColor: toColor(rows[0] || {}),
      tension: .25
    };
  });
  makeChart("compareChart", {
    type: "line",
    data: { datasets },
    options: {
      ...baseOptions("Indicator comparison"),
      parsing: false,
      scales: {
        x: { type: "linear", title: { display: true, text: "Year" }, ticks: { precision: 0 }, grid: { display: false } },
        y: { title: { display: true, text: "Reported value" } }
      }
    }
  });
}

function renderStatsTable() {
  const tbody = $("statsTable").querySelector("tbody");
  const indicators = unique(state.filtered.map(r => r.indicator));
  const rows = indicators.map(ind => {
    const records = state.filtered.filter(r => r.indicator === ind);
    const p = statProfile(records);
    const unit = unique(records.map(r => r.unit)).join("; ");
    return { ind, p, unit };
  });
  tbody.innerHTML = rows.map(({ ind, p, unit }) => `
    <tr>
      <td><strong>${ind}</strong></td>
      <td>${p.n}</td>
      <td>${fmt(p.mean)}</td>
      <td>${fmt(p.median)}</td>
      <td>${fmt(p.sd)}</td>
      <td>${fmt(p.variance)}</td>
      <td>${fmt(p.skewness)}</td>
      <td>${fmt(p.min)}</td>
      <td>${fmt(p.max)}</td>
      <td>${unit}</td>
    </tr>
  `).join("");
}

function renderZChart() {
  const selectedIndicator = $("indicatorFilter").value;
  const indicator = selectedIndicator === "all" ? unique(state.filtered.map(r => r.indicator))[0] : selectedIndicator;
  const rows = state.filtered.filter(r => r.indicator === indicator).sort(byYear);
  const vals = rows.map(r => r.value).filter(Number.isFinite);
  const m = mean(vals);
  const sd = standardDeviation(vals);
  const zRows = rows.map(r => ({ ...r, z: sd ? (r.value - m) / sd : 0 }));

  makeChart("zChart", {
    type: "bar",
    data: {
      labels: zRows.map(r => r.year),
      datasets: [{
        label: `Z-score · ${indicator || "No indicator"}`,
        data: zRows.map(r => r.z),
        backgroundColor: zRows.map(r => Math.abs(r.z) >= 2 ? "#B42318" : r.hex)
      }]
    },
    options: {
      ...baseOptions("Z-score screening"),
      scales: { y: { suggestedMin: -3, suggestedMax: 3 }, x: { grid: { display: false } } }
    }
  });

  const signals = zRows.filter(r => Math.abs(r.z) >= 2);
  $("advancedNotes").innerHTML = signals.length
    ? signals.map(r => `<div class="note"><strong>${r.year}: ${r.indicator}</strong><br><small>Z-score ${fmt(r.z)}. Review whether this is a true change, source issue, unit shift, or method change.</small></div>`).join("")
    : `<div class="note"><strong>No ±2 z-score signals in the selected indicator.</strong><br><small>This is a screening aid, not a formal anomaly test.</small></div>`;
}

function renderKnowledge() {
  const themes = unique(state.records.map(r => r.thematic_area));
  $("themeCards").innerHTML = themes.map(theme => {
    const rows = state.records.filter(r => r.thematic_area === theme);
    const indicators = unique(rows.map(r => r.indicator));
    const sources = unique(rows.map(r => r.source));
    const nep = unique(rows.map(r => r.nep_alignment));
    const color = toColor(rows[0] || {});
    return `<div class="theme-card" style="border-left-color:${color}">
      <h3>${theme}</h3>
      <p><strong>${indicators.length}</strong> indicators · <strong>${rows.length}</strong> records · <strong>${sources.length}</strong> source(s)</p>
      <p><strong>NEP alignment:</strong> ${nep.join("; ")}</p>
      <p><strong>Indicators:</strong> ${indicators.slice(0, 5).join("; ")}${indicators.length > 5 ? "…" : ""}</p>
    </div>`;
  }).join("");
  renderNotes();
}

function qualityChecks() {
  const duplicateKeys = new Map();
  const invalidValues = [];
  const invalidYears = [];
  const unitMap = new Map();

  for (const r of state.records) {
    const key = `${r.indicator}::${r.year}`;
    duplicateKeys.set(key, (duplicateKeys.get(key) || 0) + 1);
    if (!Number.isFinite(r.value)) invalidValues.push(r);
    if (!Number.isFinite(r.year)) invalidYears.push(r);
    if (!unitMap.has(r.indicator)) unitMap.set(r.indicator, new Set());
    unitMap.get(r.indicator).add(r.unit);
  }

  const duplicates = [...duplicateKeys.values()].filter(v => v > 1).length;
  const mixedUnits = [...unitMap.values()].filter(set => set.size > 1).length;
  return { duplicates, invalidValues: invalidValues.length, invalidYears: invalidYears.length, mixedUnits };
}

function renderQuality() {
  const q = qualityChecks();
  const metrics = [
    ["Duplicate indicator-year keys", q.duplicates],
    ["Invalid numeric values", q.invalidValues],
    ["Invalid years", q.invalidYears],
    ["Indicators with mixed units", q.mixedUnits]
  ];
  $("qualityCards").innerHTML = metrics.map(([label, value]) =>
    `<div class="metric"><strong>${value}</strong><span>${label}</span></div>`).join("");

  const indicators = unique(state.records.map(r => r.indicator));
  const counts = indicators.map(ind => state.records.filter(r => r.indicator === ind).length);
  const colors = indicators.map(ind => toColor(state.records.find(r => r.indicator === ind) || {}));
  makeChart("coverageChart", {
    type: "bar",
    data: {
      labels: indicators,
      datasets: [{ label: "Rows available", data: counts, backgroundColor: colors }]
    },
    options: {
      ...baseOptions("Coverage by indicator"),
      indexAxis: "y",
      scales: { x: { beginAtZero: true }, y: { ticks: { autoSkip: false } } }
    }
  });
}

function renderNotes() {
  const list = $("notesList");
  if (!list) return;
  list.innerHTML = state.annotations.length
    ? state.annotations.slice().reverse().map(n => `<div class="note">
        <strong>${n.type}</strong><br>
        <small>${n.timestamp}</small>
        <p>${n.text}</p>
      </div>`).join("")
    : `<div class="note"><strong>No local notes yet.</strong><br><small>Notes are stored only in this browser until exported.</small></div>`;
}

function saveNote() {
  const text = $("noteText").value.trim();
  if (!text) return showToast("Type a note first.");
  state.annotations.push({
    timestamp: new Date().toISOString(),
    type: $("noteType").value,
    audience: $("audienceMode").value,
    indicator: $("indicatorFilter").value,
    theme: $("themeFilter").value,
    text
  });
  localStorage.setItem("emaExplorerAnnotations", JSON.stringify(state.annotations));
  $("noteText").value = "";
  renderNotes();
  showToast("Note saved locally.");
}

function renderAll() {
  updateStatus();
  renderTrend();
  renderThemeChart();
  renderTable();
  renderBar();
  renderQuickStats();
  renderCompare();
  renderStatsTable();
  renderZChart();
  renderKnowledge();
  renderQuality();
}

function activatePage(page) {
  document.querySelectorAll(".tab").forEach(btn => btn.classList.toggle("active", btn.dataset.page === page));
  document.querySelectorAll(".page").forEach(section => section.classList.toggle("active", section.id === page));
}

function attachEvents() {
  document.querySelectorAll(".tab").forEach(btn => btn.addEventListener("click", () => activatePage(btn.dataset.page)));
  ["themeFilter", "indicatorFilter", "startYear", "endYear", "searchBox"].forEach(id => $(id).addEventListener("input", applyFilters));
  $("resetFilters").addEventListener("click", () => {
    $("themeFilter").value = "all";
    $("indicatorFilter").value = "all";
    $("searchBox").value = "";
    const years = state.records.map(r => r.year).filter(Number.isFinite);
    $("startYear").value = Math.min(...years);
    $("endYear").value = Math.max(...years);
    applyFilters();
  });
  $("downloadFiltered").addEventListener("click", () => downloadCSV("ema_filtered_environmental_data.csv", state.filtered));
  $("saveNote").addEventListener("click", saveNote);
  $("downloadNotes").addEventListener("click", () => downloadCSV("ema_environmental_explorer_notes.csv", state.annotations));
  $("audienceMode").addEventListener("change", () => { updateMode(); renderAll(); });
  $("advancedToggle").addEventListener("change", () => { updateMode(); renderAll(); });
  $("selectTopIndicators").addEventListener("click", () => {
    state.compareSelection = new Set(unique(state.records.map(r => r.indicator)).slice(0, 4));
    document.querySelectorAll("#compareCheckboxes input").forEach(input => input.checked = state.compareSelection.has(input.value));
    renderCompare();
  });
}

async function init() {
  try {
    await loadData();
    populateFilters();
    attachEvents();
    updateMode();
    applyFilters();
    showToast("Environmental data loaded.");
  } catch (err) {
    console.error(err);
    document.body.innerHTML = `<main class="prose" style="padding:2rem">
      <h1>Data could not be loaded</h1>
      <p>${err.message}</p>
      <p>This static prototype expects to be served from GitHub Pages or a local web server, not opened through some restricted file previews.</p>
    </main>`;
  }
}

init();
