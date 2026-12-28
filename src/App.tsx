import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { currentLesson, LESSONS, readDone, saveDone, unlockedPhrases, unlockedSigns } from "./course";
import { Guide } from "./Guide";
import { Home } from "./Home";
import { Lesson } from "./Lesson";
import { dueItems } from "./memory";
import { Path } from "./Path";
import type { SignInfo } from "./player/types";
import { Practice } from "./Practice";
import { loadIndex } from "./signs";
import { SONGS, songLesson, songOf } from "./songList";
import { Songs } from "./Songs";

type Route = { page: "home" } | { page: "path" } | { page: "lesson"; id: string }
  | { page: "review" } | { page: "practice"; sign: string | null } | { page: "songs"; id: string | null } | { page: "sing"; id: string };

function readRoute(): Route {
  const [page, id] = location.hash.replace(/^#\/?/, "").split("/");
  if (page === "lesson" && id) return { page: "lesson", id };
  if (page === "practice") return { page: "practice", sign: id ?? null };
  if (page === "learn") return { page: "path" };
  if (page === "review") return { page: "review" };
  if (page === "songs") return { page: "songs", id: id ?? null };
  if (page === "sing" && id) return { page: "sing", id };
  return { page: "home" };
}

const go = (hash: string) => { location.hash = hash; };

/** Items in one spaced review. */
const REVIEW_DUE = 10;

export function App() {
  const [route, setRoute] = useState<Route>(readRoute);
  const [index, setIndex] = useState<SignInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string[]>(readDone);

  useEffect(() => {
    // Pages morph into each other where the browser can, instead of cutting.
    const onHash = () => {
      const show = () => setRoute(readRoute());
      if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return show();
      document.startViewTransition(() => flushSync(show));
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    loadIndex().then(setIndex)
      .catch(() => setError("The signs couldn't load. Check your connection, then reload the page."));
  }, []);

  const learned = [...unlockedSigns(done), ...unlockedPhrases(done).map((p) => p.id)];
  // Picked once when the review opens, so answering doesn't change the list.
  const [review, setReview] = useState<string[] | null>(null);
  useEffect(() => {
    setReview(route.page === "review" ? dueItems(learned).slice(0, REVIEW_DUE) : null);
  }, [route.page]);

  const lesson = route.page === "lesson" ? LESSONS.find((l) => l.id === route.id) : undefined;
  // Only lessons already reached can be opened from a link.
  const reachable = lesson && (done.includes(lesson.id) || currentLesson(done)?.id === lesson.id);

  const finish = () => {
    if (!lesson) return;
    const next = done.includes(lesson.id) ? done : [...done, lesson.id];
    setDone(next);
    saveDone(next);
    go("/learn");
  };

  const song = route.page === "sing" ? songOf(route.id) : undefined;
  const finishSong = () => {
    if (!song) return;
    const id = `song-${song.id}`;
    const next = done.includes(id) ? done : [...done, id];
    setDone(next);
    saveDone(next);
    go(`/songs/${song.id}`);
  };

  const inLesson = (route.page === "lesson" && reachable) || !!song || (route.page === "review" && !!review?.length);
  return (
    <div className="app" data-page={inLesson ? "lesson" : route.page === "lesson" ? "locked" : route.page}>
      {!inLesson && (<>
        <a className="skip" href="#/" onClick={(e) => {
          // Hash links route pages here, so the skip link moves focus itself.
          e.preventDefault();
          const main = document.querySelector("main");
          main?.setAttribute("tabindex", "-1");
          main?.focus();
        }}>Skip to content</a>
        <header className="bar">
          <a className="brand" href="#/" aria-label="Kaff, كفّ, home">
            <span className="brand-latin" aria-hidden="true">{[..."Kaff"].map((c, i) => <span key={i} style={{ "--i": i } as React.CSSProperties}>{c}</span>)}</span>
            <span className="brand-ar" lang="ar" dir="rtl" aria-hidden="true">كفّ</span>
          </a>
          <nav aria-label="Main">
            <a href="#/" aria-current={route.page === "home" ? "page" : undefined}>Home</a>
            <a href="#/learn" aria-current={route.page === "path" ? "page" : undefined}>Lessons</a>
            <a href="#/songs" aria-current={route.page === "songs" ? "page" : undefined}>Songs</a>
            <a href="#/practice" aria-current={route.page === "practice" ? "page" : undefined}>Practice</a>
            <span className="nav-pill" aria-hidden="true"></span>
          </nav>
        </header>
      </>)}

      {error && <p className="page-message" role="alert">{error}</p>}
      {!error && !index && <p className="page-message" role="status">Loading…</p>}

      {index && route.page === "home" && <Home done={done} index={index} />}
      {index && route.page === "path" && (
        <Path done={done} index={index} due={dueItems(learned).length} onStart={(id) => go(`/lesson/${id}`)} />
      )}
      {index && route.page === "lesson" && (reachable
        ? <Lesson key={lesson!.id} lesson={lesson!} index={index}
          learned={learned} onFinish={finish} onClose={() => go("/learn")} />
        : <p className="page-message">Finish the lessons before this one first. <a href="#/learn">Back to lessons</a></p>)}
      {index && route.page === "review" && review && (review.length > 0
        ? <Lesson key="review" lesson={{ id: "review", title: "Review", signs: [] }} review={review} index={index}
          learned={learned} onFinish={() => go("/learn")} onClose={() => go("/learn")} />
        : <p className="page-message">Nothing to review right now. Signs come back here when you're about to forget
          them. <a href="#/learn">Back to lessons</a></p>)}
      {index && route.page === "songs" && <Songs openId={route.id} done={done} index={index} />}
      {index && song && (
        <Lesson key={song.id} lesson={songLesson(song)} index={index}
          learned={unlockedSigns(done)} onFinish={finishSong} onClose={() => go(`/songs/${song.id}`)} />
      )}
      {index && route.page === "practice" && (
        <Practice unlocked={[...new Set([...unlockedSigns(done), ...SONGS.filter((x) => done.includes(`song-${x.id}`)).flatMap((x) => x.signs)])]} phrases={unlockedPhrases(done)} index={index} openId={route.sign}
          onOpen={(id) => go(id ? `/practice/${id}` : "/practice")} />
      )}

      <Guide firstVisit={done.length === 0} />
      {!inLesson && (
        <footer className="foot">
          <p>Kaff teaches American Sign Language with a 3D signer moved by recordings of real
            signers. No sign has been checked by a fluent Deaf signer yet, so use it alongside
            a teacher.</p>
          <p>Signs from <a href="https://signdata.cc.gatech.edu/view/datasets/popsign_v1_0/index.html">PopSign v1.0</a> by
            Georgia Tech (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>). Signers
            from <a href="https://github.com/microsoft/Microsoft-Rocketbox">Microsoft Rocketbox</a> (MIT).
            Fonts Lemonada and Readex Pro (SIL OFL).</p>
          <p>Privacy: Kaff has no accounts and no tracking. Your progress stays in this browser.
            Songs play from YouTube (youtube-nocookie.com) only after you press Play the song.</p>
        </footer>
      )}
    </div>
  );
}
