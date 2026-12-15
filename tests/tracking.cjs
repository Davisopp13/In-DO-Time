const req = require("node:module").createRequire(
  process.cwd() + "/package.json",
);
const ts = req("typescript"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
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
const { checkedBoard, blankCloud } = req("./src/lib/syncBoard.ts");
const { applyEvent, activityEvent, protectTracking } = req(
  "./src/lib/tracking.ts",
);
const b = blankCloud();
const e = activityEvent.parse({
  scope: "personal",
  source: "Codex",
  at: new Date().toISOString(),
  id: crypto.randomUUID(),
  name: "Mock Project",
  seq: 1,
  links: {},
  category: "Games",
  commits: [],
});
assert.equal(applyEvent(b, e), "created");
const p = b.projects[0];
assert.equal(p.type, "Games");
assert.equal(p.live, false);
assert.ok(checkedBoard(b));
const event = {
  ...e,
  category: "Apps",
  source: "Claude Code",
  seq: 2,
  links: { repo: "https://github.com/example/sample", branch: "main" },
  site: "https://example.vercel.app",
  commits: ["a".repeat(12)],
};
assert.equal(applyEvent(b, event), "updated");
assert.equal(applyEvent(b, event), "duplicate");
assert.equal(p.type, "Games");
assert.equal(p.site, event.site);
assert.equal(p.live, false);
const pinned = structuredClone(b);
pinned.projects[0].links.branch = "development";
pinned.projects[0].site = "";
pinned.projects[0].last = "My checkpoint";
assert.ok(protectTracking(b, pinned));
assert.equal(
  applyEvent(pinned, {
    ...event,
    seq: 3,
    commits: [...event.commits, "b".repeat(12)],
  }),
  "updated",
);
const updated = pinned.projects[0];
assert.equal(updated.site, "");
assert.equal(updated.links.branch, "development");
assert.equal(updated.last, "My checkpoint");
assert.equal(updated.history.filter((h) => h.kind === "Commit").length, 2);
assert.equal(applyEvent(b, { ...e, id: crypto.randomUUID() }), "conflict");
const c = {
  ...e,
  id: crypto.randomUUID(),
  name: "Sample Client",
  scope: "client",
};
assert.equal(applyEvent(b, c), "created");
assert.ok(checkedBoard(b));
const changed = structuredClone(b);
changed.projects[1].next = "details";
assert.equal(protectTracking(b, changed), false);
for (const bad of [
  { prompt: "private" },
  { name: "Password" },
  { links: { repo: "https://user:password@github.com/example/sample" } },
  { commits: ["message"] },
])
  assert.equal(activityEvent.safeParse({ ...e, ...bad }).success, false);
const device = {
  ...e,
  id: crypto.randomUUID(),
  scope: "device",
  name: "Offline",
};
assert.equal(applyEvent(b, device), "created");
assert.equal(checkedBoard(b), null);
if (fs.existsSync("src/lib/localActivity.ts")) {
  const home = fs.mkdtempSync(require("node:os").tmpdir() + "/tracker-test-");
  const old = process.env.HOME;
  try {
    process.env.HOME = home;
    const folder = home + "/.in-do-time-v4/automatic/local/";
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(folder + "1.json", JSON.stringify(device));
    fs.writeFileSync(folder + "2.json", JSON.stringify(device));
    const board = blankCloud();
    req("./src/lib/localActivity.ts").localActivity(board, () => {});
    assert.equal(board.projects.length, 1);
    assert.equal(board.revision, 1);
    assert.equal(
      req("./src/lib/syncBoard.ts").reviewedCard(board.projects[0]),
      null,
    );
  } finally {
    process.env.HOME = old;
    fs.rmSync(home, { recursive: true });
  }
}
console.log(
  "Automatic tracking, deduplication, manual edits and boundaries passed",
);
const { applyStore, storeEvent } = req("./src/lib/storeStatus.ts");
const app = storeEvent.parse({
  action: "store",
  id: e.id,
  provider: "apple",
  at: "2026-01-01T00:00:00Z",
  data: {
    version: "1.2",
    store: "IN_REVIEW",
    build: "45",
    internal: "IN_BETA_TESTING",
    external: "BETA_REJECTED",
  },
});
const google = storeEvent.parse({
  ...app,
  provider: "play",
  data: { track: "internal", states: ["PUBLISHED"] },
});
assert.equal(applyStore(b, { ...app, id: c.id }), "conflict");
assert.equal(applyStore(b, { ...app, id: device.id }), "conflict");
assert.equal(applyStore(b, { ...app, id: crypto.randomUUID() }), "conflict");
assert.equal(applyStore(pinned, app), "updated");
assert.equal(applyStore(pinned, google), "updated");
assert.equal(applyStore(pinned, app), "duplicate");
assert.equal(updated.live, false);
assert.equal(updated.status, "Building");
assert.ok(checkedBoard(pinned));
assert.equal(
  applyEvent(pinned, { ...event, seq: 4, commits: ["c".repeat(12)] }),
  "updated",
);
assert.deepEqual(updated.tracking.stores.play.data, google.data);
const manual = structuredClone(pinned);
delete manual.projects[0].tracking.stores;
assert.ok(protectTracking(pinned, manual));
assert.deepEqual(manual.projects[0].tracking.stores.apple.data, app.data);
assert.equal(
  applyStore(pinned, { ...app, at: "2026-01-02T00:00:00Z", data: "failed" }),
  "updated",
);
assert.equal(updated.tracking.stores.apple.checked, app.at);
assert.equal(
  applyStore(pinned, { ...app, at: "2026-01-03T00:00:00Z", data: null }),
  "updated",
);
assert(!updated.tracking.stores.apple);
assert.ok(checkedBoard(pinned));
for (const invalid of [
  { ...app, token: "example" },
  { ...app, data: { ...app.data, version: "secret" } },
  { ...google, data: { track: "internal", states: ["LIVE"] } },
])
  assert(!storeEvent.safeParse(invalid).success);
console.log(
  "Store metadata, access isolation, conflict, status preservation, failure and unpair passed",
);
const rc = {
  ...app,
  at: "2026-01-04T00:00:00Z",
  data: {
    ...app.data,
    release: "MANUAL",
    feedback: {
      state: "active",
      version: "1.2",
      build: "43",
      crashes: 2,
      screens: 0,
    },
  },
};
assert.ok(storeEvent.safeParse(rc).success);
assert.equal(applyStore(pinned, rc), "updated");
assert.ok(checkedBoard(pinned));
for (const extra of [
  { email: "fake" },
  { log: "trace" },
  { url: "https://example.test" },
  { crashes: -1 },
  { screens: 1.5 },
  { comment: "tester" },
]) {
  assert(
    !storeEvent.safeParse({
      ...rc,
      data: { ...rc.data, feedback: { ...rc.data.feedback, ...extra } },
    }).success,
  );
}
for (const action of ["release", "submit", "upload", "publish"])
  assert(!storeEvent.safeParse({ ...rc, action }).success);
console.log(
  "Only aggregate feedback data is accepted. Remote actions rejected.",
);

{
  const sha = "f".repeat(12);
  const change = {
    category: "design",
    summary: "Improved the spacing on project cards.",
    files: 2,
    method: "local",
  };
  const raw = { ...event, commits: [sha], summaries: { [sha]: change } };
  const incoming = activityEvent.parse(raw);
  const target = blankCloud();
  assert.equal(applyEvent(target, incoming), "created");
  const card = target.projects[0];
  assert.equal(card.history[0].text, "Commit " + sha);
  assert.equal(card.history[0].change.summary, change.summary);
  assert.equal(card.last, change.summary);
  assert.ok(checkedBoard(target));
  assert.equal(applyEvent(target, { ...incoming, seq: 3 }), "duplicate");
  assert.equal(card.history.filter((h) => h.kind === "Commit").length, 1);
  assert.ok(!activityEvent.safeParse({ ...raw, scope: "client" }).success);
  assert.ok(!activityEvent.safeParse({ ...raw, commits: [] }).success);
  for (const invalid of [
    { category: "invalid" },
    { summary: "Here is a secret." },
    { summary: "Open https://example.org." },
    { patch: "private" },
    { files: -1 },
  ]) {
    assert.ok(
      !activityEvent.safeParse({
        ...raw,
        summaries: { [sha]: { ...change, ...invalid } },
      }).success,
    );
  }
  const commits = Array.from({ length: 64 }, (_, i) =>
    i.toString(16).padStart(12, "0"),
  );
  const batch = activityEvent.parse({
    ...raw,
    commits,
    summaries: Object.fromEntries(commits.map((id) => [id, change])),
  });
  assert.ok(Buffer.byteLength(JSON.stringify(batch)) < 32768);
  const all = blankCloud();
  applyEvent(all, batch);
  assert.equal(all.projects[0].history.filter((h) => h.change).length, 64);
  assert.ok(checkedBoard(all));
  console.log(
    "Commit summaries, deduplication, restrictions and 64-commit batches passed",
  );
}
