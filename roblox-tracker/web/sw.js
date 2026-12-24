// Always asks the network first. The saved copy is only for when there's no connection.
// Browsers run this on https or localhost only.
const CACHE = "stud-ledger-2";
const SHELL = ["/", "/app.js", "/style.css", "/outfit.woff2", "/manifest.webmanifest", "/icon-180.png", "/icon-192.png"];

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)));
});
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

async function answer(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) await cache.put(req, res.clone());
    if (res.status === 401) {           // signed out, so forget the saved numbers
      for (const k of await cache.keys()) if (new URL(k.url).pathname.startsWith("/api/")) await cache.delete(k);
    }
    return res;
  } catch (err) {
    const saved = await cache.match(req);
    if (!saved) throw err;
    const headers = new Headers(saved.headers);
    headers.set("X-Saved-Copy", "1");
    return new Response(await saved.blob(), { status: saved.status, headers });
  }
}
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method === "GET" && u.origin === location.origin) e.respondWith(answer(e.request));
});
