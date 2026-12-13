import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import {
  publicAddress,
  cleanURL,
  discover,
  raster,
  siteIcon,
} from "../src/lib/siteIcon.ts";

test("public HTTPS and unicast only", async () => {
  for (const ip of [
    "127.0.0.1",
    "10.2.3.4",
    "169.254.169.254",
    "172.16.1.2",
    "192.168.1.1",
    "0.0.0.0",
    "100.64.0.1",
    "198.18.0.1",
    "::1",
    "::ffff:127.0.0.1",
  ])
    assert.equal(publicAddress(ip), false);
  for (const raw of [
    "http://example.org",
    "https://[::1]",
    "https://example.org:444",
    "https://abc@example.org",
    "https://example.org/?a",
    "https://localhost",
    "https://example.local",
    "https://127.1",
  ]) {
    assert.equal(cleanURL(raw), undefined);
    assert.equal(await siteIcon(raw), "");
  }
  await assert.rejects(raster(Buffer.from("<svg/>")));
});
test("relative manifest, safe candidates, Apple and site fallbacks", async () => {
  const root = new URL("https://example.org");
  const png = await sharp({
    create: { width: 64, height: 64, channels: 3, background: "blue" },
  })
    .png()
    .toBuffer();
  const html =
    '<link rel="icon" href="/site.png"><link rel="apple-touch-icon" href="/apple.png?v=1"><link rel="manifest" href="app/manifest.json">';
  const icons = [
    { src: "https://elsewhere.org/third.png" },
    { src: "../large.png", sizes: "512x512" },
    { src: "./icon.png?cache=2", sizes: "192x192" },
  ];
  for (const goal of [
    "/app/icon.png",
    "/large.png",
    "/apple.png",
    "/site.png",
    null,
  ]) {
    const paths = [];
    const result = await discover(
      root,
      new AbortController().signal,
      async (url, _, kind) => {
        paths.push(url.href);
        if (kind === "page") return Buffer.from(html);
        if (kind === "manifest") return Buffer.from(JSON.stringify({ icons }));
        return url.pathname === goal ? png : Buffer.from("invalid");
      },
    );
    assert.ok(paths.every((h) => h.startsWith(root.href) && !h.includes("?")));
    assert.deepEqual(paths.slice(0, 3), [
      root.href,
      root.href + "app/manifest.json",
      root.href + "app/icon.png",
    ]);
    assert.deepEqual(result, goal ? await raster(png) : null);
    if (goal) assert.equal(paths.at(-1), new URL(goal, root).href);
  }
});
