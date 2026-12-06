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
    // The signed covers stop after the first chorus.
    part: [0, 59],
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
  {
    id: "prom-queen",
    title: "Prom Queen",
    artist: "Beach Bunny",
    about: "Beach Bunny's 2018 song about not feeling pretty enough, which found a second life on TikTok.",
    signs: ["pretty"],
    lyrics: { lrclib: 6736456, offset: 49.4 },
    part: [58, 78],
  },
  {
    id: "blue",
    title: "blue",
    artist: "yung kai",
    about: "yung kai's soft love song, everywhere on TikTok in 2024. FOREVER comes near the end of the part she signs.",
    signs: ["think", "face", "forever", "will"],
    lyrics: { lrclib: 18483133, offset: 0 },
    part: [136, 166],
  },
  {
    id: "from-the-start",
    title: "From The Start",
    artist: "Laufey",
    about: "Laufey's 2023 bossa nova song about falling for a friend.",
    signs: ["that", "no", "there"],
    lyrics: { lrclib: 7961188, offset: 0 },
    part: [4, 53],
  },
  {
    id: "remember-me",
    title: "Remember Me",
    artist: "Miguel",
    about: "The song from Coco, in Miguel's version. REMEMBER is one of the signs she taught on its own.",
    signs: ["remember", "cry"],
    lyrics: { lrclib: 14455467, offset: 0.2 },
    part: [4, 22],
  },
  {
    id: "bloodstream",
    title: "bloodstream",
    artist: "Alyssa Grace",
    about: "A quiet, aching song by Alyssa Grace, one of the most signed songs on TikTok.",
    signs: ["inside", "sorry", "cry", "why", "like"],
    lyrics: { lrclib: 36291937, offset: 0.3 },
    part: [115, 146],
  },
  {
    id: "misery",
    title: "misery.",
    artist: "pupsies",
    about: "A short, sad song by pupsies, with SORRY and EVENING in the part she signs.",
    signs: ["evening", "sorry", "where"],
    lyrics: { lrclib: 41497636, offset: 0.5 },
    part: [5, 27],
  },
  {
    id: "stop-the-wedding",
    title: "Stop The Wedding!",
    artist: "Ashe",
    about: "Ashe again, this time begging someone to stop a wedding.",
    signs: ["now"],
    lyrics: { lrclib: 40755815, offset: -0.1 },
    part: [35, 49],
  },
  {
    id: "treat-you-better",
    title: "Treat You Better",
    artist: "Shawn Mendes",
    about: "Shawn Mendes' 2016 hit. Watch for PROMISE and ALONE.",
    signs: ["promise", "alone", "girl", "fine", "time"],
    lyrics: { lrclib: 8277188, offset: 0.1 },
    part: [138, 216],
  },
  {
    id: "we-fell-in-love-in-october",
    title: "we fell in love in october",
    artist: "girl in red",
    about: "girl in red's 2018 song, a favourite every autumn. GIRL comes back again and again.",
    signs: ["girl", "why", "will"],
    lyrics: { lrclib: 7110637, offset: -0.6 },
    part: [29, 59],
  },
  {
    id: "fallen-angel",
    title: "FALLEN ANGEL",
    artist: "JENNIE",
    about: "From JENNIE. HOME, STAY and WHERE each come back twice in the part she signs.",
    signs: ["home", "stay", "where"],
    lyrics: { lrclib: 41238186, offset: 0 },
    part: [103, 136],
  },
  {
    id: "self-aware",
    title: "Self Aware",
    artist: "Temper City",
    about: "A song by Temper City. Watch for PRETTY and THINK.",
    signs: ["pretty", "think", "go"],
    lyrics: { lrclib: 29456582, offset: 0.1 },
    part: [91, 125],
  },
  {
    id: "runaway",
    title: "Runaway",
    artist: "AURORA",
    about: "AURORA's 2015 song, which became a TikTok favourite years later. SOMEDAY and HOME are in the part she signs.",
    signs: ["someday", "dance", "home", "where"],
    lyrics: { lrclib: 4728692, offset: -0.6 },
    part: [106, 127],
  },
  {
    id: "hate-that-i-made-you-love-me",
    title: "hate that i made you love me",
    artist: "Ariana Grande",
    about: "Ariana Grande's song, with FLOWER, SEE and BAD in the part she signs.",
    signs: ["flower", "like", "see", "bad"],
    lyrics: { lrclib: 36883065, offset: 0.1 },
    part: [30, 51],
  },
];

/** Songs famous for their signed covers, that Kaff can't teach yet. */
export const ALSO_SIGNED = [
  { title: "No One Noticed", artist: "The Marías" },
  { title: "Duvet", artist: "Bôa" },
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
