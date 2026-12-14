const ts = require("typescript"),
  fs = require("node:fs"),
  assert = require("node:assert/strict"),
  test = require("node:test");
require.extensions[".ts"] = (mod, file) =>
  mod._compile(
    ts.transpileModule(fs.readFileSync(file, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    file,
  );
const { applyReport, agentCommand } = require("../src/lib/agentReports.ts");
const { blankCloud, checkedBoard } = require("../src/lib/syncBoard.ts");
const { applyEvent } = require("../src/lib/tracking.ts");
const { project } = require("../src/lib/tracker.ts");
const key = Buffer.from("fixture");
const card = () => project("Example", "Apps", "Testing", "Old", "Initial");
const board = () => ({ ...blankCloud(), revision: 14, projects: [card()] });
const context = { op: "context", source: "Codex", project: "Example" };
const check = (b, args = context) =>
  applyReport(b, agentCommand.parse(args), "cloud", key);
const command = (b) => ({
  ...context,
  op: "report",
  checkpoint: check(b).checkpoint,
  work_done: "Tested the layout",
  next_steps: "Try the phone",
});
test("reports preserve the rest of the board and do not automatically complete milestones", () => {
  const b = board(),
    p = b.projects[0];
  p.plans = [
    {
      at: new Date().toISOString(),
      title: "Draft",
      steps: [{ label: "Layout", done: false }],
    },
  ];
  const before = structuredClone(b);
  const cmd = command(b);
  const matched = check(b);
  assert.deepEqual(Object.keys(matched).sort(), [
    "board",
    "checkpoint",
    "project",
    "result",
    "status",
  ]);
  assert.deepEqual(b, before);
  assert.equal(check(b, cmd).result, "saved");
  assert.equal(p.last, cmd.work_done);
  assert.equal(p.next, cmd.next_steps);
  assert.equal(p.history[0].source, "Codex");
  assert.equal(p.history[0].kind, "Report");
  assert.deepEqual(p.plans, before.projects[0].plans);
  assert.equal(p.status, "Testing");
  assert.ok(checkedBoard(b));
  assert.equal(check(b, cmd).result, "stale");
  assert.equal(check(b, command(b)).result, "duplicate");
  assert.equal(p.history.length, 2);
});
test("reject mixed identities, unsupported scope, duplicate names, stale edits, paths and credentials", () => {
  const b = board(),
    cmd = command(b);
  assert.equal(check(b, { ...cmd, source: "Claude Code" }).result, "stale");
  assert.equal(check(b, { ...context, project: "Missing" }).result, "missing");
  b.projects[0].next = "Edited in a different browser";
  assert.equal(check(b, cmd).result, "stale");
  assert.equal(b.projects[0].history.length, 1);
  b.projects.push(card());
  assert.equal(check(b, cmd).result, "ambiguous");
  b.projects.pop();
  for (const scope of ["client", "device"]) {
    b.projects[0].tracking = { scope };
    assert.equal(check(b).result, "restricted");
  }
  for (const text of [
    "",
    "file:///x",
    "/Users/test/key",
    "https://example.org",
    "API key",
    "Bearer abc",
    "x\ny",
    "a".repeat(1201),
  ])
    assert.equal(
      agentCommand.safeParse({ ...cmd, work_done: text }).success,
      false,
    );
  assert.equal(
    agentCommand.safeParse({ ...cmd, status: "Completed" }).success,
    false,
  );
});
test("tracking still records commits but cannot replace a report", () => {
  const b = blankCloud();
  const event = {
    id: crypto.randomUUID(),
    scope: "personal",
    seq: 1,
    name: "Example",
    source: "Codex",
    at: new Date().toISOString(),
    commits: [],
    links: {},
  };
  applyEvent(b, event);
  const cmd = command(b);
  check(b, cmd);
  applyEvent(b, { ...event, seq: 2, commits: ["a1b2c3d4a1b2"] });
  assert.equal(b.projects[0].last, cmd.work_done);
  assert.equal(b.projects[0].history[0].kind, "Commit");
  assert.ok(checkedBoard(b));
});
test("only an authenticated tracking session can save an agent report on the existing owner card", async () => {
  const { NextRequest } = require("next/server");
  const host = "reports.example";
  process.env.TRACKER_CLOUD_ORIGIN = "https://" + host;
  process.env.TRACKER_COOKIE_KEY = "3".repeat(64);
  let b = board(),
    count = 0,
    deny = false;
  const owner = crypto.randomUUID();
  const api = {
    login: async () => ({
      token: "fake-access",
      refresh: "fake-refresh",
      expires: Math.floor(Date.now() / 1000) + 3600,
    }),
    authorize: async (token) => {
      if (deny) throw new SyncError();
      assert.equal(token, "fake-access");
      return {
        owner,
        read: async () => structuredClone(b),
        save: async (next, snapshot) => {
          assert.deepEqual(snapshot, b);
          assert.ok(checkedBoard(next));
          b = next;
          b.revision++;
          count++;
        },
      };
    },
  };
  class SyncError extends Error {
    status = 403;
  }
  const out = {};
  const js = ts.transpileModule(
    fs.readFileSync("src/app/api/tracking/route.ts", "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  new Function("exports", "require", js)(out, (id) =>
    id === "@/lib/syncStore"
      ? { SyncError, service: () => api }
      : id.startsWith("@/")
        ? require("../src/" + id.slice(2) + ".ts")
        : require(id),
  );
  async function call(data, ticket) {
    const req = new NextRequest("https://" + host + "/api/tracking", {
      method: "POST",
      headers: {
        host,
        "x-idt-agent": "mac-v1",
        "content-type": "application/json",
        ...(ticket ? { authorization: "Tracker " + ticket } : {}),
      },
      body: JSON.stringify(data),
    });
    const r = await out.POST(req);
    assert.match(r.headers.get("cache-control"), /no-store/);
    return { code: r.status, ...(await r.json()) };
  }
  const query = { action: "agent", command: context };
  assert.equal((await call(query)).code, 401);
  const { ticket } = await call({
    action: "connect",
    email: "test@example.com",
    password: "test",
  });
  const response = await call(query, ticket);
  assert.equal(response.result, "matched");
  assert.equal(count, 0);
  const cmd = { ...command(b), checkpoint: response.receipt.checkpoint };
  const report = { action: "agent", command: cmd };
  assert.equal((await call(report, ticket)).result, "saved");
  assert.equal((await call(report, ticket)).result, "stale");
  assert.equal(b.projects[0].next, cmd.next_steps);
  assert.equal(b.projects[0].last, cmd.work_done);
  assert.equal((await call({ ...report, board: b }, ticket)).code, 400);
  deny = true;
  assert.equal((await call(report, ticket)).code, 403);
  assert.equal(count, 1);
});
