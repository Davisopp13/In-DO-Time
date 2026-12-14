import { z } from "zod";
import type { Project } from "./tracker";

export const extensions = [
  "pdf",
  "md",
  "txt",
  "zip",
  "docx",
  "xlsx",
  "pptx",
  "csv",
  "png",
  "jpg",
  "jpeg",
  "webp",
  "html",
  "wav",
];
export const maxFile = 50 * 1024 * 1024;
export const maxBatch = 100 * 1024 * 1024;
const clean = (s: string) =>
  !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(s);
const name = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .refine(
    (s) =>
      clean(s) &&
      !/^[.]|[\\/:]/.test(s) &&
      extensions.includes(s.slice(s.lastIndexOf(".") + 1).toLowerCase()) &&
      s.includes("."),
  );
export const packetDraft = z
  .strictObject({
    title: z.string().trim().min(1).max(120).refine(clean),
    files: z
      .array(
        z.strictObject({
          name,
          size: z.number().int().positive().max(maxFile),
        }),
      )
      .min(1)
      .max(12),
  })
  .refine(
    (v) =>
      v.files.reduce((n, f) => n + f.size, 0) <= maxBatch &&
      new Set(v.files.map((f) => f.name.toLowerCase())).size === v.files.length,
  );
export const packet = z
  .object({
    ...packetDraft.shape,
    id: z.uuid(),
    created_at: z.iso.datetime({ offset: true }),
    state: z.enum(["ready", "archived", "pending"]),
  })
  .refine(
    (p) => packetDraft.safeParse({ title: p.title, files: p.files }).success,
  );
export type Packet = z.infer<typeof packet>;
export function allowedPacket(p: Project | undefined, local = false) {
  return (
    !!p &&
    ["DO Code Lab", "Personal"].includes(p.area) &&
    (!p.tracking ||
      p.tracking.scope === "personal" ||
      (local && p.tracking.scope === "device"))
  );
}
export const packetCommand = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("list") }),
  z.strictObject({ op: z.literal("begin"), draft: packetDraft }),
  z.strictObject({ op: z.literal("finish"), id: z.uuid() }),
  z.strictObject({
    op: z.literal("file"),
    id: z.uuid(),
    index: z.number().int().min(0).max(11),
  }),
  z.strictObject({
    op: z.literal("archive"),
    id: z.uuid(),
    archived: z.boolean(),
  }),
]);
