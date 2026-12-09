const STORE_KEY = "__arfinalRequestWindows";

export function sameOriginRequest(request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!host) return false;
  if (!origin) {
    const fetchSite = request.headers.get("sec-fetch-site");
    return request.method === "GET" && fetchSite !== "cross-site";
  }
  try { return new URL(origin).host === host; } catch { return false; }
}

export function allowRequest(request, action, limit, windowMs) {
  const forwarded = request.headers.get("x-forwarded-for");
  const address = forwarded?.split(",")[0]?.trim() || "unknown";
  const now = Date.now();
  const store = globalThis[STORE_KEY] || (globalThis[STORE_KEY] = new Map());
  const key = `${action}:${address}`;
  const entry = store.get(key) || { count: 0, until: now + windowMs };
  if (entry.until <= now) {
    entry.count = 0;
    entry.until = now + windowMs;
  }
  entry.count += 1;
  store.set(key, entry);
  if (store.size > 2000) {
    for (const [storedKey, value] of store) if (value.until <= now) store.delete(storedKey);
  }
  return entry.count <= limit;
}
