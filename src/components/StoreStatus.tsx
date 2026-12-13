import ReleaseCenter from "./ReleaseCenter";
import type { Project } from "../lib/tracker";
function label(v: string) {
  return v === "NONE"
    ? "No records"
    : v[0] + v.slice(1).toLowerCase().replaceAll("_", " ");
}
function stamp(s: { checked: string; failed?: string }) {
  const fmt = (v: string) =>
    new Date(v).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  return (
    <small>
      {s.failed
        ? "Check failed " + fmt(s.failed) + " · Last known "
        : "Checked "}
      <time dateTime={s.checked}>{fmt(s.checked)}</time>
    </small>
  );
}
export function StoreStatus({
  p,
  detail = false,
}: {
  p: Project;
  detail?: boolean;
}) {
  const { apple: a, play: g } = p.tracking?.stores || {};
  if (!a && !g) return <ReleaseCenter detail={detail} p={p} />;
  return (
    <section
      aria-label="Store checks"
      style={{
        display: "grid",
        gap: 5,
        marginBlock: 10,
        fontSize: "0.88rem",
        overflowWrap: "anywhere",
      }}
    >
      {a && (
        <div>
          <strong>App Store</strong> {a.data.version} · {label(a.data.store)}
          <br />
          <strong>TestFlight</strong> {a.data.build && "#" + a.data.build} ·
          Internal {label(a.data.internal)} · External {label(a.data.external)}
          <br />
          {stamp(a)}
        </div>
      )}
      {g && (
        <div>
          <strong>Google Play</strong> · {label(g.data.track)} ·{" "}
          {g.data.states.map(label).join(", ") || "No releases"}
          <br />
          {stamp(g)}
        </div>
      )}
      <ReleaseCenter detail={detail} p={p} />
      {detail && (
        <small>
          {a && "Latest iOS version and latest uploaded build. "}
          {g && "Published can include staged or halted rollouts. "}Refresh from
          Project Tracking on your Mac. Store checks leave Live unchanged.
        </small>
      )}
    </section>
  );
}
