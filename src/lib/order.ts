import type { Board, Project } from "./tracker";
export const sections = ["Changes", "Blockers", "Conflicts", "Decisions"];
export const lists = [
  "Dashboard",
  "Live Projects",
  "Queue",
  "3D printing",
  "Archive",
  "Briefing",
];
export function ordered(ids: string[], saved?: string[]) {
  const remaining = new Set(ids);
  const pinned = Array.isArray(saved)
    ? saved.filter((id) => remaining.delete(id))
    : [];
  return [...pinned, ...remaining];
}
export function sequence(board: Board, view: string) {
  return ordered(
    view === "Briefing" ? sections : board.projects.map((p) => p.id),
    board.orders?.[view],
  );
}
export function sortedProjects(board: Board, view: string): Project[] {
  if (view === "Briefing") return board.projects;
  const byId = new Map(board.projects.map((p) => [p.id, p]));
  return sequence(board, view).map((id) => byId.get(id)!);
}
export function reordered(
  board: Board,
  view: string,
  visible: string[],
  from: number,
  to: number,
) {
  if (!lists.includes(view) || from === to || !visible[from] || !visible[to])
    return board;
  const full = sequence(board, view),
    allowed = new Set(visible);
  const slots = full.filter((id) => allowed.has(id));
  if (
    slots.length !== visible.length ||
    slots.some((id, i) => id !== visible[i])
  )
    return board;
  slots.splice(to, 0, slots.splice(from, 1)[0]);
  let cursor = 0;
  const next = full.map((id) => (allowed.has(id) ? slots[cursor++] : id));
  return { ...board, orders: { ...board.orders, [view]: next } };
}
export function validOrders(board: Board) {
  const ids = new Set(board.projects.map((p) => p.id));
  return (
    !board.orders ||
    Object.entries(board.orders).every(
      ([view, order]) =>
        lists.includes(view) &&
        Array.isArray(order) &&
        new Set(order).size === order.length &&
        order.every((id) =>
          view === "Briefing" ? sections.includes(id) : ids.has(id),
        ),
    )
  );
}
