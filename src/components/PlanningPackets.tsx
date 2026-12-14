"use client";
import { cloudRequest } from "@/lib/cloudRequest";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  Archive,
  ArchiveRestore,
  ChevronDown,
  Download,
  Files,
  FileText,
  Plus,
} from "lucide-react";
import { packetDraft, extensions, type Packet } from "@/lib/packets";
import "./packets.css";

const formatSize = (n: number) =>
  n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.ceil(n / 1024) + " KB";
const downloadError = "Check your connection and try again.";
type Reply = {
  packets: Packet[];
  packet: Packet;
  id: string;
  uploads: string[];
  url: string;
};
export default function PlanningPackets({
  project,
  local,
}: {
  project: string;
  local: boolean;
}) {
  const [items, set] = useState<Packet[]>(),
    [adding, open] = useState(false),
    [title, label] = useState(""),
    [files, pick] = useState<File[]>([]),
    [notice, say] = useState(""),
    [error, warn] = useState(""),
    [working, lock] = useState(false),
    [retry, reload] = useState(0);
  const [preview, view] = useState<{
    name: string;
    url?: string;
    text?: string;
  }>();
  const aborter = useRef<AbortController | null>(null);
  const call = useCallback(
    async (command: object) => {
      const upload = command instanceof FormData;
      const r = await cloudRequest(
        local
          ? "/api/tracker/packets?project=" + encodeURIComponent(project)
          : "/api/cloud",
        {
          method: "POST",
          credentials: "same-origin",
          redirect: "error",
          cache: "no-store",
          signal: aborter.current?.signal,
          headers: upload ? {} : { "content-type": "application/json" },
          body: upload
            ? command
            : JSON.stringify(
                local ? command : { action: "packets", id: project, command },
              ),
        },
      );
      if (!r.ok) throw Error((await r.json()).error || downloadError);
      return r;
    },
    [local, project],
  );
  const json = useCallback(
    async (command: object): Promise<Reply> => (await call(command)).json(),
    [call],
  );
  useEffect(() => {
    const controller = new AbortController();
    aborter.current = controller;
    json({ op: "list" })
      .then((r) => {
        if (!controller.signal.aborted) set(r.packets);
      })
      .catch((e) => {
        if (!controller.signal.aborted) warn(e.message);
      });
    return () => controller.abort();
  }, [json, retry]);
  useEffect(
    () => () => {
      if (preview?.url) URL.revokeObjectURL(preview.url);
    },
    [preview],
  );
  async function run(task: () => Promise<void>) {
    if (working) return;
    lock(true);
    warn("");
    say("");
    try {
      await task();
    } catch (e) {
      warn(e instanceof Error ? e.message : downloadError);
      say("");
    } finally {
      lock(false);
    }
  }
  function reset() {
    open(false);
    pick([]);
    label("");
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    const data = packetDraft.safeParse({
      title,
      files: files.map(({ name, size }) => ({ name, size })),
    });
    if (!data.success) {
      warn(
        "Choose a title and 1–12 supported, nonempty files with distinct names. Each can be up to 50 MB, 100 MB total.",
      );
      return;
    }
    void run(async () => {
      say("Saving packet…");
      let saved: Packet;
      if (local) {
        const form = new FormData();
        form.set("title", data.data.title);
        for (const f of files) form.append("files", f);
        saved = (await json(form)).packet;
      } else {
        const { uploads, id } = await json({ op: "begin", draft: data.data });
        for (const [i, file] of files.entries()) {
          say("Uploading " + (i + 1) + " of " + files.length + "…");
          const result = await fetch(uploads[i], {
            method: "PUT",
            credentials: "omit",
            referrerPolicy: "no-referrer",
            redirect: "error",
            headers: {
              "content-type": "application/octet-stream",
              "cache-control": "no-store",
            },
            body: file,
            signal: aborter.current?.signal,
          });
          if (!result.ok)
            throw Error(
              "Upload stopped at " +
                file.name +
                ". The packet is incomplete. Try saving again.",
            );
        }
        saved = (await json({ op: "finish", id })).packet;
      }
      set((old) => [saved, ...(old || [])]);
      reset();
      say("Packet saved");
    });
  }
  function archive(item: Packet) {
    void run(async () => {
      const archived = item.state !== "archived";
      const result = await json({ op: "archive", id: item.id, archived });
      set((prev) => prev?.map((x) => (x.id === item.id ? result.packet : x)));
      view(undefined);
      say(
        archived
          ? "Packet archived. You can restore it below."
          : "Packet restored.",
      );
    });
  }
  function read(item: Packet, index: number, show = false) {
    void run(async () => {
      const cmd = { op: "file", id: item.id, index };
      const { name, size } = item.files[index];
      say("Opening " + name + "…");
      const res = local
        ? await call(cmd)
        : await fetch((await json(cmd)).url, {
            credentials: "omit",
            redirect: "error",
            cache: "no-store",
            referrerPolicy: "no-referrer",
            signal: aborter.current?.signal,
          });
      const blob = await res.blob();
      if (!res.ok || blob.size !== size)
        throw Error("Unable to retrieve the complete file. " + downloadError);
      say("");
      if (show) {
        if (/\.pdf$/i.test(name)) {
          if ((await blob.slice(0, 5).text()) !== "%PDF-")
            throw Error("This file is not a valid PDF.");
          view({
            name,
            url: URL.createObjectURL(blob.slice(0, size, "application/pdf")),
          });
        } else view({ name, text: await blob.text() });
      } else {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      }
    });
  }
  const active = items?.filter((i) => i.state === "ready"),
    archived = items?.filter((i) => i.state === "archived");
  function row(item: Packet) {
    return (
      <details className="packetRow" key={item.id}>
        <summary>
          <FileText aria-hidden />
          <span>
            <b>{item.title}</b>
            <small>
              {item.files.length} {item.files.length === 1 ? "file" : "files"} ·{" "}
              {formatSize(item.files.reduce((n, f) => n + f.size, 0))} ·{" "}
              {new Date(item.created_at).toLocaleDateString()}
            </small>
          </span>
          <ChevronDown aria-hidden />
        </summary>
        {item.files.map(({ name, size }, i) => (
          <div className="packetFile" key={i}>
            <span>
              {name}
              <small>{formatSize(size)}</small>
            </span>
            {(/\.pdf$/i.test(name) ||
              (/\.(md|txt)$/i.test(name) && size <= 1000000)) && (
              <button
                type="button"
                disabled={working}
                onClick={() => read(item, i, true)}
              >
                View
              </button>
            )}
            <button
              type="button"
              disabled={working}
              aria-label={"Download " + name}
              title="Download"
              onClick={() => read(item, i)}
            >
              <Download aria-hidden />
            </button>
          </div>
        ))}
        <button
          className="chip"
          type="button"
          disabled={working}
          onClick={() => archive(item)}
        >
          {item.state === "ready" ? (
            <>
              <Archive aria-hidden />
              Archive packet
            </>
          ) : (
            <>
              <ArchiveRestore aria-hidden />
              Restore packet
            </>
          )}
        </button>
      </details>
    );
  }
  return (
    <div className="packets" aria-label="Planning packets" role="region">
      <div className="spread">
        <h3>
          <Files aria-hidden />
          Planning packets
        </h3>
        {!adding && (
          <button
            type="button"
            className="chip"
            onClick={() => {
              open(true);
              say("");
            }}
            disabled={working || !items}
          >
            <Plus aria-hidden />
            Add packet
          </button>
        )}
      </div>
      <small>
        {local
          ? "On this Mac only. Packets stay here when you import projects."
          : "Private cloud · Only files you choose here are uploaded."}
      </small>
      {adding && (
        <form
          className="packetForm"
          data-draft={!!(files.length || title)}
          onSubmit={submit}
        >
          <label>
            Packet title
            <input
              required
              maxLength={120}
              placeholder="Console electronics · E01"
              value={title}
              disabled={working}
              onChange={(e) => label(e.target.value)}
            />
          </label>
          <label>
            Files
            <input
              type="file"
              multiple
              required
              disabled={working}
              accept={extensions.map((x) => "." + x).join(",")}
              onChange={(e) => {
                const next = Array.from(e.target.files || []);
                pick(next);
                if (next.length && !title)
                  label(
                    next[0].name
                      .replace(/\.[^.]+$/, "")
                      .replace(/_/g, " ")
                      .slice(0, 120),
                  );
              }}
            />
          </label>
          <small>
            PDF, ZIP, Markdown, text, Office, CSV, HTML, images or WAV. Up to 12
            files, 50 MB each, 100 MB total.
          </small>
          {files.map((f) => (
            <small key={f.name + f.size}>
              {f.name} · {formatSize(f.size)}
            </small>
          ))}
          {!local && (
            <small>
              Personal documents only. Keep Mac-only, client and employer
              material off the cloud board.
            </small>
          )}
          <div className="row">
            <button
              disabled={working || !files.length || !title.trim()}
              className="lime"
            >
              {local ? "Save on Mac" : "Upload packet"}
            </button>
            <button
              type="button"
              disabled={working}
              onClick={() => {
                reset();
                warn("");
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
      {error && (
        <div role="alert">
          {error}
          {!items && (
            <button
              type="button"
              onClick={() => {
                warn("");
                reload((n) => n + 1);
              }}
            >
              Retry
            </button>
          )}
        </div>
      )}
      {notice && <small role="status">{notice}</small>}
      {!items && !error && <small>Loading packets…</small>}
      {preview && (
        <div className="packetPreview">
          <div className="spread">
            <b>{preview.name}</b>
            <button type="button" onClick={() => view(undefined)}>
              Close preview
            </button>
          </div>
          {preview.url ? (
            <>
              <a target="_blank" rel="noreferrer" href={preview.url}>
                Open PDF in new tab
              </a>
              <iframe title={preview.name} src={preview.url} />
            </>
          ) : (
            <pre>{preview.text}</pre>
          )}
        </div>
      )}
      {active?.map(row)}
      {active?.length === 0 && !adding && (
        <small>
          Keep build guides, checklists and print kits together here.
        </small>
      )}
      {!!archived?.length && (
        <details>
          <summary>Archived packets ({archived.length})</summary>
          {archived.map(row)}
        </details>
      )}
    </div>
  );
}
