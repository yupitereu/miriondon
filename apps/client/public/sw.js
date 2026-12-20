// PWA 설치 조건(beforeinstallprompt) 충족용 최소 Service Worker.
// 금융 데이터 및 세션 쿠키 정합성을 위해 별도 오프라인 캐싱은 수행하지 않는다.

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', () => {});
