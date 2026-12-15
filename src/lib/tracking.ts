import { commitChange, commitId } from "./commitChange";
import { stores } from "./storeStatus";
import { z } from "zod";
import { projectLinks, repoRoot } from "./projectLinks";
import type { Board, Project } from "./tracker";

const scope = z.enum(["personal", "client", "device"]);
const keys = ["repo", "branch", "hosting", "supabase", "site", "last"] as const;
export const tracking = z.strictObject({
  id: z.uuid(),
  scope,
  stores: stores.optional(),
  seq: z.number().int().positive(),
  managed: z.array(z.enum(keys)).max(keys.length),
  manual: z.array(z.enum(keys)).max(keys.length),
});
export type Tracking = z.infer<typeof tracking>;
export const activityEvent = z
  .strictObject({
    id: z.uuid(),
    scope,
    seq: z.number().int().positive(),
    name: z
      .string()
      .trim()
      .min(2)
      .max(96)
      .regex(/^[\p{L}\p{N}][\p{L}\p{N} .,&'’()+_-]+$/u)
      .refine(
        (v) =>
          !/(?:hapag|lloyd|password|credential|secret|token|employer|unconfirmed|ghp_|sb_|[a-z0-9_-]{38})/i.test(
            v,
          ),
      ),
    source: z.enum(["Codex", "Claude Code"]),
    at: z.iso.datetime(),
    category: z.enum(["Websites", "Apps", "Games"]).optional(),
    commits: z.array(commitId).max(64),
    summaries: z.record(commitId, commitChange).optional(),
    links: projectLinks,
    site: z
      .string()
      .regex(/^https:\/\/(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,24}$/)
      .max(220)
      .optional(),
  })
  .refine(
    (e) =>
      !e.summaries ||
      (e.scope !== "client" &&
        Object.keys(e.summaries).every((sha) => e.commits.includes(sha))),
  );
export type ActivityEvent = z.infer<typeof activityEvent>;
const norm = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
export function applyEvent(b: Board, e: ActivityEvent) {
  const names = [norm(e.name)];
  if (e.name === "Retro Flip Player") names.push("retroflip");
  const repo = e.links.repo?.toLowerCase();
  const candidates = b.projects.filter(
    (p) =>
      p.id === e.id ||
      p.tracking?.id === e.id ||
      names.includes(norm(p.name)) ||
      (repo &&
        [p.links?.repo, p.link].some(
          (v) => v && repoRoot(v).toLowerCase() === repo,
        )) ||
      (e.site && p.site && p.site.replace(/\/$/, "") === e.site),
  );
  if (candidates.length > 1) return "conflict";
  let p: Project | undefined = candidates[0];
  const client = e.scope === "client";
  if (p) {
    if (e.scope === "device" && p.area !== "Personal") return "conflict";
    if (p.tracking && p.tracking.scope !== e.scope) return "conflict";
    if (!p.tracking && client) return "conflict";
    const oldRepo = repoRoot(p.links?.repo || p.link);
    if (
      repo &&
      oldRepo &&
      oldRepo.toLowerCase() !== repo &&
      p.tracking?.id !== e.id
    )
      return "conflict";

    if (
      p.tracking &&
      p.tracking.id !== e.id &&
      (!repo || repo !== oldRepo.toLowerCase())
    )
      return "conflict";
    if (p.tracking && p.tracking.seq >= e.seq) return "duplicate";
  }
  const entry = (kind: string, text: string) => ({
    at: e.at,
    kind,
    text,
    source: e.source,
  });
  const type = e.category || (e.site ? "Websites" : "Software & tools");
  const created = !p;
  if (!p) {
    const last = "Project session started";
    p = {
      id: e.id,
      name: e.name,
      area: client ? "DO Code Lab" : "Personal",
      type,
      status: "Building",
      live: false,
      site: "",
      link: "",
      last,
      next: "Review the next project milestone",
      plans: [],
      history: [entry("Created", last)],
    };
    b.projects.push(p);
    if (!b.types.includes(type)) b.types.push(type);
  }
  const managed = new Set<Tracking["managed"][number]>(
    p.tracking?.managed ?? (created ? ["last"] : []),
  );
  const blocked: string[] = [];
  let changed = !p.tracking;
  for (const field of keys) {
    if (field === "last") continue;
    const value = field === "site" ? e.site : e.links[field];
    if (!value) continue;
    if (field === "branch" && (!p.links?.repo || p.links.repo !== e.links.repo))
      continue;
    const old = field === "site" ? p.site : p.links?.[field];
    if (old === value) continue;
    if ((old && !managed.has(field)) || p.tracking?.manual.includes(field)) {
      blocked.push(field);
      continue;
    }
    if (field === "site") p.site = value;
    else (p.links ??= {})[field] = value;
    managed.add(field);
    changed = true;
  }
  if (blocked.length) {
    const text = "Manual values kept for " + blocked.join(", ");
    if (!p.history.some((h) => h.kind === "Conflict" && h.text === text)) {
      p.history.unshift(entry("Conflict", text));
      changed = true;
    }
  }
  for (const sha of new Set(e.commits)) {
    const text = "Commit " + sha;
    if (p.history.some((h) => h.kind === "Commit" && h.text === text)) continue;
    const change = client ? undefined : e.summaries?.[sha];
    p.history.unshift({
      ...entry("Commit", text),
      ...(change ? { change } : {}),
    });
    if (managed.has("last")) p.last = change?.summary || text;
    changed = true;
  }
  if (!changed) return "duplicate";
  if (!created && e.commits.length === 0 && !blocked.length)
    p.history.unshift(entry("Tracking", "Project connection updated"));
  p.tracking = {
    id: p.tracking?.id || e.id,
    scope: e.scope,
    seq: e.seq,
    managed: [...managed],
    manual: p.tracking?.manual || [],
    ...(p.tracking?.stores ? { stores: p.tracking.stores } : {}),
  };
  return created ? "created" : "updated";
}

// Only the verified event handler may create tracking metadata or modify a
// client card. A deliberate user edit pins that field, even after clearing it.
export function protectTracking(before: Board, next: Board) {
  for (const p of next.projects) {
    const prior = before.projects.find((q) => q.id === p.id);
    if (prior?.tracking?.scope === "client") {
      if (JSON.stringify(prior) !== JSON.stringify(p)) return false;
      continue;
    }
    if (!prior?.tracking) {
      if (p.tracking) return false;
      continue;
    }
    const t = structuredClone(prior.tracking);
    for (const key of keys) {
      const value = (x: Project) =>
        key === "last" || key === "site" ? x[key] : x.links?.[key];
      if (value(prior) !== value(p)) {
        t.managed = t.managed.filter((k) => k !== key);
        if (!t.manual.includes(key)) t.manual.push(key);
      }
    }
    p.tracking = t;
  }
  return true;
}
