const CACHE = "shared-sorrow-v8";
const CARDS = ["al","anastasia","beast","beatrice","beatrice_alt","canal","capella","capella_alt","chains","chapel","citizen","crusch","cultist","dragon_blood","emilia","emilia_alt","felt","flooded_square","garfiel","gluttony","gospel","guard","julius","otto","priscilla","regulus","regulus_alt","reinhard","satella","shadow","sirius","subaru","tower","wilhelm"];

async function cacheOne(cache, url) {
  try {
    const response = await fetch(url);
    if (response.ok && response.status !== 206) await cache.put(url, response);
  } catch {
    /* one missing file must not abort install */
  }
}

async function cacheShell() {
  const cache = await caches.open(CACHE);
  await cacheOne(cache, "./index.html");
  await cacheOne(cache, "./");
  const shell = await cache.match("./index.html");
  const html = shell ? await shell.text() : "";
  const assets = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((match) => match[1]);
  const urls = [...new Set(["./manifest.webmanifest", "./audio/manifest.json?v=5", "./fonts/fonts.css", ...assets])];
  await Promise.all(urls.map((url) => cacheOne(cache, url)));
}

async function cacheMedia() {
  const cache = await caches.open(CACHE);
  const cards = CARDS.map((name) => `./cards/${name}.jpg?v=5`);
  await Promise.all(cards.map((url) => cacheOne(cache, url)));
  try {
    const manifest = await fetch("./audio/manifest.json?v=5").then((res) => res.json());
    const clips = new Set([...(manifest.voices ? Object.values(manifest.voices).flat() : []), ...Object.values(manifest.sfx ?? {})]);
    await Promise.all([...clips].map((file) => cacheOne(cache, `./audio/${file}?v=5`)));
  } catch {
    /* audio can fill in on first fetch */
  }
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
  })());
  void cacheMedia();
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
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (isNavigation(event.request, url)) {
      try {
        const fresh = await fetch(event.request);
        if (fresh.ok) {
          cache.put(event.request, fresh.clone());
          cache.put("./index.html", fresh.clone());
        }
        return fresh;
      } catch {
        return (await cache.match(event.request)) || (await cache.match("./index.html")) || (await cache.match("./")) || Response.error();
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
