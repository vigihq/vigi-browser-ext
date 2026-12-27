const BADGE_ENDPOINT = "https://check.vigihq.com/v1/badge";
const ALLOWED_ECOS = new Set(["npm", "pypi", "go", "huggingface"]);
const VALID_STATUS = new Set(["safe", "held", "attack", "unseen"]);
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE = 250;
const FETCH_TIMEOUT_MS = 5000;

const cache = new Map();
const inflight = new Map();

function cleanField(val) {
  if (typeof val !== "string") return "";
  const trimmed = val.trim();
  if (trimmed.length === 0 || trimmed.length > 256 || /[\x00-\x1f\s]/.test(trimmed)) return "";
  return trimmed;
}

async function fetchVerdict(eco, name, version) {
  const key = `${eco}:${name}@${version}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.data;
  if (inflight.has(key)) return inflight.get(key);

  const reqPromise = (async () => {
    const url = new URL(BADGE_ENDPOINT);
    url.searchParams.set("eco", eco);
    url.searchParams.set("name", name);
    if (version) url.searchParams.set("version", version);

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(url.toString(), { method: "GET", headers: { Accept: "application/json" }, signal: ctrl.signal });
      if (!res.ok) return null;
      const body = await res.json();
      if (!body || typeof body !== "object" || !VALID_STATUS.has(body.status)) return null;
      if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
      cache.set(key, { at: Date.now(), data: body });
      return body;
    } finally {
      clearTimeout(timer);
      inflight.delete(key);
    }
  })();

  inflight.set(key, reqPromise);
  return reqPromise;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.type !== "vg-badge") return false;
  const eco = cleanField(msg.eco);
  const name = cleanField(msg.name);
  const version = typeof msg.version === "string" ? msg.version.trim().slice(0, 128) : "";
  if (!ALLOWED_ECOS.has(eco) || !name || /[\x00-\x1f\s]/.test(version)) {
    sendResponse({ ok: false });
    return false;
  }
  fetchVerdict(eco, name, version)
    .then((data) => sendResponse(data ? { ok: true, data } : { ok: false }))
    .catch(() => sendResponse({ ok: false }));
  return true;
});
