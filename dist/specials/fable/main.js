const filterBar = document.querySelector("[data-benchmark-filters]");
const filters = [...filterBar.querySelectorAll("button")];
const benchmarks = document.querySelectorAll("[data-benchmark-group]");

function selectBenchmarkGroup(active) {
  for (const filter of filters) {
    filter.setAttribute("aria-pressed", String(filter === active));
  }
  for (const benchmark of benchmarks) {
    benchmark.hidden = benchmark.dataset.benchmarkGroup !== active.dataset.group;
  }
}

for (const filter of filters) {
  filter.addEventListener("click", () => selectBenchmarkGroup(filter));
}
selectBenchmarkGroup(filters[0]);
filterBar.hidden = false;

const calculator = document.querySelector("[data-calculator]");
const modeButtons = [...calculator.querySelectorAll("[data-mode]")];
const inputField = calculator.querySelector("[data-token-input]");
const outputField = calculator.querySelector("[data-token-output]");
const modeLabel = calculator.querySelector("[data-mode-label]");
const modeNote = calculator.querySelector("[data-mode-note]");
const fableCost = calculator.querySelector("[data-fable-cost]");
const opusCost = calculator.querySelector("[data-opus-cost]");
const limitNote = calculator.querySelector("[data-limit-note]");
const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});
let activeMode = modeButtons[0];

function countTokens(field) {
  const count = field.valueAsNumber;
  if (!Number.isFinite(count)) return 0;
  return Math.max(0, Math.min(Number(field.max), Math.floor(count)));
}

function updateCost() {
  const input = countTokens(inputField);
  const output = countTokens(outputField);
  const { inputRate, outputRate, mode, note } = activeMode.dataset;
  const fableTotal = (input * Number(inputRate) + output * Number(outputRate)) / 1_000_000;
  const opusTotal = (input * 4 + output * 20) / 1_000_000;

  modeLabel.textContent = mode;
  modeNote.textContent = note;
  fableCost.textContent = dollars.format(fableTotal);
  opusCost.textContent = dollars.format(opusTotal);
  limitNote.hidden = inputField.validity.valid && outputField.validity.valid && input + output <= 1_000_000;
}

for (const modeButton of modeButtons) {
  modeButton.addEventListener("click", () => {
    activeMode.setAttribute("aria-pressed", "false");
    activeMode = modeButton;
    activeMode.setAttribute("aria-pressed", "true");
    updateCost();
  });
}

inputField.addEventListener("input", updateCost);
outputField.addEventListener("input", updateCost);
