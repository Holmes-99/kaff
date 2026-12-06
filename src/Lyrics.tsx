import { useEffect, useState } from "react";
import type { SongClock } from "./YouTube";
import lyricTimes from "./lyricTimes.json";
import signedWords from "./signedWords.json";

/** Where a song's timed lyrics live on LRCLIB, and how far its video runs ahead of them. */
export interface LyricsSource {
  lrclib: number;
  /**
   * Seconds to add to LRCLIB's times to match the video. Measured against the
   * video's audio. A list of [LRCLIB time, offset] pairs when the video is cut
   * differently from the recording the lyrics were timed on.
   */
  offset: number | [number, number][];
}

function offsetAt(offset: LyricsSource["offset"], t: number) {
  if (typeof offset === "number") return offset;
  let at = offset[0][1];
  for (const [from, off] of offset) if (t >= from) at = off;
  return at;
}

/**
 * When each word of each line starts, in seconds after the line's LRCLIB time,
 * measured from the song (tools/time_songs.mjs). Null where it couldn't be heard.
 */
const MEASURED = lyricTimes as Record<string, (number[] | null)[]>;

/**
 * Where a song has a signed performance, the words the performer was seen to
 * sign, as [line, word] (counting from 0). A word is listed only when her hand
 * is at the sign's place and moving as it is sung; the same word sung while
 * she does something else is not lit.
 */
const SEEN = signedWords as Record<string, number[][]>;

interface Word { text: string; t: number; signed: boolean }
interface Line { t: number; words: Word[] }

/** The longest a line is taken to last when the next one is far off, in seconds. */
const LONGEST_LINE = 7;

/**
 * Timed lyrics, fetched from LRCLIB in the visitor's browser. Each word gets
 * its line's start plus its share of the line, by letters.
 */
async function loadLyrics(song: string, source: LyricsSource, signs: string[]): Promise<Line[]> {
  const r = await fetch(`https://lrclib.net/api/get/${source.lrclib}`);
  if (!r.ok) throw new Error("Lyrics unavailable");
  const { syncedLyrics } = await r.json() as { syncedLyrics?: string };
  if (!syncedLyrics) throw new Error("No timed lyrics");
  const raw = syncedLyrics.split("\n").flatMap((l) => {
    const m = l.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/);
    if (!m || !m[3].trim()) return [];
    const t = +m[1] * 60 + +m[2];
    return [{ t: t + offsetAt(source.offset, t), text: m[3].trim() }];
  });
  const seen = SEEN[song];
  const isSigned = (word: string, line: number, index: number) => {
    if (seen) return seen.some(([l, w]) => l === line && w === index);
    const w = word.toLowerCase().replace(/[^a-z']/g, "");
    return signs.some((s) => w === s || w === `${s}s`);
  };
  return raw.map((line, i) => {
    const end = Math.min(raw[i + 1]?.t ?? Infinity, line.t + LONGEST_LINE);
    const parts = line.text.split(/\s+/);
    // Where the song was measured, each word starts where it is really sung.
    const heard = MEASURED[song]?.[i];
    if (heard && heard.length === parts.length) {
      // A line sung early comes up as its first word starts.
      return { t: line.t + Math.min(0, heard[0]), words: parts.map((text, j) => ({ text, t: line.t + heard[j], signed: isSigned(text, i, j) })) };
    }
    const letters = parts.reduce((n, p) => n + p.length, 0) || 1;
    let before = 0;
    const words = parts.map((text, j) => {
      const t = line.t + (before / letters) * (end - line.t) * 0.9;
      before += text.length;
      return { text, t, signed: isSigned(text, i, j) };
    });
    return { t: line.t, words };
  });
}

/**
 * The song's words under the signer, like captions: the line before, the line
 * being sung, and the next. Every word can be tapped to jump the song there.
 */
export function Lyrics({ song, source, clock, signs }: { song: string; source: LyricsSource; clock: SongClock | null; signs: string[] }) {
  const [lines, setLines] = useState<Line[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [at, setAt] = useState({ line: -1, word: -1 });

  useEffect(() => {
    let current = true;
    setLines(null);
    setFailed(false);
    loadLyrics(song, source, signs)
      .then((l) => { if (current) setLines(l); })
      .catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [song, source.lrclib, JSON.stringify(source.offset), signs.join(" ")]);

  // Follow the song; only re-render when the sung word changes.
  useEffect(() => {
    if (!lines || !clock) return;
    let frame = 0;
    let last = "";
    const tick = () => {
      const t = clock.time();
      let line = -1;
      while (line + 1 < lines.length && lines[line + 1].t <= t) line++;
      let word = -1;
      if (line >= 0) {
        const ws = lines[line].words;
        while (word + 1 < ws.length && ws[word + 1].t <= t) word++;
      }
      const key = `${line}:${word}`;
      if (key !== last) { last = key; setAt({ line, word }); }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [lines, clock]);

  if (failed) return <p className="lyrics-message quiet">The lyrics couldn't load. The song still plays.</p>;
  if (!lines) return <div className="lyrics" aria-busy="true"><p className="lyrics-line" data-on="next">&nbsp;</p></div>;

  // Before the first line, the first line waits in the middle.
  const middle = Math.max(0, at.line);
  const shown = [middle - 1, middle, middle + 1];
  return (
    <div className="lyrics" aria-label="Lyrics. Choose a word to jump the song there.">
      {shown.map((i, row) => {
        const line = lines[i];
        const role = row === 0 ? "past" : row === 1 && at.line >= 0 ? "now" : "next";
        if (!line) return <p key={`${row}-empty`} className="lyrics-line" data-on={role}>&nbsp;</p>;
        return (
          <p key={i} className="lyrics-line" data-on={role}>
            {line.words.map((w, j) => (
              <button key={j} type="button" className="lyrics-word"
                data-signed={w.signed || undefined}
                data-sung={role === "past" || (role === "now" && j <= at.word) || undefined}
                data-current={(role === "now" && j === at.word) || undefined}
                onClick={() => clock?.seek(w.t - 0.25)}>
                {w.text}
              </button>
            ))}
          </p>
        );
      })}
    </div>
  );
}
