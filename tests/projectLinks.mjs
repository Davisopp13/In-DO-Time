import test from "node:test";
import assert from "node:assert/strict";
import { projectLinks, repoRoot } from "../src/lib/projectLinks.ts";

const repo = "https://github.com/example/project";
const hosting = "https://vercel.com/example/project";
const supabase = "https://supabase.com/dashboard/project/" + "a".repeat(20);
test("project and branch destinations", () => {
  assert.equal(repoRoot(repo + ".git/"), repo);
  assert.ok(
    projectLinks.safeParse({ repo, branch: "release/v2", hosting, supabase })
      .success,
  );
  for (const path of ["pages/view/site", "workers/services/view/service"]) {
    assert.ok(
      projectLinks.safeParse({
        hosting: "https://dash.cloudflare.com/" + "a".repeat(32) + "/" + path,
      }).success,
    );
  }
});
test("no device data, credentials, arbitrary hosts or actions", () => {
  for (const bad of [
    { folder: "/tmp/example" },
    { repo: repo + "?access_token=test" },
    { repo: repo.replace("github.com", "github.com.example.org") },
    { repo: repo.replace("github.com", "x@y.github.com") },
    { repo: "javascript:alert(1)" },
    { branch: "release/test" },
    { repo, branch: "../main" },
    { repo, branch: "release/.ref" },
    { repo, branch: "foo#x" },
    { repo, branch: "ghp_example" },
    { hosting: hosting + "/settings" },
    { hosting: "https://example.org/project" },
    { supabase: supabase + "/settings/api" },
    { supabase: supabase + "?key=x" },
    { supabase: supabase.replace("supabase.com", "supabase.co") },
  ])
    assert.equal(projectLinks.safeParse(bad).success, false);
});
