const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const SRC_DIR = path.join(ROOT, "src");
const FIXTURES_DIR = path.join(__dirname, "fixtures");

const BANNED_WORDS = [
  "poisoned", "quiet", "quietly", "zero-day", "0-day", "switch",
  "gemini cli", "plain-english", "outside packages", "swapping notes",
  "repo traps", "project files", "1,201+", "\u2014", "\u2013"
];

function findChromiumExe() {
  if (process.env.CHROME_EXE && fs.existsSync(process.env.CHROME_EXE)) {
    return process.env.CHROME_EXE;
  }
  const cacheDir = path.join(os.homedir(), "Library/Caches/ms-playwright");
  if (fs.existsSync(cacheDir)) {
    for (const d of fs.readdirSync(cacheDir).sort().reverse()) {
      if (!d.startsWith("chromium-")) continue;
      for (const rel of [
        "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
        "chrome-mac/Chromium.app/Contents/MacOS/Chromium",
        "chrome-linux/chrome"
      ]) {
        const p = path.join(cacheDir, d, rel);
        if (fs.existsSync(p)) return p;
      }
    }
  }
  return undefined;
}

function testStaticAndBudget() {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.host_permissions, ["https://check.vigihq.com/v1/badge*"]);
  assert.deepEqual(manifest.content_scripts[0].matches, [
    "https://www.npmjs.com/*",
    "https://pypi.org/*",
    "https://pkg.go.dev/*",
    "https://huggingface.co/*"
  ]);
  for (const sz of ["16", "48", "128"]) {
    const p = path.join(ROOT, manifest.icons[sz]);
    assert.ok(fs.existsSync(p), `Missing icon: ${p}`);
  }

  let totalJsLines = 0;
  for (const file of fs.readdirSync(SRC_DIR)) {
    if (!file.endsWith(".js")) continue;
    const text = fs.readFileSync(path.join(SRC_DIR, file), "utf8");
    const lines = text.split("\n").length;
    totalJsLines += lines;
    const low = text.toLowerCase();
    for (const bad of BANNED_WORDS) {
      assert.equal(low.includes(bad), false, `Banned term ${JSON.stringify(bad)} found in src/${file}`);
    }
  }
  assert.ok(totalJsLines < 300, `Expected < 300 total JS lines, got ${totalJsLines}`);

  for (const docFile of ["README.md", "LICENSE"]) {
    const low = fs.readFileSync(path.join(ROOT, docFile), "utf8").toLowerCase();
    for (const bad of BANNED_WORDS) {
      assert.equal(low.includes(bad), false, `Banned term ${JSON.stringify(bad)} found in ${docFile}`);
    }
    assert.ok(low.includes("phended security inc."), `${docFile} must name Phended Security Inc.`);
  }
  console.log(`PASS static checks (total JS lines: ${totalJsLines} < 300)`);
}

function testUrlParser() {
  const src = fs.readFileSync(path.join(SRC_DIR, "content.js"), "utf8");
  const m = src.match(/const HF_SKIP =[\s\S]*?function parseTarget\(href\) \{[\s\S]*?\n  \}/);
  assert.ok(m, "Unable to locate parseTarget in content.js");
  const parseTarget = new Function(`${m[0]}; return parseTarget;`)();

  assert.deepEqual(parseTarget("https://www.npmjs.com/package/lodash"), { eco: "npm", name: "lodash", version: "" });
  assert.deepEqual(parseTarget("https://www.npmjs.com/package/lodash/v/4.17.21"), { eco: "npm", name: "lodash", version: "4.17.21" });
  assert.deepEqual(parseTarget("https://www.npmjs.com/package/@babel/core"), { eco: "npm", name: "@babel/core", version: "" });
  assert.deepEqual(parseTarget("https://www.npmjs.com/package/@babel/core/v/7.26.0"), { eco: "npm", name: "@babel/core", version: "7.26.0" });
  assert.equal(parseTarget("https://www.npmjs.com/search?q=lodash"), null);

  assert.deepEqual(parseTarget("https://pypi.org/project/requests/"), { eco: "pypi", name: "requests", version: "" });
  assert.deepEqual(parseTarget("https://pypi.org/project/requests/2.32.3/"), { eco: "pypi", name: "requests", version: "2.32.3" });
  assert.equal(parseTarget("https://pypi.org/search/?q=requests"), null);

  assert.deepEqual(parseTarget("https://pkg.go.dev/golang.org/x/text@v0.21.0"), { eco: "go", name: "golang.org/x/text", version: "v0.21.0" });
  assert.deepEqual(parseTarget("https://pkg.go.dev/github.com/gin-gonic/gin"), { eco: "go", name: "github.com/gin-gonic/gin", version: "" });
  assert.equal(parseTarget("https://pkg.go.dev/net/http"), null);
  assert.equal(parseTarget("https://pkg.go.dev/about"), null);

  assert.deepEqual(parseTarget("https://huggingface.co/meta-llama/Llama-3.1-8B"), { eco: "huggingface", name: "meta-llama/Llama-3.1-8B", version: "" });
  assert.deepEqual(parseTarget("https://huggingface.co/meta-llama/Llama-3.1-8B/tree/main"), { eco: "huggingface", name: "meta-llama/Llama-3.1-8B", version: "" });
  assert.equal(parseTarget("https://huggingface.co/models"), null);
  assert.equal(parseTarget("https://huggingface.co/meta-llama"), null);
  assert.equal(parseTarget("https://www.npmjs.com/package/%ZZ"), null);
  assert.equal(parseTarget("https://pypi.org/project/%E0%A4%A/"), null);
  console.log("PASS URL parser checks (16/16)");
}

async function testRealMV3Extension() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "vigi-ext-test-"));
  const exe = findChromiumExe();
  const context = await chromium.launchPersistentContext(userDataDir, {
    executablePath: exe,
    headless: false,
    args: [
      "--headless=new",
      `--disable-extensions-except=${ROOT}`,
      `--load-extension=${ROOT}`,
      "--no-sandbox"
    ]
  });

  try {
    let [sw] = context.serviceWorkers();
    if (!sw) sw = await context.waitForEvent("serviceworker", { timeout: 6000 });
    assert.ok(sw, "MV3 background service worker failed to start");

    const verdictsObj = {
      "npm:@acme/widget@1.2.3": {
        eco: "npm", name: "@acme/widget", version: "1.2.3", status: "safe",
        label: "Checked & Safe", powers: [], reason: "", checked_at: "2026-12-27T01:00:00Z", source: "vigilance"
      },
      "pypi:requests@2.32.3": {
        eco: "pypi", name: "requests", version: "2.32.3", status: "held",
        label: "Held (Power Gain)", powers: ["network", "exec"], reason: "gained_power",
        checked_at: "2026-12-27T02:15:00Z", source: "vigilance"
      },
      "go:golang.org/x/text@v0.21.0": {
        eco: "go", name: "golang.org/x/text", version: "v0.21.0", status: "attack",
        label: "Confirmed Malware (Blocked)", powers: ["exfil"],
        reason: "<img src=x onerror=window.__xss=1> Credential read attempt",
        checked_at: "2026-12-27T03:30:00Z", source: "vigilance"
      },
      "huggingface:meta-llama/Llama-3.1-8B@": {
        eco: "huggingface", name: "meta-llama/Llama-3.1-8B", version: "", status: "unseen",
        label: "Not yet scanned", powers: [], reason: "", checked_at: "", source: "none"
      }
    };

    // Intercept fetch inside the REAL MV3 background service worker so we test
    // genuine chrome.runtime.sendMessage -> service worker -> content.js rendering
    // under strict page CSP (connect-src 'self') without hitting external hosts.
    await sw.evaluate((mapObj) => {
      globalThis.__vgCalls = [];
      globalThis.fetch = async (input) => {
        const u = new URL(typeof input === "string" ? input : input.url);
        const key = `${u.searchParams.get("eco")}:${u.searchParams.get("name")}@${u.searchParams.get("version") || ""}`;
        globalThis.__vgCalls.push(key);
        const payload = mapObj[key] || { status: "unseen", label: "Not yet scanned", powers: [], reason: "", checked_at: "", source: "none" };
        return new Response(JSON.stringify(payload), { status: 200, headers: { "content-type": "application/json" } });
      };
    }, verdictsObj);

    const fixtures = [
      ["https://www.npmjs.com/package/@acme/widget/v/1.2.3", "npm-lodash.html", "Checked & Safe", "https://vigihq.com/download#do-it-yourself"],
      ["https://pypi.org/project/requests/2.32.3/", "pypi-requests.html", "Held (Power Gain)", "https://vigihq.com/attacks"],
      ["https://pkg.go.dev/golang.org/x/text@v0.21.0", "go-x-text.html", "Confirmed Malware (Blocked)", "https://vigihq.com/attacks"],
      ["https://huggingface.co/meta-llama/Llama-3.1-8B", "hf-llama.html", "Not yet scanned", "https://vigihq.com/download#do-it-yourself"]
    ];

    for (const [pageUrl, fixtureFile, wantLabel, wantHref] of fixtures) {
      const html = fs.readFileSync(path.join(FIXTURES_DIR, fixtureFile), "utf8");
      const page = await context.newPage();
      await page.route(pageUrl, async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "text/html",
          // Enforce strict connect-src 'self' to prove MV3 background worker handles fetches cleanly
          headers: { "content-security-policy": "default-src 'self' 'unsafe-inline'; connect-src 'self';" },
          body: html
        });
      });

      await page.goto(pageUrl, { waitUntil: "domcontentloaded" });
      await page.waitForSelector("#vigilance-verdict-host", { timeout: 6000 });
      const pillData = await page.evaluate(() => {
        const host = document.getElementById("vigilance-verdict-host");
        const sr = host.shadowRoot;
        const bar = sr.querySelector(".vg-bar");
        const status = sr.querySelector(".vg-status");
        const link = sr.querySelector(".vg-link");
        const note = sr.querySelector(".vg-note");
        const meta = sr.querySelector(".vg-meta");
        const hcs = getComputedStyle(host);
        const cs = getComputedStyle(bar);
        return {
          statusText: status.textContent,
          href: link ? link.href : "",
          noteText: note ? note.textContent : "",
          metaText: meta ? meta.textContent : "",
          parentClass: host.parentElement ? host.parentElement.className : "",
          prevSiblingClass: host.previousElementSibling ? host.previousElementSibling.className : "",
          hostMargin: `${hcs.marginTop} ${hcs.marginBottom}`,
          bgColor: cs.backgroundColor,
          borderLeftColor: cs.borderLeftColor,
          boxShadow: cs.boxShadow,
          bgImage: cs.backgroundImage,
          xssTriggered: Boolean(window.__xss)
        };
      });

      assert.ok(pillData.statusText.includes(wantLabel), `${fixtureFile}: expected ${wantLabel}, got ${pillData.statusText}`);
      assert.equal(pillData.href, wantHref);
      if (fixtureFile === "pypi-requests.html") {
        assert.equal(pillData.noteText, "Powers: network, exec", "Generic reason 'gained_power' must fall through to Powers list");
      }
      assert.equal(pillData.hostMargin, "16px 14px", "Top/bottom host margins must be 16px / 14px");
      assert.equal(pillData.bgColor, "rgb(13, 11, 17)", "Background must match Night #0D0B11");
      assert.equal(pillData.borderLeftColor, "rgb(188, 228, 85)", "Left rule must match Hazard Lime #BCE455");
      assert.equal(pillData.boxShadow, "none", "Zero box-shadow glow");
      assert.equal(pillData.bgImage, "none", "Zero gradients");
      assert.equal(pillData.xssTriggered, false, "XSS payload must not execute");
      if (fixtureFile === "npm-lodash.html") {
        assert.equal(pillData.metaText, "v1.2.3 at 2026-12-27 01:00 UTC");
      }
      if (fixtureFile === "pypi-requests.html") {
        assert.equal(pillData.prevSiblingClass, "project-header__pip-instructions", "PyPI pill must sit directly under pip install line");
      }
      if (fixtureFile === "go-x-text.html") {
        assert.ok(pillData.noteText.includes("<img src=x onerror="), "XSS payload must render strictly as text");
      }
      await page.close();
    }

    // Verify Cloudflare challenge interstitial on npmjs.com does NOT inject pill or call /v1/badge
    const cfPage = await context.newPage();
    await cfPage.route("https://www.npmjs.com/package/cf-blocked-pkg", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "text/html",
        body: "<!doctype html><html><body><h1>www.npmjs.com</h1><div id='challenge-running'></div><div class='cf-turnstile'></div></body></html>"
      });
    });
    await cfPage.goto("https://www.npmjs.com/package/cf-blocked-pkg", { waitUntil: "domcontentloaded" });
    await cfPage.waitForTimeout(300);
    const hasCfHost = await cfPage.evaluate(() => Boolean(document.getElementById("vigilance-verdict-host")));
    assert.equal(hasCfHost, false, "Cloudflare challenge page must never inject pill");
    await cfPage.close();

    // Verify SPA navigation on Hugging Face without page reload
    const spaPage = await context.newPage();
    const hfHtml = fs.readFileSync(path.join(FIXTURES_DIR, "hf-llama.html"), "utf8");
    await spaPage.route("https://huggingface.co/**", async (route) => {
      await route.fulfill({ status: 200, contentType: "text/html", body: hfHtml });
    });
    await spaPage.goto("https://huggingface.co/meta-llama/Llama-3.1-8B", { waitUntil: "domcontentloaded" });
    await spaPage.waitForSelector("#vigilance-verdict-host");
    await spaPage.evaluate(() => {
      history.pushState({}, "", "/models");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await spaPage.waitForFunction(() => !document.getElementById("vigilance-verdict-host"), null, { timeout: 3000 });
    await spaPage.close();

    // Verify service worker memory cache prevented duplicate network calls on second HF visit
    const swCalls = await sw.evaluate(() => globalThis.__vgCalls);
    assert.deepEqual(swCalls, [
      "npm:@acme/widget@1.2.3",
      "pypi:requests@2.32.3",
      "go:golang.org/x/text@v0.21.0",
      "huggingface:meta-llama/Llama-3.1-8B@"
    ]);
    console.log("PASS real Chrome MV3 E2E tests (4 registries + strict CSP + XSS + SPA + SW cache)");
  } finally {
    await context.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
}

(async () => {
  testStaticAndBudget();
  testUrlParser();
  await testRealMV3Extension();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
