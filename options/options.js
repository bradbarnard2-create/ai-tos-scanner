// options.js — saves the Anthropic API key into chrome.storage.local.
// The key never leaves this machine until the user clicks Scan, at which
// point the service worker reads it and uses it once to call api.anthropic.com.

const input = document.getElementById("apiKey");
const saveBtn = document.getElementById("saveBtn");
const status = document.getElementById("status");

// Load any saved key on open.
chrome.storage.local.get("anthropicApiKey").then(({ anthropicApiKey }) => {
  if (anthropicApiKey) input.value = anthropicApiKey;
});

saveBtn.addEventListener("click", async () => {
  const key = input.value.trim();
  if (!key) {
    status.textContent = "Please paste a key first.";
    return;
  }
  if (!/^sk-ant-/.test(key)) {
    status.textContent = "That doesn't look like an Anthropic key (should start with sk-ant-). Saved anyway.";
  } else {
    status.textContent = "Saved. You can close this tab.";
  }
  await chrome.storage.local.set({ anthropicApiKey: key });
});
