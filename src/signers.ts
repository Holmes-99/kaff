import { useSyncExternalStore } from "react";

const base = import.meta.env.BASE_URL;

/** A character who can sign. All are Microsoft Rocketbox avatars built by tools/build_signer.py. */
export interface SignerChoice {
  id: string;
  name: string;
  model: string;
  face: string;
}

const signer = (id: string, name: string): SignerChoice => ({
  id, name, model: `${base}signers/signer-${id}.glb`, face: `${base}signers/signer-${id}.jpg`,
});

export const SIGNERS: SignerChoice[] = [
  signer("a", "Lina"),
  signer("b", "Maya"),
  signer("c", "Salma"),
  signer("d", "Omar"),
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
