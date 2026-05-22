# AI ToS Scanner — Chrome Extension MVP

A side-panel Chrome extension that scans the visible text of a Terms of Service, Privacy Policy, subscription, checkout, or cancellation page and returns a plain-English risk report powered by Claude.

It only scans when you click. No background telemetry, no remote storage, and no broad host permissions.

## What it does

When you click **Scan this page**, the extension:

1. Reads the visible text of the current tab (only at click time, via `activeTab` + `chrome.scripting`).
2. Sends it to the Claude API using the key you saved locally.
3. Renders a plain-English report in the side panel with an overall risk level, a short summary, and up to 5 concerns — each with a verbatim quote from the page and a confidence rating.

It does not store scanned text. It does not run on page load. It does not request access to all sites.

## Install and run locally

1. Get an Anthropic API key at https://console.anthropic.com/.
2. Open Chrome and go to `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select this folder (`ai-tos-scanner/`).
5. Pin the extension to your toolbar (puzzle icon → pin).
6. Right-click the extension icon → **Options**, paste your API key, click **Save**.
7. Visit any Terms of Service or Privacy Policy page (e.g. https://www.anthropic.com/legal/consumer-terms).
8. Click the extension icon to open the side panel, then click **Scan this page**.

## File structure

```
ai-tos-scanner/
├── manifest.json         # Manifest V3, minimal permissions
├── background.js         # Service worker — orchestrates scan, calls Claude API
├── content-extract.js    # Injected on demand — extracts visible text
├── sidepanel/
│   ├── sidepanel.html    # Side panel UI
│   ├── sidepanel.css
│   └── sidepanel.js      # Sends SCAN message, renders the report
├── options/
│   ├── options.html      # Paste-your-API-key page
│   └── options.js
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
└── README.md
```

## Privacy and permissions

The extension uses only:

- `sidePanel` — render the side panel UI.
- `scripting` + `activeTab` — run the extractor in the current tab **only after you click**. No `<all_urls>` host permission.
- `storage` — remember your API key locally.

The Anthropic API key is stored in `chrome.storage.local` (not synced) and is only read inside the service worker when you click Scan.

## Configuration

The API model and length cap are constants at the top of `background.js`:

```js
const DEFAULT_MODEL = "claude-sonnet-4-6";
const MAX_INPUT_CHARS = 40000;
```

Swap the model if you want a faster/cheaper Claude tier.

## Known limitations of the MVP

- Pages that render terms inside an iframe (e.g. embedded checkout widgets) won't be readable — we intentionally don't request iframe permissions.
- Pages on `chrome://`, the Chrome Web Store, and `chrome-extension://` cannot be scanned — Chrome forbids extensions there.
- The model is asked for JSON only. If it ever returns prose, the side panel shows a parse error; click Scan again.
- Calling the Anthropic API directly from a browser context requires the `anthropic-dangerous-direct-browser-access: true` header. Fine for a personal local install where you bring your own key. **Do not ship this as a public extension** without moving the API call behind a server you control so end-user keys (or your service key) aren't exposed.

## Disclaimer

AI can make mistakes. This tool is not legal advice. Read the parts that matter to you, and consult a real lawyer for anything important.
