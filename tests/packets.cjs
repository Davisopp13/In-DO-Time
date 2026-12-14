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
const test = require("node:test");
const { cloudPackets } = req("./src/lib/cloudPackets.ts");
const { project } = req("./src/lib/tracker.ts");
const owner = crypto.randomUUID(),
  p = project("Test", "Apps", "Building", "Ready", "Review");
const draft = { title: "Print v1", files: [{ name: "Print.pdf", size: 42 }] };
test("packet metadata is separate and cannot be read for a missing, device-only or client project", async () => {
  for (const project of [
    undefined,
    { ...p, tracking: { scope: "device" } },
    { ...p, tracking: { scope: "client" } },
  ])
    await assert.rejects(cloudPackets({}, owner, project, { op: "list" }), {
      status: 400,
    });
  await assert.rejects(
    cloudPackets({}, owner, p, { op: "file", id: "../", index: 0 }),
    { status: 400 },
  );
  await assert.rejects(
    cloudPackets({}, owner, p, {
      op: "begin",
      draft: { ...draft, files: [{ name: "credentials.env", size: 1 }] },
    }),
    { status: 400 },
  );
});
test("finish checks all byte counts, then downloads use short-lived project-specific addresses", async () => {
  const item = {
    ...draft,
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
    state: "pending",
  };
  let storedSize = 41,
    download,
    scope = {};
  const row = {
    select() {
      return this;
    },
    eq(k, v) {
      scope[k] = v;
      return this;
    },
    maybeSingle() {
      return { data: item };
    },
    update(v) {
      Object.assign(item, v);
      return this;
    },
    single() {
      return { data: item };
    },
  };
  const db = {
    from() {
      return row;
    },
    storage: {
      from() {
        return {
          list() {
            return { data: [{ name: "0", metadata: { size: storedSize } }] };
          },
          createSignedUrl(path, seconds) {
            download = [path, seconds];
            return { data: { signedUrl: "signed" } };
          },
        };
      },
    },
  };
  const finish = { op: "finish", id: item.id };
  await assert.rejects(cloudPackets(db, owner, p, finish), { status: 409 });
  assert.equal(item.state, "pending");
  storedSize = 42;
  assert.equal(
    (await cloudPackets(db, owner, p, finish)).packet.state,
    "ready",
  );
  const cmd = { op: "file", id: item.id, index: 0 };
  await assert.rejects(cloudPackets(db, owner, p, { ...cmd, index: 1 }), {
    status: 404,
  });
  assert.equal((await cloudPackets(db, owner, p, cmd)).url, "signed");
  assert.equal(scope.owner_id, owner);
  assert.equal(scope.project_id, p.id);
  assert.deepEqual(download, [[owner, p.id, item.id, "0"].join("/"), 60]);
});
