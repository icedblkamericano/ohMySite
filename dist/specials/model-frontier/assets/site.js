"use strict";

const data = window.researchData;
const byId = (id) => document.getElementById(id);
const put = (id, value) => { byId(id).textContent = value; };
const esc = (text) => String(text).replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));
const fmt = (number) => Number(number).toFixed(2);
const DAY = 86400000;
const toDay = (date) => Date.parse(date) / DAY;
const blue = "var(--curve-blue)";
const teal = "var(--curve-teal)";
const gray = "var(--curve-gray)";
const rust = "var(--curve-rust)";

function coordinates(node, height, xRange, yRange, log = false, left = 42) {
  const width = Math.max(250, Math.round(node.clientWidth));
  const margins = { left, top: 12, right: 15, bottom: height - 26 };
  const plotWidth = width - margins.left - margins.right;
  const plotHeight = margins.bottom - margins.top;
  const change = log ? Math.log10 : (v) => v;
  const lo = change(yRange[0]);
  const hi = change(yRange[1]);
  return {
    width, height, margins, plotWidth, plotHeight,
    x: (v) => margins.left + (v - xRange[0]) / (xRange[1] - xRange[0]) * plotWidth,
    y: (v) => margins.bottom - (change(v) - lo) / (hi - lo) * plotHeight,
  };
}

function svg(node, chart, label, inner, clickable = false) {
  const { width, height, margins, plotWidth, plotHeight } = chart;
  const id = node.id + "-clip";
  node.innerHTML = '<svg viewBox="0 0 ' + width + " " + height + '" role="img" aria-label="' +
    esc(label) + '"' + (clickable ? ' class="chart-pick"' : "") + '><title>' + esc(label) +
    '</title><defs><clipPath id="' + id + '"><rect x="' + margins.left + '" y="' +
    margins.top + '" width="' + plotWidth + '" height="' + plotHeight + '"/></clipPath></defs>' +
    inner + "</svg>";
}

function axis(chart, xticks, yticks) {
  const { x, y, margins, width } = chart;
  const maxX = width - margins.right;
  return yticks.map(([value, label]) =>
    '<line class="chart-grid" x1="' + margins.left + '" x2="' + maxX + '" y1="' + y(value) +
    '" y2="' + y(value) + '"/><text class="chart-axis" x="' + (margins.left - 7) +
    '" y="' + (y(value) + 3.7) + '" text-anchor="end">' + esc(label) + "</text>"
  ).join("") + '<line class="chart-grid" x1="' + margins.left + '" x2="' + maxX +
    '" y1="' + margins.bottom + '" y2="' + margins.bottom + '"/>' + xticks.map(([value, label]) => {
      const anchor = x(value) >= maxX - 14 ? "end" : (x(value) <= margins.left + 12 ? "start" : "middle");
      return '<text class="chart-axis" x="' + x(value) + '" y="' + (margins.bottom + 18) +
        '" text-anchor="' + anchor + '">' + esc(label) + "</text>";
    }).join("");
}

function path(points, chart) {
  return points.map(([x, y], i) =>
    (i ? "L" : "M") + chart.x(x).toFixed(2) + "," + chart.y(y).toFixed(2)
  ).join("");
}

function curve(points, chart, color, dashed = false) {
  return '<path class="chart-path" d="' + path(points, chart) + '" stroke="' + color + '"' +
    (dashed ? ' stroke-dasharray="5 4"' : "") + "/>";
}

function marker(chart, x, y, radius, fill, stroke, title = "") {
  return '<circle cx="' + chart.x(x) + '" cy="' + chart.y(y) + '" r="' + radius + '" fill="' +
    fill + '" stroke="' + stroke + '" stroke-width="1.6">' + (title ? "<title>" + esc(title) + "</title>" : "") + "</circle>";
}

function clip(node, content) {
  return '<g clip-path="url(#' + node.id + '-clip)">' + content + "</g>";
}

const simNode = byId("sim-plot");
const lagInput = byId("lag");
const doublingInput = byId("doubling");

function drawSimulation() {
  const lag = Number(lagInput.value);
  const period = Number(doublingInput.value);
  const ratio = 2 ** (lag / period);
  const frontier = (t) => 4 * 2 ** (t / period);
  const gap = frontier(8) * (1 - 1 / ratio);
  put("lag-output", lag + " 个月");
  put("doubling-output", period + " 个月");
  lagInput.setAttribute("aria-valuetext", lag + " 个月");
  doublingInput.setAttribute("aria-valuetext", period + " 个月");
  put("sim-gap", fmt(gap));
  put("sim-ratio", fmt(ratio));

  const top = Math.max(8, Math.ceil(frontier(8) / 4) * 4);
  const chart = coordinates(simNode, 176, [0, 8], [0, top * 1.055], false, 37);
  const frontierPoints = Array.from({ length: 41 }, (_, i) => [i / 5, frontier(i / 5)]);
  const chasePoints = frontierPoints.map(([x, y]) => [x, y / ratio]);
  const band = path(frontierPoints, chart) + path(chasePoints.slice().reverse(), chart).replace(/^M/, "L") + "Z";
  const xticks = [0, 2, 4, 6, 8].map((x) => [x, x === 8 ? "8 月" : x]);
  const yticks = Array.from({ length: 5 }, (_, i) => [i * top / 4, i === 4 ? top + " 小时" : i * top / 4]);
  svg(simNode, chart, "模拟第 8 个月的绝对差 " + fmt(gap) + " 小时，相对倍数 " + fmt(ratio) + " 倍",
    axis(chart, xticks, yticks) + clip(simNode, '<path d="' + band +
      '" fill="#e3eefc"/>' + curve(frontierPoints, chart, blue) + curve(chasePoints, chart, teal)));
}

const metrNode = byId("metr-plot");
function drawMetr() {
  const chart = coordinates(metrNode, metrNode.clientWidth < 420 ? 229 : 281,
    [toDay("2023-01-01"), toDay("2026-05-01")], [1.8, 1580], true, 50);
  const years = ["2023", "2024", "2025", "2026"].map((year) => [toDay(year + "-01-01"), year]);
  const yticks = [[3,"3"],[10,"10"],[30,"30"],[100,"100"],[300,"300"],[1000,"1,000"]];
  const band = '<rect x="' + chart.margins.left + '" y="' + chart.margins.top + '" width="' +
    chart.plotWidth + '" height="' + (chart.y(960) - chart.margins.top) + '" fill="#fff1e9"/>';
  const cutoff = '<line x1="' + chart.margins.left + '" x2="' + (chart.width - chart.margins.right) +
    '" y1="' + chart.y(960) + '" y2="' + chart.y(960) + '" stroke="' + rust + '" stroke-dasharray="4 4"/>';
  const fits = curve(data.fits.map(([day, value]) => [day, value]), chart, blue) +
    curve(data.fits.map(([day, , value]) => [day, value]), chart, gray, true);
  const points = data.metr.map((row) => marker(chart, row.day, row.p50, 3.8,
    row.included ? "#2363ce" : "white", row.included ? "white" : rust,
    row.date + " · " + row.model + " · " + fmt(row.p50) + " 分钟")).join("");
  svg(metrNode, chart, "METR 任务时长随发布日期变化，纵轴为人类分钟的对数，指数拟合呈直线",
    band + axis(chart, years, yticks) + cutoff + clip(metrNode, fits + points) +
    '<text class="chart-axis" x="' + (chart.width - 17) + '" y="26" text-anchor="end">单位：人类分钟</text>');
}

const eciNode = byId("eci-plot");
const dateInput = byId("eci-date");
const buttons = Array.from(document.querySelectorAll("[data-mode]"));
const eciConfigs = {
  gap: {
    label: "ECI 分差",
    ticks: [0, 3, 6, 9, 12],
    series: [{ key: "score_gap", color: blue, swatch: "blue", label: "闭源减开源" }],
    description: "分差按同一快照中的 ECI 点差计算。拖动滑块或点击图表查看观测日。",
  },
  frontier: {
    label: "两组前沿 ECI 点估计",
    ticks: [135, 145, 155, 165, 175],
    series: [
      { key: "closed_eci", color: blue, swatch: "blue", label: "闭源前沿" },
      { key: "open_eci", color: teal, swatch: "teal", label: "开放权重前沿" },
    ],
    description: "每个点是观测日已经发布的模型中，各组最高的 ECI 点估计。",
  },
  lag: {
    label: "按 ECI 点估计回溯的时间差",
    ticks: [0, 70, 140, 210, 280],
    series: [{ key: "lag_days", color: rust, swatch: "rust", label: "回溯天数" }],
    description: "从观测日回溯到闭源前沿首次达到同一开放权重分数的发布日期。",
  },
};
let mode = "gap";
let selected = data.eci.length - 1;
let eciChart;

function drawEci() {
  const config = eciConfigs[mode];
  const maxIndex = data.eci.length - 1;
  const row = data.eci[selected];
  eciChart = coordinates(eciNode, eciNode.clientWidth < 420 ? 223 : 260,
    [0, maxIndex], [config.ticks[0], config.ticks.at(-1)], false, 38);
  const ticks = (eciChart.width < 440 ? [0, 6, 12, 18, 21] : [0, 3, 6, 9, 12, 15, 18, 21])
    .map((index) => [index, data.eci[index].date.slice(0, 7)]);
  const { x, margins } = eciChart;
  const guide = '<line x1="' + x(selected) + '" x2="' + x(selected) + '" y1="' + margins.top +
    '" y2="' + margins.bottom + '" stroke="#9aaec9" stroke-dasharray="4 3"/>';
  const graph = config.series.map(({ key, color }) => {
    const values = data.eci.map((observation, index) => [index, observation[key]]);
    return curve(values, eciChart, color) + values.map(([index, value]) =>
      marker(eciChart, index, value, index === selected ? 5.5 : 2.6, index === selected ? color : "white",
        index === selected ? "white" : color)).join("");
  }).join("");
  svg(eciNode, eciChart, config.label + "，选中 " + row.date,
    axis(eciChart, ticks, config.ticks.map((v) => [v, v])) + guide + graph, true);
}

function chooseDate(index) {
  selected = Math.max(0, Math.min(data.eci.length - 1, index));
  dateInput.value = selected;
  const row = data.eci[selected];
  dateInput.setAttribute("aria-valuetext", row.date);
  put("eci-date-output", row.date);
  put("eci-current-date", row.date);
  put("eci-closed", row.closed_model);
  put("eci-open", row.open_model);
  put("eci-closed-score", fmt(row.closed_eci));
  put("eci-open-score", fmt(row.open_eci));
  put("eci-current-gap", fmt(row.score_gap) + " 分");
  put("eci-current-lag", row.lag_days + " 天");
  put("eci-match", row.first_closed_crossing_model);
  put("eci-match-date", "（" + row.first_closed_crossing + "）");
  drawEci();
}

buttons.forEach((button) => {
  button.addEventListener("click", () => {
    mode = button.dataset.mode;
    buttons.forEach((item) => item.setAttribute("aria-pressed", item === button ? "true" : "false"));
    const config = eciConfigs[mode];
    byId("eci-legend").innerHTML = config.series.map(({ swatch, label }) =>
      '<span><i class="key ' + swatch + '"></i>' + esc(label) + "</span>").join("");
    put("eci-description", config.description);
    drawEci();
  });
});
dateInput.addEventListener("input", () => chooseDate(Number(dateInput.value)));
eciNode.addEventListener("click", (event) => {
  const bounds = eciNode.querySelector("svg").getBoundingClientRect();
  const localX = (event.clientX - bounds.left) * eciChart.width / bounds.width;
  chooseDate(Math.round((localX - eciChart.margins.left) / eciChart.plotWidth * (data.eci.length - 1)));
});
byId("eci-rows").innerHTML = data.eci.map((row) =>
  '<tr><th scope="row">' + esc(row.date) + "</th><td>" + esc(row.open_model) + "</td><td>" +
  esc(row.closed_model) + "</td><td>" + fmt(row.score_gap) + "</td><td>" + row.lag_days + " 天</td></tr>"
).join("");

lagInput.addEventListener("input", drawSimulation);
doublingInput.addEventListener("input", drawSimulation);
drawSimulation();
drawMetr();
chooseDate(selected);

const renderers = new Map([[simNode, drawSimulation], [metrNode, drawMetr], [eciNode, drawEci]]);
const widths = new WeakMap();
const resize = new ResizeObserver((entries) => entries.forEach(({ target }) => {
  const width = target.clientWidth;
  if (width === widths.get(target)) return;
  widths.set(target, width);
  renderers.get(target)();
}));
for (const node of renderers.keys()) resize.observe(node);
