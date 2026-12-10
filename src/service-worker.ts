/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

/**
 * Makes the app installable and quick to open, without ever storing business data.
 *
 * - The small static files (icons, logo, manifest, the offline page) are precached per
 *   release. The app's hashed JS/CSS under /_app/immutable is cached the first time each file
 *   is used rather than all up front: a build is ~500 files / 3.7 MB, mostly code a given user
 *   never opens (the Excel library, every icon), which a phone on mobile data shouldn't fetch
 *   on install. Both are served from the cache first; each new release starts a fresh cache.
 * - Pages are always fetched from the server. Only when that fails — no connection — does the
 *   worker answer with /offline.html instead of the browser's error page. Rendered pages are
 *   never cached: they hold one user's data, would go stale, and a shared phone must not keep
 *   them.
 * - Everything else (form posts, `__data.json`, /api/*, the chat event stream) is not touched
 *   at all and goes straight to the network.
 */
import { build, files, version } from '$service-worker';

const sw = self as unknown as ServiceWorkerGlobalScope;

const CACHE_PREFIX = 'kelana-static-';
const CACHE = `${CACHE_PREFIX}${version}`;
const OFFLINE_PAGE = '/offline.html';

// The login background is 2 MB and only shown signed-out; it loads normally instead.
const SKIP = new Set(['/images/login-bg.jpg', '/robots.txt']);
const PRECACHE = files.filter((path) => !SKIP.has(path));
const PRECACHED = new Set(PRECACHE);
/** This release's hashed app files — cached on first use. */
const APP_FILES = new Set(build);

sw.addEventListener('install', (event) => {
	event.waitUntil(
		caches
			.open(CACHE)
			.then((cache) => cache.addAll(PRECACHE))
			// A deploy replaces every hashed file on the server, so an old worker has nothing left
			// to serve — take over at once rather than waiting for every tab to close.
			.then(() => sw.skipWaiting())
	);
});

// Every cache on this origin but the current one goes: older releases, and what an app that
// was served from the same address before left behind (this repo started from Svelte-PNU,
// whose cached offline page still said "PNU ERP"). Nothing else in the app uses Cache Storage.
sw.addEventListener('activate', (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
			.then(() => sw.clients.claim())
	);
});

sw.addEventListener('fetch', (event) => {
	const { request } = event;
	if (request.method !== 'GET') return;

	const url = new URL(request.url);
	if (url.origin !== sw.location.origin) return;

	if (PRECACHED.has(url.pathname) || APP_FILES.has(url.pathname)) {
		event.respondWith(
			caches.open(CACHE).then(async (cache) => {
				const cached = await cache.match(url.pathname);
				if (cached) return cached;
				const response = await fetch(request);
				if (response.ok) void cache.put(url.pathname, response.clone());
				return response;
			})
		);
		return;
	}

	if (request.mode === 'navigate') {
		event.respondWith(
			fetch(request).catch(async () => {
				const offline = await caches.match(OFFLINE_PAGE);
				return offline ?? Response.error();
			})
		);
	}
});
