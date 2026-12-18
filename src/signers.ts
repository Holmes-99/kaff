import { useSyncExternalStore } from "react";

const base = import.meta.env.BASE_URL;

/**
 * A character who can sign: simple cartoon people built in code
 * (src/player/cartoon.ts), so the movement is what you look at.
 */
export interface SignerChoice {
  id: string;
  name: string;
  /** The look in cartoon.ts. */
  model: string;
  face: string;
}

const signer = (id: string, name: string): SignerChoice => ({
  id, name, model: id, face: `${base}signers/${id}.svg`,
});

export const SIGNERS: SignerChoice[] = [
  signer("sami", "Sami"),
  signer("noor", "Noor"),
  signer("adam", "Adam"),
];

const KEY = "kaff.signer";
const listeners = new Set<() => void>();

function current(): SignerChoice {
  let id: string | null = null;
  try { id = localStorage.getItem(KEY); } catch { /* storage blocked */ }
  return SIGNERS.find((s) => s.id === id) ?? SIGNERS[0];
}

/** Choose who signs, everywhere on the site, and remember it in this browser. */
export function chooseSigner(id: string) {
  try { localStorage.setItem(KEY, id); } catch { /* storage blocked */ }
  listeners.forEach((l) => l());
}

/** The chosen signer; re-renders when someone picks another. */
export function useSigner(): SignerChoice {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, current, current);
}
