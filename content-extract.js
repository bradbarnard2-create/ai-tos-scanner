// content-extract.js
// Injected on demand via chrome.scripting.executeScript when the user clicks
// "Scan this page". chrome.scripting returns the value of the LAST expression,
// so the file ends with an IIFE that returns the extracted string.

(() => {
  const SKIP_TAGS = new Set([
    "SCRIPT",
    "STYLE",
    "NOSCRIPT",
    "TEMPLATE",
    "IFRAME",
    "SVG",
    "CANVAS",
    "VIDEO",
    "AUDIO",
    "OBJECT",
    "EMBED",
  ]);

  const MAX_CHARS = 40000;

  function isVisible(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return true;
    const style = window.getComputedStyle(el);
    if (!style) return true;
    if (style.display === "none") return false;
    if (style.visibility === "hidden" || style.visibility === "collapse") return false;
    if (parseFloat(style.opacity || "1") === 0) return false;
    return true;
  }

  // Prefer the main content region if the page exposes one; fall back to body.
  const root =
    document.querySelector("main") ||
    document.querySelector("article") ||
    document.querySelector('[role="main"]') ||
    document.body;

  if (!root) return "";

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (SKIP_TAGS.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
      if (parent.closest("script,style,noscript,template,iframe")) {
        return NodeFilter.FILTER_REJECT;
      }
      if (parent.hidden) return NodeFilter.FILTER_REJECT;
      if (!isVisible(parent)) return NodeFilter.FILTER_REJECT;
      const text = node.nodeValue;
      if (!text || !text.trim()) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  let out = "";
  let n;
  while ((n = walker.nextNode())) {
    const text = n.nodeValue.replace(/\s+/g, " ").trim();
    if (!text) continue;
    const next = out ? out + "\n" + text : text;
    if (next.length > MAX_CHARS) break;
    out = next;
  }

  return out;
})();
