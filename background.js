// background.js — service worker
// Responsibilities:
//   1) Open the side panel when the user clicks the toolbar icon.
//   2) On SCAN message from the side panel, inject the extractor into the
//      active tab, get visible text, call the Claude API, return a report.
//
// Privacy: nothing is injected on page load. Extraction only runs after a
// click. The API key is read here (service worker) and never travels through
// any web page's context.

const ANTHROPIC_API_URL = "https://api.anthropic.com/v1/messages";
const ANTHROPIC_VERSION = "2023-06-01";
const DEFAULT_MODEL = "claude-sonnet-4-6";
const MAX_INPUT_CHARS = 40000;

chrome.runtime.onInstalled.addListener(() => {
  console.log("AI ToS Scanner installed");
});

// Toolbar icon → open the side panel.
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((err) => console.error("sidePanel.setPanelBehavior failed:", err));

// Side panel sends { type: "SCAN" } when the user clicks Scan.
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "SCAN") {
    handleScan()
      .then((result) => sendResponse({ ok: true, result }))
      .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
    return true; // keep the channel open for async response
  }
  return false;
});

async function handleScan() {
  const apiKey = await getApiKey();
  if (!apiKey) {
    throw new Error(
      "No API key set. Open the extension's Options page and paste your Anthropic API key."
    );
  }

  const tab = await getActiveTab();
  if (!tab?.id) throw new Error("Could not find an active tab to scan.");
  if (!isScannableUrl(tab.url)) {
    throw new Error(
      "This page can't be scanned (Chrome blocks extensions on internal pages like chrome://, the Web Store, and new-tab)."
    );
  }

  const pageText = await extractVisibleText(tab.id);
  if (!pageText || pageText.trim().length < 200) {
    throw new Error(
      "Couldn't find enough readable text on this page. Try a page with the actual terms or policy visible."
    );
  }

  const truncated = pageText.slice(0, MAX_INPUT_CHARS);
  return await callClaude({ apiKey, pageText: truncated, pageUrl: tab.url });
}

async function getApiKey() {
  const { anthropicApiKey } = await chrome.storage.local.get("anthropicApiKey");
  return anthropicApiKey?.trim() || null;
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tab;
}

function isScannableUrl(url) {
  if (!url) return false;
  return /^https?:\/\//i.test(url);
}

// activeTab + scripting → Chrome only grants access to the tab the user just
// acted on. No host_permissions needed.
async function extractVisibleText(tabId) {
  const [{ result } = {}] = await chrome.scripting.executeScript({
    target: { tabId },
    files: ["content-extract.js"],
  });
  return result || "";
}

async function callClaude({ apiKey, pageText, pageUrl }) {
  const systemPrompt = [
    "You are a careful reading assistant that helps non-lawyers spot risky or unusual",
    "clauses in Terms of Service, Privacy Policies, subscription terms, checkout flows,",
    "and cancellation pages. You explain things in plain English at a 9th-grade reading",
    "level. You never give legal advice. You never invent quotes — every supporting",
    "quote MUST appear verbatim in the provided page text. If you cannot find a clear",
    "verbatim quote, lower your confidence and say so.",
    "",
    "Return ONLY valid JSON matching this exact shape, with no prose before or after:",
    "{",
    '  "overall_risk": "Low" | "Medium" | "High",',
    '  "summary": string,                // 1-2 sentences, plain English',
    '  "findings": [                     // up to 5 items, most important first',
    "    {",
    '      "title": string,              // short label',
    '      "explanation": string,        // plain English, 1-3 sentences',
    '      "quote": string,              // verbatim from page text',
    '      "confidence": "Low" | "Medium" | "High"',
    "    }",
    "  ]",
    "}",
  ].join("\n");

  const userPrompt = [
    `Page URL: ${pageUrl || "(unknown)"}`,
    "",
    "Scan the page text below. Identify up to 5 of the most important or suspicious",
    "clauses a normal person should know about before agreeing. Focus on things like:",
    "auto-renewal, hidden fees, hard-to-cancel subscriptions, broad data sharing,",
    "selling personal data, biometric collection, forced arbitration, class-action",
    "waivers, broad content licenses (e.g. perpetual rights to user content), unilateral",
    "changes to terms, broad indemnification, and account termination without notice.",
    "",
    "PAGE TEXT:",
    "<<<",
    pageText,
    ">>>",
  ].join("\n");

  const body = {
    model: DEFAULT_MODEL,
    max_tokens: 1500,
    system: systemPrompt,
    messages: [{ role: "user", content: userPrompt }],
  };

  const res = await fetch(ANTHROPIC_API_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": ANTHROPIC_VERSION,
      // Required to call api.anthropic.com directly from an extension context.
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Claude API error ${res.status}: ${text.slice(0, 400)}`);
  }

  const data = await res.json();
  const textBlock = (data?.content || []).find((b) => b.type === "text");
  const raw = textBlock?.text || "";
  return parseReport(raw);
}

// Be defensive: strip code fences and grab the outermost {...} if the model
// wrapped its JSON in anything.
function parseReport(raw) {
  let s = raw.trim();
  if (s.startsWith("```")) {
    s = s.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  }
  const start = s.indexOf("{");
  const end = s.lastIndexOf("}");
  if (start === -1 || end === -1) {
    throw new Error("Model did not return JSON. Try again.");
  }
  let parsed;
  try {
    parsed = JSON.parse(s.slice(start, end + 1));
  } catch (e) {
    throw new Error("Could not parse model response as JSON. Try again.");
  }
  const allowed = new Set(["Low", "Medium", "High"]);
  if (!allowed.has(parsed.overall_risk)) parsed.overall_risk = "Medium";
  if (!Array.isArray(parsed.findings)) parsed.findings = [];
  parsed.findings = parsed.findings.slice(0, 5).map((f) => ({
    title: String(f.title || "Untitled concern"),
    explanation: String(f.explanation || ""),
    quote: String(f.quote || ""),
    confidence: allowed.has(f.confidence) ? f.confidence : "Medium",
  }));
  parsed.summary = String(parsed.summary || "");
  return parsed;
}
