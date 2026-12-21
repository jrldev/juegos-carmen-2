/* Jocs de Carmen — service worker para jugar sin Internet.
   Todo el juego (imágenes y audio) va incrustado en index.html,
   así que basta guardar en caché la página principal.
   Estrategia: navegación network-first con timeout corto y
   fallback a caché, para no quedarse con versiones viejas.
   IMPORTANTE: subir el número de versión de CACHE en cada
   publicación nueva (v1, v2, ...) para borrar cachés anteriores. */
var CACHE = "jocs-carmen-v2";
var PAGE_URLS = ["./", "./index.html"];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return Promise.all(PAGE_URLS.map(function (url) {
        return cache.add(url).catch(function () { /* si una falla, la otra basta */ });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (names) {
      return Promise.all(names.map(function (name) {
        return name === CACHE ? null : caches.delete(name);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

function savePage(response) {
  var copy1 = response.clone();
  var copy2 = response.clone();
  return caches.open(CACHE).then(function (cache) {
    return Promise.all([
      cache.put("./index.html", copy1).catch(function () {}),
      cache.put("./", copy2).catch(function () {})
    ]);
  });
}

function cachedPage() {
  return caches.match("./index.html").then(function (hit) {
    return hit || caches.match("./");
  });
}

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;

  var isNavigation = req.mode === "navigate" ||
    (req.headers.get("accept") || "").indexOf("text/html") !== -1;

  if (isNavigation) {
    var network = fetch(req).then(function (response) {
      if (response && response.ok) {
        event.waitUntil(savePage(response.clone()));
      }
      return response;
    });
    var timeout = new Promise(function (resolve) {
      setTimeout(function () { resolve(null); }, 3000);
    });
    event.respondWith(
      Promise.race([network, timeout]).then(function (response) {
        if (response) return response;
        /* Red lenta: servimos la copia local y la red actualiza la caché. */
        event.waitUntil(network.catch(function () {}));
        return cachedPage().then(function (hit) { return hit || network; });
      }).catch(function () {
        return cachedPage();
      })
    );
    return;
  }

  /* Resto de archivos propios (manifest, icono): caché primero,
     actualizando en segundo plano cuando hay red. */
  event.respondWith(
    caches.match(req).then(function (hit) {
      var network = fetch(req).then(function (response) {
        if (response && response.ok) {
          var copy = response.clone();
          event.waitUntil(caches.open(CACHE).then(function (cache) {
            return cache.put(req, copy);
          }).catch(function () {}));
        }
        return response;
      }).catch(function () { return hit; });
      return hit || network;
    })
  );
});
