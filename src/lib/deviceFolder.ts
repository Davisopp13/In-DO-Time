import { cloudRequest } from "@/lib/cloudRequest";
const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const decode = (value: string) =>
  Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
const slot = (id: string) => "idt:folder:v1:" + id;
const utf8 = new TextEncoder();

async function key() {
  const response = await cloudRequest("/api/cloud", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "folderKey" }),
    cache: "no-store",
    redirect: "error",
  });
  if (!response.ok) throw Error();
  return crypto.subtle.importKey(
    "raw",
    decode((await response.json()).key),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
}

export function validFolder(value: string) {
  return (
    value.length <= 1024 &&
    /^\/[^/]/.test(value) &&
    !/[\x00-\x1f\x7f]|(?:^|\/)\.\.(?:\/|$)|:\/\/|(?:password|token|secret)=|github_pat_|sb_(secret|publishable)_|gh[pousr]_/i.test(
      value,
    )
  );
}

export async function readFolder(id: string) {
  const value = localStorage.getItem(slot(id));
  if (!value) return "";
  if (value.length > 6200) throw Error();
  const bytes = decode(value);
  const clear = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: bytes.slice(0, 12),
      additionalData: utf8.encode(id),
    },
    await key(),
    bytes.slice(12),
  );
  const path = new TextDecoder().decode(clear);
  if (!validFolder(path)) throw Error();
  return path;
}

export async function writeFolder(id: string, path: string) {
  if (!path) {
    localStorage.removeItem(slot(id));
    return;
  }
  if (!validFolder(path)) throw Error();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: utf8.encode(id) },
    await key(),
    utf8.encode(path),
  );
  const data = new Uint8Array(12 + cipher.byteLength);
  data.set(iv);
  data.set(new Uint8Array(cipher), 12);
  localStorage.setItem(slot(id), encode(data));
}
