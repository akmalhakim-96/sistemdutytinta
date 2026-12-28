// Simpan fail website supaya masih boleh dibuka bila internet lemah. Fail terbaru sentiasa didahulukan.
const CACHE = "relief-v1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (
    e.request.method !== "GET" ||
    new URL(e.request.url).origin !== location.origin
  )
    return;
  e.respondWith(
    fetch(e.request, { cache: "no-cache" })
      .then((r) => {
        if (r.ok) {
          const salinan = r.clone();
          e.waitUntil(
            caches.open(CACHE).then((c) => c.put(e.request, salinan)),
          );
        }
        return r;
      })
      .catch(() => caches.match(e.request).then((r) => r || Response.error())),
  );
});
