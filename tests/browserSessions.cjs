// Execute the real route and cookie handling against a private fake auth service.
// No login attempts or project writes leave this process.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { NextRequest } = require("next/server");
const { randomBytes } = require("node:crypto");
const fs = require("node:fs");
const ts = require("typescript");
const origin = "https://board.example";
Object.assign(process.env, {
  TRACKER_CLOUD_ORIGIN: origin,
  TRACKER_CLOUD_URL: "https://test.supabase.co",
  TRACKER_PUBLISHABLE_KEY: "sb_publishable_test",
  TRACKER_COOKIE_KEY: randomBytes(32).toString("hex"),
});
function compile(path, dependencies) {
  const out = {};
  const js = ts.transpileModule(fs.readFileSync(path, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  new Function("exports", "require", js)(
    out,
    (id) => dependencies[id] ?? require(id),
  );
  return out;
}
const day = 86400000;
let now = 1900000000000;
Date.now = () => now;
const active = new Map();
const refresh = new Map();
let renewals = 0,
  saves = 0,
  offline = false,
  denied = false;
class SyncError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
function issue() {
  const token = "access-" + randomBytes(900).toString("hex");
  const grant = "private-refresh-" + randomBytes(24).toString("hex");
  const expires = Math.floor(now / 1000) + 3600;
  active.set(token, { expires, grant });
  refresh.set(grant, token);
  return { token, refresh: grant, expires };
}
const api = {
  async login() {
    return issue();
  },
  async renew(grant) {
    renewals++;
    if (!refresh.has(grant)) throw new SyncError(401, "Expired");
    active.delete(refresh.get(grant));
    refresh.delete(grant);
    return issue();
  },
  async logout(token) {
    const entry = active.get(token);
    assert.ok(entry && entry.expires * 1000 > now);
    refresh.delete(entry.grant);
    active.delete(token);
  },
  async authorize(token) {
    if (offline) throw new SyncError(503, "Offline");
    if (denied) throw new SyncError(403, "Denied");
    if (!(active.get(token)?.expires * 1000 > now))
      throw new SyncError(401, "Expired");
    return {
      owner: "same-owner",
      read: async () => ({ revision: 4 }),
      save: async () => ({ revision: 4 + ++saves }),
    };
  },
};
const { POST } = compile("src/app/api/cloud/route.ts", {
  "@/lib/cloudPackets": {},
  "@/lib/siteIcon": {},
  "@/lib/syncBoard": {},
  "@/lib/syncStore": { service: () => api, SyncError },
});
const { cloudRequest } = compile("src/lib/cloudRequest.ts", {});
const login = {
  action: "login",
  email: "example@example.com",
  password: "test-only",
  remember: true,
};
async function call(data, cookie = "", source = origin) {
  const req = new NextRequest(origin + "/api/cloud", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: source,
      host: "board.example",
      cookie,
    },
    body: JSON.stringify(data),
  });
  const r = await POST(req);
  const value = r.headers.get("set-cookie") || "";
  const json = await r.clone().json();
  assert.doesNotMatch(
    JSON.stringify(json) + value,
    /access-|private-refresh-|test-only|example@example/,
  );
  assert.match(r.headers.get("cache-control"), /no-store/);
  return { status: r.status, cookie: value.split(";")[0], value, json, r };
}
const read = (cookie) => call({ action: "read" }, cookie);
test("two remembered devices renew separately, logout after access expiry affects only one", async () => {
  const mac = await call(login),
    phone = await call(login);
  assert.equal(mac.status, 200);
  assert.ok(mac.json.remembered);
  assert.notEqual(mac.cookie, phone.cookie);
  assert.equal(mac.json.expires, now + 30 * day);
  for (const attr of [
    "Secure",
    "HttpOnly",
    "SameSite=strict",
    "Path=/api/cloud",
    "Max-Age=2592000",
  ])
    assert.ok(mac.value.includes(attr), attr);
  assert.ok(mac.value.length < 4096);
  now += 2 * day;
  const signedOut = await call({ action: "logout" }, mac.cookie);
  assert.ok(signedOut.json.revoked);
  assert.match(signedOut.value, /Max-Age=0/);
  assert.equal((await read(mac.cookie)).status, 401);
  const resumed = await read(phone.cookie);
  assert.equal(resumed.status, 200);
  assert.equal(resumed.json.expires, now + 30 * day);
  now += 29 * day;
  const again = await read(resumed.cookie);
  assert.equal(again.status, 200);
  assert.notEqual(again.cookie, resumed.cookie);
  const before = renewals;
  now += 30 * day;
  assert.equal((await read(again.cookie)).status, 401);
  assert.equal(renewals, before);
});
test("unchecked or old sign-ins stay short, rejects invalid choices and altered cookies", async () => {
  for (const remember of [undefined, false]) {
    const short = await call({ ...login, remember });
    assert.equal(short.json.remembered, false);
    assert.ok(/Max-Age=(3599|3600);/.test(short.value));
    assert.ok(short.json.expires <= now + 3600000);
    assert.equal((await call({ action: "resume" }, short.cookie)).cookie, "");
    now += 3600001;
    assert.equal((await read(short.cookie)).status, 401);
  }
  assert.equal((await call({ ...login, remember: "false" })).status, 400);
  const { cookie } = await call(login);
  assert.equal((await read(cookie + "AA")).status, 401);
  assert.equal(
    (await call({ action: "read" }, cookie, "https://other.example")).status,
    403,
  );
  denied = true;
  const deniedAccess = await read(cookie);
  denied = false;
  assert.equal(deniedAccess.status, 403);
  assert.match(deniedAccess.value, /Max-Age=0/);
});
test("a transient failure after rotation preserves access but does not extend inactivity", async () => {
  const start = await call(login);
  now += 28 * day;
  offline = true;
  const unavailable = await read(start.cookie);
  offline = false;
  assert.equal(unavailable.status, 503);
  assert.match(unavailable.value, /Max-Age=172800/);
  assert.equal((await read(unavailable.cookie)).status, 200);
});
test("two simultaneous saves renew once before work, never replay a failed write", async () => {
  const prev = global.fetch;
  let cookie = (await call(login)).cookie;
  now += day;
  const before = renewals;
  let calls = 0;
  global.fetch = async (_, opts) => {
    calls++;
    const result = await call(JSON.parse(opts.body), cookie);
    if (result.cookie) cookie = result.cookie;
    return result.r;
  };
  const run = () =>
    cloudRequest("/api/cloud", {
      body: JSON.stringify({ action: "save", board: {} }),
    });
  try {
    const requests = await Promise.all([run(), run()]);
    assert.deepEqual(
      requests.map((r) => r.status),
      [200, 200],
    );
    assert.equal(saves, 2);
    assert.equal(renewals, before + 1);
    const n = calls;
    offline = true;
    assert.equal((await run()).status, 503);
    assert.equal(calls, n + 1);
    assert.equal(saves, 2);
  } finally {
    offline = false;
    global.fetch = prev;
  }
});

test("Supabase client rotates the refresh grant and requests only local sign-out", async () => {
  const { service } = compile("src/lib/syncStore.ts", {
    "./tracking": {},
    "./syncBoard": {},
  });
  const original = global.fetch;
  const calls = [];
  const user = {
    id: crypto.randomUUID(),
    email_confirmed_at: new Date().toISOString(),
  };
  global.fetch = async (url, init) => {
    const u = new URL(url);
    calls.push(u.pathname + u.search);
    const logout = u.pathname.endsWith("/logout");
    if (logout) return new Response(null, { status: 204 });
    const body = JSON.parse(init.body);
    if (body.refresh_token) assert.equal(body.refresh_token, "fake-initial");
    return Response.json({
      user,
      access_token: "fake-access",
      refresh_token: body.refresh_token ? "fake-new" : "fake-initial",
      expires_in: 3600,
      token_type: "bearer",
    });
  };
  try {
    const api = service("https://test.supabase.co", "sb_publishable_test");
    const one = await api.login(login.email, login.password);
    const two = await api.renew(one.refresh);
    assert.equal(two.refresh, "fake-new");
    await api.logout(two.token);
    assert.deepEqual(calls, [
      "/auth/v1/token?grant_type=password",
      "/auth/v1/token?grant_type=refresh_token",
      "/auth/v1/logout?scope=local",
    ]);
  } finally {
    global.fetch = original;
  }
});
