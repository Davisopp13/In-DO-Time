"use client";
import { GripVertical, ChevronUp, ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
export default function Reorder({
  label,
  index,
  count,
  busy,
  move,
}: {
  label: string;
  index: number;
  count: number;
  busy: boolean;
  move: (to: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const cancel = useRef<(() => void) | null>(null);
  const dragged = useRef(false);
  useEffect(() => () => cancel.current?.(), []);
  if (count < 2) return null;
  function place(to: number) {
    setOpen(false);
    if (!busy && to >= 0 && to < count && to !== index) move(to);
  }
  return (
    <span className="reorder">
      <button
        type="button"
        className="grip"
        aria-label={"Reorder " + label}
        aria-expanded={open}
        title="Drag to move, tap for controls or use arrow keys"
        disabled={busy}
        onClick={(e) => {
          if (!dragged.current || e.detail === 0) setOpen(!open);
          dragged.current = false;
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            cancel.current?.();
            setOpen(false);
            return;
          }
          const to = (
            {
              ArrowLeft: index - 1,
              ArrowUp: index - 1,
              ArrowRight: index + 1,
              ArrowDown: index + 1,
              Home: 0,
              End: count - 1,
            } as Record<string, number>
          )[e.key];
          if (typeof to === "number") {
            e.preventDefault();
            place(to);
          }
        }}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0 || busy) return;
          const grip = e.currentTarget,
            card = grip.closest<HTMLElement>("[data-position]")!,
            grid = card.parentElement!;
          const startX = e.clientX,
            startY = e.clientY,
            pointer = e.pointerId;
          let x = startX,
            y = startY,
            frame = 0,
            target: HTMLElement | null = null;
          const hint = document.createElement("div");
          hint.className = "dragHint";
          dragged.current = false;
          grip.setPointerCapture(pointer);
          function highlight() {
            const el = document
              .elementFromPoint(x, y)
              ?.closest<HTMLElement>("[data-position]");
            const next = el?.parentElement === grid ? el : null;
            if (target !== next) {
              target?.classList.remove("dropHere");
              target = next;
              target?.classList.add("dropHere");
            }
            hint.textContent = target
              ? "Move to " +
                (Number(target.dataset.position) + 1) +
                " of " +
                count
              : "Drop on a card";
            hint.style.left =
              Math.max(6, Math.min(innerWidth - 157, x + 12)) + "px";
            hint.style.top = Math.max(6, y - 54) + "px";
          }
          function scroll() {
            if (y < 65 || y > innerHeight - 65) {
              window.scrollBy(0, y < 65 ? -12 : 12);
              highlight();
            }
            frame = requestAnimationFrame(scroll);
          }
          function pointerMove(ev: PointerEvent) {
            if (ev.pointerId !== pointer) return;
            x = ev.clientX;
            y = ev.clientY;
            if (!dragged.current && Math.hypot(x - startX, y - startY) < 6)
              return;
            if (!dragged.current) {
              dragged.current = true;
              setOpen(false);
              card.classList.add("movingCard");
              document.body.append(hint);
              frame = requestAnimationFrame(scroll);
            }
            highlight();
          }
          function stop() {
            cancelAnimationFrame(frame);
            hint.remove();
            target?.classList.remove("dropHere");
            card.classList.remove("movingCard");
            grip.removeEventListener("pointermove", pointerMove);
            grip.removeEventListener("pointerup", end);
            grip.removeEventListener("lostpointercapture", stop);
            grip.removeEventListener("pointercancel", stop);
            window.removeEventListener("blur", stop);
            if (grip.hasPointerCapture(pointer))
              grip.releasePointerCapture(pointer);
            cancel.current = null;
          }
          function end(ev: PointerEvent) {
            if (ev.pointerId !== pointer) return;
            if (dragged.current) {
              x = ev.clientX;
              y = ev.clientY;
              highlight();
            }
            stop();
            if (dragged.current && target)
              place(Number(target.dataset.position));
          }
          cancel.current = stop;
          grip.addEventListener("pointermove", pointerMove);
          grip.addEventListener("pointerup", end);
          grip.addEventListener("lostpointercapture", stop);
          grip.addEventListener("pointercancel", stop);
          window.addEventListener("blur", stop);
        }}
      >
        <GripVertical />
      </button>
      {open && (
        <span className="moveTools">
          <button
            disabled={busy || !index}
            aria-label={"Move earlier " + label}
            onClick={() => place(index - 1)}
          >
            <ChevronUp />
          </button>
          {index + 1}/{count}
          <button
            disabled={busy || index === count - 1}
            aria-label={"Move later " + label}
            onClick={() => place(index + 1)}
          >
            <ChevronDown />
          </button>
        </span>
      )}
    </span>
  );
}
