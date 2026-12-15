"use client";
import CommitHistory, { commitId } from "./CommitHistory";
import PlanningPackets from "./PlanningPackets";
import { allowedPacket } from "@/lib/packets";
import { MacTools, SyncFooter } from "./MacTools";
import { StoreStatus } from "./StoreStatus";
import { useEffect, useState, useRef, FormEvent, ReactNode } from "react";
import { LinksButton } from "./ProjectLinks";
import Reorder from "./Reorder";
import { sequence, sortedProjects, reordered, sections } from "@/lib/order";
import Image from "next/image";
import {
  ArrowUpRight,
  ArrowRight,
  Plus,
  Printer,
  ChevronUp,
  ChevronDown,
  Layers,
  Globe,
  Inbox,
  Archive,
  Newspaper,
  X,
  Check,
  SlidersHorizontal,
  Lock,
  Gamepad2,
  Smartphone,
  Box,
  Folder,
  PenLine,
} from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  Board,
  Project,
  types,
  states,
  web,
  entry,
  project,
  current,
  updateLine,
  matches,
} from "@/lib/tracker";
import { ProjectFields } from "@/components/ProjectFields";
import { modelPage } from "@/lib/modelPage";
import { Mark, createIconLoader } from "@/components/ProjectImage";
import "@/app/board.css";

const nav = [
  "Dashboard",
  "Live Projects",
  "Queue",
  "3D printing",
  "Briefing",
  "Archive",
];
const icons = [Layers, Globe, Inbox, Printer, Newspaper, Archive];
const tabs = ["Overview", "Plans & Briefs", "Activity"];
const date = (s: string) =>
  new Date(s).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
function external(url: string, label: string, primary = false) {
  return web(url) ? (
    <a
      className={primary ? "lime" : "chip"}
      href={web(url)}
      target="_blank"
      rel="noopener noreferrer"
      referrerPolicy="no-referrer"
    >
      {label} <ArrowUpRight />
    </a>
  ) : null;
}
function Dialog({
  close,
  children,
}: {
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const outside = useRef(false);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onPointerDown={(e) => {
        outside.current = e.target === ref.current;
      }}
      onClick={(e) => {
        if (outside.current && e.target === ref.current) close();
        outside.current = false;
      }}
    >
      <button aria-label="Close" className="close" onClick={close}>
        <X />
      </button>
      <div className="sheet">{children}</div>
    </dialog>
  );
}
const short = ["Dashboard", "Live", "Queue", "Prints", "Briefing", "Archive"];
const count = (n: number, word: string) =>
  n + " " + word + (n === 1 ? "" : "s");
function fields(e: FormEvent<HTMLFormElement>) {
  e.preventDefault();
  return (key: string) =>
    String(new FormData(e.currentTarget).get(key) || "").trim();
}
export default function BoardView({
  cloud,
}: {
  cloud: {
    initial: Board;
    startImport: (board: Board) => void;
    receipt: string;
    save: (board: Board) => Promise<Board>;
    logout: () => void;
  };
}) {
  const [loadIcon] = useState(createIconLoader);
  const [board, set] = useState<Board>(cloud.initial),
    [error, setError] = useState(""),
    [failed, fail] = useState(false),
    [busy, lock] = useState(false);
  const err = (message: string) => {
    fail(false);
    setError(message);
  };
  const [view, go] = useState(nav[0]),
    [area, filter] = useState(""),
    [chosen, choose] = useState<string[]>([]),
    [filters, expand] = useState(false);
  const [modal, open] = useState(""),
    [tab, show] = useState(tabs[0]),
    [line, type] = useState(""),
    [note, say] = useState("");
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const status = () => setOffline(!navigator.onLine);
    status();
    window.addEventListener("offline", status);
    window.addEventListener("online", status);
    return () => {
      window.removeEventListener("offline", status);
      window.removeEventListener("online", status);
    };
  }, []);
  useEffect(() => {
    if (!note || busy) return;
    const timer = setTimeout(() => say(""), 4000);
    return () => clearTimeout(timer);
  }, [note, busy]);
  const b = board;
  const selected = b.projects.find((p) => p.id === modal);
  const list = sortedProjects(b, view).filter(
    (p) =>
      (!area || p.area === area) &&
      (!chosen.length || chosen.includes(p.type)) &&
      matches(p, view),
  );
  const printing = view === nav[3];
  // Keep unsaved text only in the mounted form. A session lock still clears it.
  const entryForm = useRef<HTMLFormElement>(null);
  function hasDraft() {
    if (document.querySelector('.packetForm[data-draft="true"]')) return true;
    const form = entryForm.current;
    if (!form) return false;
    const data = new FormData(form);
    return !!(data.get("text") || data.get("url"));
  }
  useEffect(() => {
    if (!modal) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (!hasDraft()) return;
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [modal]);
  function canLeaveEntry() {
    if (!hasDraft()) return true;
    if (busy) return false;
    return window.confirm(
      tab === tabs[1]
        ? "Discard unsaved brief or packet changes? Choose Cancel to keep editing."
        : "Discard this unsaved activity entry? Choose Cancel to keep editing.",
    );
  }
  function close() {
    if (!canLeaveEntry()) return;
    open("");
    err("");
  }
  function detail(p: Project, t = tabs[0]) {
    show(t);
    open(p.id);
    err("");
  }
  async function save(next: Board, message = "Saved", done?: () => void) {
    if (busy) return false;
    lock(true);
    err("");
    say("");
    try {
      set(await cloud.save(next));
      say(message);
      done?.();
      return true;
    } catch (e) {
      setError((e as Error).message);
      fail(true);
      return false;
    } finally {
      lock(false);
    }
  }
  function edit(
    p: Project,
    change: (copy: Project) => void,
    done?: () => void,
  ) {
    if (p.tracking?.scope === "client")
      return err("Client cards accept verified project metadata only.");
    const copy = structuredClone(p);
    try {
      change(copy);
    } catch (e) {
      err((e as Error).message);
      return;
    }
    return save(
      { ...b, projects: b.projects.map((x) => (x.id === p.id ? copy : x)) },
      "Saved",
      done,
    );
  }
  function reposition(index: number, to: number) {
    const visible =
      view === "Briefing" ? sequence(b, view) : list.map((p) => p.id);
    const next = reordered(b, view, visible, index, to);
    if (next !== b)
      void save(
        next,
        "Order saved · position " + (to + 1) + " of " + visible.length,
      );
  }
  function quick(e: FormEvent) {
    e.preventDefault();
    const p = [...b.projects]
      .sort((a, b) => b.name.length - a.name.length)
      .find((p) =>
        line
          .trim()
          .toLowerCase()
          .startsWith(p.name.toLowerCase() + ":"),
      );
    const rest = [line.trim().slice((p?.name.length || 0) + 1)];
    if (!p || !rest.join(":").trim())
      return err(
        "Use the full project name followed by a colon and your update.",
      );
    edit(
      p,
      (q) => updateLine(q, rest.join(":").trim()),
      () => {
        type("");
        say(p.name + " updated");
      },
    );
  }
  const warning = error && (
    <div role="alert" className="warning">
      <span>
        {error}
        {failed && " Copy any unsaved text before reloading."}
      </span>
      {failed && (
        <button className="chip" onClick={() => location.reload()}>
          Reload
        </button>
      )}
      <button aria-label="Dismiss message" onClick={() => err("")}>
        <X />
      </button>
    </div>
  );
  const toast = (busy || note) && (
    <div role="status" className="toast">
      {busy ? "Saving…" : note}
    </div>
  );
  const filtered = chosen.length > 0 || !!area;
  function reset() {
    choose([]);
    filter("");
  }
  function form(p?: Project) {
    const print = p ? p.type === types[2] : printing || chosen[0] === types[2];
    return (
      <form
        className="stack"
        onSubmit={(e) => {
          const get = fields(e);
          const name = get("name"),
            status = get("status"),
            site = get("site"),
            link =
              get("type") === types[2]
                ? modelPage(get("link")) || get("link")
                : get("link"),
            last = get("last"),
            next = get("next");
          if (
            !name ||
            !last ||
            !next ||
            b.projects.some(
              (x) =>
                x.id !== p?.id && x.name.toLowerCase() === name.toLowerCase(),
            )
          )
            return err("Use a unique name, checkpoint and next step.");
          if ((site && !web(site)) || (link && !web(link)))
            return err("Use a full http or https URL without credentials.");
          if (
            ["Waiting", "Printing"].includes(status) &&
            get("type") !== types[2]
          )
            return err("Choose 3D printing for Waiting or Printing.");
          const values = {
            name,
            status,
            site,
            link,
            last,
            next,
            type: get("type"),
            area: get("area"),
            live: !!get("live"),
          };
          if (p)
            edit(
              p,
              (q) => {
                Object.assign(q, values);
                q.history.unshift(
                  entry("Revision", status + " · " + last + " → " + next),
                );
              },
              close,
            );
          else
            save(
              {
                ...b,
                projects: [
                  ...b.projects,
                  {
                    ...project(name, values.type, status, last, next),
                    ...values,
                  },
                ],
              },
              "Project added",
              () => {
                if (values.type === types[2]) {
                  go(nav[3]);
                  choose([]);
                  filter("");
                }
                close();
              },
            );
        }}
      >
        <ProjectFields
          p={p}
          initial={p?.type || (print ? types[2] : chosen[0] || b.types[0])}
          available={b.types}
          area={area}
        />
        <label>
          Status
          <select
            name="status"
            defaultValue={
              p?.status ||
              (print ? "Waiting" : view === "Queue" ? "Queued" : "Building")
            }
          >
            {states.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          Checkpoint
          <input
            required
            name="last"
            defaultValue={p?.last ?? (print ? "Added to print queue" : "")}
          />
        </label>
        <label>
          Next step
          <input
            required
            name="next"
            defaultValue={p?.next ?? (print ? "Review print preparation" : "")}
          />
        </label>
        <label>
          <input
            name="live"
            type="checkbox"
            defaultChecked={p?.live ?? view === nav[1]}
          />{" "}
          Listed in Live Projects
        </label>
        <label>
          Public website URL
          <input
            key={p?.site}
            name="site"
            placeholder="https://"
            defaultValue={p?.site}
          />
        </label>
        <small>
          The board checks the public site for its app icon after saving. Use
          personal details only. Client tracking is limited to verified project
          metadata. Keep employer work outside this board.
        </small>
        <button disabled={busy} className="lime">
          {p ? "Save changes" : "Add project"}
        </button>
      </form>
    );
  }
  function history(p: Project, briefs = false) {
    return p.history.map((h, i) =>
      (briefs && h.kind !== "Brief") || commitId(h) ? null : (
        <section key={i}>
          <small>
            {h.kind} · {date(h.at)} · {h.source} {h.step && " · " + h.step}
          </small>
          <p className="pre">{h.text}</p>
          {h.url && external(h.url, "Open link")}
          {h.kind === "Conflict" &&
            (h.resolved ? (
              "Reviewed"
            ) : (
              <button
                className="chip"
                onClick={() =>
                  edit(p, (q) => {
                    q.history[i].resolved = true;
                    q.history.unshift(
                      entry(
                        "Decision",
                        "Reviewed report and kept the board version.",
                      ),
                    );
                  })
                }
              >
                Keep board version
              </button>
            ))}
        </section>
      ),
    );
  }
  function plans(p: Project) {
    return (
      <>
        {allowedPacket(p) && (
          <PlanningPackets key={p.id} project={p.id} local={false} />
        )}
        {p.plans.map((plan, i) => (
          <section key={plan.at}>
            <small>
              {i ? "Previous" : "Current"} · v{p.plans.length - i} ·{" "}
              {date(plan.at)}
            </small>
            <h3>{plan.title}</h3>
            {plan.steps.map((s, j) => (
              <label key={j}>
                <input
                  type="checkbox"
                  disabled={!!i || busy}
                  checked={s.done}
                  onChange={() =>
                    edit(p, (q) => {
                      q.plans[0].steps[j].done = !s.done;
                      q.next = current(q) || "Review completed milestones";
                      q.last = (s.done ? "Reopened " : "Finished ") + s.label;
                      q.history.unshift(entry("Milestone", q.last));
                    })
                  }
                />{" "}
                {s.label}{" "}
                {!s.done && !i && (
                  <strong>
                    {plan.steps.filter((x) => !x.done).indexOf(s) === 0
                      ? " · Current"
                      : plan.steps.filter((x) => !x.done).indexOf(s) === 1
                        ? " · Next"
                        : ""}
                  </strong>
                )}
              </label>
            ))}
          </section>
        ))}
        <details>
          <summary>{p.plans.length ? "Revise plan" : "Create plan"}</summary>
          <form
            className="stack"
            onSubmit={(e) => {
              const f = e.currentTarget,
                g = fields(e),
                title = g("title"),
                labels = g("steps")
                  .split("\n")
                  .map((x) => x.trim())
                  .filter(Boolean);
              if (
                !title ||
                !labels.length ||
                new Set(labels).size !== labels.length
              )
                return err("Enter a title and distinct steps.");
              edit(
                p,
                (q) => {
                  const steps = labels.map((label) => ({
                    label,
                    done:
                      p.plans[0]?.steps.some(
                        (s) => s.label === label && s.done,
                      ) || false,
                  }));
                  q.plans.unshift({
                    title,
                    steps,
                    at: new Date().toISOString(),
                  });
                  q.next = current(q) || "Review completed milestones";
                  q.history.unshift(
                    entry("Plan", title + " · v" + q.plans.length),
                  );
                },
                () => {
                  f.closest("details")!.open = false;
                },
              );
            }}
          >
            <input
              name="title"
              required
              placeholder="Plan title"
              defaultValue={p.plans[0]?.title}
            />
            <textarea
              name="steps"
              required
              placeholder="One milestone per line"
              defaultValue={p.plans[0]?.steps.map((x) => x.label).join("\n")}
            />
            <button className="lime">Save version</button>
          </form>
        </details>
        <h3>Originals & briefs</h3>
        {p.history.some((h) => h.kind === "Brief") ? (
          history(p, true)
        ) : (
          <small>No briefs saved yet. Add one below.</small>
        )}
      </>
    );
  }
  function linksButton(p: Project) {
    return (
      <LinksButton
        p={p}
        load={loadIcon}
        busy={busy}
        error={error}
        save={(values) =>
          save(
            {
              ...b,
              projects: b.projects.map((item) =>
                item.id === p.id ? { ...item, ...values } : item,
              ),
            },
            "Links saved",
          )
        }
      />
    );
  }
  function details(p: Project) {
    if (p.tracking?.scope === "client")
      return (
        <>
          <small>Client · DO Code Lab</small>
          <h2>{p.name}</h2>
          <p>
            Project metadata only. No files, messages, briefs or client records.
          </p>
          {external(p.site, "Open site", true)}
          {external(p.links?.repo || "", "GitHub repository")}
          {p.links?.repo &&
            p.links.branch &&
            external(p.links.repo + "/tree/" + p.links.branch, p.links.branch)}
          {external(p.links?.hosting || "", "Hosting dashboard")}
          {external(p.links?.supabase || "", "Supabase dashboard")}
          <h3>Activity</h3>
          {p.history.map((h, i) => (
            <div key={i}>
              <small>
                {date(h.at)} · {h.source}
              </small>
              {h.text}
            </div>
          ))}
        </>
      );

    return (
      <>
        <small>
          {p.area} / {p.type}
        </small>
        <div className="row">
          <Mark key={p.site} p={p} load={loadIcon} />
          <h2>{p.name}</h2>
        </div>
        <div className="row tabs">
          {tabs.map((t) => (
            <button
              key={t}
              aria-pressed={tab === t}
              onClick={() => {
                if (t !== tab && canLeaveEntry()) show(t);
              }}
            >
              {t}
            </button>
          ))}
        </div>
        {tab === tabs[0] ? (
          <>
            <p>{p.last}</p>
            <StoreStatus p={p} detail />
            <button className="next" onClick={() => show(tabs[1])}>
              <small>RESUME</small>
              <span>
                {p.next || current(p)} <ArrowRight />
              </span>
            </button>
            <div className="row">
              {external(p.site, "Open site", true)}
              {linksButton(p)}
            </div>
            <form
              onSubmit={(e) => {
                const g = fields(e);
                edit(p, (q) => updateLine(q, g("line")), close);
              }}
              className="row"
            >
              <input
                aria-label="Checkpoint update"
                name="line"
                required
                placeholder="Checkpoint, next is …"
              />
              <button className="lime">Update</button>
            </form>
            <h3 className="divide">Project details</h3>
            {form(p)}
          </>
        ) : (
          <>
            {tab === tabs[1] && plans(p)}
            <form
              key={tab}
              ref={entryForm}
              autoComplete="off"
              className="stack"
              onSubmit={(e) => {
                const f = e.currentTarget,
                  g = fields(e),
                  url = g("url"),
                  text = g("text"),
                  kind = g("kind");
                if ((!text && !url) || (url && !web(url)))
                  return err("Add text or a valid web link.");
                edit(
                  p,
                  (q) =>
                    q.history.unshift({
                      ...entry(kind, text || (cloud ? "Public resource" : url)),
                      url,
                      step: current(q),
                    }),
                  () => f.reset(),
                );
              }}
            >
              {tab === tabs[1] ? (
                <input type="hidden" name="kind" value="Brief" />
              ) : (
                <select name="kind">
                  <option>Decision</option>
                  <option>Evidence</option>
                  <option>Note</option>
                </select>
              )}
              <textarea
                name="text"
                readOnly={busy}
                placeholder={
                  tab === tabs[1] ? "Write or paste a brief" : "What happened?"
                }
              />
              <input
                name="url"
                readOnly={busy}
                placeholder="Optional https:// link"
              />
              <button disabled={busy} className="lime">
                {tab === tabs[1] ? "Save brief" : "Add entry"}
              </button>
            </form>
            {tab === tabs[2] && (
              <>
                <CommitHistory project={p} />
                {history(p)}
              </>
            )}
          </>
        )}
      </>
    );
  }
  function card(p: Project, i: number) {
    const Icon =
      p.type === types[2]
        ? Printer
        : p.type === "Games"
          ? Gamepad2
          : p.type === "Apps"
            ? Smartphone
            : p.type === "Websites"
              ? Globe
              : p.type === types[3]
                ? Box
                : Folder;
    const h =
        p.history.find((x) =>
          [
            "Update",
            "Created",
            "Revision",
            "Milestone",
            "Print",
            "Report",
            "Commit",
            "Tracking",
          ].includes(x.kind),
        ) || p.history[0],
      steps = p.plans[0]?.steps;
    return (
      <article className="pane" key={p.id} data-position={i}>
        <div className="spread">
          <div className="orderTitle">
            <Reorder
              label={p.name}
              index={i}
              count={list.length}
              busy={busy}
              move={(to) => reposition(i, to)}
            />
            <small>
              <Icon />{" "}
              {p.tracking?.scope === "client"
                ? "Client · "
                : p.tracking?.scope === "device"
                  ? "Mac only · "
                  : ""}
              {p.tracking &&
              p.tracking.scope !== "device" &&
              !p.site &&
              !p.links?.hosting &&
              !p.links?.supabase
                ? "Local · "
                : ""}
              {p.type}
            </small>
          </div>
          <span className={"status " + p.status}>{p.status}</span>
        </div>
        <h2 className="projectTitle">
          <button onClick={() => detail(p)}>
            <Mark key={p.site} p={p} load={loadIcon} />
            <span>{p.name}</span>
          </button>
        </h2>
        <p>{p.last}</p>
        <StoreStatus p={p} />
        <button className="next" onClick={() => detail(p, tabs[1])}>
          <small>NEXT STEP</small>
          <span>
            {p.next} <ArrowRight />
          </span>
        </button>
        {steps && (
          <button className="progress" onClick={() => detail(p, tabs[1])}>
            <Check /> {steps.filter((x) => x.done).length} of {steps.length}{" "}
            milestones
          </button>
        )}
        {p.history.some((h) => h.kind === "Conflict" && !h.resolved) && (
          <button className="chip" onClick={() => detail(p, tabs[2])}>
            Review conflict
          </button>
        )}
        {printing && (
          <>
            {p.original && <small>Imported as {p.original}</small>}
            <select
              aria-label={"Print state for " + p.name}
              value={p.status}
              onChange={(e) =>
                edit(p, (q) => {
                  q.status = e.target.value;
                  q.last = q.status;
                  q.next =
                    q.status === "Printing"
                      ? "Check the print"
                      : q.status === "Completed"
                        ? "Review the finished print"
                        : "Review print preparation";
                  q.history.unshift(entry("Print", q.status));
                })
              }
            >
              {Array.from(
                new Set(["Waiting", "Printing", "Completed", p.status]),
              ).map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </>
        )}
        {(printing || view === "Queue") && (
          <div className="row">
            <small>
              #{i + 1} of {list.length}
            </small>
            <button
              disabled={!i}
              aria-label={"Move " + p.name + " up"}
              onClick={() => reposition(i, i - 1)}
            >
              <ChevronUp />
            </button>
            <button
              aria-label={"Move " + p.name + " down"}
              disabled={i === list.length - 1}
              onClick={() => reposition(i, i + 1)}
            >
              <ChevronDown />
            </button>
          </div>
        )}
        <div className="row actions">
          {external(p.site, "Open site", true)}
          {p.tracking?.scope !== "client" &&
            !web(p.site) &&
            (view === "Live Projects" || view === "Queue") && (
              <button className="chip" onClick={() => detail(p)}>
                Add site URL
              </button>
            )}
          {p.tracking?.scope === "client" ? (
            <button className="chip" onClick={() => detail(p)}>
              Links
            </button>
          ) : (
            linksButton(p)
          )}
        </div>
        <footer>
          <small>
            {date(h.at)} · {h.source}
          </small>
          <button
            aria-label={
              (p.tracking?.scope === "client" ? "Activity " : "Update ") +
              p.name
            }
            onClick={() => detail(p)}
          >
            <PenLine /> {p.tracking?.scope === "client" ? "Activity" : "Update"}
          </button>
        </footer>
      </article>
    );
  }
  return (
    <div className="desk">
      {offline && (
        <div role="alert">Offline · Check your connection before retrying.</div>
      )}
      <header>
        <Image
          src="/In_DO_Time_Logo.png"
          width={170}
          height={54}
          alt="In DO Time"
          priority
          unoptimized
        />
        <nav aria-label="Views">
          {nav.map((t, i) => {
            const I = icons[i];
            return (
              <button
                key={t}
                aria-pressed={view === t}
                onClick={() => {
                  go(t);
                  say("");
                  if (t === nav[3]) reset();
                  if (view !== t) window.scrollTo(0, 0);
                }}
              >
                <I />
                <span className="wide">{t}</span>
                <span className="narrow">{short[i]}</span>
              </button>
            );
          })}
        </nav>
        <ThemeToggle />
      </header>
      <div className="hero spread">
        <div>
          <small>
            <Lock /> PRIVATE CLOUD · REV {b.revision}{" "}
            <button onClick={cloud.logout}>Sign out</button>
          </small>
          <div className="row heading">
            <h1>{view}</h1>
            <button
              className="connect"
              disabled={busy}
              onClick={() => location.reload()}
            >
              Reload cloud
            </button>
          </div>
        </div>
        <div className="row heroActions">
          <MacTools
            busy={busy}
            editing={!!line.trim()}
            onImport={() => cloud.startImport(b)}
          />
          <button className="lime" onClick={() => open("create")}>
            <Plus />
            {printing ? "Add print" : "New project"}
          </button>
        </div>
      </div>
      {cloud?.receipt && (
        <p role="status" className="syncNotice">
          {cloud.receipt}
        </p>
      )}
      <form className="quick pane" onSubmit={quick}>
        <PenLine />
        <input
          aria-label="Quick update"
          list="names"
          placeholder="Project name: checkpoint, next is …"
          value={line}
          onChange={(e) => type(e.target.value)}
        />
        <datalist id="names">
          {b.projects.map((p) => (
            <option key={p.id} value={p.name + ": "} />
          ))}
        </datalist>
        <button className="lime" disabled={busy} aria-label="Update">
          <span className="wide">Update</span> <ArrowRight />
        </button>
      </form>
      <div className="spread toolbar">
        <div className="row">
          <button
            aria-pressed={filters || !!chosen.length}
            onClick={() => expand(!filters)}
          >
            <SlidersHorizontal />
            {chosen.join(", ") || "All types"}
          </button>
          <select
            aria-label="Area"
            value={area}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">All areas</option>
            <option>Personal</option>
            <option>DO Code Lab</option>
          </select>
          <select
            aria-label="Saved views"
            value=""
            onChange={(e) => {
              const v = b.views[+e.target.value];
              choose(v.types);
              filter(v.area);
            }}
          >
            <option value="" disabled>
              Saved views
            </option>
            {b.views.map((v, i) => (
              <option key={i} value={i}>
                {v.name}
              </option>
            ))}
          </select>
          {filtered && <button onClick={reset}>Clear</button>}
        </div>
        <small>
          {view === "Briefing"
            ? count(list.length, "project") + " reviewed"
            : count(list.length, printing ? "print" : "project")}
        </small>
      </div>
      {filters && (
        <div className="pane stack">
          <div className="row">
            {b.types.map((t) => (
              <button
                key={t}
                aria-pressed={chosen.includes(t)}
                onClick={() =>
                  choose(
                    chosen.includes(t)
                      ? chosen.filter((x) => x !== t)
                      : [...chosen, t],
                  )
                }
              >
                {t}
              </button>
            ))}
          </div>
          <div className="row">
            {["Add type", "Save view"].map((t, i) => (
              <form
                key={t}
                className="row inline"
                onSubmit={(e) => {
                  const f = e.currentTarget,
                    name = fields(e)("name");
                  if (!name) return;
                  if (
                    b.types.includes(name) ||
                    b.views.some((v) => v.name === name)
                  )
                    return err(
                      "“" + name + "” is already used. Choose another name.",
                    );
                  if (i && !filtered)
                    return err("Choose a type or area before saving a view.");
                  save(
                    i
                      ? {
                          ...b,
                          views: [...b.views, { name, area, types: chosen }],
                        }
                      : { ...b, types: [...b.types, name] },
                    "Saved",
                    () => f.reset(),
                  );
                }}
              >
                <input
                  name="name"
                  aria-label={i ? "View name" : "Custom type"}
                  placeholder={i ? "View name" : "Custom type"}
                  required
                />
                <button className="chip">{t}</button>
              </form>
            ))}
          </div>
        </div>
      )}
      {!modal && warning}
      {!list.length ? (
        <div className="pane empty">
          <p>
            {filtered
              ? "No projects match these filters in " + view + "."
              : "Nothing in " + view + " yet."}
          </p>
          {filtered ? (
            <button className="chip" onClick={reset}>
              Clear filters
            </button>
          ) : (
            <button className="chip" onClick={() => open("create")}>
              <Plus />
              {printing ? "Add print" : "New project"}
            </button>
          )}
        </div>
      ) : view === "Briefing" ? (
        <div className="grid4">
          {sequence(b, view).map((title, index) => {
            const i = sections.indexOf(title);
            const items = list
              .flatMap((p) =>
                p.history
                  .filter((h, j) =>
                    i === 0
                      ? j < 3
                      : i === 1
                        ? p.status === "Blocked" && j === 0
                        : i === 2
                          ? h.kind === "Conflict" && !h.resolved
                          : h.kind === "Decision",
                  )
                  .map((h) => ({ h, p })),
              )
              .sort((a, b) => b.h.at.localeCompare(a.h.at));
            return (
              <article className="pane" key={title} data-position={index}>
                <div className="orderTitle">
                  <Reorder
                    label={title}
                    index={index}
                    count={sections.length}
                    busy={busy}
                    move={(to) => reposition(index, to)}
                  />
                  <h2>
                    {title} · {items.length}
                  </h2>
                </div>
                {items.map(({ h, p }, j) => (
                  <section key={j}>
                    <button onClick={() => detail(p, tabs[2])}>
                      {p.name} <ArrowRight />
                    </button>
                    <p>{i === 1 ? p.last : h.change?.summary || h.text}</p>
                    <small>
                      {date(h.at)} · {h.source}
                    </small>
                  </section>
                ))}
              </article>
            );
          })}
        </div>
      ) : (
        <div className="grid4">{list.map(card)}</div>
      )}
      <SyncFooter />
      {modal && (
        <Dialog close={close}>
          {selected ? (
            details(selected)
          ) : (
            <>
              <h2>{printing ? "Add print" : "New project"}</h2>
              {form()}
            </>
          )}
          {warning}
          {toast}
        </Dialog>
      )}
      {!modal && toast}
    </div>
  );
}
