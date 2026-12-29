// Website duty bukan app lagi. Fail ini kekal supaya telefon yang pernah simpan website dibersihkan sendiri:
// ia buang simpanan lama website duty, kemudian buang dirinya. App /relief/ ada sw.js sendiri dan tidak disentuh.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(
  caches.keys()
    .then(k => Promise.all(k.filter(n => /^(duty-|pwa-dynamic-assets)/.test(n)).map(n => caches.delete(n))))
    .then(() => self.registration.unregister())
));
