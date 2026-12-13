import { web } from "./tracker";
export function publicSite(site: string) {
  if (!web(site)) return false;
  const u = new URL(site);
  return (
    !u.search &&
    !u.hash &&
    !u.port &&
    /\.[a-z]{2,}$/i.test(u.hostname) &&
    !/(\.local|\.internal|\.localhost)$/i.test(u.hostname) &&
    !/(token|password|secret|api[_-]?key|[a-z0-9_-]{35})/i.test(u.pathname)
  );
}
