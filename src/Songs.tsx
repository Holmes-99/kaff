import { useEffect, useState } from "react";
import type { SignData, SignInfo } from "./player/types";
import { Player } from "./Player";
import { loadSign } from "./signs";
import { ALSO_SIGNED, listenLink, signedLink, songOf, SONGS, type Song } from "./songList";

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
  /** One sign, or "all" for every sign in a row. */
  const [showing, setShowing] = useState<string>("all");
  const [data, setData] = useState<SignData[] | null>(null);

  useEffect(() => {
    let current = true;
    setData(null);
    const ids = showing === "all" ? song.signs : [showing];
    Promise.all(ids.map(loadSign)).then((d) => current && setData(d)).catch(() => undefined);
    return () => { current = false; };
  }, [showing, song]);

  return (
    <main className="song">
      <p><a href="#/songs">← All songs</a></p>
      <h1>{song.title}</h1>
      <p className="song-artist">{song.artist}</p>
      <p className="lead">{song.about}</p>

      <div className="song-chips" role="group" aria-label="Choose what she signs">
        <button type="button" aria-pressed={showing === "all"} onClick={() => setShowing("all")}>All in a row</button>
        {song.signs.map((id) => (
          <button key={id} type="button" aria-pressed={showing === id} onClick={() => setShowing(id)}>
            {label(id)}
          </button>
        ))}
      </div>
      <Player signs={data} captions={showing === "all" ? song.signs.map(label) : undefined} label={`The signer is signing ${showing === "all"
        ? song.signs.map(label).join(" ") : label(showing)}`} />

      <div className="song-actions">
        <a className="primary cta" href={`#/sing/${song.id}`}>{done ? "Practise these signs again" : "Learn these signs"}</a>
        <a href={listenLink(song)} target="_blank" rel="noreferrer">Listen to the song</a>
        <a href={signedLink(song)} target="_blank" rel="noreferrer">See it signed on TikTok</a>
      </div>
      <p className="quiet">These are single words sung in the song, not its lyrics. Links open
        YouTube or TikTok in a new tab.</p>
    </main>
  );
}
