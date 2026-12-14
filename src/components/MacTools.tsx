"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  ChevronDown,
  FolderInput,
  Laptop,
  Rocket,
  Settings2,
  ShieldCheck,
} from "lucide-react";

function useMac() {
  const [mac, setMac] = useState(false);
  useEffect(() => {
    setMac(/^Mac/.test(navigator.platform) && navigator.maxTouchPoints === 0);
  }, []);
  return mac;
}

export function LocalBoardLauncher() {
  const mac = useMac();
  return (
    <>
      {mac ? (
        <a
          className="lime"
          href="indotime-import://open"
          rel="noreferrer"
          referrerPolicy="no-referrer"
        >
          <Laptop aria-hidden /> Open local board
        </a>
      ) : (
        <p>Continue on the Mac that holds your private projects.</p>
      )}
      <p>
        {mac && "Confirm on your Mac, then keep the launcher running. "}
        On the local board, choose <b>Cloud sign-in</b> and use the same
        account. Select <b>Import from Mac</b> to review your projects. Nothing
        transfers until you confirm.
      </p>
      <details className="importHelp">
        <summary>Open manually in Finder</summary>
        <p>
          Press Shift–Command–G in Finder, enter <code>~/.in-do-time-v4</code>{" "}
          and open <b>Open In DO Time.command</b>.
        </p>
      </details>
      <p>
        Return here and reload the board after importing. Earlier briefs, images
        and activity stay on your Mac.
      </p>
    </>
  );
}

export function MacTools({
  busy,
  editing,
  onImport,
}: {
  busy: boolean;
  editing: boolean;
  onImport: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  const mac = useMac();
  useEffect(() => {
    if (!open) return;
    const closeOutside = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
    };
  }, [open]);
  return (
    <div
      ref={ref}
      className="macTools"
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.preventDefault();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        <Laptop aria-hidden /> Mac Tools <ChevronDown aria-hidden />
      </button>
      <div className="macPanel" id={id} hidden={!open}>
        <button
          type="button"
          disabled={busy || editing}
          onClick={() => {
            setOpen(false);
            onImport();
          }}
        >
          <FolderInput aria-hidden /> Import from Mac
        </button>
        {editing && <p>Finish your quick update before importing.</p>}
        {mac ? (
          <>
            <a
              href="indotime-tracker://open"
              referrerPolicy="no-referrer"
              rel="noreferrer"
            >
              <Settings2 aria-hidden /> Tracker settings
            </a>
            <a
              href="indotime-release://open"
              referrerPolicy="no-referrer"
              rel="noreferrer"
            >
              <Rocket aria-hidden /> Release Center
            </a>
            <details>
              <summary>Launcher help</summary>
              <p>
                Confirm the launch on your Mac. If nothing opens, press
                Shift–Command–G in Finder and enter{" "}
                <code>~/.in-do-time-v4</code> for Project Tracking.command or{" "}
                <code>~/Applications</code> for In DO Time Release
                Center.command.
              </p>
            </details>
          </>
        ) : (
          <p>
            Open this board on your Mac for Tracker settings and Release Center.
            You can still check release status in each app’s Overview.
          </p>
        )}
      </div>
    </div>
  );
}

export function SyncFooter() {
  return (
    <footer className="syncFooter">
      <details>
        <summary>
          <ShieldCheck aria-hidden /> Private cloud <span aria-hidden>·</span>
          <strong>What syncs?</strong> <ChevronDown aria-hidden />
        </summary>
        <p>
          Your private board stores personal projects, including plans and
          briefs and planning packets you save here. Client cards contain only project details such
          as names, verified links and commit IDs.
        </p>
        <p>
          The Mac tracker skips employer projects and keeps other local files and
          prompts on your Mac.
        </p>
      </details>
    </footer>
  );
}
