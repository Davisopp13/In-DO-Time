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
