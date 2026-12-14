import { cloudPackets } from "@/lib/cloudPackets";
import { siteIcon } from "@/lib/siteIcon";
import { NextRequest, NextResponse } from "next/server";
import {
  hkdfSync,
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto";
import { blankCloud } from "@/lib/syncBoard";

import { service, SyncError, conflict } from "@/lib/syncStore";

const cookie = "__Secure-idt_cloud_session";
const idleWindow = 30 * 24 * 60 * 60 * 1000;
type BrowserSession = {
  token: string;
  expires: number;
  refresh?: string;
  idleUntil?: number;
};
function response(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store, max-age=0",
      "Referrer-Policy": "no-referrer",
      Vary: "Cookie",
    },
  });
}
function session(r: NextResponse, value = "", maxAge = 0) {
  r.cookies.set(cookie, value, {
    httpOnly: true,
    sameSite: "strict",
    secure: true,
    path: "/api/cloud",
    maxAge,
  });
  return r;
}
function encrypt(token: string, key: Buffer) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}
function decrypt(value: string, key: Buffer) {
  try {
    const buf = Buffer.from(value, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", key, buf.subarray(0, 12));
    decipher.setAuthTag(buf.subarray(12, 28));
    return Buffer.concat([
      decipher.update(buf.subarray(28)),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return "";
  }
}
export async function POST(req: NextRequest) {
  const local = false;
  const origin = process.env.TRACKER_CLOUD_ORIGIN;

  if (
    !origin ||
    (!local && !/^https:\/\/[a-z0-9.-]+$/.test(origin)) ||
    req.headers.get("origin") !== origin ||
    req.headers.get("host") !== new URL(origin).host ||
    req.headers.get("content-type") !== "application/json"
  )
    return response({}, 403);
  let login = false;
  let sessionAction = false;
  let rotated: ((r: NextResponse) => NextResponse) | undefined;
  try {
    const raw = await req.text();
    if (raw.length > 1200000)
      return response({ error: "Request too large." }, 413);
    const data = JSON.parse(raw);
    const { action } = data;
    const url = process.env.TRACKER_CLOUD_URL || "",
      pub = process.env.TRACKER_PUBLISHABLE_KEY || "",
      secret = process.env.TRACKER_COOKIE_KEY || "";
    if (
      !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) ||
      !/^sb_publishable_[\w-]+$/.test(pub) ||
      !/^[a-f0-9]{64}$/.test(secret)
    )
      return response({ error: "Cloud configuration is missing." }, 503);
    const key = Buffer.from(secret, "hex");
    const api = service(url, pub);
    const decoded = decrypt(req.cookies.get(cookie)?.value || "", key);
    const now = Date.now();
    const existing: BrowserSession | null = decoded
      ? JSON.parse(decoded)
      : null;
    const remember = !!existing?.refresh && (existing.idleUntil ?? 0) > now;
    const active = existing?.refresh
      ? remember
      : existing && existing.expires > now;
    if (action === "logout") {
      let revoked = true;
      if (active && existing) {
        try {
          const token =
            existing.refresh && existing.expires <= now + 30000
              ? (await api.renew(existing.refresh)).token
              : existing.token;
          await api.logout(token);
        } catch {
          revoked = false;
        }
      }
      return session(response({ revoked }));
    }

    login = action === "login";
    sessionAction = login || action === "read" || action === "resume";
    if (
      login &&
      (typeof data.email !== "string" ||
        !data.email ||
        typeof data.password !== "string" ||
        !data.password ||
        (data.remember !== undefined && typeof data.remember !== "boolean"))
    )
      return response({ error: "Enter your email and password." }, 400);
    if (!login && (!existing || !active)) {
      const r = response({ error: "Sign in to continue." }, 401);
      return sessionAction && decoded ? session(r) : r;
    }

    const shouldRenew = !login && remember && existing!.expires <= now + 60000;
    if (shouldRenew && !sessionAction) {
      const r = response({ error: "Renew this session." }, 428);
      r.headers.set("X-IDT-Session", "renew");
      return r;
    }
    const credentials = login
      ? await api.login(data.email, data.password)
      : shouldRenew
        ? await api.renew(existing!.refresh!)
        : null;
    const token = credentials?.token ?? existing!.token;
    const accessUntil = credentials
      ? Math.min(credentials.expires * 1000, now + 3600000)
      : existing!.expires;
    const remembered = login ? data.remember === true : remember;
    const expires = remembered ? now + idleWindow : accessUntil;
    const ticket: BrowserSession = { token, expires: accessUntil };
    if (remembered) {
      ticket.refresh = credentials?.refresh ?? existing?.refresh;
      ticket.idleUntil = expires;
      if (!ticket.refresh) throw new SyncError(401, "Sign in again.");
    }
    const age = Math.floor((expires - now) / 1000);
    if (!Number.isFinite(age) || age <= 0 || !(accessUntil > now))
      throw new SyncError(401, "Session expired. Sign in again.");
    const persist = (r: NextResponse) => {
      if (!login && !remembered) return r;
      const sealed = encrypt(JSON.stringify(ticket), key);
      if (sealed.length > 3900)
        throw new SyncError(503, "Unable to save the session on this device.");
      return session(r, sealed, age);
    };
    // Preserve rotated credentials on transient errors. Never send credentials
    // to client JS, extend an idle session on failure, or bypass the owner check.
    if (shouldRenew) {
      const fallback = { ...ticket, idleUntil: existing!.idleUntil };
      rotated = (r) =>
        session(
          r,
          encrypt(JSON.stringify(fallback), key),
          Math.max(0, Math.floor((fallback.idleUntil! - Date.now()) / 1000)),
        );
    }
    const store = await api.authorize(token).catch(async (error) => {
      if (login) await api.logout(token).catch(() => {});
      throw error;
    });
    if (action === "resume") return persist(response({ expires, remembered }));
    if (action === "folderKey") {
      // Domain separated, owner-bound key. Neither the session key nor the path
      // crosses this boundary. The derived key is never written to browser storage.
      const bytes = hkdfSync(
        "sha256",
        key,
        store.owner,
        "idt-folder-v1:" + origin,
        32,
      );
      return response({ key: Buffer.from(bytes).toString("base64") });
    }
    if (action === "icon") {
      const board = await store.read();
      const project = board?.projects.find((p) => p.id === data.id);
      if (
        !project ||
        !project.site ||
        project.site !== data.site ||
        !["Personal", "DO Code Lab"].includes(project.area) ||
        "picture" in project
      )
        return response({});
      return response({ image: await siteIcon(project.site) });
    }
    if (action === "packets") {
      const board = await store.read();
      const project = board?.projects.find((p) => p.id === data.id);
      return response(
        await cloudPackets(store.db, store.owner, project, data.command),
      );
    }
    if (login || action === "read") {
      const board = await store.read();
      return persist(response({ board, local, expires, remembered }));
    }
    if (action === "create" && data.mode === "empty" && data.confirm === true) {
      if (await store.read()) throw conflict();
      return response({
        board: await store.insert(blankCloud()),
        local,
        expires,
        remembered,
      });
    }
    if (action === "save")
      return response({ board: await store.save(data.board), local });
    return response({ error: "Unsupported action." }, 400);
  } catch (e) {
    const error =
      e instanceof SyncError
        ? e
        : new SyncError(
            503,
            "Cloud request failed. Reload to check the latest saved version.",
          );
    const r = response({ error: error.message }, error.status);
    if (sessionAction && [401, 403].includes(error.status)) return session(r);
    return rotated ? rotated(r) : r;
  }
}
