import { restricted, commitChange } from "./commitChange";
export { restricted } from "./commitChange";
import { tracking, activityEvent } from "./tracking";
import { projectLinks } from "./projectLinks";
import { validOrders } from "./order";
import { z } from "zod";
import { types, states, type Board, type Project } from "./tracker";
import { publicSite } from "./projectImport";

// The sync payload is a separate, closed format. Never spread a local board into it.
const text = z
  .string()
  .max(16000)
  .refine((s) => !restricted.test(s));
const label = text.refine((s) => !!s.trim() && s.length <= 250);
export const site = z
  .string()
  .max(500)
  .refine(
    (s) =>
      !s ||
      (/^https:\/\//i.test(s) &&
        publicSite(s) &&
        !restricted.test(s.slice(8)) &&
        !/[?#@%\\]/.test(s) &&
        !/(?:chatgpt\.com|claude\.ai|drive\.google\.com|supabase\.(co|com)|sharepoint\.com|\.lan|\.corp)/i.test(
          s,
        )),
  );
const at = z.iso.datetime();
const plan = z.strictObject({
  at,
  title: label,
  steps: z.array(z.strictObject({ label, done: z.boolean() })).max(500),
});
const activity = z
  .strictObject({
    at,
    kind: label,
    source: z.enum(["Davis", "Reviewed import", "Codex", "Claude Code"]),
    text,
    change: commitChange.optional(),
    step: text.optional(),
    url: site.optional(),
    resolved: z.boolean().optional(),
  })
  .refine(
    (h) =>
      !h.change ||
      (h.kind === "Commit" && /^Commit [a-f0-9]{12}$/.test(h.text)),
  );
const card = z
  .strictObject({
    id: z.uuid(),
    name: z.union([label, activityEvent.shape.name]),
    type: label,
    area: z.enum(["Personal", "DO Code Lab"]),
    status: z.enum(states),
    last: text,
    next: text,
    site,
    link: site,
    links: projectLinks.optional(),
    tracking: tracking.refine((t) => t.scope !== "device").optional(),
    live: z.boolean(),
    original: label.optional(),
    plans: z.array(plan).max(200),
    history: z.array(activity).min(1).max(3000),
  })
  .refine((p) =>
    p.tracking?.scope === "client"
      ? p.area === "DO Code Lab" &&
        !p.history.some((h) => h.change) &&
        activityEvent.shape.name.safeParse(p.name).success
      : label.safeParse(p.name).success,
  );
const format = z.strictObject({
  orders: z.record(z.string(), z.array(z.string().max(64)).max(500)).optional(),
  revision: z.number().int().nonnegative(),
  projects: z.array(card).max(500),
  types: z.array(label).min(1),
  views: z.array(
    z.strictObject({
      name: label,
      area: z.enum(["", "Personal", "DO Code Lab"]),
      types: z.array(label),
    }),
  ),
});
export function checkedBoard(value: unknown): Board | null {
  const parsed = format.safeParse(value);
  if (!parsed.success) return null;
  const b = parsed.data;
  if (
    !validOrders(b) ||
    !Number.isSafeInteger(b.revision + 1) ||
    new Set(b.projects.map((p) => p.id)).size !== b.projects.length ||
    b.projects.some((p) => !b.types.includes(p.type)) ||
    JSON.stringify(b).length > 1000000
  )
    return null;
  return b;
}
export function blankCloud(): Board {
  return {
    revision: 0,
    projects: [],
    views: [
      {
        name: "DO Code Lab websites & apps",
        area: "DO Code Lab",
        types: types.slice(0, 2),
      },
    ],
    types: [...types],
  };
}
