import { z } from "zod";
import type { Board } from "./tracker";

// No store account, release name, app identifier or free text in the sync format.
const version = z.string().regex(/^\d{1,10}(?:\.\d{1,10}){0,3}$/);
const state = z.enum([
  "UNKNOWN",
  "NONE",
  "ACCEPTED",
  "DEVELOPER_REMOVED_FROM_SALE",
  "DEVELOPER_REJECTED",
  "IN_REVIEW",
  "INVALID_BINARY",
  "METADATA_REJECTED",
  "PENDING_APPLE_RELEASE",
  "PENDING_CONTRACT",
  "PENDING_DEVELOPER_RELEASE",
  "PREPARE_FOR_SUBMISSION",
  "PREORDER_READY_FOR_SALE",
  "PROCESSING_FOR_APP_STORE",
  "READY_FOR_REVIEW",
  "READY_FOR_SALE",
  "REJECTED",
  "REMOVED_FROM_SALE",
  "WAITING_FOR_EXPORT_COMPLIANCE",
  "WAITING_FOR_REVIEW",
  "REPLACED_WITH_NEW_VERSION",
  "NOT_APPLICABLE",
  "PROCESSING_FOR_DISTRIBUTION",
  "READY_FOR_DISTRIBUTION",
]);
const beta = z.enum([
  "UNKNOWN",
  "NONE",
  "PROCESSING",
  "PROCESSING_EXCEPTION",
  "MISSING_EXPORT_COMPLIANCE",
  "READY_FOR_BETA_TESTING",
  "IN_BETA_TESTING",
  "EXPIRED",
  "READY_FOR_BETA_SUBMISSION",
  "IN_EXPORT_COMPLIANCE_REVIEW",
  "WAITING_FOR_BETA_REVIEW",
  "IN_BETA_REVIEW",
  "BETA_REJECTED",
  "BETA_APPROVED",
  "NOT_APPLICABLE",
]);
const count = z.number().int().min(0).max(2147483647);
const apple = z.strictObject({
  release: z.enum(["MANUAL", "AFTER_APPROVAL", "SCHEDULED"]).optional(),
  feedback: z
    .union([
      z.strictObject({ state: z.enum(["empty", "unavailable"]) }),
      z.strictObject({
        state: z.literal("active"),
        build: version,
        version: version.optional(),
        crashes: count.optional(),
        screens: count.optional(),
      }),
    ])
    .optional(),
  store: state,
  version: version.optional(),
  build: version.optional(),
  internal: beta,
  external: beta,
});
const play = z.strictObject({
  track: z.enum(["production", "internal", "alpha", "beta"]),
  states: z
    .array(
      z.enum([
        "UNKNOWN",
        "DRAFT",
        "NOT_SENT_FOR_REVIEW",
        "IN_REVIEW",
        "APPROVED_NOT_PUBLISHED",
        "NOT_APPROVED",
        "PUBLISHED",
      ]),
    )
    .max(7),
});
const at = z.iso.datetime();
const snapshot = <T extends z.ZodType>(data: T) =>
  z.strictObject({ checked: at, data, failed: at.optional() });
export const stores = z.strictObject({
  apple: snapshot(apple).optional(),
  play: snapshot(play).optional(),
});
const common = { action: z.literal("store"), id: z.uuid(), at };
export const storeEvent = z.discriminatedUnion("provider", [
  z.strictObject({
    ...common,
    provider: z.literal("apple"),
    data: z.union([apple, z.literal("failed"), z.null()]),
  }),
  z.strictObject({
    ...common,
    provider: z.literal("play"),
    data: z.union([play, z.literal("failed"), z.null()]),
  }),
]);
export function applyStore(board: Board, e: z.infer<typeof storeEvent>) {
  const matches = board.projects.filter((p) => p.tracking?.id === e.id);
  const t = matches[0]?.tracking;
  if (matches.length !== 1 || !t || t.scope !== "personal") return "conflict";
  const prior = t.stores?.[e.provider];
  if (prior && Date.parse(prior.failed || prior.checked) >= Date.parse(e.at))
    return "duplicate";
  if (e.data === null) {
    if (!prior) return "duplicate";
    delete t.stores![e.provider];
  } else if (e.data === "failed") {
    if (!prior) return "duplicate";
    prior.failed = e.at;
  } else if (e.provider === "apple") {
    (t.stores ??= {}).apple = { checked: e.at, data: e.data };
  } else {
    (t.stores ??= {}).play = { checked: e.at, data: e.data };
  }
  return "updated";
}
