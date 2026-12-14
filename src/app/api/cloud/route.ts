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
      return session(
        response(
          {
            error: "Cloud configuration is missing.",
          },
          503,
        ),
      );
    const key = Buffer.from(secret, "hex");
    const api = service(url, pub);
    const decoded = decrypt(req.cookies.get(cookie)?.value || "", key);
    const now = Date.now();
    const existing: { token: string; expires: number } | null = decoded
      ? JSON.parse(decoded)
      : null;
    const saved = existing && existing.expires > now ? existing.token : "";
    if (action === "logout") {
      let revoked = true;
      if (saved)
        try {
          await api.logout(saved);
        } catch {
          revoked = false;
        }
      return session(response({ revoked }));
    }
    login = action === "login";
    if (
      login &&
      (typeof data.email !== "string" ||
        !data.email ||
        typeof data.password !== "string" ||
        !data.password)
    )
      return response({ error: "Enter your email and password." }, 400);
    const credentials = login
      ? await api.login(data.email, data.password)
      : null;
    const token = credentials?.token || saved;
    if (!token)
      return session(response({ error: "Sign in to continue." }, 401));
    const expires = credentials
      ? Math.min(credentials.expires * 1000, now + 3600000)
      : existing!.expires;
    const store = await api.authorize(token).catch(async (error) => {
      if (credentials) await api.logout(token).catch(() => {});
      throw error;
    });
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
      return response(await cloudPackets(store.db, store.owner, project, data.command));
    }
    if (login || action === "read") {
      const board = await store.read();
      const r = response({ board, local, expires });
      if (credentials) {
        const age = Math.min(
          3600,
          credentials.expires - Math.floor(Date.now() / 1000),
        );
        if (!Number.isFinite(age) || age <= 0)
          throw new SyncError(401, "Session expired.");
        return session(
          r,
          encrypt(JSON.stringify({ token, expires }), key),
          age,
        );
      }
      return r;
    }
    if (action === "create" && data.mode === "empty" && data.confirm === true) {
      if (await store.read()) throw conflict();
      return response({
        board: await store.insert(blankCloud()),
        local,
        expires,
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
    return login || [401, 403].includes(error.status) ? session(r) : r;
  }
}
