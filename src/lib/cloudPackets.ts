import type { SupabaseClient } from "@supabase/supabase-js";
import { allowedPacket, packet, packetCommand } from "./packets";
import type { Project } from "./tracker";
import { SyncError } from "./syncStore";

export async function cloudPackets(
  db: SupabaseClient,
  owner: string,
  p: Project | undefined,
  input: unknown,
) {
  const cmd = packetCommand.safeParse(input);
  if (!cmd.success || !p || !allowedPacket(p))
    throw new SyncError(400, "Choose a personal project and supported files.");
  const request = cmd.data,
    bucket = db.storage.from("idt-planning-packets");
  const rows = () => db.from("idt_planning_packets");
  const fields = "id,title,files,state,created_at";
  const unavailable = () =>
    new SyncError(
      503,
      "Could not access the packet. Reopen Plans & Briefs to check before retrying.",
    );
  const prefix = owner + "/" + p.id + "/";
  if (request.op === "list") {
    const { data, error } = await rows()
      .select(fields)
      .eq("owner_id", owner)
      .eq("project_id", p.id)
      .neq("state", "pending")
      .order("created_at", { ascending: false });
    if (error || !data) throw unavailable();
    return { packets: data.map((r) => packet.parse(r)) };
  }
  if (request.op === "begin") {
    const { data, error } = await rows()
      .insert({ project_id: p.id, ...request.draft })
      .select("id")
      .single();
    if (error || !data) throw unavailable();
    const uploads = await Promise.all(
      request.draft.files.map(async (_, i) => {
        const result = await bucket.createSignedUploadUrl(
          prefix + data.id + "/" + i,
        );
        if (!result.data) throw unavailable();
        return result.data.signedUrl;
      }),
    );
    return { id: data.id, uploads };
  }
  const { data, error } = await rows()
    .select(fields)
    .eq("owner_id", owner)
    .eq("project_id", p.id)
    .eq("id", request.id)
    .maybeSingle();
  if (error) throw unavailable();
  if (!data) throw new SyncError(404, "Packet not found.");
  const item = packet.parse(data),
    dir = prefix + item.id;
  if (request.op === "finish") {
    if (item.state === "ready") return { packet: item };
    if (item.state !== "pending") throw unavailable();
    const list = await bucket.list(dir);
    if (
      !list.data ||
      !item.files.every((f, i) =>
        list.data.some(
          (obj) =>
            obj.name === String(i) && Number(obj.metadata?.size) === f.size,
        ),
      )
    )
      throw new SyncError(
        409,
        "Upload incomplete. Check your connection and try again.",
      );
  } else if (item.state === "pending") throw unavailable();
  if (request.op === "file") {
    const file = item.files[request.index];
    if (!file) throw new SyncError(404, "File not found.");
    const signed = await bucket.createSignedUrl(dir + "/" + request.index, 60, {
      download: true,
    });
    if (!signed.data) throw unavailable();
    return { url: signed.data.signedUrl };
  }
  const state =
    request.op === "archive" && request.archived ? "archived" : "ready";
  const result = await rows()
    .update({ state })
    .eq("owner_id", owner)
    .eq("project_id", p.id)
    .eq("id", item.id)
    .eq("state", item.state)
    .select(fields)
    .single();
  if (!result.data) throw unavailable();
  return { packet: packet.parse(result.data) };
}
