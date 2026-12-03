import type { Lesson } from "./course";

/**
 * A song people sign along to on TikTok and YouTube. Kaff teaches single words
 * that are sung in it, never the lyrics themselves: the words are listed in no
 * particular order, and the song stays on its own site.
 */
export interface Song {
  id: string;
  title: string;
  artist: string;
  /** Why it is a good one to learn, in Kaff's own words. */
  about: string;
  /** Sign ids for words sung in the song. */
  signs: string[];
}

export const SONGS: Song[] = [
  {
    id: "happy",
    title: "Happy",
    artist: "Pharrell Williams",
    about: "One of the most signed songs online, from Deaf film camps to school choirs. The hook is one word you already know.",
    signs: ["happy", "because", "room", "sun"],
  },
  {
    id: "a-thousand-years",
    title: "A Thousand Years",
    artist: "Christina Perri",
    about: "A slow love song, which makes it a favourite for signed covers on TikTok. Slow songs give your hands time.",
    signs: ["time", "every", "will"],
  },
  {
    id: "love-yourself",
    title: "Love Yourself",
    artist: "Justin Bieber",
    about: "A gentle, talky song with lots of everyday words, often covered in sign language on TikTok.",
    signs: ["yourself", "mom", "like", "go"],
  },
  {
    id: "moral-of-the-story",
    title: "Moral of the Story",
    artist: "Ashe",
    about: "A sad, honest song with over a million views for its signed cover on TikTok.",
    signs: ["story", "fall", "not"],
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

/** A song's words, taught like any lesson. Its id is kept apart from the path. */
export const songLesson = (song: Song): Lesson =>
  ({ id: `song-${song.id}`, title: song.title, signs: song.signs });

const search = (site: "youtube" | "tiktok", words: string) => site === "youtube"
  ? `https://www.youtube.com/results?search_query=${encodeURIComponent(words)}`
  : `https://www.tiktok.com/search?q=${encodeURIComponent(words)}`;

export const listenLink = (s: { title: string; artist: string }) => search("youtube", `${s.title} ${s.artist}`);
export const signedLink = (s: { title: string; artist: string }) => search("tiktok", `${s.title} ${s.artist} sign language`);
