import { useEffect, useState } from "react";
import { currentLesson, LESSONS, readDone, saveDone, unlockedSigns } from "./course";
import { Lesson } from "./Lesson";
import { Path } from "./Path";
import type { SignInfo } from "./player/types";
import { Practice } from "./Practice";
import { loadIndex } from "./signs";

type Route = { page: "path" } | { page: "lesson"; id: string } | { page: "practice"; sign: string | null };

function readRoute(): Route {
  const [page, id] = location.hash.replace(/^#\/?/, "").split("/");
  if (page === "lesson" && id) return { page: "lesson", id };
  if (page === "practice") return { page: "practice", sign: id ?? null };
  return { page: "path" };
}

const go = (hash: string) => { location.hash = hash; };

export function App() {
  const [route, setRoute] = useState<Route>(readRoute);
  const [index, setIndex] = useState<SignInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string[]>(readDone);

  useEffect(() => {
    const onHash = () => setRoute(readRoute());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    loadIndex().then(setIndex)
      .catch(() => setError("The signs couldn't load. Check your connection, then reload the page."));
  }, []);

  const lesson = route.page === "lesson" ? LESSONS.find((l) => l.id === route.id) : undefined;
  // Only lessons already reached can be opened from a link.
  const reachable = lesson && (done.includes(lesson.id) || currentLesson(done)?.id === lesson.id);

  const finish = () => {
    if (!lesson) return;
    const next = done.includes(lesson.id) ? done : [...done, lesson.id];
    setDone(next);
    saveDone(next);
    go("/");
  };

  const inLesson = route.page === "lesson" && reachable;
  return (
    <div className="app" data-page={inLesson ? "lesson" : route.page}>
      {!inLesson && (
        <header className="bar">
          <a className="brand" href="#/">Kaff <span lang="ar" dir="rtl">كفّ</span></a>
          <nav aria-label="Main">
            <a href="#/" aria-current={route.page === "path" ? "page" : undefined}>Lessons</a>
            <a href="#/practice" aria-current={route.page === "practice" ? "page" : undefined}>Practice</a>
          </nav>
        </header>
      )}

      {error && <p className="page-message" role="alert">{error}</p>}
      {!error && !index && <p className="page-message" role="status">Loading…</p>}

      {index && route.page === "path" && (
        <Path done={done} index={index} onStart={(id) => go(`/lesson/${id}`)} />
      )}
      {index && route.page === "lesson" && (reachable
        ? <Lesson key={lesson!.id} lesson={lesson!} index={index}
          learned={unlockedSigns(done)} onFinish={finish} onClose={() => go("/")} />
        : <p className="page-message">Finish the lessons before this one first. <a href="#/">Back to lessons</a></p>)}
      {index && route.page === "practice" && (
        <Practice unlocked={unlockedSigns(done)} index={index} openId={route.sign}
          onOpen={(id) => go(id ? `/practice/${id}` : "/practice")} />
      )}

      {!inLesson && (
        <footer className="foot">
          <p>Kaff teaches American Sign Language with a 3D signer moved by recordings of real
            signers. No sign has been checked by a fluent Deaf signer yet, so use it alongside
            a teacher.</p>
        </footer>
      )}
    </div>
  );
}
