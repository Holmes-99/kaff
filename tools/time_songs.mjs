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
 *   in seconds after the line starts. Lines the recogniser didn't follow are
 *   left out, and the player spreads their words evenly.
 *
 * The recogniser's word starts run a little early on singing (about 0.25 s,
 * measured against the vocal onsets), so cues add that back.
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
};
const EARLY = 0.25;
const norm = (s) => s.toLowerCase().replace(/[^a-z]/g, "");
const timings = JSON.parse(fs.readFileSync("src/songTimings.json", "utf8"));

const offsetAt = (offset, t) =>
  typeof offset === "number" ? offset : offset.reduce((o, [from, off]) => (t >= from ? off : o), offset[0][1]);

async function lrcLines(id, offset) {
  const r = await fetch(`https://lrclib.net/api/get/${id}`);
  const { syncedLyrics } = await r.json();
  return syncedLyrics.split("\n").flatMap((l) => {
    const m = l.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/);
    if (!m || !m[3].trim()) return [];
    const lrc = +m[1] * 60 + +m[2];
    return [{ t: lrc + offsetAt(offset, lrc), words: m[3].trim().split(/\s+/).map(norm) }];
  });
}

const lyricTimes = {};
for (const [song, { lrclib, offset }] of Object.entries(SONGS)) {
  const entry = timings[song];
  const heard = JSON.parse(fs.readFileSync(path.join(dir, `${entry.video}.json`), "utf8"))
    .map(([w, s]) => ({ w: norm(w), s: s + EARLY })).filter((x) => x.w);
  const lines = await lrcLines(lrclib, offset);

  // Each line's words, followed through the recognised words in order.
  const perLine = [];
  let followed = 0;
  for (const line of lines) {
    const k = Math.min(3, line.words.length);
    let start = -1;
    let best = Infinity;
    for (let i = 0; i + k <= heard.length; i++) {
      const dt = Math.abs(heard[i].s - line.t);
      if (dt > 2.5 || dt >= best) continue;
      if (line.words.slice(0, k).every((w, q) => heard[i + q].w === w)) { start = i; best = dt; }
    }
    if (start < 0) { perLine.push(null); continue; }
    const times = [];
    let j = start;
    for (const w of line.words) {
      const at = heard.slice(j, j + 3).findIndex((h) => h.w === w);
      if (at >= 0) { times.push(heard[j + at].s); j += at + 1; } else times.push(null);
    }
    if (times.filter((x) => x !== null).length < times.length * 0.7) { perLine.push(null); continue; }
    // Fill words it missed between their neighbours, and keep every time in order.
    for (let i = 0; i < times.length; i++) {
      if (times[i] !== null) continue;
      const before = i > 0 ? times[i - 1] : times.find((x) => x !== null);
      const after = times.slice(i + 1).find((x) => x !== null) ?? before + 0.4;
      times[i] = before + (after - before) / 2;
    }
    const first = times[0];
    perLine.push(times.map((x, i) => Math.max(0, Math.round((x - first) * 20) / 20)));
    followed++;
  }
  lyricTimes[song] = perLine;

  // Signed words move onto the recognised word nearby.
  let snapped = 0;
  entry.cues = entry.cues.map(([id, t]) => {
    let at = t;
    const want = norm(id);
    const near = heard
      .filter((h) => (h.w === want || h.w === `${want}s` || h.w.startsWith(want)) && Math.abs(h.s - at) < 1.5)
      .sort((a, b) => Math.abs(a.s - at) - Math.abs(b.s - at))[0];
    if (near) { at = near.s; snapped++; }
    return [id, Math.round(at * 100) / 100];
  });
  console.log(song, `lines ${followed}/${lines.length} timed`, `cues ${snapped}/${entry.cues.length} on a heard word`);
}

fs.writeFileSync("src/songTimings.json", JSON.stringify(timings, null, 1) + "\n");
fs.writeFileSync("src/lyricTimes.json", JSON.stringify(lyricTimes) + "\n");
