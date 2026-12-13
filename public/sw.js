// Navigation fallback only. No cache, replay queue or interception of API requests.
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (
    request.mode !== "navigate" ||
    request.method !== "GET" ||
    !["/", "/cloud"].includes(new URL(request.url).pathname)
  )
    return;
  event.respondWith(
    fetch(request, { cache: "no-store" }).catch(
      () =>
        new Response(
          '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>In DO Time · Offline</title><style>body{background:#132138;color:white;font:18px/1.6 system-ui;margin:15vh auto;padding:28px;max-width:30em}a{color:#bbf45b}</style></head><body><h1>In DO Time</h1><h2>Board unavailable</h2><p>Reconnect or restart the local preview on this Mac. No offline copy of your board is stored.</p><a href="">Try again</a></body></html>',
          {
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": "no-store",
              "Referrer-Policy": "no-referrer",
              "Content-Security-Policy":
                "default-src 'none'; style-src 'unsafe-inline'",
            },
          },
        ),
    ),
  );
});
