import { agentCommand, applyReport } from "@/lib/agentReports";
import { storeEvent, applyStore } from "@/lib/storeStatus";
import { NextRequest, NextResponse } from "next/server";
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  hkdfSync,
} from "node:crypto";
import { z } from "zod";
import { service, SyncError } from "@/lib/syncStore";
import { applyEvent, activityEvent } from "@/lib/tracking";
import { checkedBoard } from "@/lib/syncBoard";

const session = z.strictObject({
  token: z.string().min(1),
  refresh: z.string().min(1),
  expires: z.number().int().positive(),
});
const event = activityEvent.refine((v) => v.scope !== "device");
const op = z.union([
  storeEvent,
  z.strictObject({ action: z.literal("agent"), command: agentCommand }),
  z.strictObject({
    action: z.literal("connect"),
    email: z.email().max(320),
    password: z.string().min(1).max(1024),
  }),
  z.strictObject({ action: z.literal("sync"), event }),
  z.strictObject({ action: z.literal("disconnect") }),
]);
function reply(status: number, result: string, ticket?: string) {
  return NextResponse.json(
    { result, ticket },
    {
      status,
      headers: {
        "Cache-Control": "private, no-store, max-age=0",
        "Referrer-Policy": "no-referrer",
        Vary: "Authorization",
      },
    },
  );
}
// A separate Supabase session, sealed for this endpoint only. No general
// board read, arbitrary save, browser cookies, observation credentials or admin key.
export async function POST(req: NextRequest) {
  const origin = process.env.TRACKER_CLOUD_ORIGIN || "",
    secret = process.env.TRACKER_COOKIE_KEY || "";
  if (
    !/^https:\/\/[a-z0-9.-]+$/.test(origin) ||
    req.headers.get("host") !== new URL(origin).host ||
    req.headers.has("origin") ||
    req.headers.has("cookie") ||
    req.headers.get("x-idt-agent") !== "mac-v1" ||
    req.headers.get("content-type") !== "application/json"
  )
    return reply(403, "denied");
  if (!/^[a-f0-9]{64}$/.test(secret)) return reply(503, "offline");
  const key = Buffer.from(
    hkdfSync("sha256", Buffer.from(secret, "hex"), origin, "idt-agent-v1", 32),
  );
  const seal = (v: z.infer<typeof session>) => {
    const iv = randomBytes(12),
      c = createCipheriv("aes-256-gcm", key, iv);
    const enc = Buffer.concat([c.update(JSON.stringify(v), "utf8"), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), enc]).toString("base64url");
  };
  let ticket: string | undefined;
  try {
    const raw = await req.text();
    if (raw.length > 32768) return reply(413, "invalid");
    const input = JSON.parse(raw);
    if (raw.length > 8192 && input?.action !== "sync")
      return reply(413, "invalid");
    const data = op.safeParse(input);
    if (!data.success) return reply(400, "invalid");
    const body = data.data;
    const api = service(
      process.env.TRACKER_CLOUD_URL!,
      process.env.TRACKER_PUBLISHABLE_KEY!,
    );
    if (body.action === "connect") {
      const credentials = await api.login(body.email, body.password);
      try {
        const store = await api.authorize(credentials.token);
        if (!(await store.read())) {
          await api.logout(credentials.token);
          return reply(409, "setup");
        }
        return reply(200, "connected", seal(session.parse(credentials)));
      } catch (error) {
        await api.logout(credentials.token).catch(() => {});
        throw error;
      }
    }
    let saved: z.infer<typeof session>;
    try {
      const h = req.headers.get("authorization") || "";
      if (!/^Tracker [A-Za-z0-9_-]{70,8192}$/.test(h)) throw Error();
      const buf = Buffer.from(h.slice(8), "base64url");
      const decipher = createDecipheriv(
        "aes-256-gcm",
        key,
        buf.subarray(0, 12),
      );
      decipher.setAuthTag(buf.subarray(12, 28));
      saved = session.parse(
        JSON.parse(
          Buffer.concat([
            decipher.update(buf.subarray(28)),
            decipher.final(),
          ]).toString(),
        ),
      );
    } catch {
      return reply(401, "reconnect");
    }
    if (saved.expires * 1000 < Date.now() + 90000) {
      saved = session.parse(await api.renew(saved.refresh));
      ticket = seal(saved);
    }
    if (body.action === "disconnect") {
      await api.logout(saved.token);
      return reply(200, "disconnected");
    }
    const store = await api.authorize(saved.token);
    const before = await store.read();
    if (!before) return reply(409, "setup", ticket);
    const next = structuredClone(before);
    if (body.action === "agent") {
      const reportKey = Buffer.from(
        hkdfSync("sha256", key, store.owner, "project-reports", 32),
      );
      const receipt = applyReport(next, body.command, "cloud", reportKey);
      if (receipt.result === "saved") await store.save(next, before);
      // Do not include the board, its contents, or an arbitrary project ID.
      return NextResponse.json(
        { result: receipt.result, receipt, ticket },
        {
          status: ["saved", "matched", "duplicate"].includes(receipt.result)
            ? 200
            : 409,
          headers: {
            "Cache-Control": "private, no-store, max-age=0",
            "Referrer-Policy": "no-referrer",
            Vary: "Authorization",
          },
        },
      );
    }
    const result =
      body.action === "store"
        ? applyStore(next, body)
        : applyEvent(next, body.event);
    if (result === "conflict") return reply(409, "ambiguous", ticket);
    if (result !== "duplicate") {
      if (!checkedBoard(next)) return reply(422, "invalid", ticket);
      await store.save(next, before, true);
    }
    return reply(200, result, ticket);
  } catch (e) {
    if (e instanceof SyncError)
      return reply(
        e.status,
        [401, 403].includes(e.status)
          ? "reconnect"
          : e.status === 409
            ? "retry"
            : e.status === 422
              ? "review"
              : "offline",
        ticket,
      );
    return reply(503, "offline", ticket);
  }
}
