/**
 * Line up the signer's signed covers with the original songs:
 *   node tools/time_covers.mjs <captions dir> <cover whisper dir> <official whisper dir> <out dir>
 *
 * Her covers are sung by her, a cappella, at her own pace, with each word or
 * phrase captioned on screen as she signs it. The original song's words are
 * heard in its official video (faster-whisper word times). Her captions are
 * matched to the original's words in order, so each caption gives a pair:
 * when she signs it, and when the original sings it. The player follows her
 * signing along those pairs, so it keeps pace with the original song.
 *
 * Also measured: how far each official video runs from LRCLIB's timed lyrics
 * (for the lyrics under the signer), and which stretch of the song she signs.
 * Writes <out dir>/<song>.anchors.json and prints a summary to paste into
 * src/songList.ts. Nothing from the videos or captions is written.
 */
import fs from "node:fs";
import path from "node:path";

/** Her covers go by aliases here. The real video ids stay in art/signer-y/cover-ids.json, outside the repo. */
const IDS = fs.existsSync("art/signer-y/cover-ids.json") ? JSON.parse(fs.readFileSync("art/signer-y/cover-ids.json", "utf8")) : {};
const real = (alias) => IDS[alias] ?? alias;

const [, , captionsDir, , officialDir, outDir] = process.argv;

/** Song id, title shown, artist, official video, LRCLIB id, and her covers of it. */
export const COVERS = [
  ["prom-queen", "Prom Queen", "Beach Bunny", "dc6SSu5pnHw", 6736456, ["cover-21", "cover-18", "cover-15", "cover-03"]],
  ["blue", "blue", "yung kai", "98zHKN-xSHk", 30085151, ["cover-23"]],
  ["from-the-start", "From The Start", "Laufey", "VArOUfVOjqI", 7961188, ["cover-22"]],
  ["remember-me", "Remember Me", "Miguel", "E7VPdpEV1m0", 32104858, ["cover-20", "cover-05"]],
  ["bloodstream", "bloodstream", "Alyssa Grace", "FOJ4A4wixDg", 36291937, ["cover-19", "cover-11"]],
  ["misery", "misery.", "pupsies", "TNjRdugYuy8", 37116205, ["cover-17", "cover-09"]],
  ["stop-the-wedding", "Stop The Wedding!", "Ashe", "DLV8FpyxZPQ", 40994304, ["cover-14", "cover-16"]],
  ["treat-you-better", "Treat You Better", "Shawn Mendes", "lY2yjAdbvdQ", 8187717, ["cover-12", "cover-13"]],
  ["we-fell-in-love-in-october", "we fell in love in october", "girl in red", "iggmiF7DNoM", 7110637, ["cover-10"]],
  ["fallen-angel", "FALLEN ANGEL", "JENNIE", "uy6H1L-JjDo", 41238186, ["cover-08"]],
  ["self-aware", "Self Aware", "Temper City", "mh4AQkw4Jjc", 29456582, ["cover-07", "cover-04"]],
  ["runaway", "Runaway", "AURORA", "d_HlPboLRL8", 7460293, ["cover-02", "cover-01"]],
  ["hate-that-i-made-you-love-me", "hate that i made you love me", "Ariana Grande", "v1t4MTqdfyI", 36883065, ["cover-06"]],
];

const EARLY = 0.25; // the recogniser's word starts run this early on singing
const norm = (s) => s.toLowerCase().replace(/[^a-z]/g, "");

function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
function alike(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const s = 1 - editDistance(a, b) / Math.max(a.length, b.length);
  return s >= 0.6 ? s * 0.8 : 0;
}

/** Her caption words, each at its share of the caption's time on screen. */
function captionWords(video) {
  const runs = JSON.parse(fs.readFileSync(path.join(captionsDir, `${real(video)}.json`), "utf8"));
  const words = [];
  let last = "";
  for (const [text, s, e] of runs) {
    if (text === last) continue; // the same caption read again
    last = text;
    // The caption reader sometimes runs words together; those still match by spelling.
    const parts = text.split(/\s+/).map(norm).filter(Boolean).filter((w) => !["sign", "language", "cover", "with", "acapella"].includes(w));
    parts.forEach((w, k) => words.push({ w, t: s + (k / parts.length) * Math.max(0.2, e - s), first: k === 0 }));
  }
  return words;
}

/** The best-matching stretch of the song for her words, in order (local alignment). */
function localAlign(a, b) {
  const n = a.length, m = b.length, GAP = 0.35;
  const H = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  const P = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1));
  let best = 0, bi = 0, bj = 0;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const sim = alike(a[i - 1].w, b[j - 1].w);
      const diag = H[i - 1][j - 1] + (sim > 0 ? sim : -0.6);
      const up = H[i - 1][j] - GAP, left = H[i][j - 1] - GAP;
      let h = 0, p = 0;
      if (diag > h) { h = diag; p = 3; }
      if (up > h) { h = up; p = 1; }
      if (left > h) { h = left; p = 2; }
      H[i][j] = h; P[i][j] = p;
      if (h > best) { best = h; bi = i; bj = j; }
    }
  }
  const pairs = [];
  for (let i = bi, j = bj; i > 0 && j > 0 && P[i][j];) {
    if (P[i][j] === 3) { if (alike(a[i - 1].w, b[j - 1].w) > 0) pairs.push([a[i - 1], b[j - 1]]); i--; j--; }
    else if (P[i][j] === 1) i--;
    else j--;
  }
  return { score: best, pairs: pairs.reverse() };
}

/** Every timed version of the song on LRCLIB, with the one given first. */
async function lrcVersions(id, title, artist) {
  const one = await (await fetch(`https://lrclib.net/api/get/${id}`)).json();
  await new Promise((z) => setTimeout(z, 1500));
  const q = new URLSearchParams({ track_name: title, artist_name: artist });
  const found = await (await fetch(`https://lrclib.net/api/search?${q}`)).json();
  return [one, ...found.filter((x) => x.id !== id)].filter((x) => x.syncedLyrics).map((x) => ({ id: x.id, lines: lrcLines(x.syncedLyrics) }));
}

function lrcLines(syncedLyrics) {
  return syncedLyrics.split("\n").flatMap((l) => {
    const m = l.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/);
    if (!m || !m[3].trim()) return [];
    return [{ t: +m[1] * 60 + +m[2], words: m[3].trim().split(/\s+/).map(norm).filter(Boolean) }];
  });
}

/** How far the video runs ahead of LRCLIB: the most common gap between a line and where its opening words are heard. */
function lyricsOffset(lines, heard, part = [0, Infinity]) {
  const votes = [];
  for (const line of lines) {
    const k = Math.min(3, line.words.length);
    if (k < 2) continue;
    for (let i = 0; i + k <= heard.length; i++) {
      if (heard[i].t < part[0] || heard[i].t > part[1]) continue;
      if (line.words.slice(0, k).every((w, q) => heard[i + q].w === w)) votes.push(heard[i].t - line.t);
    }
  }
  if (!votes.length) return null;
  let best = 0, bestN = 0;
  for (const v of votes) {
    const n = votes.filter((x) => Math.abs(x - v) < 0.6).length;
    if (n > bestN) { bestN = n; best = v; }
  }
  const near = votes.filter((x) => Math.abs(x - best) < 0.6).sort((x, y) => x - y);
  return { offset: Math.round(near[near.length >> 1] * 10) / 10, votes: bestN };
}

/** The share of words heard in [from, to] that are in the line shown then (or the next). */
function lyricsFit(lines, heard, [from, to], offset) {
  let n = 0, hit = 0;
  for (const h of heard) {
    if (h.t < from || h.t > to) continue;
    n++;
    const t = h.t - offset;
    let i = lines.length - 1;
    while (i > 0 && lines[i].t > t + 0.3) i--;
    if ([lines[i], lines[i + 1]].some((l) => l?.words.includes(h.w))) hit++;
  }
  return n ? hit / n : 0;
}

fs.mkdirSync(outDir, { recursive: true });
const summary = [];
for (const [id, title, artist, video, lrclib, covers] of COVERS) {
  const heard = JSON.parse(fs.readFileSync(path.join(officialDir, `${video}.json`), "utf8"))
    .map(([w, s]) => ({ w: norm(w), t: s + EARLY })).filter((x) => x.w);

  // Her cover that follows the most of the song.
  let chosen = null;
  for (const cover of covers) {
    if (!fs.existsSync(path.join(captionsDir, `${real(cover)}.json`))) continue;
    const words = captionWords(cover);
    const { score, pairs } = localAlign(words, heard);
    if (!chosen || score > chosen.score) chosen = { cover, words, score, pairs };
  }
  if (!chosen || chosen.pairs.length < 6) { console.log(id, "no cover follows the song"); continue; }
  // One pair per caption, at its first matched word, in order on both sides.
  const anchors = [];
  for (const [mine, song] of chosen.pairs) {
    const prev = anchors[anchors.length - 1];
    if (prev && (mine.t - prev[0] < 0.4 || song.t - prev[1] < 0.4)) continue;
    // Her pace stays within reason of the original's (no jumps across the song).
    if (prev && (song.t - prev[1]) / (mine.t - prev[0]) > 3) continue;
    if (prev && (song.t - prev[1]) / (mine.t - prev[0]) < 0.33) continue;
    anchors.push([Math.round(mine.t * 100) / 100, Math.round(song.t * 100) / 100]);
  }
  // The lyrics version that fits the official video best where she signs.
  const part0 = [anchors[0][1] - 5, anchors[anchors.length - 1][1] + 5];
  await new Promise((z) => setTimeout(z, 1500));
  // Each version is tried at its best offset over the whole song and within her
  // part (repeated lines like a chorus vote at each of their times, so neither
  // vote alone is safe), and scored by how many of the words heard in her part
  // are in the line it shows then.
  let lyrics = { id: lrclib, offset: null, fit: -1 };
  for (const v of await lrcVersions(lrclib, title, artist)) {
    for (const [o, bonus] of [[lyricsOffset(v.lines, heard), 0.05], [lyricsOffset(v.lines, heard, part0), 0]]) {
      if (!o) continue;
      // The whole song's offset is the safer one, so it wins near-ties.
      const fit = lyricsFit(v.lines, heard, part0, o.offset);
      if (fit + bonus > lyrics.fit + (lyrics.bonus ?? 0)) lyrics = { id: v.id, offset: o, fit, bonus };
    }
  }
  const offset = lyrics.offset;
  if (process.env.DEBUG) {
    // For checking by eye; stays in the scratch output folder.
    fs.writeFileSync(path.join(outDir, `${id}.pairs.txt`), chosen.pairs.map(([a, b]) => `${a.t.toFixed(1)}\t${b.t.toFixed(1)}\t${a.w}\t${b.w}`).join("\n")
      + "\n--- heard ---\n" + heard.map((h) => `${h.t.toFixed(1)} ${h.w}`).join("\n"));
  }
  const part = [Math.max(0, Math.floor(anchors[0][1] - 2)), Math.ceil(anchors[anchors.length - 1][1] + 3)];
  fs.writeFileSync(path.join(outDir, `${id}.anchors.json`), JSON.stringify(anchors));
  summary.push({ id, title, artist, video, lrclib: lyrics.id, cover: chosen.cover, offset: offset?.offset ?? 0, part, anchors: anchors.length, matched: chosen.pairs.length, of: chosen.words.length });
  console.log(id.padEnd(28), `cover ${chosen.cover}`, `matched ${chosen.pairs.length}/${chosen.words.length} words`, `${anchors.length} anchors`,
    `part ${part[0]}-${part[1]}s`, `lyrics ${lyrics.id} offset ${offset?.offset} (${offset?.votes} votes; fits ${Math.round(lyrics.fit * 100)}%)`);
}
fs.writeFileSync(path.join(outDir, "summary.json"), JSON.stringify(summary, null, 1));
