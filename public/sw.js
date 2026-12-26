// PORTIBRAS — Service Worker (modo offline do Serviço de Campo)
// Estratégia: telas = rede primeiro (cai no cache sem internet); /assets/* = cache primeiro; demais estáticos = revalida em segundo plano.
const VERSAO = "portibras-v1";
const CACHE = `${VERSAO}-app`;

self.addEventListener("install", (e) => { self.skipWaiting(); });
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const nomes = await caches.keys();
    await Promise.all(nomes.filter((n) => n.startsWith("portibras-") && n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", (e) => {
  if (e.data && e.data.type === "cache" && Array.isArray(e.data.urls)) {
    e.waitUntil((async () => {
      const c = await caches.open(CACHE);
      await Promise.all(e.data.urls.map(async (u) => {
        try { if (!(await c.match(u))) { const r = await fetch(u); if (r.ok) await c.put(u, r); } } catch (_) {}
      }));
    })());
  }
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;          // Supabase, fontes etc. passam direto
  if (url.pathname.startsWith("/api/")) return;
  if (url.pathname.startsWith("/entrega")) return;            // link público de entrega: nunca passa pelo cache do app

  if (req.mode === "navigate") {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      try {
        const r = await fetch(req);
        if (r.ok) { c.put(req, r.clone()); c.put("/", r.clone()); }
        return r;
      } catch (_) {
        return (await c.match(req)) || (await c.match("/")) || Response.error();
      }
    })());
    return;
  }

  if (url.pathname.startsWith("/assets/")) {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const hit = await c.match(req);
      if (hit) return hit;
      const r = await fetch(req);
      if (r.ok) c.put(req, r.clone());
      return r;
    })());
    return;
  }

  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(req);
    const rede = fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => hit);
    return hit || rede;
  })());
});
