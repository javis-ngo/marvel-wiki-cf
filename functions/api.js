// Cloudflare Pages Function: proxy chỉ-đọc tới MediaWiki API của Marvel Database.
// Route: /api?action=...  -> https://marvel.fandom.com/api.php?action=...
// Lợi ích: tránh CORS, cache ở edge của Cloudflare, giảm số request tới Fandom.

const UPSTREAM = "https://marvel.fandom.com/api.php";
const ALLOWED_ACTIONS = new Set(["query", "parse", "opensearch"]);
const BLOCKED_PARAMS = new Set(["token", "callback", "assert", "assertuser"]);
const EDGE_TTL = 3600; // giây cache ở edge

function json(obj, status = 400) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

export async function onRequestGet({ request, env, waitUntil }) {
  const url = new URL(request.url);
  const params = url.searchParams;
  const action = params.get("action");

  if (!ALLOWED_ACTIONS.has(action)) {
    return json({ error: { code: "forbidden", info: "Chỉ cho phép action: query, parse, opensearch" } });
  }
  for (const k of params.keys()) {
    if (BLOCKED_PARAMS.has(k)) return json({ error: { code: "forbidden", info: `Không cho phép tham số ${k}` } });
  }

  const upstream = new URL(UPSTREAM);
  for (const [k, v] of params) upstream.searchParams.set(k, v);
  upstream.searchParams.set("format", "json");
  if (action !== "opensearch") upstream.searchParams.set("formatversion", "2");
  upstream.searchParams.delete("origin");

  const isRandom = params.get("list") === "random" || params.get("generator") === "random";
  const cache = caches.default;
  const cacheKey = new Request(upstream.toString(), { method: "GET" });

  if (!isRandom) {
    const hit = await cache.match(cacheKey);
    if (hit) {
      const res = new Response(hit.body, hit);
      res.headers.set("x-cache", "HIT");
      return res;
    }
  }

  let upstreamRes;
  try {
    upstreamRes = await fetch(upstream.toString(), {
      headers: {
        "User-Agent": env.USER_AGENT || "MarvelWikiViewer/1.0 (Cloudflare Pages; contact: your-email@example.com)",
        "Accept": "application/json",
      },
    });
  } catch (e) {
    return json({ error: { code: "upstream_unreachable", info: String(e) } }, 502);
  }

  const body = await upstreamRes.text();
  const res = new Response(body, {
    status: upstreamRes.status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": isRandom ? "no-store" : `public, max-age=300, s-maxage=${EDGE_TTL}`,
      "x-cache": "MISS",
    },
  });
  if (upstreamRes.ok && !isRandom) waitUntil(cache.put(cacheKey, res.clone()));
  return res;
}
