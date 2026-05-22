// sidepanel.js — UI logic only. All privileged work (scripting, API call)
// happens in the service worker.

const scanBtn = document.getElementById("scanBtn");
const optionsBtn = document.getElementById("optionsBtn");
const statusEl = document.getElementById("status");
const reportEl = document.getElementById("report");
const riskBadge = document.getElementById("riskBadge");
const summaryEl = document.getElementById("summary");
const findingsEl = document.getElementById("findings");

scanBtn.addEventListener("click", onScanClick);
optionsBtn.addEventListener("click", () => chrome.runtime.openOptionsPage());

async function onScanClick() {
  setBusy(true);
  hide(reportEl);
  showStatus("Reading the visible text on this page…");

  try {
    const response = await chrome.runtime.sendMessage({ type: "SCAN" });
    if (!response) {
      throw new Error("No response from the background script. Try reloading the extension at chrome://extensions.");
    }
    if (!response.ok) throw new Error(response.error || "Scan failed.");
    renderReport(response.result);
    hide(statusEl);
    show(reportEl);
  } catch (err) {
    showError(err.message || String(err));
  } finally {
    setBusy(false);
  }
}

function setBusy(busy) {
  scanBtn.disabled = busy;
  scanBtn.textContent = busy ? "Scanning…" : "Scan this page";
}

function show(el) { el.classList.remove("hidden"); }
function hide(el) { el.classList.add("hidden"); }

function showStatus(text) {
  statusEl.classList.remove("error");
  statusEl.textContent = text;
  show(statusEl);
}
function showError(text) {
  statusEl.classList.add("error");
  statusEl.textContent = text;
  show(statusEl);
  hide(reportEl);
}

function renderReport(report) {
  const risk = report.overall_risk || "Medium";
  riskBadge.textContent = risk;
  riskBadge.classList.remove("low", "medium", "high");
  riskBadge.classList.add(risk.toLowerCase());

  summaryEl.textContent = report.summary || "";

  findingsEl.innerHTML = "";
  for (const f of report.findings || []) {
    const li = document.createElement("li");
    li.className = "finding";

    const head = document.createElement("div");
    head.className = "finding-head";

    const title = document.createElement("div");
    title.className = "finding-title";
    title.textContent = f.title;

    const confidence = document.createElement("div");
    confidence.className = "confidence";
    confidence.textContent = `Confidence: ${f.confidence}`;

    head.appendChild(title);
    head.appendChild(confidence);

    const explanation = document.createElement("p");
    explanation.className = "finding-explanation";
    explanation.textContent = f.explanation;

    li.appendChild(head);
    li.appendChild(explanation);

    if (f.quote) {
      const quote = document.createElement("blockquote");
      quote.className = "finding-quote";
      quote.textContent = `“${f.quote}”`;
      li.appendChild(quote);
    }

    findingsEl.appendChild(li);
  }

  if (!(report.findings || []).length) {
    const li = document.createElement("li");
    li.className = "finding";
    li.textContent = "No notable concerns found. Still worth a careful read of anything that affects you.";
    findingsEl.appendChild(li);
  }
}
