import type { SignData, SignInfo } from "./player/types";

const base = import.meta.env.BASE_URL;

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${base}${path}`);
  if (!response.ok) throw new Error(`Couldn't load ${path} (${response.status}).`);
  return response.json() as Promise<T>;
}

export const characterUrl = `${base}signer.glb`;
export const loadIndex = () => getJson<SignInfo[]>("signs/index.json");

const cache = new Map<string, Promise<SignData>>();
export function loadSign(id: string): Promise<SignData> {
  let sign = cache.get(id);
  if (!sign) {
    sign = getJson<SignData>(`signs/${id}.json`);
    sign.catch(() => cache.delete(id)); // let the learner try again
    cache.set(id, sign);
  }
  return sign;
}
