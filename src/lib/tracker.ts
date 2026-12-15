export const types = [
  "Websites",
  "Apps",
  "3D printing",
  "Hardware & electronics",
  "Software & tools",
  "Games",
  "Personal / other",
];
export const states = [
  "Building",
  "Testing",
  "Blocked",
  "Queued",
  "Paused",
  "Completed",
  "Waiting",
  "Printing",
];
export type Entry = {
  change?: import("./commitChange").CommitChange;
  at: string;
  source: string;
  kind: string;
  text: string;
  step?: string;
  url?: string;
  resolved?: boolean;
};
export type Plan = {
  title: string;
  steps: { label: string; done: boolean }[];
  at: string;
};
export type Project = {
  tracking?: import("./tracking").Tracking;
  links?: import("./projectLinks").ProjectLinks;
  id: string;
  name: string;
  type: string;
  area: string;
  status: string;
  live: boolean;
  site: string;
  link: string;
  last: string;
  next: string;
  history: Entry[];
  plans: Plan[];
  original?: string;
};
export type Board = {
  orders?: Record<string, string[]>;
  revision: number;
  projects: Project[];
  types: string[];
  views: { name: string; area: string; types: string[] }[];
};
export function web(s: string) {
  if (!/^https?:\/\//i.test(s)) return "";
  try {
    const u = new URL(s);
    return u.username || u.password ? "" : u.href;
  } catch {
    return "";
  }
}
export function project(
  name: string,
  type: string,
  status: string,
  last: string,
  next: string,
  source = "Davis",
): Project {
  return {
    id: crypto.randomUUID(),
    name,
    type,
    status,
    last,
    next,
    area: "Personal",
    live: false,
    site: "",
    link: "",
    plans: [],
    history: [entry("Created", last, source)],
  };
}
export function entry(kind: string, text: string, source = "Davis"): Entry {
  return { kind, text, source, at: new Date().toISOString() };
}
export function current(p: Project) {
  return p.plans[0]?.steps.find((s) => !s.done)?.label;
}
export function updateLine(p: Project, line: string) {
  const [last, ...rest] = line
    .trim()
    .split(/(?:[,.;]?\s+next(?:\s+is|:)?\s+|\s*→\s*)/i);
  if (!last.trim()) throw Error("Enter a checkpoint.");
  const status = states.find((s) =>
    last.toLowerCase().startsWith(s.toLowerCase() + ":"),
  );
  if (status) {
    if (["Waiting", "Printing"].includes(status) && p.type !== types[2])
      throw Error("Use a print project for this state.");
    p.status = status;
  }
  p.last = last.trim();
  if (rest.join(" ").trim()) p.next = rest.join(" ").trim();
  p.history.unshift(entry("Update", line));
}
export function matches(p: Project, view: string) {
  switch (view) {
    case "Live Projects":
      return p.live;
    case "Queue":
      return p.status === "Queued";
    case "3D printing":
      return p.type === types[2];
    case "Archive":
      return ["Paused", "Completed"].includes(p.status);
    case "Dashboard":
      return ["Building", "Testing", "Blocked", "Printing"].includes(p.status);
    default:
      return true;
  }
}
