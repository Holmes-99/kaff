import type { Lesson } from "./course";
import type { LyricsSource } from "./Lyrics";
import timings from "./songTimings.json";

/**
 * A song people sign along to on TikTok and YouTube. Kaff teaches single words
 * that are sung in it. The song plays from its own site, and its timed lyrics
 * are fetched from LRCLIB while it plays.
 */
export interface Song {
  id: string;
  title: string;
  artist: string;
  /** Why it is a good one to learn, in Kaff's own words. */
  about: string;
  /** Sign ids for words sung in the song. */
  signs: string[];
  /** Its timed lyrics on LRCLIB. */
  lyrics: LyricsSource;
  /**
   * When a signer covered only part of the song: the stretch of the official
   * video that plays, in seconds, so every word that plays is signed.
   */
  part?: [number, number];
}

export const SONGS: Song[] = [
  {
    id: "i-thought-i-saw-your-face-today",
    title: "I Thought I Saw Your Face Today",
    artist: "She & Him",
    about: "A soft 2008 song that came back on TikTok in 2025 under slow, misty videos. It keeps coming back to faces, memories and falling in love.",
    signs: ["face", "see", "think", "head", "stay", "fall"],
    lyrics: { lrclib: 580834, offset: 0 },
  },
  {
    id: "mystery-of-love",
    title: "Mystery of Love",
    artist: "Sufjan Stevens",
    about: "The gentle song from Call Me by Your Name, a TikTok favourite for slow signed covers. Its famous line about sorrow is signed here with SAD.",
    signs: ["eye", "first", "kiss", "touch", "brother", "sad"],
    // The video has 4.5 s less of the bridge than the timed lyrics' recording.
    lyrics: { lrclib: 1009599, offset: [[0, 11.95], [150, 7.49]] },
  },
  {
    id: "happy",
    title: "Happy",
    artist: "Pharrell Williams",
    about: "One of the most signed songs online, from Deaf film camps to school choirs. The hook is one word you already know.",
    signs: ["happy", "because", "room", "sun"],
    lyrics: { lrclib: 7957893, offset: 5.4 },
  },
  {
    id: "a-thousand-years",
    title: "A Thousand Years",
    artist: "Christina Perri",
    about: "A slow love song, which makes it a favourite for signed covers on TikTok. Slow songs give your hands time.",
    signs: ["time", "every", "will"],
    lyrics: { lrclib: 315790, offset: -0.3 },
  },
  {
    id: "love-yourself",
    title: "Love Yourself",
    artist: "Justin Bieber",
    about: "A gentle, talky song with lots of everyday words, often covered in sign language on TikTok.",
    signs: ["yourself", "mom", "like", "go"],
    lyrics: { lrclib: 543485, offset: 9.4 },
  },
  {
    id: "moral-of-the-story",
    title: "Moral of the Story",
    artist: "Ashe",
    about: "A sad, honest song with over a million views for its signed cover on TikTok.",
    signs: ["story", "fall", "not"],
    lyrics: { lrclib: 1155393, offset: 0.3 },
  },
];

/** Songs famous for their signed covers, that Kaff can't teach yet. */
export const ALSO_SIGNED = [
  { title: "No One Noticed", artist: "The Marías" },
  { title: "Duvet", artist: "Bôa" },
  { title: "Bloodstream", artist: "Alyssa Grace" },
  { title: "Mad Again", artist: "BunnaB" },
];

export const songOf = (id: string) => SONGS.find((s) => s.id === id);

/**
 * The song's official YouTube video, and when each signed word is sung in it
 * (sign id, seconds). Worked out from published line timings, so a word can be
 * a moment early or late.
 */
export function songMusic(id: string): { video: string; cues: [string, number][] } | undefined {
  return (timings as unknown as Record<string, { video: string; cues: [string, number][] }>)[id];
}

/** A song's words, taught like any lesson. Its id is kept apart from the path. */
export const songLesson = (song: Song): Lesson =>
  ({ id: `song-${song.id}`, title: song.title, signs: song.signs });

const search = (words: string) => `https://www.tiktok.com/search?q=${encodeURIComponent(words)}`;
export const signedLink = (s: { title: string; artist: string }) => search(`${s.title} ${s.artist} sign language`);
