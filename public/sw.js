// No receipt, room, photo, API response or session is cached by this service worker.
// This intentionally uses a network-only strategy for the live app and a static offline screen.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(event.request.mode!=='navigate'||url.origin!==self.location.origin)return;
 event.respondWith(fetch(event.request).catch(()=>new Response(
  '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#527565"><title>Snaplit — Offline</title><body style="background:#fdfdf9;color:#263d34;font-family:system-ui;padding:32px;max-width:440px;margin:auto"><h1>Snaplit.</h1><p>You’re offline. Reconnect to load your bill.</p><a style="color:#527565" href="">Try again</a></body></html>',
  {status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}}
 )));
});
