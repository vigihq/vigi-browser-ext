(() => {
  const HOST_ID = "vigilance-verdict-host";
  const HF_SKIP = new Set([
    "models", "datasets", "spaces", "docs", "blog", "join", "login", "settings",
    "pricing", "enterprise", "organizations", "tasks", "chat", "papers",
    "collections", "posts", "oauth", "api", "new", "welcome", "assets"
  ]);
  const GO_SKIP = new Set(["", "std", "search", "about", "license-policy", "badge", "vuln", "files"]);
  const GENERIC_REASONS = new Set(["confirmed", "gained_power"]);
  const STATUS_META = {
    safe:   { icon: "\u2713", label: "Checked & Safe", fg: "#5491DC", bg: "#0E1C2E", href: "https://vigihq.com/download#do-it-yourself", cta: "Protect team" },
    held:   { icon: "?", label: "Held (Power Gain)", fg: "#CA8905", bg: "#271904", href: "https://vigihq.com/attacks", cta: "View advisories" },
    attack: { icon: "\u2715", label: "Confirmed Malware (Blocked)", fg: "#F1443E", bg: "#2E1310", href: "https://vigihq.com/attacks", cta: "View advisories" },
    unseen: { icon: "\u2022", label: "Not yet scanned", fg: "#BFBCC3", bg: "#18161D", href: "https://vigihq.com/download#do-it-yourself", cta: "Get Vigilance" }
  };

  function parseTarget(href) {
    let u, segs;
    try {
      u = new URL(href);
      segs = u.pathname.split("/").filter(Boolean).map((s) => decodeURIComponent(s));
    } catch { return null; }
    if (u.hostname === "www.npmjs.com" && segs[0] === "package" && segs.length >= 2) {
      if (segs[1].startsWith("@") && segs.length >= 3) {
        const ver = segs[3] === "v" && segs[4] ? segs[4] : "";
        return { eco: "npm", name: `${segs[1]}/${segs[2]}`, version: ver };
      }
      if (!segs[1].startsWith("@")) {
        const ver = segs[2] === "v" && segs[3] ? segs[3] : "";
        return { eco: "npm", name: segs[1], version: ver };
      }
    }
    if (u.hostname === "pypi.org" && segs[0] === "project" && segs[1]) {
      return { eco: "pypi", name: segs[1], version: segs[2] || "" };
    }
    if (u.hostname === "pkg.go.dev" && segs.length >= 1 && !GO_SKIP.has(segs[0]) && segs[0].includes(".")) {
      const atIdx = segs.findIndex((s) => s.includes("@"));
      if (atIdx >= 0) {
        const [base, ver] = segs[atIdx].split("@");
        const mod = [...segs.slice(0, atIdx), base].filter(Boolean).join("/");
        return mod ? { eco: "go", name: mod, version: ver || "" } : null;
      }
      return { eco: "go", name: segs.join("/"), version: "" };
    }
    if (u.hostname === "huggingface.co" && segs.length >= 2 && !HF_SKIP.has(segs[0])) {
      return { eco: "huggingface", name: `${segs[0]}/${segs[1]}`, version: "" };
    }
    return null;
  }

  function isChallengePage() {
    if (document.querySelector("#challenge-running, #turnstile-wrapper, .cf-turnstile")) return true;
    const h1Text = (document.querySelector("h1")?.textContent || "").trim().toLowerCase();
    return h1Text === "www.npmjs.com";
  }

  function pick(sels) {
    for (const s of sels) {
      const el = document.querySelector(s);
      if (el) return el;
    }
    return null;
  }

  function findAnchor(eco) {
    if (eco === "npm") return pick(["#top h1", "main h1", "h1"]);
    if (eco === "pypi") return pick([".project-header__pip-instructions", ".package-header__pip-instructions", "h1.package-header__name", "h1.project-header__name", "main h1", "h1"]);
    if (eco === "go") return pick([".go-Main-headerTitle", "h1.UnitHeader-titleHeading", "main h1", "h1"]);
    return pick(["main h1", "header h1", "h1"]);
  }

  function vMarkSvg() {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 2416.6 2416.6");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    svg.setAttribute("aria-hidden", "true");
    const p1 = document.createElementNS(ns, "polygon");
    p1.setAttribute("fill", "#BCE455");
    p1.setAttribute("points", "638.4,221.1 1493.3,1701.9 1208.3,2195.5 68.4,221.1");
    const p2 = document.createElementNS(ns, "polygon");
    p2.setAttribute("fill", "#FFFFFF");
    p2.setAttribute("points", "1778.3,221.1 2348.2,221.1 1635.8,1455.1 1350.8,961.5");
    svg.append(p1, p2);
    return svg;
  }

  function formatTime(iso) {
    if (!iso || typeof iso !== "string") return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 19);
    return d.toISOString().slice(0, 16).replace("T", " ") + " UTC";
  }

  function renderPill(anchor, verdict) {
    let host = document.getElementById(HOST_ID);
    if (!host) {
      host = document.createElement("div");
      host.id = HOST_ID;
      host.attachShadow({ mode: "open" });
      anchor.insertAdjacentElement("afterend", host);
    }
    const meta = STATUS_META[verdict.status] || STATUS_META.unseen;
    const shadow = host.shadowRoot;
    while (shadow.firstChild) shadow.removeChild(shadow.firstChild);

    const style = document.createElement("style");
    style.textContent = `
      :host { display: block; margin: 16px 0 14px; font-family: system-ui, -apple-system, 'Inter', sans-serif; }
      .vg-bar { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 10px;
        background: #0D0B11; color: #F4F2F7; border: 1px solid #2F2C34; border-left: 3px solid #BCE455;
        border-radius: 6px; padding: 7px 12px; font-size: 13px; line-height: 1.3; }
      .vg-brand { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; color: #F4F2F7; }
      .vg-sep { width: 1px; height: 14px; background: #2F2C34; }
      .vg-status { display: inline-flex; align-items: center; gap: 5px; padding: 2px 8px;
        border-radius: 4px; font-weight: 600; color: ${meta.fg}; background: ${meta.bg}; }
      .vg-meta { color: #BFBCC3; font-family: ui-monospace, 'IBM Plex Mono', monospace;
        font-size: 12px; font-variant-numeric: tabular-nums; }
      .vg-note { color: #817F85; font-size: 12px; max-width: 340px; overflow: hidden;
        text-overflow: ellipsis; white-space: nowrap; }
      .vg-link { color: #BCE455; text-decoration: none; font-weight: 600; font-size: 12px; margin-left: 2px; }
      .vg-link:hover { text-decoration: underline; }
    `;

    const bar = document.createElement("div");
    bar.className = "vg-bar";
    bar.setAttribute("role", "status");
    bar.setAttribute("aria-label", `Vigilance status: ${verdict.label || meta.label}`);

    const brand = document.createElement("span");
    brand.className = "vg-brand";
    brand.title = "Vigilance by Phended Security Inc.";
    brand.append(vMarkSvg(), document.createTextNode("Vigilance"));

    const sep = document.createElement("span");
    sep.className = "vg-sep";

    const statusEl = document.createElement("span");
    statusEl.className = "vg-status";
    statusEl.textContent = `${meta.icon} ${verdict.label || meta.label}`;
    bar.append(brand, sep, statusEl);

    const ver = verdict.version ? `v${String(verdict.version).replace(/^v/, "")}` : "";
    const ts = formatTime(verdict.checked_at);
    const metaText = [ver, ts].filter(Boolean).join(" at ");
    if (metaText) {
      const mEl = document.createElement("span");
      mEl.className = "vg-meta";
      if (verdict.checked_at) mEl.title = verdict.checked_at;
      mEl.textContent = metaText;
      bar.append(mEl);
    }

    const rawReason = typeof verdict.reason === "string" ? verdict.reason.trim() : "";
    const powersText = Array.isArray(verdict.powers) && verdict.powers.length ? `Powers: ${verdict.powers.join(", ")}` : "";
    const detail = (rawReason && !GENERIC_REASONS.has(rawReason.toLowerCase())) ? rawReason : powersText;
    if (detail) {
      const note = document.createElement("span");
      note.className = "vg-note";
      note.title = detail;
      note.textContent = detail;
      bar.append(note);
    }

    const link = document.createElement("a");
    link.className = "vg-link";
    link.href = meta.href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = `${meta.cta} ->`;
    bar.append(link);

    shadow.append(style, bar);
  }

  let lastKey = "";
  let reqSeq = 0;

  async function refresh() {
    const target = parseTarget(location.href);
    const key = target ? `${target.eco}:${target.name}@${target.version}` : "";
    if (!target || isChallengePage()) {
      document.getElementById(HOST_ID)?.remove();
      lastKey = "";
      return;
    }
    const anchor = findAnchor(target.eco);
    if (!anchor) return;
    if (key === lastKey && document.getElementById(HOST_ID)) return;
    lastKey = key;
    const seq = ++reqSeq;
    chrome.runtime.sendMessage({ type: "vg-badge", ...target }, (resp) => {
      if (chrome.runtime.lastError || !resp?.ok || seq !== reqSeq) return;
      const curAnchor = findAnchor(target.eco);
      if (curAnchor) renderPill(curAnchor, resp.data);
    });
  }

  let timer = null;
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(refresh, 150);
  }

  const mo = new MutationObserver(schedule);
  mo.observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener("popstate", schedule);
  refresh();
})();
