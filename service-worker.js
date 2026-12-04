
const CACHE_NAME = "personal-credential-vault-v14";

const APP_FILES = [
    "./",
    "./index.html",
    "./app.js",
    "./styles.css",
    "./manifest.json",
    "./icon-192.png",
    "./icon-512.png"
];

// Install service worker and cache application files.
self.addEventListener("install", function(event) {

    event.waitUntil(
        caches.open(CACHE_NAME).then(function(cache) {
            return cache.addAll(APP_FILES);
        })
    );

    self.skipWaiting();
});

// Activate service worker.

self.addEventListener("activate", function(event) {

    event.waitUntil(

        Promise.all([

            // Delete only older caches belonging to this application.
            caches.keys().then(function(cacheNames) {

                return Promise.all(
                    cacheNames.map(function(cacheName) {

                        if (
                            cacheName.startsWith("personal-credential-vault-") &&
                            cacheName !== CACHE_NAME
                        ) {
                            return caches.delete(cacheName);
                        }

                    })
                );

            }),

            // Take control of application pages.
            self.clients.claim()

        ])

    );

});



// Handle application requests without caching sensitive data.

self.addEventListener("fetch", function(event) {

    const request = event.request;

    // Only handle GET requests.
    if (request.method !== "GET") {
        return;
    }

    const requestURL = new URL(request.url);

    // Only handle requests from this application's origin.
    if (requestURL.origin !== self.location.origin) {
        return;
    }

    // Handle application navigation.
    if (request.mode === "navigate") {

        event.respondWith(

            fetch(request).catch(async function() {

                const cache = await caches.open(CACHE_NAME);

                return cache.match(
                    new URL(
                        "./index.html",
                        self.registration.scope
                    ).toString()
                );

            })

        );

        return;
    }

    // Only serve approved static application files.
    const allowedFiles = [
        "index.html",
        "app.js",
        "styles.css",
        "manifest.json",
        "icon-192.png",
        "icon-512.png"
    ];

    const fileName = requestURL.pathname.split("/").pop();

    if (!allowedFiles.includes(fileName)) {
        return;
    }

    event.respondWith(

        caches.open(CACHE_NAME).then(function(cache) {

            return cache.match(request).then(function(cachedResponse) {

                if (cachedResponse) {
                    return cachedResponse;
                }

                return fetch(request);

            });

        })

    );

});

// Report the cache version of this service worker.
self.addEventListener("message", function (event) {

    if (
        event.data &&
        event.data.type === "GET_CACHE_VERSION" &&
        event.ports &&
        event.ports[0]
    ) {

        event.ports[0].postMessage({
            type: "CACHE_VERSION",
            cacheName: CACHE_NAME
        });

    }

});