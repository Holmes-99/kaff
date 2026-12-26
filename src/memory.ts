// How well each sign or phrase is remembered, kept in this browser. Every
// answer moves it: right waits longer before it comes back, wrong starts over.
// The same idea as flashcard boxes (Leitner), with the gaps spreading out.

import { shuffle } from "./course";

const KEY = "kaff.memory.v1";
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
/** How long to wait before asking again, by level. */
const WAIT = [10 * MINUTE, DAY, 3 * DAY, 7 * DAY, 16 * DAY, 35 * DAY];
/** Right answers this close together count once, so one lesson can't jump a sign ahead. */
const SAME_SITTING = 60 * MINUTE;

interface Card {
  level: number;
  due: number;
  /** When it last moved up. */
  up: number;
}

function read(): Record<string, Card> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return saved && typeof saved === "object" ? saved as Record<string, Card> : {};
  } catch {
    return {};
  }
}

export function remember(id: string, right: boolean, now = Date.now()) {
  const cards = read();
  const card = cards[id];
  if (right && card && now - card.up < SAME_SITTING) return;
  const level = right ? Math.min((card?.level ?? 0) + 1, WAIT.length - 1) : 0;
  cards[id] = { level, due: now + WAIT[level], up: right ? now : card?.up ?? 0 };
  try {
    localStorage.setItem(KEY, JSON.stringify(cards));
  } catch {
    // Storage can be blocked or full. Review then asks everything.
  }
}

/**
 * Learned items due again, weakest first, then the longest overdue. Items learned
 * before Kaff kept track count as due.
 */
export function dueItems(learned: string[], now = Date.now()): string[] {
  const cards = read();
  // Mixed first, so equally due items don't always come in course order.
  return shuffle(learned)
    .filter((id) => (cards[id]?.due ?? 0) <= now)
    .sort((a, b) => (cards[a]?.level ?? 0) - (cards[b]?.level ?? 0) || (cards[a]?.due ?? 0) - (cards[b]?.due ?? 0));
}

/** When the next item comes due, or null if nothing is learned. */
export function nextDue(learned: string[]): number | null {
  const cards = read();
  const times = learned.map((id) => cards[id]?.due ?? 0);
  return times.length ? Math.min(...times) : null;
}
