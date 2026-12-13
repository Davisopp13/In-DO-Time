"use client";
import {
  useLayoutEffect,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  ArrowUpRight,
  Copy,
  Database,
  FolderOpen,
  GitBranch,
  GitFork,
  Globe,
  Link2,
  Pencil,
  Triangle,
  Cloud,
  X,
  type LucideIcon,
} from "lucide-react";
import { Mark, type createIconLoader } from "./ProjectImage";
import { type Project, types, web } from "@/lib/tracker";
import { projectLinks, repoRoot } from "@/lib/projectLinks";
import { site } from "@/lib/syncBoard";
import { modelPage } from "@/lib/modelPage";
import { readFolder, validFolder, writeFolder } from "@/lib/deviceFolder";

type Fields = Pick<Project, "links" | "site" | "link">;
type Props = {
  p: Project;
  load: ReturnType<typeof createIconLoader>;
  save: (v: Fields) => Promise<boolean>;
  error: string;
  busy: boolean;
};
function Destination({
  href,
  label,
  icon: Icon,
}: {
  href: string;
  label: string;
  icon: LucideIcon;
}) {
  if (!web(href)) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      referrerPolicy="no-referrer"
      className="destination"
    >
      <Icon aria-hidden />
      <span>
        {label}
        <small>{href.replace(/^https:\/\//, "")}</small>
      </span>
      <ArrowUpRight aria-hidden />
    </a>
  );
}

export function LinksButton(props: Props) {
  const [open, set] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        type="button"
        ref={trigger}
        className="chip"
        aria-haspopup="dialog"
        onClick={() => {
          const sheet = trigger.current?.closest("dialog");
          if (sheet) {
            const input = (name: string) =>
              sheet.querySelector<HTMLInputElement>(
                'input[name="' + name + '"]',
              )?.value;
            if (
              input("link") !== props.p.link ||
              input("site") !== props.p.site
            ) {
              window.alert(
                "Save the website or resource edits in Project details first.",
              );
              return;
            }
          }
          set(true);
        }}
      >
        <Link2 aria-hidden /> Links
      </button>
      {open && (
        <Panel
          {...props}
          exit={() => {
            set(false);
            trigger.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </>
  );
}

function Panel({
  p,
  load,
  save,
  error,
  busy,
  exit,
}: Props & { exit: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null),
    outside = useRef(false);
  const [editing, edit] = useState(false),
    [dirty, change] = useState(false),
    [pending, wait] = useState(false);
  const [folder, setFolder] = useState(""),
    [loading, loadPath] = useState(true),
    [unreadable, failed] = useState(false);
  const [notice, say] = useState(""),
    [issue, warn] = useState(""),
    [attempted, attempt] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const stored = p.links || {},
    legacy = repoRoot(p.link),
    repo = stored.repo || legacy;
  const hosting = stored.hosting || "",
    cf = hosting.startsWith("https://dash.cloudflare.com/");
  const hasLinks = !!(
    p.site ||
    p.link ||
    repo ||
    hosting ||
    stored.supabase ||
    folder
  );
  useEffect(() => {
    const d = dialog.current!,
      x = window.scrollX,
      y = window.scrollY;
    d.showModal();
    let active = true;
    readFolder(p.id)
      .then((v) => {
        if (active) setFolder(v);
      })
      .catch(() => {
        if (active) failed(true);
      })
      .finally(() => {
        if (active) loadPath(false);
      });
    return () => {
      active = false;
      d.close();
      window.scrollTo(x, y);
    };
  }, [p.id]);
  useEffect(() => {
    if (!dirty) return;
    function leave(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [dirty]);
  // Focus the editor before paint so a delayed focus cannot take the first keystroke.
  useLayoutEffect(() => {
    if (!editing) return;
    const sheet = dialog.current?.querySelector(".sheet");
    sheet?.scrollTo(0, 0);
    sheet
      ?.querySelector<HTMLInputElement>("input:enabled")
      ?.focus({ preventScroll: true });
  }, [editing]);
  function close(cancel = false) {
    if (pending || busy) return;
    if (
      dirty &&
      !window.confirm(
        "Discard unsaved link changes? Choose Cancel to keep editing.",
      )
    )
      return;
    if (cancel) {
      finish("");
      return;
    }
    dialog.current?.close();
    exit();
  }
  function finish(message: string) {
    change(false);
    edit(false);
    say(message);
    warn("");
    attempt(false);
    requestAnimationFrame(() => {
      editButton.current?.focus({ preventScroll: true });
      dialog.current?.querySelector(".sheet")?.scrollTo(0, 0);
    });
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || busy) return;
    const data = new FormData(e.currentTarget);
    const get = (name: string) => String(data.get(name) || "").trim();
    const raw = get("repo"),
      root =
        repoRoot(raw) || (!raw && get("branch") ? repoRoot(get("link")) : "");
    if (raw && !root)
      return warn(
        "Use a GitHub repository URL without a branch, query or credentials.",
      );
    const ref = get("branch");
    const result = projectLinks.safeParse({
      repo: root || undefined,
      branch: ref.startsWith(root + "/tree/")
        ? ref.slice(root.length + 6)
        : ref || undefined,
      hosting: get("hosting") || undefined,
      supabase: get("supabase") || undefined,
    });
    if (!result.success) {
      const field = result.error.issues[0]?.path[0];
      return warn(
        field === "branch"
          ? "Enter the repository and a branch name such as release/v2."
          : field === "supabase"
            ? "Use the Supabase project dashboard root without extra paths or keys."
            : "Use a Vercel project or Cloudflare Pages or Workers dashboard URL without parameters.",
      );
    }
    const live = get("site"),
      resource =
        p.type === types[2] && get("link") !== p.link
          ? modelPage(get("link")) || get("link")
          : get("link");
    if (
      !site.safeParse(live).success ||
      !site.safeParse(resource).success ||
      [live, resource].some((v) => /[\s\u0000-\u001f]/.test(v))
    )
      return warn(
        "Use public HTTPS addresses without credentials, private paths, queries or fragments.",
      );
    const path = get("folder");
    if (path && !validFolder(path))
      return warn(
        "Use the full Mac folder path beginning with /, without credentials.",
      );
    const links = Object.values(result.data).some(Boolean)
      ? result.data
      : undefined;
    const updated = { site: live, link: resource, links };
    const sync =
      live !== p.site ||
      resource !== p.link ||
      JSON.stringify(links) !== JSON.stringify(p.links);
    wait(true);
    warn("");
    attempt(false);
    try {
      if (sync) {
        attempt(true);
        if (!(await save(updated))) return;
      }
      if (path !== folder && !unreadable) {
        try {
          await writeFolder(p.id, path);
          setFolder(path);
        } catch {
          return warn(
            (sync ? "Cloud links saved. " : "") +
              "Folder could not be saved on this device. Check browser storage and sign-in.",
          );
        }
      }
      finish("Links saved");
    } finally {
      wait(false);
    }
  }
  return (
    <dialog
      className="projectLinks"
      aria-label={"Project Links for " + p.name}
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
      onPointerDown={(e) => (outside.current = e.target === dialog.current)}
      onClick={(e) => {
        if (outside.current && e.target === dialog.current) close();
        outside.current = false;
      }}
    >
      <button
        type="button"
        aria-label="Close links"
        className="close"
        onClick={() => close()}
      >
        <X />
      </button>
      <div className="sheet">
        <div className="linkHeading">
          <Mark key={p.site} p={p} load={load} />
          <div>
            <small>Project Links</small>
            <h2>{p.name}</h2>
          </div>
        </div>
        {unreadable && (
          <div className="folderBox">
            <small>
              Saved folder unavailable in this browser. Check sign-in before
              resetting it.
            </small>
            <button
              type="button"
              onClick={() => {
                if (
                  window.confirm(
                    "Remove the encrypted folder from this browser?",
                  )
                ) {
                  writeFolder(p.id, "")
                    .then(() => failed(false))
                    .catch(() => warn("Browser storage unavailable."));
                }
              }}
            >
              Reset folder
            </button>
          </div>
        )}
        {editing ? (
          <form
            className="stack"
            autoComplete="off"
            onSubmit={submit}
            onChange={() => {
              change(true);
              warn("");
            }}
          >
            <fieldset disabled={pending || busy} className="stack">
              <label>
                Mac folder · This browser only
                <input
                  name="folder"

                  disabled={unreadable}
                  defaultValue={folder}
                  placeholder="/Users/Shared/Projects/…"
                  spellCheck={false}
                  autoCapitalize="none"
                  maxLength={1024}
                />
              </label>
              <small>
                Encrypted here. Never synced. Clearing browser data removes the
                path.
              </small>
              <h3>Private cloud links</h3>
              <small>
                Use personal project URLs only. Leave fields blank to remove
                them. Never paste keys or sign-in links.
              </small>
              <label>
                GitHub repository
                <input
                  name="repo"
                  type="url"
                  defaultValue={stored.repo || ""}
                  placeholder="https://github.com/owner/repo"
                />
              </label>
              <label>
                Working or release branch
                <input
                  name="branch"
                  autoCapitalize="none"
                  spellCheck={false}
                  defaultValue={stored.branch}
                  placeholder="release/v2"
                />
              </label>
              <label>
                Hosting dashboard
                <input
                  name="hosting"
                  type="url"
                  defaultValue={hosting}
                  placeholder="Vercel or Cloudflare project URL"
                />
              </label>
              <label>
                Supabase dashboard
                <input
                  name="supabase"
                  type="url"
                  defaultValue={stored.supabase}
                  placeholder="https://supabase.com/dashboard/project/…"
                />
              </label>
              <label>
                Public website URL
                <input
                  name="site"
                  type="url"
                  defaultValue={p.site}
                  placeholder="https://"
                />
              </label>
              <small>
                Open site and automatic icons use this address. Changing it does
                not change Live Projects membership.
              </small>
              <label>
                {p.type === types[2] ? "Model page URL" : "Resource URL"}
                <input
                  name="link"
                  type="url"
                  defaultValue={p.link}
                  placeholder="https://"
                />
              </label>
              {legacy && (
                <small>
                  The existing resource also appears as a repository unless you
                  choose another.
                </small>
              )}
            </fieldset>
            {(issue || (attempted && error)) && (
              <div role="alert">{issue || error}</div>
            )}
            <div className="row">
              <button className="lime" disabled={busy || pending}>
                {pending ? "Saving…" : "Save links"}
              </button>
              <button
                className="chip"
                type="button"
                disabled={busy || pending}
                onClick={() => close(true)}
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <>
            {folder && (
              <div className="folderBox">
                <div className="row">
                  <FolderOpen aria-hidden /> <strong>Mac folder</strong>{" "}
                  <small>This browser only</small>
                </div>
                <code>{folder}</code>
                <button
                  className="lime"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(folder);
                      say("Path copied");
                    } catch {
                      say("Select the path above and copy it manually.");
                    }
                  }}
                >
                  <Copy aria-hidden />
                  Copy path
                </button>
              </div>
            )}
            <div className="destinations">
              <Destination
                href={repo}
                label="GitHub repository"
                icon={GitFork}
              />
              {repo && stored.branch && (
                <Destination
                  href={repo + "/tree/" + stored.branch}
                  label="Working branch"
                  icon={GitBranch}
                />
              )}
              <Destination
                href={hosting}
                label={cf ? "Cloudflare dashboard" : "Vercel dashboard"}
                icon={cf ? Cloud : Triangle}
              />
              <Destination
                href={stored.supabase || ""}
                label="Supabase dashboard"
                icon={Database}
              />
              <Destination href={p.site} label="Live site" icon={Globe} />
              {(!legacy || legacy !== repo) && (
                <Destination
                  href={p.link}
                  label={p.type === types[2] ? "Model page" : "Resource"}
                  icon={Link2}
                />
              )}
            </div>
            {!hasLinks && !loading && (
              <p>Keep the project’s most useful destinations here.</p>
            )}
            <div className="row">
              <button
                ref={editButton}
                className={hasLinks ? "chip" : "lime"}
                disabled={loading || busy}
                onClick={() => {
                  say("");
                  edit(true);
                }}
              >
                <Pencil aria-hidden />
                {hasLinks ? "Edit links" : "Add links"}
              </button>
              <small role="status">{notice}</small>
            </div>
            {issue && <div role="alert">{issue}</div>}
          </>
        )}
      </div>
    </dialog>
  );
}
