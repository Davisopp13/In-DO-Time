import { useEffect, useState } from "react";
import type { Project } from "../lib/tracker";
import {
  Rocket,
  TriangleAlert,
  MessageSquare,
  ImagePlus,
  ChevronDown,
  Send,
  ShieldCheck,
} from "lucide-react";
const title = (s: string) =>
  s[0] + s.slice(1).toLowerCase().replaceAll("_", " ");
const actions = [
  [
    MessageSquare,
    "View feedback",
    "Open the app’s TestFlight page. Inspect crash submissions and screenshots privately in Apple.",
  ],
  [
    ImagePlus,
    "Update screenshots",
    "Append a PNG to an existing locale and display set. Preview it on your Mac before uploading.",
  ],
  [
    Send,
    "Submit for review",
    "Review the attached iOS build and submit only this version. Manual release must already be selected.",
  ],
  [
    Rocket,
    "Release approved version",
    "Request public distribution only for an approved version in Pending Developer Release.",
  ],
] as const;
function Handoff({ project }: { project: string }) {
  const [mac, setMac] = useState(false);
  useEffect(
    () =>
      setMac(/^Mac/.test(navigator.platform) && navigator.maxTouchPoints === 0),
    [],
  );
  return (
    <div className="rc-handoff">
      {mac ? (
        <a
          href="indotime-release://open"
          referrerPolicy="no-referrer"
          rel="noreferrer"
          className="rc-launch"
        >
          <Rocket size={16} aria-hidden />
          Open Release Center on Mac
        </a>
      ) : (
        <strong>Continue on your Mac</strong>
      )}
      <div className="rc-help">
        <ShieldCheck size={18} aria-hidden />
        <span>
          {mac
            ? "Choose the app and action on your Mac. If the launcher doesn’t open, use "
            : "Release actions require local approval. On your Mac, use "}
          Finder → Go → Home → Applications →{" "}
          <b>In DO Time Release Center.command</b>. Select {project}.
        </span>
      </div>
    </div>
  );
}
export default function ReleaseCenter({
  p,
  detail,
}: {
  p: Project;
  detail: boolean;
}) {
  const a = p.tracking?.stores?.apple;
  if (
    p.tracking?.scope === "client" ||
    p.tracking?.scope === "device" ||
    (!a && !["Apps", "Games"].includes(p.type))
  )
    return null;
  const d = a?.data,
    f = d?.feedback,
    b = f?.state === "active" ? f : null;
  const stale =
    a && (!!a.failed || Date.now() - Date.parse(a.checked) > 8 * 3600000);
  const alert = b && ((b.crashes || 0) > 0 || (b.screens || 0) > 0);
  const warn = alert ? (
    <div className="rc-alert" role="status">
      <TriangleAlert aria-hidden size={17} />
      <span>
        {stale ? "Last known · " : ""}TestFlight #{b.build} ·{" "}
        {[
          b.crashes
            ? b.crashes + " crash report" + (b.crashes === 1 ? "" : "s")
            : "",
          b.screens
            ? b.screens + " screenshot" + (b.screens === 1 ? "" : "s")
            : "",
        ]
          .filter(Boolean)
          .join(" · ")}
        <br />
        {b.crashes
          ? "Inspect crashes before submitting."
          : "Review tester feedback."}
      </span>
    </div>
  ) : null;
  if (!detail) return warn;
  return (
    <details className="rc">
      <summary>
        <Rocket size={19} aria-hidden />
        Release Center
        <ChevronDown aria-hidden size={17} />
      </summary>
      <div className="rc-body">
        {!a ? (
          <p>
            {p.tracking?.scope === "personal"
              ? "No Apple status yet. Open Project Tracking on your Mac to pair this app or check access."
              : "Sync this personal project from a coding session, then pair it in Project Tracking on your Mac."}
          </p>
        ) : (
          <>
            <small>
              {stale ? "Last known · Refresh on Mac" : "Apple · Checked"}{" "}
              {new Date(a.checked).toLocaleString()}
            </small>
            {a.failed && (
              <p>Check failed. Verify Apple access before acting.</p>
            )}
            <strong>
              iOS {d?.version || "—"} ·{" "}
              {d?.store === "NONE" ? "No version" : title(a.data.store)}
            </strong>
            <span>
              Release setting · {d?.release ? title(d.release) : "Not verified"}
            </span>
            {d?.release && d.release !== "MANUAL" && (
              <p>
                Submission blocked here. Choose manual release in App Store
                Connect first.
              </p>
            )}
            {warn}
            {b ? (
              <>
                <strong>
                  Latest active TestFlight build · {b.version} #{b.build}
                </strong>
                <div className="rc-metrics">
                  {[
                    [b.crashes, "Crash submissions"],
                    [b.screens, "Screenshot feedback"],
                  ].map(([n, label]) => (
                    <div key={label}>
                      <b>{n ?? "—"}</b>
                      <small>{label}</small>
                    </div>
                  ))}
                </div>
                <small>
                  Apple feedback submissions only. A dash means the count is
                  unavailable.
                </small>
              </>
            ) : (
              <p>
                {f?.state === "empty"
                  ? "No active TestFlight build."
                  : "Feedback unavailable. Refresh on Mac and check TestFlight access."}
              </p>
            )}
          </>
        )}
        <Handoff project={p.name} />
        {actions.map(([Icon, name, desc]) => (
          <details className="rc-action" key={name}>
            <summary>
              <Icon size={16} aria-hidden />
              {name}
              <ChevronDown size={15} aria-hidden />
            </summary>
            <p>
              {desc} Choose “{name}” in the Mac launcher.
              {name !== "View feedback"
                ? " A separate action key and Mac approval are required."
                : ""}
            </p>
          </details>
        ))}
      </div>
    </details>
  );
}
