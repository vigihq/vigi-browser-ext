# Vigilance Browser Extension

Open-source Chrome and Edge Manifest V3 extension that displays Vigilance package verdicts on supported public registries. Built by **Phended Security Inc.** Learn more at [vigihq.com/extension](https://vigihq.com/extension).

## Supported Sites

- `https://www.npmjs.com/*` (unscoped, scoped, and versioned package URLs)
- `https://pypi.org/*` (project and version URLs)
- `https://pkg.go.dev/*` (Go module and tagged version URLs)
- `https://huggingface.co/*` (model repositories)

## Verdict States

The badge renders inside an isolated Shadow DOM container using Vigilance Optical 2026 dark tokens (`#0D0B11` background, `#BCE455` brand marker, status colour, icon, label, checked timestamp, and one-click link):

- `✓ Checked & Safe` (`#5491DC`) -> links to `https://vigihq.com/free`
- `? Held (Power Gain)` (`#CA8905`) -> links to `https://vigihq.com/attacks`
- `✕ Confirmed Malware (Blocked)` (`#F1443E`) -> links to `https://vigihq.com/attacks`
- `• Not yet scanned` (`#BFBCC3`) -> links to `https://vigihq.com/free`

## Privacy and Permissions

- **Zero tracking and zero user auth:** Never sends cookies, browsing history, or user identifiers.
- **Least-privilege permissions:** `host_permissions` is restricted strictly to `https://check.vigihq.com/v1/badge*`, with declarative `content_scripts` restricted to the four registry origins above.
- **Zero third-party runtime dependencies:** Plain vanilla JavaScript under 250 lines total.
- **CSP and XSS hardened:** Verdict lookups run in the MV3 background service worker and all API fields render via `textContent` (never `innerHTML`).

## Local Load (Chrome / Edge)

1. Open `chrome://extensions` (or `edge://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select this repository folder.

## Running Tests

```bash
NODE_PATH=/opt/homebrew/lib/node_modules node tests/run-tests.js
```

Fixture HTML files live under `tests/fixtures/` and cover all four registry layouts plus Chrome MV3 extension loading, CSP isolation, SPA navigation, and XSS sanitization.
