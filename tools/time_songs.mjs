/**
 * Time each song's words against its official video:
 *   node tools/time_songs.mjs <whisper dir>
 *
 * <whisper dir> holds <videoId>.json for each song: [word, start, end, p]
 * lists from speech recognition (faster-whisper, small.en, word timestamps)
 * run on the official video's audio. That audio and the recognised text stay
 * out of the repository; only times are written:
 *
 * - src/songTimings.json: each signed word's cue moves to where that word is
 *   really sung, when the recogniser heard it near where the lyrics say.
 * - src/lyricTimes.json: for each lyric line, when each of its words starts,
 *   in seconds after the line's LRCLIB time (negative when sung early). Lines
 *   too little of which was heard are left out, and the player spreads their
 *   words by letters.
 *
 * The whole song's lyric words are aligned to the heard words at once, like a
 * diff, so a misheard word or a skipped line doesn't lose the rest. Words
 * match when they sound alike in spelling and are heard within a few seconds
 * of where the lyrics put them.
 *
 * The recogniser's word starts run a little early on singing (about 0.25 s,
 * measured against the vocal onsets), so times add that back.
 */
import fs from "node:fs";
import path from "node:path";

const dir = process.argv[2];
// The same LRCLIB ids and offsets as src/songList.ts.
const SONGS = {
  "i-thought-i-saw-your-face-today": { lrclib: 580834, offset: 0 },
  "mystery-of-love": { lrclib: 1009599, offset: [[0, 11.95], [150, 7.49]] },
  happy: { lrclib: 7957893, offset: 5.4 },
  "a-thousand-years": { lrclib: 315790, offset: -0.3 },
  "love-yourself": { lrclib: 543485, offset: 9.4 },
  "moral-of-the-story": { lrclib: 1155393, offset: 0.3 },
  "prom-queen": { lrclib: 6736456, offset: 49.4 },
  blue: { lrclib: 18483133, offset: 0 },
  "from-the-start": { lrclib: 7961188, offset: 0 },
  "remember-me": { lrclib: 14455467, offset: 0.2 },
  bloodstream: { lrclib: 36291937, offset: 0.3 },
  misery: { lrclib: 41497636, offset: 0.5 },
  "stop-the-wedding": { lrclib: 40755815, offset: -0.1 },
  "treat-you-better": { lrclib: 8277188, offset: 0.1 },
  "we-fell-in-love-in-october": { lrclib: 7110637, offset: -0.6 },
  "fallen-angel": { lrclib: 41238186, offset: 0 },
  "self-aware": { lrclib: 29456582, offset: 0.1 },
  runaway: { lrclib: 4728692, offset: -0.6 },
  "hate-that-i-made-you-love-me": { lrclib: 36883065, offset: 0.1 },
};
const EARLY = 0.25;
/** How far from the lyrics' time a heard word may be and still match, in seconds. */
const WINDOW = 4;
const norm = (s) => s.toLowerCase().replace(/[^a-z]/g, "");
const timings = JSON.parse(fs.readFileSync("src/songTimings.json", "utf8"));

const offsetAt = (offset, t) =>
  typeof offset === "number" ? offset : offset.reduce((o, [from, off]) => (t >= from ? off : o), offset[0][1]);

async function lrcLines(id, offset) {
  // LRCLIB turns away quick repeats, so wait between songs and try again.
  let syncedLyrics;
  for (let tries = 0; !syncedLyrics && tries < 4; tries++) {
    await new Promise((z) => setTimeout(z, 2500 * (tries + 1)));
    ({ syncedLyrics } = await (await fetch(`https://lrclib.net/api/get/${id}`)).json());
  }
  return syncedLyrics.split("\n").flatMap((l) => {
    const m = l.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/);
    if (!m || !m[3].trim()) return [];
    const lrc = +m[1] * 60 + +m[2];
    return [{ t: lrc + offsetAt(offset, lrc), words: m[3].trim().split(/\s+/).map(norm) }];
  });
}

function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** How alike two words are, 0 to 1. */
function alike(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  // "gonna" heard as "going", "cause" as "because": shared starts or endings count.
  if (a.length >= 3 && b.length >= 3 && (a.startsWith(b) || b.startsWith(a) || a.endsWith(b) || b.endsWith(a))) return 0.7;
  const s = 1 - editDistance(a, b) / Math.max(a.length, b.length);
  return s >= 0.6 ? s * 0.8 : 0;
}

/** Align lyric words to heard words in order, maximising how alike matched pairs are. */
function align(want, heard) {
  const n = want.length, m = heard.length;
  const score = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  const step = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1));
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const w = want[i - 1], h = heard[j - 1];
      const near = Math.abs(h.s - w.t) < WINDOW;
      const pair = near ? alike(w.w, h.w) : 0;
      let best = score[i - 1][j], how = 1;
      if (score[i][j - 1] > best) { best = score[i][j - 1]; how = 2; }
      if (pair > 0 && score[i - 1][j - 1] + pair > best) { best = score[i - 1][j - 1] + pair; how = 3; }
      score[i][j] = best; step[i][j] = how;
    }
  }
  const at = new Array(n).fill(null);
  for (let i = n, j = m; i > 0 && j > 0;) {
    if (step[i][j] === 3) { at[i - 1] = heard[j - 1].s; i--; j--; }
    else if (step[i][j] === 1) i--;
    else j--;
  }
  return at;
}

const lyricTimes = {};
for (const [song, { lrclib, offset }] of Object.entries(SONGS)) {
  const entry = timings[song];
  const heard = JSON.parse(fs.readFileSync(path.join(dir, `${entry.video}.json`), "utf8"))
    .map(([w, s]) => ({ w: norm(w), s: s + EARLY })).filter((x) => x.w);
  const lines = await lrcLines(lrclib, offset);

  // Each lyric word, placed at its line's time plus its share of the line.
  const want = [];
  lines.forEach((line, li) => {
    const end = Math.min(lines[li + 1]?.t ?? Infinity, line.t + 7);
    line.words.forEach((w, k) => want.push({ w, li, t: line.t + (k / line.words.length) * (end - line.t) }));
  });
  const at = align(want, heard);

  const perLine = [];
  let followed = 0;
  lines.forEach((line, li) => {
    const idx = want.flatMap((w, i) => (w.li === li ? [i] : []));
    const times = idx.map((i) => at[i]);
    const found = times.filter((x) => x !== null).length;
    if (!line.words.some(Boolean) || found < Math.max(1, Math.ceil(times.length * 0.5))) { perLine.push(null); return; }
    // Words it missed go between their heard neighbours; every time stays in order.
    for (let i = 0; i < times.length; i++) {
      if (times[i] !== null) continue;
      const k = times.slice(i + 1).findIndex((x) => x !== null);
      const before = i > 0 ? times[i - 1] : null;
      const after = k >= 0 ? times[i + 1 + k] : null;
      if (before === null) times[i] = after - 0.3 * (k + 1);
      else if (after === null) times[i] = before + 0.3;
      else times[i] = before + (after - before) / (k + 2);
    }
    // A line can't start before the one ahead of it.
    times[0] = Math.max(times[0], (lines[li - 1]?.t ?? -Infinity) + 0.2);
    for (let i = 1; i < times.length; i++) times[i] = Math.max(times[i], times[i - 1]);
    perLine.push(times.map((x) => Math.round((x - line.t) * 20) / 20));
    followed++;
  });
  lyricTimes[song] = perLine;

  // Signed words move onto the recognised word nearby.
  let snapped = 0;
  entry.cues = entry.cues.map(([id, t]) => {
    let to = t;
    const w = norm(id);
    const near = heard
      .filter((h) => (h.w === w || h.w === `${w}s` || h.w.startsWith(w)) && Math.abs(h.s - to) < 1.5)
      .sort((a, b) => Math.abs(a.s - to) - Math.abs(b.s - to))[0];
    if (near) { to = near.s; snapped++; }
    return [id, Math.round(to * 100) / 100];
  });
  console.log(song, `lines ${followed}/${lines.length} timed`, `cues ${snapped}/${entry.cues.length} on a heard word`);
}

fs.writeFileSync("src/songTimings.json", JSON.stringify(timings) + "\n");
fs.writeFileSync("src/lyricTimes.json", JSON.stringify(lyricTimes) + "\n");
