const cacheName = "tomodoro-v2";
const contentToCache = [
	"./",
	"./index.html",
	"./index.css",
	"./index.js",
	"./worker.js",
	"./sw.js",
	"./js/i18n.js",
	"./js/timer-core.js",
	"./js/stats-core.js",
	"./js/themes.js",
	"./js/ambient-audio.js",
	"./icons/icon192.png",
	"./icons/icon512.png",
	"./icons/maskable192.png",
	"./icons/maskable512.png",
	"./site.webmanifest",
	"./icons/favicon.png",
	"./icons/appletouch.png",
	"./GitHub-Mark-64px.png"
];

self.addEventListener("install", (e) => {
	self.skipWaiting();
	e.waitUntil(
		(async () => {
			const cache = await caches.open(cacheName);
			await cache.addAll(contentToCache).catch((err) => console.log(err));
		})()
	);
});

self.addEventListener("activate", (e) => {
	e.waitUntil(
		(async () => {
			const keys = await caches.keys();
			await Promise.all(
				keys.filter((k) => k !== cacheName).map((k) => caches.delete(k))
			);
			await self.clients.claim();
		})()
	);
});

self.addEventListener("fetch", function (event) {
	if (event.request.method !== "GET") return;
	event.respondWith(
		fetch(event.request)
			.then((res) => {
				if (res && res.ok) {
					const response = res.clone();
					caches.open(cacheName).then((cache) => {
						cache.put(event.request, response);
					});
				}
				return res;
			})
			.catch(() => caches.match(event.request))
	);
});
