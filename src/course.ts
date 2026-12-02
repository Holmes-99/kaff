import type { SignData } from "./player/types";

// The course: units of short lessons, each unlocking the next. Every sign here
// has a real recording in public/signs.

export interface Lesson {
  id: string;
  title: string;
  /** New signs taught in this lesson. A review lesson has none and quizzes the unit. */
  signs: string[];
}

export interface Unit {
  title: string;
  lessons: Lesson[];
}

export const UNITS: Unit[] = [
  {
    title: "Greetings",
    lessons: [
      { id: "hello", title: "Say hello", signs: ["hello", "bye"] },
      { id: "manners", title: "Good manners", signs: ["thank-you", "please"] },
      { id: "fine", title: "How are you?", signs: ["fine", "happy"] },
      { id: "review-1", title: "Review: greetings", signs: [] },
    ],
  },
  {
    title: "Family and home",
    lessons: [
      { id: "parents", title: "Parents", signs: ["mom", "dad"] },
      { id: "home", title: "At home", signs: ["home", "water", "drink"] },
      { id: "review-2", title: "Review: family and home", signs: [] },
    ],
  },
  {
    title: "Questions",
    lessons: [
      { id: "questions", title: "Ask a question", signs: ["where", "why", "no"] },
      { id: "review-3", title: "Review: questions", signs: [] },
    ],
  },
  {
    title: "Colours",
    lessons: [
      { id: "warm", title: "Warm colours", signs: ["red", "orange", "brown"] },
      { id: "cool", title: "Cool colours", signs: ["green", "blue", "black"] },
      { id: "review-4", title: "Review: colours", signs: [] },
    ],
  },
];

export const LESSONS = UNITS.flatMap((u) => u.lessons);

export function unitOf(lesson: Lesson): Unit {
  return UNITS.find((u) => u.lessons.includes(lesson))!;
}

/** The signs a lesson's quiz covers: its own, or the whole unit for a review. */
export function quizSigns(lesson: Lesson): string[] {
  return lesson.signs.length > 0 ? lesson.signs : unitOf(lesson).lessons.flatMap((l) => l.signs);
}

// ---------------------------------------------------------------- progress

const KEY = "kaff.progress.v1";

export function readDone(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((id) => LESSONS.some((l) => l.id === id)) : [];
  } catch {
    return [];
  }
}

export function saveDone(done: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(done));
  } catch {
    // Storage can be blocked or full. Lessons still work without it.
  }
}

/** The first lesson not done yet, or null when the course is finished. */
export function currentLesson(done: string[]): Lesson | null {
  return LESSONS.find((l) => !done.includes(l.id)) ?? null;
}

export function unlockedSigns(done: string[]): string[] {
  return LESSONS.filter((l) => done.includes(l.id)).flatMap((l) => l.signs);
}

// ---------------------------------------------------------------- hints

const PLACES: [number, string][] = [
  [0.32, "the forehead"],
  [0.12, "the eyes"],
  [-0.12, "the nose"],
  [-0.32, "the mouth"],
  [-0.62, "the chin"],
];

/**
 * Where the hand starts, read from the recording itself: the hand's closest
 * point to the face in the first tracked frame. Never written by hand.
 */
export function startHint(sign: SignData): string {
  const hand = sign.hand === "right" ? "Right hand" : "Left hand";
  const first = sign.frames.find((f) => f.hand && f.t >= sign.tracked[0])?.hand;
  if (!first) return `${hand}.`;
  const [x, y] = first.at.reduce((best, p) => (Math.hypot(...p) < Math.hypot(...best) ? p : best));
  let place = "in front of the chest";
  if (Math.abs(x) > 0.75 && y > -0.7) place = "beside the head";
  else if (Math.abs(x) <= 0.75) {
    const found = PLACES.find(([top]) => y >= top);
    if (found) place = `near ${found[1]}`;
    else if (y > -1.1) place = "near the neck";
  }
  return `${hand}. It starts ${place}.`;
}

export function shuffle<T>(list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
