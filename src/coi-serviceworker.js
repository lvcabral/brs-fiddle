/*---------------------------------------------------------------------------------------------
 *  BrightScript Fiddle (https://github.com/lvcabral/brs-fiddle)
 *
 *  Copyright (c) 2023-2026 Marcelo Lv Cabral. All Rights Reserved.
 *
 *  Licensed under the MIT License. See LICENSE in the repository root for license information.
 *--------------------------------------------------------------------------------------------*/

// Makes the page cross-origin isolated (required by SharedArrayBuffer) on hosts that cannot send
// the COOP/COEP headers. This file is both the page script and the service worker it registers.
// Based on coi-serviceworker v0.1.7 by Guido Zuidhof and contributors (MIT). That version switches
// Safari to `COEP: credentialless`, which Safari does not support, so every refresh lost isolation.

if (globalThis.document === undefined) {
    runWorker();
} else {
    enableIsolation(document.currentScript.src);
}

function runWorker() {
    globalThis.addEventListener("install", () => globalThis.skipWaiting());
    globalThis.addEventListener("activate", (event) => {
        event.waitUntil(globalThis.clients.claim());
    });
    globalThis.addEventListener("fetch", (event) => {
        const request = event.request;
        if (request.cache === "only-if-cached" && request.mode !== "same-origin") {
            return;
        }
        // A rejection reaches the page as an ordinary network error
        event.respondWith(fetch(request).then(addIsolationHeaders));
    });
}

function addIsolationHeaders(response) {
    // Opaque responses cannot be read or rebuilt
    if (response.status === 0) {
        return response;
    }
    const headers = new Headers(response.headers);
    headers.set("Cross-Origin-Embedder-Policy", "require-corp");
    headers.set("Cross-Origin-Resource-Policy", "cross-origin");
    headers.set("Cross-Origin-Opener-Policy", "same-origin");
    return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
    });
}

async function enableIsolation(scriptUrl) {
    const RELOADS_KEY = "brsFiddle.coiReloads";
    const MAX_RELOADS = 2;
    const container = navigator.serviceWorker;
    const isolated = globalThis.crossOriginIsolated;
    if (isolated) {
        sessionStorage.removeItem(RELOADS_KEY);
    }
    // Without a controller, an isolated page got the headers from the server (e.g. the dev server)
    if (!container || (isolated && !container.controller)) {
        return;
    }
    try {
        // Registered even when isolated, so a worker installed by an older release is replaced
        const registration = await container.register(scriptUrl);
        if (isolated) {
            return;
        }
        await waitUntilActivated(registration.installing ?? registration.waiting);
        const reloads = Number(sessionStorage.getItem(RELOADS_KEY));
        if (reloads < MAX_RELOADS) {
            sessionStorage.setItem(RELOADS_KEY, String(reloads + 1));
            globalThis.location.reload();
        } else {
            console.error("The page could not be cross-origin isolated, code cannot be executed.");
        }
    } catch (error) {
        console.error("COOP/COEP Service Worker failed to register:", error);
    }
}

function waitUntilActivated(worker) {
    return new Promise((resolve) => {
        const check = () => {
            if (!worker || worker.state === "activated" || worker.state === "redundant") {
                resolve();
            }
        };
        worker?.addEventListener("statechange", check);
        check();
    });
}
