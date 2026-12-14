import { cloudRequest } from "@/lib/cloudRequest";
import { useEffect, useState, useRef } from "react";
import {
  Globe,
  Smartphone,
  Box,
  Cpu,
  Terminal,
  Gamepad2,
  Folder,
} from "lucide-react";
import { Project, types } from "@/lib/tracker";
const symbols = [Globe, Smartphone, Box, Cpu, Terminal, Gamepad2, Folder];
const colors = [
  "#205987",
  "#755297",
  "#984728",
  "#12695c",
  "#3d5489",
  "#494487",
  "#536276",
];

// Shared by details and cards, discarded with the signed-in board.
export function createIconLoader() {
  const entries = new Map<string, { until: number; result: Promise<string> }>();
  let active = 0;
  const queue: Array<() => void> = [];
  return (id: string, site: string) => {
    const key = JSON.stringify([id, site]);
    const old = entries.get(key);
    if (old && old.until > Date.now()) return old.result;
    const entry = { until: Infinity, result: Promise.resolve("") };
    entry.result = (async () => {
      if (active >= 4)
        await new Promise<void>((resolve) => queue.push(resolve));
      else active++;
      try {
        const response = await cloudRequest("/api/cloud", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "icon", id, site }),
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.timeout(20000),
        });
        if (response.ok) {
          const { image } = await response.json();
          if (
            typeof image === "string" &&
            image.length < 250000 &&
            image.startsWith("data:image/webp;base64,")
          )
            return image;
        }
      } catch {
      } finally {
        const next = queue.shift();
        if (next) next();
        else active--;
      }
      return "";
    })().then((image) => {
      entry.until = Date.now() + (image ? 86400000 : 60000);
      return image;
    });
    entries.set(key, entry);
    return entry.result;
  };
}
export function Mark({
  p,
  load,
}: {
  p: Project;
  load: ReturnType<typeof createIconLoader>;
}) {
  const [image, setImage] = useState("");
  const ref = useRef<HTMLSpanElement>(null);
  const { id, site } = p;
  useEffect(() => {
    const el = ref.current;
    if (!el || !site) return;
    let alive = true;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        load(id, site).then((src) => {
          if (alive) setImage(src);
        });
      },
      { rootMargin: "160px" },
    );
    observer.observe(el);
    return () => {
      alive = false;
      observer.disconnect();
    };
  }, [load, id, site]);
  const n = types.indexOf(p.type),
    Icon = symbols[n] || Folder;
  return (
    <span
      ref={ref}
      className="mark"
      aria-hidden="true"
      style={{ background: colors[n] || colors[6] }}
    >
      {image ? (
        <img
          alt=""
          src={image}
          width={54}
          height={54}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
          onError={() => setImage("")}
        />
      ) : (
        <Icon />
      )}
    </span>
  );
}
