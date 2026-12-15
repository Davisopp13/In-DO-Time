import { ChevronDown, ArrowUpRight, GitCommitHorizontal } from "lucide-react";
import { repoRoot } from "../lib/projectLinks";
import type { Entry, Project } from "../lib/tracker";

const categories = {
  feature: ["🟢", "New feature"],
  improvement: ["🔵", "Improvement"],
  fix: ["🟠", "Bug fix"],
  design: ["🎨", "Design"],
  maintenance: ["⚙️", "Maintenance"],
} as const;

export function commitId(h: Entry) {
  return h.kind === "Commit" && /^Commit [a-f0-9]{12}$/.test(h.text)
    ? h.text.slice(7)
    : "";
}

export default function CommitHistory({ project: p }: { project: Project }) {
  const commits = p.history.filter(commitId);
  if (!commits.length || p.tracking?.scope === "client") return null;
  const repo = repoRoot(p.links?.repo || p.link || "");
  const row = (h: Entry) => {
    const sha = commitId(h);
    const info = h.change;
    const label = info && categories[info.category];
    return (
      <details className="commitNote" key={sha}>
        <summary>
          <span className="commitTitle">
            <span>
              {label ? (
                <>
                  <span aria-hidden="true">{label[0]}</span> {label[1]}
                </>
              ) : (
                <>
                  Commit <code>{sha}</code>
                </>
              )}
            </span>
            <time dateTime={h.at}>
              {new Date(h.at).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
              })}
            </time>
          </span>
          {info && <span className="commitText">{info.summary}</span>}
          <ChevronDown aria-hidden="true" />
        </summary>
        <div className="commitMeta">
          <small>
            <code>{sha}</code> · {h.source}
            {info && (
              <>
                {" "}
                · {info.files} {info.files === 1 ? "file" : "files"} ·{" "}
                {info.method === "local" ? "AI summary" : "File overview"}
              </>
            )}
          </small>
          {!info && <small>No summary was recorded for this commit.</small>}
          {repo && (
            <a
              className="chip"
              href={repo + "/commit/" + sha}
              target="_blank"
              rel="noopener noreferrer"
              referrerPolicy="no-referrer"
            >
              View on GitHub <ArrowUpRight aria-hidden="true" />
            </a>
          )}
        </div>
      </details>
    );
  };
  return (
    <section className="commitHistory" aria-label="Commit history">
      <h3>
        <GitCommitHorizontal aria-hidden="true" /> Commit history{" "}
        <span>{commits.length}</span>
      </h3>
      {commits.slice(0, 3).map(row)}
      {commits.length > 3 && (
        <details className="olderCommits">
          <summary>Earlier commits ({commits.length - 3})</summary>
          {commits.slice(3).map(row)}
        </details>
      )}
    </section>
  );
}
