import type { SignData, SignInfo } from "./player/types";

const base = import.meta.env.BASE_URL;

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${base}${path}`);
  if (!response.ok) throw new Error(`Couldn't load ${path} (${response.status}).`);
  return response.json() as Promise<T>;
}

export const characterUrl = `${base}character.glb`;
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

/** Other English words for the same sign. Keep this strict: HOUSE is not HOME. */
const OTHER_WORDS: Record<string, string[]> = {
  "thank-you": ["thanks"],
  mom: ["mother", "mum"],
  dad: ["father"],
};

export function findSigns(list: SignInfo[], query: string): SignInfo[] {
  const q = query.trim().toLowerCase();
  if (!q) return list;
  return list.filter((s) =>
    [s.label.toLowerCase(), ...(OTHER_WORDS[s.id] ?? [])].some((word) => word.startsWith(q)));
}

// Progress stays in this browser. It counts practice sessions and never claims a
// sign has been learned.
const KEY = "ghurza.sessions.v1";
export type Sessions = Record<string, number>;

export function readSessions(): Sessions {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    if (typeof saved !== "object" || saved === null) return {};
    return Object.fromEntries(Object.entries(saved)
      .filter((e): e is [string, number] => Number.isInteger(e[1]) && (e[1] as number) > 0));
  } catch {
    return {};
  }
}

export function saveSessions(sessions: Sessions) {
  try {
    localStorage.setItem(KEY, JSON.stringify(sessions));
  } catch {
    // Storage can be blocked or full. Practice still works without it.
  }
}
