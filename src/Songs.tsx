import { useEffect, useMemo, useState } from "react";
import type { Performance, SignData, SignInfo } from "./player/types";
import { Player } from "./Player";
import { loadSign } from "./signs";
import { ALSO_SIGNED, signedLink, songMusic, songOf, SONGS, type Song } from "./songList";
import { Lyrics } from "./Lyrics";
import { YouTube, type SongClock } from "./YouTube";
import { spoken } from "./course";

/** Learn with songs: the list, or one song's page. */
export function Songs({ openId, done, index }: { openId: string | null; done: string[]; index: SignInfo[] }) {
  const song = openId ? songOf(openId) : undefined;
  if (song) return <SongPage song={song} done={done.includes(`song-${song.id}`)} index={index} />;
  const label = (id: string) => index.find((s) => s.id === id)?.label ?? id;

  return (
    <main className="songs">
      <h1>Learn with songs</h1>
      <p className="lead">Signing along to music is one of the most popular ways people
        discover ASL on TikTok. Learn the signs for words sung in these songs, then
        play the song and catch them as they come.</p>
      <ul className="song-list">
        {SONGS.map((s) => (
          <li key={s.id}>
            <a className="song-card" href={`#/songs/${s.id}`}>
              <span className="song-title">{s.title}</span>
              <span className="song-artist">{s.artist}</span>
              <span className="song-signs">{s.signs.map(label).join(" · ")}</span>
              {done.includes(`song-${s.id}`) && <span className="song-done">✓ Learned</span>}
            </a>
          </li>
        ))}
      </ul>

      <section className="also" aria-labelledby="also">
        <h2 id="also">Also famous for their signed covers</h2>
        <p className="quiet">Kaff doesn't have the signs for these yet. Watch how people sign them.</p>
        <ul>
          {ALSO_SIGNED.map((s) => (
            <li key={s.title}>
              <a href={signedLink(s)} target="_blank" rel="noreferrer">{s.title}</a>
              <span className="quiet"> by {s.artist}</span>
            </li>
          ))}
        </ul>
      </section>

      <details className="about">
        <summary>Is signing a song real ASL?</summary>
        <p>Not always. Many viral covers sign each English word in order, which is called
          Signed English, and some are made up by people still learning. A Deaf ASL performer
          translates what the song means, with their own rhythm and grammar. Kaff only
          teaches single words here, so you can recognise them in any version.</p>
      </details>
    </main>
  );
}

function SongPage({ song, done, index }: { song: Song; done: boolean; index: SignInfo[] }) {
  const label = (id: string) => index.find((s) => s.id === id)?.label ?? id;
  const music = songMusic(song.id);
  /** "song" to sign along with the music, "all" for the signs in a row, or one sign. */
  const [showing, setShowing] = useState<string>("all");
  const [data, setData] = useState<SignData[] | null>(null);
  const [clock, setClock] = useState<SongClock | null>(null);
  const [failed, setFailed] = useState(false);
  // A whole signed performance of this song, shared by its performer.
  const [performance, setPerformance] = useState<Performance | null>(null);
  useEffect(() => {
    let current = true;
    setPerformance(null);
    fetch(`performances/${song.id}.json`)
      .then((r) => (r.ok && r.headers.get("content-type")?.includes("json") ? r.json() as Promise<Performance> : null))
      .catch(() => null)
      .then((p) => { if (current) setPerformance(p); });
    return () => { current = false; };
  }, [song.id]);
  const playing = showing === "song" && !!music;
  const ids = useMemo(() => playing ? music!.cues.map(([id]) => id)
    : showing === "all" ? song.signs : [showing], [playing, music, showing, song]);
  const cues = useMemo(() => music?.cues.map(([, t]) => t) ?? [], [music]);

  useEffect(() => {
    let current = true;
    setData(null);
    const unique = [...new Set(ids)];
    Promise.all(unique.map(loadSign)).then((d) => {
      if (current) setData(ids.map((id) => d[unique.indexOf(id)]));
    }).catch(() => undefined);
    return () => { current = false; };
  }, [ids]);

  const choose = (next: string) => { setFailed(false); setShowing(next); };

  return (
    <main className="song">
      <p><a href="#/songs">← All songs</a></p>
      <h1>{song.title}</h1>
      <p className="song-artist">{song.artist}</p>
      <p className="lead">{song.about}</p>

      <div className="song-chips" role="group" aria-label="Choose what she signs">
        {music && (
          <button type="button" className="play-song" aria-pressed={playing}
            onClick={() => choose(playing ? "all" : "song")}>
            {playing ? "■ Stop the song" : "▶ Play the song"}
          </button>
        )}
        <button type="button" aria-pressed={showing === "all"} onClick={() => choose("all")}>All in a row</button>
        {song.signs.map((id) => (
          <button key={id} type="button" aria-pressed={showing === id} onClick={() => choose(id)}>
            {label(id)}
          </button>
        ))}
      </div>
      <Player signs={data} captions={!playing && showing === "all" ? ids.map(label) : undefined}
        voice={playing ? undefined : ids.map((id) => spoken(label(id)))}
        music={playing ? { cues, clock, performance } : undefined}
        label={`The signer is signing ${ids.map(label).join(" ")}`} />
      {playing && <Lyrics song={song.id} source={song.lyrics} clock={clock} signs={song.signs} />}
      {playing && (failed
        ? <p className="stage-message" role="alert">The song couldn't load. Check your connection, or try again later.</p>
        : <YouTube videoId={music!.video} title={`${song.title} by ${song.artist}, from YouTube`} part={song.part}
          onClock={setClock} onError={() => setFailed(true)} />)}
      {playing && performance?.credits && performance.credits.length > 0 && (
        <p className="quiet">Signed by {performance.credits.map((c, i) => (
          <span key={i}>{i > 0 && " and "}{c.url ? <a href={c.url} target="_blank" rel="noreferrer">{c.name}</a> : c.name}</span>
        ))}, shared with their permission. Kaff's signer follows their hands.</p>
      )}
      {playing && <p className="quiet">Tap any word to jump the song there. Pink words are ones Kaff teaches. The song plays from
        its official YouTube video.</p>}

      <div className="song-actions">
        <a className="primary cta" href={`#/sing/${song.id}`}>{done ? "Practise these signs again" : "Learn these signs"}</a>
        <a href={signedLink(song)} target="_blank" rel="noreferrer">See it signed on TikTok</a>
      </div>
      <p className="quiet">Lyrics come from LRCLIB. When each word lights up was measured from the
        song itself; a few lines that couldn't be heard clearly are spread out evenly instead.</p>
    </main>
  );
}
