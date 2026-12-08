
const CACHE_NAME = "personal-credential-vault-v20";

const APP_FILES = [
    "./",
    "./index.html",
    "./app.js",
    "./styles.css",
    "./manifest.json",
    "./icon-192.png",
    "./icon-512.png"
];

const APP_URLS = new Set(
    APP_FILES.map(function (file) {
        return new URL(
            file,
            self.registration.scope
        ).href;
    })
);

const APP_ROOT_URL = new URL(
    "./",
    self.registration.scope
);

const APP_INDEX_URL = new URL(
    "./index.html",
    self.registration.scope
);


// Install a complete application cache.
self.addEventListener("install", function (event) {

    event.waitUntil(

        caches.open(CACHE_NAME).then(function (cache) {

            const requests = APP_FILES.map(function (file) {

                return new Request(
                    new URL(file, self.registration.scope),
                    { cache: "reload" }
                );

            });

            return cache.addAll(requests);

        })

    );

    // Do not force immediate activation.
    // Existing application sessions must close first.

});


// Activate the new application cache.
self.addEventListener("activate", function (event) {

    event.waitUntil(

        caches.keys().then(function (cacheNames) {

            return Promise.all(

                cacheNames.map(function (cacheName) {

                    if (
                        cacheName.startsWith(
                            "personal-credential-vault-"
                        ) &&
                        cacheName !== CACHE_NAME
                    ) {

                        return caches.delete(cacheName);

                    }

                })

            );

        })

    );

    // Do not claim existing application pages.

});


// Return an unavailable response if an application
// file is missing from the active cache.
function unavailableResponse() {

    return new Response(
        "Application cache unavailable. Please close and reopen the application.",
        {
            status: 503,
            headers: {
                "Content-Type": "text/plain; charset=UTF-8",
                "Cache-Control": "no-store"
            }
        }
    );

}


// Retrieve files only from this worker's cache.
async function getCachedApplicationFile(url) {

    const response = await caches.match(
        url,
        { cacheName: CACHE_NAME }
    );

    if (response && response.ok) {

        return response;

    }

    return unavailableResponse();

}


// Serve consistent application files.
self.addEventListener("fetch", function (event) {

    const request = event.request;

    if (request.method !== "GET") {

        return;

    }

    const requestURL = new URL(request.url);

    if (requestURL.origin !== self.location.origin) {

        return;

    }

    // Serve cached application navigation.
    if (request.mode === "navigate") {

        if (
            requestURL.pathname === APP_ROOT_URL.pathname ||
            requestURL.pathname === APP_INDEX_URL.pathname
        ) {

            event.respondWith(
                getCachedApplicationFile(APP_INDEX_URL.href)
            );

        }

        return;

    }

    // Serve only explicitly approved application files.
    if (!APP_URLS.has(requestURL.href)) {

        return;

    }

    event.respondWith(
        getCachedApplicationFile(requestURL.href)
    );

});


// Report the active cache version.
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
