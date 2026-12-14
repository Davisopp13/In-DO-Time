import { tracking, activityEvent } from "./tracking";
import { projectLinks } from "./projectLinks";
import { validOrders } from "./order";
import { z } from "zod";
import { types, states, type Board, type Project } from "./tracker";
import { publicSite } from "./projectImport";

// The sync payload is a separate, closed format. Never spread a local board into it.
export const restricted =
  /(?:hapag|lloyd|\bemployer\b|\bclients?\b|\bunconfirmed\b|\blocal[- ]only\b|\bconfidential\b|\bpassword\b|\bsecret\b|\bbearer\b|\btoken\b|\bcredentials?\b|[\w.+-]+@[\w.-]+\.[a-z]{2,}|access[_ -]?token|api[_ -]?key|private[_ -]?key|(?:sk|ghp|sb|github_pat)[_-][\w-]{8,}|eyJ[\w-]{10,}\.|[a-z0-9+/=_-]{44,}|file:|codex:|(?:https?|data):|localhost|127\.0\.0\.1|\.local\b|[a-z]:\\|(?:^|\s)~?\/\S|\/Users\/|\u0000)/i;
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
const activity = z.strictObject({
  at,
  kind: label,
  source: z.enum(["Davis", "Reviewed import", "Codex", "Claude Code"]),
  text,
  step: text.optional(),
  url: site.optional(),
  resolved: z.boolean().optional(),
});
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
