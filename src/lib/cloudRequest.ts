// Only these calls can rotate the browser's cookie. Serialize them across
// same-origin tabs so a second request sees the first one's rotated token.
async function exclusive(run: () => Promise<Response>) {
  if (navigator.locks) return navigator.locks.request("idt-cloud-session", run);
  return run();
}

export async function cloudRequest(
  url: string,
  options: RequestInit,
  sessionAction = false,
): Promise<Response> {
  const send = () => fetch(url, options);
  if (url !== "/api/cloud") return send();
  if (sessionAction) return exclusive(send);
  const r = await send();
  // Only retry when the server explicitly stopped BEFORE executing the action.
  if (r.status !== 428 || r.headers.get("X-IDT-Session") !== "renew") return r;
  const check = await exclusive(() =>
    fetch(url, {
      method: "POST",
      body: JSON.stringify({ action: "resume" }),
      headers: { "content-type": "application/json" },
      credentials: "same-origin",
      redirect: "error",
      cache: "no-store",
    }),
  );
  return check.ok ? send() : check;
}
