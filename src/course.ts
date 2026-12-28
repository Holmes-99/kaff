import type { SignData } from "./player/types";

// The course: units of short lessons, each unlocking the next. It starts, as
// learning any language does, with the alphabet and then numbers. Every sign
// is in public/signs: words are recordings of real signers, letters and
// numbers are built by hand (tools/build_letters.mjs).

export interface Lesson {
  id: string;
  title: string;
  /** New signs taught in this lesson. A review lesson has none and quizzes the unit. */
  signs: string[];
  /** New phrases, by id. */
  phrases?: string[];
  /** A conversation to take part in, by id. */
  talk?: string;
}

/**
 * A short conversation. The signer says a line and the learner shows they
 * understood; then the learner replies, by putting signs in order and, for a
 * one-sign reply, by signing it on camera. Only signs taught earlier are used.
 */
export interface Talk {
  id: string;
  title: string;
  lines: TalkLine[];
}

export interface TalkLine {
  who: "them" | "you";
  signs: string[];
  english: string;
  /** Shown with the line: a point of grammar. */
  note?: string;
  /** Extra tiles that don't belong in the reply. */
  extra?: string[];
}

const ASKS = "A yes/no question: the eyebrows go up, and there is no extra sign for it.";

export const TALKS: Talk[] = [
  { id: "talk-hi", title: "Talk: Hi there", lines: [
    { who: "them", signs: ["hello"], english: "Hi!" },
    { who: "you", signs: ["hello"], english: "Hi!", extra: ["bye", "please"] },
    { who: "them", signs: ["happy"], english: "Are you happy?", note: ASKS },
    { who: "you", signs: ["fine"], english: "I'm fine.", extra: ["sorry", "please"] },
    { who: "them", signs: ["thank-you", "bye"], english: "Thanks, bye!" },
    { who: "you", signs: ["bye"], english: "Bye!", extra: ["hello", "thank-you"] },
  ] },
  { id: "talk-family", title: "Talk: My family", lines: [
    { who: "them", signs: ["my", "grandma", "happy"], english: "My grandma is happy.",
      note: "No sign for \"is\": the person, then how they are." },
    { who: "you", signs: ["my", "grandpa", "happy"], english: "My grandpa is happy.", extra: ["girl", "sorry"] },
    { who: "them", signs: ["we", "happy"], english: "We're happy!" },
    { who: "you", signs: ["thank-you", "bye"], english: "Thanks, bye!", extra: ["hello", "we"] },
  ] },
  { id: "talk-food", title: "Talk: Hungry?", lines: [
    { who: "them", signs: ["hungry"], english: "Are you hungry?", note: ASKS },
    { who: "you", signs: ["thirsty"], english: "I'm thirsty.", extra: ["hungry", "food"] },
    { who: "them", signs: ["water"], english: "Water?", note: ASKS },
    { who: "you", signs: ["water", "please"], english: "Water, please.", extra: ["milk", "food"] },
    { who: "them", signs: ["drink"], english: "Drink!" },
    { who: "you", signs: ["thank-you"], english: "Thank you!", extra: ["please", "sorry"] },
  ] },
  { id: "talk-where", title: "Talk: Where is Grandpa?", lines: [
    { who: "them", signs: ["grandpa", "where"], english: "Where is Grandpa?",
      note: "WHERE comes at the end, with the eyebrows down." },
    { who: "you", signs: ["grandpa", "outside"], english: "Grandpa is outside.", extra: ["home", "where"] },
    { who: "them", signs: ["mom", "where"], english: "Where is Mom?" },
    { who: "you", signs: ["mom", "home"], english: "Mom is at home.", extra: ["outside", "dad"] },
  ] },
  { id: "talk-colour", title: "Talk: Is that red?", lines: [
    { who: "them", signs: ["that", "red"], english: "Is that red?", note: ASKS },
    { who: "you", signs: ["no", "that", "blue"], english: "No, that's blue.", extra: ["red", "green"] },
    { who: "them", signs: ["that", "black"], english: "Is that black?" },
    { who: "you", signs: ["no", "that", "brown"], english: "No, that's brown.", extra: ["black", "orange"] },
  ] },
  { id: "talk-pets", title: "Talk: Cats and dogs", lines: [
    { who: "them", signs: ["my", "cat", "cute"], english: "My cat is cute." },
    { who: "you", signs: ["my", "dog", "cute"], english: "My dog is cute.", extra: ["cat", "mad"] },
    { who: "them", signs: ["dog", "happy"], english: "Is the dog happy?", note: ASKS },
    { who: "you", signs: ["not", "happy"], english: "Not happy.", extra: ["like", "cute"],
      note: "NOT comes first, with a small head shake." },
  ] },
  { id: "talk-later", title: "Talk: See you tomorrow", lines: [
    { who: "them", signs: ["tomorrow", "grandma", "home"], english: "Tomorrow, Grandma will be home.",
      note: "Time comes first: when, then who, then what." },
    { who: "you", signs: ["tomorrow", "we", "see", "grandma"], english: "Tomorrow we'll see Grandma.",
      extra: ["yesterday", "mom"] },
    { who: "them", signs: ["later"], english: "See you later!" },
    { who: "you", signs: ["later"], english: "Later!", extra: ["bye", "tomorrow"] },
  ] },
];

export function talkOf(id: string): Talk | undefined {
  return TALKS.find((t) => t.id === id);
}

/**
 * A short phrase made of signs from the course, in ASL word order. Each sign
 * comes from a different recording, so the joins are smoothed by the player.
 */
export interface Phrase {
  id: string;
  signs: string[];
  english: string;
  /** Shown when the phrase is met: how it differs from English. */
  note: string;
}

export const PHRASES: Phrase[] = [
  { id: "thanks-bye", signs: ["thank-you", "bye"], english: "Thanks, bye!",
    note: "The same two signs, in the same order as English." },
  { id: "my-mom", signs: ["my", "mom"], english: "My mom",
    note: "MY is a flat hand on your chest." },
  { id: "my-grandma", signs: ["my", "grandma"], english: "My grandma",
    note: "Same pattern: MY, then the person." },
  { id: "water-please", signs: ["water", "please"], english: "Water, please.",
    note: "The thing you want comes first, then PLEASE." },
  { id: "milk-please", signs: ["milk", "please"], english: "Milk, please.",
    note: "Same pattern as WATER PLEASE. This MILK signer uses their left hand." },
  { id: "where-mom", signs: ["mom", "where"], english: "Where is Mom?",
    note: "Question words like WHERE usually come at the end. Signers also lower their eyebrows when they ask one." },
  { id: "grandpa-outside", signs: ["grandpa", "outside"], english: "Grandpa is outside.",
    note: "ASL has no word for \"is\". The person, then where they are." },
  { id: "that-red", signs: ["that", "red"], english: "That is red.",
    note: "Point at the thing with THAT, then say what it is." },
  { id: "my-cat-cute", signs: ["my", "cat", "cute"], english: "My cat is cute.",
    note: "The topic first (MY CAT), then what you say about it (CUTE)." },
  { id: "dad-mad", signs: ["dad", "mad"], english: "Dad is mad.",
    note: "Show it on your face too. In ASL the face carries the feeling." },
  { id: "not-happy", signs: ["not", "happy"], english: "Not happy.",
    note: "NOT comes before the word it changes, and you shake your head a little." },
  { id: "girl-sad", signs: ["girl", "sad"], english: "The girl is sad.",
    note: "Who comes first, then how they feel. Let your face look sad as you sign it." },
  { id: "tomorrow-grandma-home", signs: ["tomorrow", "grandma", "home"], english: "Tomorrow, Grandma will be home.",
    note: "Time comes first in ASL: when, then who, then what." },
];

/** A sign name as plain English words to read aloud: THANK YOU -> thank you. */
export const spoken = (label: string) =>
  /^([A-Z]|\d+)$/.test(label) ? label : label.toLowerCase().replace(" / ", " or ");

export function phraseOf(id: string): Phrase | undefined {
  return PHRASES.find((p) => p.id === id);
}

export interface Unit {
  title: string;
  lessons: Lesson[];
}

export const UNITS: Unit[] = [
  {
    title: "The alphabet",
    lessons: [
      { id: "abc", title: "A to E", signs: ["letter-a", "letter-b", "letter-c", "letter-d", "letter-e"] },
      { id: "fghij", title: "F to J", signs: ["letter-f", "letter-g", "letter-h", "letter-i", "letter-j"] },
      { id: "klmno", title: "K to O", signs: ["letter-k", "letter-l", "letter-m", "letter-n", "letter-o"] },
      { id: "pqrst", title: "P to T", signs: ["letter-p", "letter-q", "letter-r", "letter-s", "letter-t"] },
      { id: "uvwxyz", title: "U to Z", signs: ["letter-u", "letter-v", "letter-w", "letter-x", "letter-y", "letter-z"] },
      { id: "review-abc", title: "Review: the alphabet", signs: [] },
    ],
  },
  {
    title: "Numbers",
    lessons: [
      { id: "count-5", title: "0 to 5", signs: ["number-0", "number-1", "number-2", "number-3", "number-4", "number-5"] },
      { id: "count-10", title: "6 to 10", signs: ["number-6", "number-7", "number-8", "number-9", "number-10"] },
      { id: "review-numbers", title: "Review: numbers", signs: [] },
    ],
  },
  {
    title: "Greetings",
    lessons: [
      { id: "hello", title: "Say hello", signs: ["hello", "bye"] },
      { id: "manners", title: "Good manners", signs: ["thank-you", "please"], phrases: ["thanks-bye"] },
      { id: "fine", title: "How are you?", signs: ["fine", "happy"] },
      { id: "sorry", title: "Saying sorry", signs: ["sorry"] },
      { id: "talk-hi", title: "Talk: Hi there", signs: [], talk: "talk-hi" },
      { id: "review-1", title: "Review: greetings", signs: [] },
    ],
  },
  {
    title: "Family",
    lessons: [
      { id: "parents", title: "Parents", signs: ["mom", "dad"] },
      { id: "grandparents", title: "Grandparents", signs: ["grandma", "grandpa"] },
      { id: "my-family", title: "My family", signs: ["my"], phrases: ["my-mom", "my-grandma"] },
      { id: "relatives", title: "Aunts and uncles", signs: ["aunt", "uncle"] },
      { id: "people", title: "People", signs: ["boy", "girl", "he-she", "we"] },
      { id: "talk-family", title: "Talk: My family", signs: [], talk: "talk-family" },
      { id: "review-2", title: "Review: family", signs: [] },
    ],
  },
  {
    title: "Food and home",
    lessons: [
      { id: "home", title: "At home", signs: ["home", "water", "drink"] },
      { id: "food", title: "Food and milk", signs: ["food", "milk"] },
      { id: "asking", title: "Asking for things", signs: [], phrases: ["water-please", "milk-please"] },
      { id: "hungry", title: "Hungry and thirsty", signs: ["hungry", "thirsty"] },
      { id: "talk-food", title: "Talk: Hungry?", signs: [], talk: "talk-food" },
      { id: "fruit", title: "Coconut and cucumber", signs: ["coconut", "cucumber"] },
      { id: "review-3", title: "Review: food and home", signs: [] },
    ],
  },
  {
    title: "Questions and places",
    lessons: [
      { id: "questions", title: "Ask a question", signs: ["where", "why", "no"], phrases: ["where-mom"] },
      { id: "places", title: "Here and there", signs: ["see", "there", "outside"], phrases: ["grandpa-outside"] },
      { id: "talk-where", title: "Talk: Where is Grandpa?", signs: [], talk: "talk-where" },
      { id: "inside", title: "Inside", signs: ["inside"] },
      { id: "review-4", title: "Review: questions and places", signs: [] },
    ],
  },
  {
    title: "Colours",
    lessons: [
      { id: "colour", title: "Colour", signs: ["colour"] },
      { id: "warm", title: "Warm colours", signs: ["red", "orange", "brown"] },
      { id: "cool", title: "Cool colours", signs: ["green", "blue", "black"] },
      { id: "that", title: "Point it out", signs: ["that"], phrases: ["that-red"] },
      { id: "talk-colour", title: "Talk: Is that red?", signs: [], talk: "talk-colour" },
      { id: "review-5", title: "Review: colours", signs: [] },
    ],
  },
  {
    title: "Pets and feelings",
    lessons: [
      { id: "pets", title: "Pets", signs: ["cat", "dog", "cute"], phrases: ["my-cat-cute"] },
      { id: "nature", title: "Pretty flowers", signs: ["flower", "pretty"] },
      { id: "feelings", title: "Feelings", signs: ["mad", "bad", "yucky"], phrases: ["dad-mad"] },
      { id: "likes", title: "Like and not", signs: ["like", "not"], phrases: ["not-happy"] },
      { id: "talk-pets", title: "Talk: Cats and dogs", signs: [], talk: "talk-pets" },
      { id: "moods", title: "Sad and smiling", signs: ["sad", "cry", "smile", "dance"], phrases: ["girl-sad"] },
      { id: "afraid", title: "Afraid and alone", signs: ["afraid", "alone"] },
      { id: "review-6", title: "Review: pets and feelings", signs: [] },
    ],
  },
  {
    title: "Time",
    lessons: [
      { id: "when", title: "Yesterday and tomorrow", signs: ["yesterday", "tomorrow"] },
      { id: "later", title: "Later", signs: ["later", "will"], phrases: ["tomorrow-grandma-home"] },
      { id: "talk-later", title: "Talk: See you tomorrow", signs: [], talk: "talk-later" },
      { id: "today", title: "Today and this evening", signs: ["today", "evening"] },
      { id: "someday", title: "Someday and forever", signs: ["someday", "sometimes", "forever"] },
      { id: "review-7", title: "Review: time", signs: [] },
    ],
  },
];

export const LESSONS = UNITS.flatMap((u) => u.lessons);

export function unitOf(lesson: Lesson): Unit {
  return UNITS.find((u) => u.lessons.includes(lesson))!;
}

const ownItems = (lesson: Lesson) => [...lesson.signs, ...(lesson.phrases ?? [])];

/** The signs and phrases a lesson's quiz covers: its own, or the whole unit for a review. */
export function quizItems(lesson: Lesson): string[] {
  const own = ownItems(lesson);
  return own.length > 0 ? own : unitOf(lesson).lessons.flatMap(ownItems);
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

export function unlockedPhrases(done: string[]): Phrase[] {
  const ids = LESSONS.filter((l) => done.includes(l.id)).flatMap((l) => l.phrases ?? []);
  return PHRASES.filter((p) => ids.includes(p.id));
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
