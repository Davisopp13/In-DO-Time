// Shared by the hosted owner endpoint and the Mac MCP. The target is always
// explicit. No enumeration, automatic card creation, or cross-board fallback.
import { createHmac } from "node:crypto";
import { z } from "zod";
import type { Board } from "./tracker";
import { current } from "./tracker";
import { restricted } from "./syncBoard";

const safe = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine(
      (s) =>
        !restricted.test(s) &&
        !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]|BEGIN .*PRIVATE KEY|(?:^|\s)[a-z][a-z0-9+.-]*:\/\//i.test(
          s,
        ),
    );
const base = {
  project: safe(160),
  source: z.enum(["Codex", "Claude Code"]),
};
export const agentCommand = z.discriminatedUnion("op", [
  z.strictObject({ ...base, op: z.literal("context") }),
  z.strictObject({
    ...base,
    op: z.literal("report"),
    checkpoint: z.string().regex(/^[a-f0-9]{64}$/),
    work_done: safe(1200),
    next_steps: safe(800),
  }),
]);
export type AgentCommand = z.infer<typeof agentCommand>;
export const projectKey = (s: string) =>
  s.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

export function applyReport(
  board: Board,
  cmd: AgentCommand,
  target: "mac" | "cloud",
  key: Buffer,
) {
  const matches = board.projects.filter(
    (p) => projectKey(p.name) === projectKey(cmd.project),
  );
  if (matches.length !== 1)
    return { result: matches.length ? "ambiguous" : "missing" } as const;
  const p = matches[0];
  const scope = p.tracking?.scope;
  if (
    !safe(160).safeParse(p.name).success ||
    !(
      p.area === "Personal" ||
      (p.area === "DO Code Lab" && scope === "personal")
    ) ||
    scope === "client" ||
    (scope === "device" && target !== "mac")
  )
    return { result: "restricted" } as const;

  // A change to the card invalidates a pending report. Other cards can change
  // freely. The board store also compares revisions at the point of commit.
  const checkpoint = createHmac("sha256", key)
    .update(
      JSON.stringify([
        "idt-report-v1",
        target,
        cmd.source,
        p.id,
        p.name,
        p.area,
        scope,
        p.status,
        p.last,
        p.next,
        p.plans[0]?.at,
        current(p),
        p.history[0]?.at,
        p.history.length,
      ]),
    )
    .digest("hex");
  const card = { board: target, project: p.name };
  if (cmd.op === "context")
    return {
      result: "matched",
      ...card,
      status: p.status,
      checkpoint,
    } as const;
  if (cmd.checkpoint !== checkpoint) return { result: "stale" } as const;

  const text = cmd.work_done + " → " + cmd.next_steps;
  const source = target === "mac" ? "Agent · " + cmd.source : cmd.source;
  const last = p.history[0];
  if (
    last?.kind === "Report" &&
    last.source === source &&
    last.text === text &&
    p.last === cmd.work_done &&
    p.next === cmd.next_steps
  )
    return { result: "duplicate", ...card, at: last.at } as const;

  p.last = cmd.work_done;
  p.next = cmd.next_steps;
  const at = new Date().toISOString();
  p.history.unshift({ kind: "Report", source, text, at });
  // Keep a subsequent automatic commit event from replacing the summary.
  if (p.tracking) {
    p.tracking.managed = p.tracking.managed.filter((f) => f !== "last");
    if (!p.tracking.manual.includes("last")) p.tracking.manual.push("last");
  }
  return { result: "saved", ...card, at } as const;
}
