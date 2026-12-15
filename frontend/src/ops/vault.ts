import { createStore, get, update } from "idb-keyval";
import { initial, day, type Data } from "./model";
const store = createStore("meridian-ops-v1", "local");
export const read = async () => (await get<Data>("desk", store)) ?? initial;
export const commit = (fn: (d: Data) => Data) =>
  update<Data>("desk", (x) => fn(x ?? initial), store);
export function download(name: string, s: string) {
  const a = document.createElement("a");
  a.download = name;
  a.href = URL.createObjectURL(
    new Blob([s], { type: "application/octet-stream" }),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 15000);
}
const enc = new TextEncoder();
async function key(password: string, salt: Uint8Array<ArrayBuffer>) {
  if (password.length < 10) throw Error("备份密码至少 10 位");
  const mat = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
    mat,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
export async function backup(data: Data, password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await key(password, salt),
    enc.encode(JSON.stringify(data)),
  );
  return JSON.stringify({
    v: 1,
    date: day(),
    salt: [...salt],
    iv: [...iv],
    cipher: [...new Uint8Array(encrypted)],
  });
}
export async function restore(file: string, password: string): Promise<Data> {
  const b = JSON.parse(file);
  if (b.v !== 1) throw Error("备份版本不符");
  const bytes = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: new Uint8Array(b.iv) },
    await key(password, new Uint8Array(b.salt)),
    new Uint8Array(b.cipher),
  );
  const data = JSON.parse(new TextDecoder().decode(bytes));
  if (
    ![data.rows, data.daily, data.plans, data.w].every(Array.isArray) ||
    data.w.length !== 6
  )
    throw Error("无效备份");
  return data;
}
