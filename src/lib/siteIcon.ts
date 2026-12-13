import { lookup } from "node:dns/promises";
import { get } from "node:https";
import ipaddr from "ipaddr.js";
import sharp from "sharp";
import { parse } from "parse5";
const max = 2 * 1024 * 1024;
// Only embedded PNG frames are accepted from a favicon container.
function iconFrame(bytes: Buffer) {
  if (bytes.length < 22 || bytes.readUInt32LE(0) !== 65536) return bytes;
  const count = bytes.readUInt16LE(4);
  if (count > 32 || 6 + 16 * count > bytes.length) throw Error("Invalid icon");
  let best = Buffer.alloc(0) as Buffer;
  for (let i = 0; i < count; i++) {
    const index = 6 + 16 * i,
      size = bytes.readUInt32LE(index + 8),
      offset = bytes.readUInt32LE(index + 12);
    if (
      size > best.length &&
      offset >= 6 + count * 16 &&
      offset + size <= bytes.length &&
      bytes
        .subarray(offset, offset + 8)
        .equals(Buffer.from("89504e470d0a1a0a", "hex"))
    )
      best = bytes.subarray(offset, offset + size);
  }
  return best;
}
export async function raster(bytes: Buffer) {
  bytes = iconFrame(bytes);
  if (
    bytes.length > max ||
    !(
      bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) ||
      bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ||
      (bytes.toString("ascii", 0, 4) === "RIFF" &&
        bytes.toString("ascii", 8, 12) === "WEBP")
    )
  )
    throw Error("Unsupported image");
  const img = sharp(bytes, {
    limitInputPixels: 4194304,
    failOn: "warning",
    animated: false,
  });
  const meta = await img.metadata();
  if (
    !["png", "webp", "jpeg"].includes(meta.format) ||
    !meta.width ||
    !meta.height ||
    Math.min(meta.width, meta.height) < 24 ||
    (meta.pages || 1) > 1
  )
    throw Error("Invalid image");
  return img
    .rotate()
    .resize(192, 192, { fit: "cover" })
    .webp({ quality: 86 })
    .toBuffer();
}
export function publicAddress(value: string) {
  if (!ipaddr.IPv4.isValidFourPartDecimal(value)) return false;
  const ip = ipaddr.IPv4.parse(value);
  return (
    ip.range() === "unicast" &&
    !["192.0.0.0/24", "192.88.99.0/24", "198.18.0.0/15"].some((s) =>
      ip.match(ipaddr.IPv4.parseCIDR(s)),
    )
  );
}
export function cleanURL(raw: string, base?: URL) {
  if (
    raw.length > 850 ||
    /[?#\\@%\s]/.test(raw) ||
    (!base && !/^https:\/\//i.test(raw))
  )
    return;
  try {
    const url = new URL(raw, base),
      h = url.hostname;
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      !/^([a-z0-9][a-z0-9-]{0,62}\.)+[a-z]{2,24}$/.test(h) ||
      /\.(local|localhost|internal|home|arpa|test|onion|lan|invalid|corp|example)$/.test(
        h,
      ) ||
      /(password|token|secret|api[-_]?key|signed|session|auth|private)/i.test(
        h,
      ) ||
      !/^\/[a-z0-9_./~-]*$/i.test(url.pathname)
    )
      return;
    return url;
  } catch {
    return;
  }
}
async function request(
  u: URL,
  signal: AbortSignal,
  kind: "page" | "manifest" | "image",
) {
  const addresses = await lookup(u.hostname, { all: true, family: 4 });
  if (
    !addresses.length ||
    !addresses.every((a) => publicAddress(a.address)) ||
    signal.aborted
  )
    throw Error("Unavailable");
  const page = kind === "page";
  const limit = page ? 256 * 1024 : kind === "manifest" ? 96 * 1024 : max;
  return new Promise<Buffer>((resolve, reject) => {
    // Connect to the validated address directly. Keep hostname for TLS verification.
    const req = get(
      {
        hostname: addresses[0].address,
        servername: u.hostname,
        port: 443,
        path: u.pathname,
        signal,
        agent: false,
        headers: {
          Host: u.hostname,
          Accept: page
            ? "text/html"
            : kind === "manifest"
              ? "application/manifest+json,application/json"
              : "image/png,image/jpeg,image/webp",
          "Accept-Encoding": "identity",
          "User-Agent": "PublicIcon/1",
        },
      },
      (res) => {
        const content = res.headers["content-type"]
          ?.split(";")[0]
          .trim()
          .toLowerCase();
        if (
          res.statusCode !== 200 ||
          !(page
            ? content === "text/html"
            : kind === "manifest"
              ? [
                  "application/json",
                  "application/manifest+json",
                  "text/json",
                ].includes(content || "")
              : [
                  "image/png",
                  "image/jpeg",
                  "image/webp",
                  "image/x-icon",
                  "image/vnd.microsoft.icon",
                ].includes(content || "")) ||
          (res.headers["content-encoding"] &&
            res.headers["content-encoding"] !== "identity") ||
          (!page && Number(res.headers["content-length"]) > limit)
        ) {
          res.destroy();
          reject(Error("No asset"));
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("error", reject);
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > limit) {
            if (page) resolve(Buffer.concat(chunks));
            else reject(Error("Too large"));
            res.destroy();
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => resolve(Buffer.concat(chunks)));
      },
    );
    req.on("error", reject);
  });
}
// Never forward a saved path, a query, cookies or a referrer. Reject all redirects.
function resource(raw: unknown, base: URL, manifest = false) {
  if (typeof raw !== "string" || !raw || raw.length > 850) return;
  const path = raw.split(/[?#]/)[0];
  const url = cleanURL(path, base);
  if (
    !url ||
    url.origin !== base.origin ||
    /(secret|auth|token|logout|password|api[-_]?key|private|session|signed)/i.test(
      url.pathname,
    )
  )
    return;
  if (
    !(manifest ? /\.(webmanifest|json)$/i : /\.(png|webp|jpe?g|ico)$/i).test(
      url.pathname,
    )
  )
    return;
  return url;
}
export function manifestIcons(input: string, base: URL) {
  const icons = JSON.parse(input)?.icons;
  if (!Array.isArray(icons)) return [];
  const valid: { url: URL; score: number }[] = [];
  for (const entry of icons.slice(0, 32)) {
    const url = resource(entry?.src, base);
    if (!url) continue;
    const size = parseInt(entry?.sizes, 10) || 0;
    valid.push({
      url,
      score:
        (size >= 192 ? size - 192 : 4096 - size) +
        (entry.purpose === "maskable" ? 8192 : 0),
    });
  }
  return valid.sort((a, b) => a.score - b.score).map((x) => x.url);
}
export async function discover(root: URL, signal: AbortSignal, read = request) {
  const html = await read(root, signal, "page");
  const stack = [
    parse(
      html.toString("utf8").split(/<\/head\s*>/i)[0],
    ) as import("parse5").DefaultTreeAdapterMap["node"],
  ];
  const apple: URL[] = [],
    other: URL[] = [];
  let manifest: URL | undefined;
  while (stack.length) {
    const node = stack.pop()!;
    if ("childNodes" in node) stack.push(...node.childNodes);
    if (!("tagName" in node) || node.tagName !== "link") continue;
    const a = Object.fromEntries(node.attrs.map((v) => [v.name, v.value]));
    const rel = a.rel?.toLowerCase().trim();
    if (rel === "manifest") manifest = resource(a.href, root, true) ?? manifest;
    const url = resource(a.href, root);
    if (!url) continue;
    if (/^apple-touch-icon(-precomposed)?$/.test(rel)) apple.unshift(url);
    if (rel === "icon" || rel === "shortcut icon") other.unshift(url);
  }
  let preferred: URL[] = [];
  if (manifest && !signal.aborted) {
    try {
      preferred = manifestIcons(
        (await read(manifest, signal, "manifest")).toString(),
        manifest,
      );
    } catch {}
  }
  const seen = new Set<string>();
  for (const url of [
    ...preferred.slice(0, 2),
    ...apple.slice(0, 1),
    ...other.slice(0, 2),
    new URL("/apple-touch-icon.png", root),
    new URL("/favicon.png", root),
    new URL("/favicon.ico", root),
  ]) {
    if (signal.aborted || seen.size >= 6) break;
    if (seen.has(url.href)) continue;
    seen.add(url.href);
    try {
      return await raster(await read(url, signal, "image"));
    } catch {}
  }
  return null;
}

// Per warm server instance only. No project records, credentials or disk cache.
const cache = new Map<string, { until: number; image: string }>();
const pending = new Map<string, Promise<string>>();
export async function siteIcon(site: string): Promise<string> {
  const url = cleanURL(site);
  if (!url) return "";
  const key = url.origin;
  const old = cache.get(key);
  if (old && old.until > Date.now()) return old.image;
  const flight = pending.get(key);
  if (flight) return flight;
  if (pending.size >= 6) return "";
  const signal = AbortSignal.timeout(8000);
  const job = Promise.race([
    discover(new URL(key), signal),
    new Promise<null>((resolve) =>
      signal.addEventListener("abort", () => resolve(null), { once: true }),
    ),
  ])
    .catch(() => null)
    .then((bytes) => {
      const image = bytes
        ? "data:image/webp;base64," + bytes.toString("base64")
        : "";
      if (cache.size >= 128) cache.delete(cache.keys().next().value!);
      cache.set(key, {
        image,
        until: Date.now() + (image ? 86400000 : 900000),
      });
      return image;
    })
    .finally(() => pending.delete(key));
  pending.set(key, job);
  return job;
}
