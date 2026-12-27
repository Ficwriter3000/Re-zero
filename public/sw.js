const CACHE = "__CACHE_VERSION__";
const ASSET_VERSION = "__ASSET_VERSION__";
const CARDS = __CARD_ARTS__;

function freshRequest(input) {
  return new Request(input, { cache: "no-store" });
}

function isUpdateFile(url) {
  return url.pathname.endsWith("/sw.js") || url.pathname.endsWith("/version.json");
}

async function cacheOne(cache, url) {
  try {
    const response = await fetch(freshRequest(url));
    if (response.ok && response.status !== 206) {
      await cache.put(url, response);
      return true;
    }
  } catch {
    /* one missing file must not abort install */
  }
  return false;
}

async function cacheShell() {
  const cache = await caches.open(CACHE);
  await cacheOne(cache, "./index.html");
  await cacheOne(cache, "./");
  const shell = await cache.match("./index.html");
  const html = shell ? await shell.text() : "";
  const assets = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((match) => match[1]);
  const urls = [...new Set(["./manifest.webmanifest", `./audio/manifest.json?v=${ASSET_VERSION}`, "./fonts/fonts.css", ...assets])];
  await Promise.all(urls.map((url) => cacheOne(cache, url)));
}

async function mediaUrls() {
  const cards = CARDS.map((name) => `./cards/${name}.jpg?v=${ASSET_VERSION}`);
  const manifest = await fetch(freshRequest(`./audio/manifest.json?v=${ASSET_VERSION}`)).then((res) => res.json());
  const clips = [...new Set([...(manifest.voices ? Object.values(manifest.voices).flat() : []), ...Object.values(manifest.sfx ?? {})])];
  return [...cards, ...clips.map((file) => `./audio/${file}?v=${ASSET_VERSION}`)];
}

async function cacheMedia() {
  const cache = await caches.open(CACHE);
  let urls = [];
  try {
    urls = await mediaUrls();
  } catch {
    urls = CARDS.map((name) => `./cards/${name}.jpg?v=${ASSET_VERSION}`);
  }
  let cached = 0;
  await Promise.all(urls.map(async (url) => {
    if (await cache.match(url) || await cacheOne(cache, url)) cached += 1;
  }));
  const clients = await self.clients.matchAll({ includeUncontrolled: true, type: "window" });
  for (const client of clients) client.postMessage({ type: "OFFLINE_READY", cached, total: urls.length });
  return { cached, total: urls.length };
}

function isNavigation(request, url) {
  return request.mode === "navigate" || url.pathname === "/" || url.pathname.endsWith("/index.html");
}

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(cacheShell());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)));
    await self.clients.claim();
    await cacheMedia();
  })());
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "CHECK_OFFLINE") event.waitUntil(cacheMedia());
});

async function ranged(request, cached) {
  const buffer = await cached.arrayBuffer();
  const header = request.headers.get("range") || "";
  const match = /bytes=(\d+)-(\d*)/.exec(header);
  if (!match) return cached;
  const start = Number(match[1]);
  const end = match[2] ? Number(match[2]) : buffer.byteLength - 1;
  const slice = buffer.slice(start, end + 1);
  return new Response(slice, {
    status: 206,
    headers: {
      "Content-Type": cached.headers.get("Content-Type") || "audio/mpeg",
      "Content-Range": `bytes ${start}-${end}/${buffer.byteLength}`,
      "Accept-Ranges": "bytes",
      "Content-Length": String(slice.byteLength),
    },
  });
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (isUpdateFile(url)) {
    event.respondWith(fetch(freshRequest(event.request)).catch(() => fetch(event.request)));
    return;
  }
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (isNavigation(event.request, url)) {
      try {
        const fresh = await fetch(freshRequest(event.request));
        if (fresh.ok) {
          cache.put("./index.html", fresh.clone());
          cache.put("./", fresh.clone());
        }
        return fresh;
      } catch {
        return (await cache.match("./index.html")) || (await cache.match("./")) || (await cache.match(event.request)) || Response.error();
      }
    }
    const key = url.pathname + url.search;
    const hit = await cache.match(key) || await cache.match(event.request);
    if (hit && requestIsRange(event.request) && url.pathname.endsWith(".mp3")) return ranged(event.request, hit);
    if (hit) return hit;
    const fresh = await fetch(event.request);
    if (fresh.ok && fresh.status !== 206 && (url.pathname.includes("/audio/") || url.pathname.includes("/cards/") || url.pathname.endsWith("story.json") || url.pathname.endsWith(".js") || url.pathname.endsWith(".css") || url.pathname.endsWith(".woff2"))) {
      cache.put(event.request, fresh.clone());
    }
    return fresh;
  })());
});

function requestIsRange(request) {
  return Boolean(request.headers.get("range"));
}
