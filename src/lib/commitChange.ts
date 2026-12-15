import { z } from "zod";

export const restricted =
  /(?:hapag|lloyd|\bemployer\b|\bclients?\b|\bunconfirmed\b|\blocal[- ]only\b|\bconfidential\b|\bpassword\b|\bsecret\b|\bbearer\b|\btoken\b|\bcredentials?\b|[\w.+-]+@[\w.-]+\.[a-z]{2,}|access[_ -]?token|api[_ -]?key|private[_ -]?key|(?:sk|ghp|sb|github_pat)[_-][\w-]{8,}|eyJ[\w-]{10,}\.|[a-z0-9+/=_-]{44,}|file:|codex:|(?:https?|data):|localhost|127\.0\.0\.1|\.local\b|[a-z]:\\|(?:^|\s)~?\/\S|\/Users\/|\u0000)/i;

export const commitId = z.string().regex(/^[a-f0-9]{12}$/);
export const commitChange = z.strictObject({
  category: z.enum(["feature", "improvement", "fix", "design", "maintenance"]),
  summary: z
    .string()
    .max(160)
    .regex(/^[A-Z][A-Za-z0-9 ’'(),-]{9,158}\.$/)
    .refine((v) => !restricted.test(v)),
  files: z.number().int().positive().max(99999),
  method: z.enum(["local", "files"]),
});
export type CommitChange = z.infer<typeof commitChange>;
