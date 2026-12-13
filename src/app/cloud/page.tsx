"use client";
import { useEffect, useState } from "react";
import type { Board } from "@/lib/tracker";

import BoardView from "@/components/BoardView";
import Image from "next/image";
import "../board.css";

type Remote = { board: Board | null; local: boolean; expires: number };
class Failure extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
async function call<T>(data: object, url = "/api/cloud"): Promise<T> {
  const r = await fetch(url, {
    method: "POST",
    cache: "no-store",
    credentials: "same-origin",
    redirect: "error",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(data),
  });
  const json = await r.json();
  if (!r.ok) throw new Failure(r.status, json.error || "Access unavailable.");
  return json;
}
function sessionLost(e: unknown) {
  return e instanceof Failure && [401, 403].includes(e.status);
}
const eventName = "idt-cloud-lock";
export default function Cloud() {
  const [importing, showImport] = useState(false),
    [receipt, setReceipt] = useState("");
  const [offline, retry] = useState(false);
  const [remote, set] = useState<Remote>(),
    [confirm, agree] = useState(false),
    [error, warn] = useState(""),
    [busy, wait] = useState(true),
    [locked, lock] = useState(false);
  useEffect(() => {
    let dead = false;
    if ("serviceWorker" in navigator)
      void navigator.serviceWorker
        .register("/sw.js", { updateViaCache: "none" })
        .catch(() => {});
    const clear = () => {
      dead = true;
      set(undefined);
      agree(false);
      warn("");
      wait(false);
      lock(true);
    };
    const bus = new BroadcastChannel(eventName);
    bus.onmessage = clear;
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload();
    };
    window.addEventListener("pagehide", clear);
    window.addEventListener("pageshow", restore);
    call<Remote>({ action: "read" })
      .then((r) => {
        if (!dead) set(r);
      })
      .catch((e) => {
        if (!dead && e.status !== 401) warn(e.message);
      })
      .finally(() => {
        if (!dead) wait(false);
      });
    return () => {
      dead = true;
      bus.close();
      window.removeEventListener("pagehide", clear);
      window.removeEventListener("pageshow", restore);
    };
  }, []);
  useEffect(() => {
    if (!remote?.expires) return;
    const expire = () => {
      if (Date.now() >= remote.expires) {
        showImport(false);
        setReceipt("");
        set(undefined);
        agree(false);
        warn("Session expired. Sign in again to load the saved board.");
      }
    };
    const timer = setTimeout(
      expire,
      Math.max(0, remote.expires - Date.now() + 1),
    );
    document.addEventListener("visibilitychange", expire);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", expire);
    };
  }, [remote]);
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    wait(true);
    warn("");
    try {
      await fn();
    } catch (e) {
      if (sessionLost(e)) {
        showImport(false);
        setReceipt("");
        set(undefined);
        agree(false);
      }
      warn(
        e instanceof Failure
          ? e.message
          : "Connection interrupted. Reload before retrying.",
      );
    } finally {
      wait(false);
    }
  }
  async function logout() {
    lock(true);
    wait(true);
    set(undefined);
    agree(false);
    warn("");
    const bus = new BroadcastChannel(eventName);
    bus.postMessage("lock");
    bus.close();
    try {
      const r = await call<{ revoked: boolean }>({ action: "logout" });
      retry(false);
      if (!r.revoked)
        warn(
          "This browser was cleared. Server revocation could not be confirmed.",
        );
    } catch {
      retry(true);
      warn(
        "Screen locked. Reconnect and retry sign-out to clear the session cookie.",
      );
    } finally {
      wait(false);
    }
  }
  async function save(board: Board) {
    try {
      const r = await call<Remote>({ action: "save", board });
      if (!r.board) throw new Error("Cloud save unavailable.");
      return r.board;
    } catch (e) {
      if (sessionLost(e)) {
        showImport(false);
        setReceipt("");
        set(undefined);
        warn("Session ended. Sign in again to reload your saved board.");
      }
      throw e;
    }
  }
  function resetReview() {
    agree(false);
    warn("");
  }
  if (!locked && remote?.board && !importing)
    return (
      <BoardView
        cloud={{
          initial: remote.board,
          save,
          logout,
          receipt,
          startImport: (board) => {
            set({ ...remote, board });
            setReceipt("");
            resetReview();
            showImport(true);
            window.scrollTo(0, 0);
          },
        }}
      />
    );
  return (
    <div className="desk syncShell">
      <Image
        src="/In_DO_Time_Logo.png"
        alt="In DO Time"
        width={156}
        height={50}
        unoptimized
      />
      <div className="pane stack">
        <small>PRIVATE CLOUD</small>
        {locked ? (
          <>
            <h2>Board locked</h2>
            <button
              className="chip"
              disabled={busy || offline}
              onClick={() => location.reload()}
            >
              Return to sign-in
            </button>
            {offline && (
              <button className="chip" disabled={busy} onClick={logout}>
                Retry sign-out
              </button>
            )}
          </>
        ) : remote ? (
          <>
            <h2>
              {remote.board ? "Import from Mac" : "Set up your cloud board"}
            </h2>
            {remote.board ? (
              <p>
                New projects go at the end of your cloud board. Existing
                projects and their history stay as they are.
              </p>
            ) : (
              <p>
                No cloud board exists yet. Start empty today. You can import
                projects from your Mac anytime.
              </p>
            )}
            <p>
              On your Mac, start the local preview and open your private In DO
              Time launcher. Choose Cloud sign-in in that browser, sign in with
              this same account and choose Import from Mac. Come back here and
              reload the cloud board. This browser cannot read your Mac files.
            </p>
            {!remote.board && (
              <>
                <label>
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={confirm}
                    onChange={(e) => agree(e.target.checked)}
                  />{" "}
                  Create an empty board now. I can import projects later.
                </label>
                <button
                  className="lime"
                  disabled={busy || !confirm}
                  onClick={() =>
                    run(async () => {
                      agree(false);
                      const value = await call<Remote>({
                        action: "create",
                        mode: "empty",
                        confirm: true,
                      });
                      setReceipt(
                        "Cloud board created. Import projects from your Mac anytime.",
                      );
                      showImport(false);
                      set(value);
                    })
                  }
                >
                  Create empty board
                </button>
              </>
            )}
            {remote.board && (
              <button
                className="chip"
                disabled={busy}
                onClick={() => {
                  resetReview();
                  showImport(false);
                }}
              >
                Back to board
              </button>
            )}
            <button
              className="chip"
              disabled={busy}
              onClick={() => location.reload()}
            >
              Reload existing board
            </button>
            <button className="chip" disabled={busy} onClick={logout}>
              Sign out
            </button>
          </>
        ) : busy ? (
          <p>Checking private access…</p>
        ) : (
          <>
            <h2>Sign in to your board</h2>
            <p>
              Use the confirmed account selected for In DO Time. Signing in does
              not import anything.
            </p>
            <form
              className="stack"
              method="post"
              onSubmit={(e) => {
                e.preventDefault();
                const fields = new FormData(e.currentTarget);
                e.currentTarget.reset();
                void run(async () =>
                  set(
                    await call<Remote>({
                      action: "login",
                      email: String(fields.get("email")).trim(),
                      password: fields.get("password"),
                    }),
                  ),
                );
              }}
            >
              <label>
                Email
                <input
                  name="email"
                  type="email"
                  inputMode="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  autoComplete="username"
                  required
                />
              </label>
              <label>
                Password
                <input
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                />
              </label>
              <button className="lime">Sign in</button>
            </form>
            <small>
              Private access only. No sign-up or automatic transfer.
            </small>
          </>
        )}
        {error && (
          <div role="alert">
            {error}{" "}
            {!locked && (
              <button className="chip" onClick={() => location.reload()}>
                Reload
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
