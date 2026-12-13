import { z } from "zod";

// Only provider project pages. Never forward arbitrary dashboard actions or query strings.
const safe = z
  .string()
  .max(350)
  .refine(
    (v) =>
      !/(?:gh[pousr]_|github_pat_|sk_live_|sk_test_|eyJ[\w-]{10,}\.|bearer|secret|credential|api[_-]?key|access[_-]?token|password|private[_-]?key|hapag|lloyd|[\s@?#%\\]|\.\.|[a-z\d_-]{48,})/i.test(
        v,
      ),
  );
export const repository = safe
  .regex(/^https:\/\/github\.com\/[a-z0-9-]+\/[a-z0-9_.-]+\/?$/i)
  .refine((v) => !v.endsWith("/.") && !v.endsWith("/./"));
const branchName = safe
  .max(180)
  .regex(/^[A-Za-z0-9_][A-Za-z0-9_.\/-]*$/)
  .refine((v) => !/(?:\/\/|\/\.|\.lock(?:\/|$)|[./]$)/.test(v));
const dashboard = safe
  .regex(
    /^https:\/\/(?:vercel\.com\/[a-z0-9_-]+\/[a-z0-9_.-]+|dash\.cloudflare\.com\/[a-f0-9]{32}(?:\/(?:pages\/view|workers\/services\/view)\/[a-z0-9_.-]+)?)\/?$/i,
  )
  .refine((v) => !v.endsWith("/.") && !v.endsWith("/./"));
const database = safe.regex(
  /^https:\/\/supabase\.com\/dashboard\/project\/[a-z0-9]{20}\/?$/,
);
export const projectLinks = z
  .strictObject({
    repo: repository.optional(),
    branch: branchName.optional(),
    hosting: dashboard.optional(),
    supabase: database.optional(),
  })
  .refine((v) => !v.branch || !!v.repo, { path: ["branch"] });
export type ProjectLinks = z.infer<typeof projectLinks>;
export function repoRoot(value: string) {
  const cleaned = value
    .trim()
    .replace(/\/$/, "")
    .replace(/\.git$/i, "");
  return repository.safeParse(cleaned).success ? cleaned : "";
}
