import { currentLesson, phraseOf, UNITS } from "./course";
import type { SignInfo } from "./player/types";

/** The course, top to bottom. Done lessons can be redone; later ones stay locked. */
export function Path({ done, index, due, onStart }: {
  done: string[];
  /** Learned signs and phrases due for review. */
  due: number;
  index: SignInfo[];
  onStart: (lessonId: string) => void;
}) {
  const current = currentLesson(done);
  const label = (id: string) => index.find((s) => s.id === id)?.label ?? id;
  const total = UNITS.reduce((n, u) => n + u.lessons.length, 0);

  return (
    <main className="path">
      <div className="path-intro">
        <h1>{done.length === 0 ? "Start with your first sign" : current ? "Keep going" : "Course complete"}</h1>
        <p className="quiet">{done.length} of {total} lessons done. Each lesson takes about 3 minutes.</p>
        {due > 0 && (
          <a className="review-due" href="#/review">
            <strong>Review</strong> {due === 1 ? "1 sign is" : `${Math.min(due, 10)} signs are`} due to practise again
          </a>
        )}
      </div>

      {UNITS.map((unit, u) => (
        <section key={unit.title} className="unit" aria-labelledby={`unit-${u}`}>
          <h2 id={`unit-${u}`}><span>Unit {u + 1}</span> {unit.title}</h2>
          <ol className="stones">
            {unit.lessons.map((lesson) => {
              const isDone = done.includes(lesson.id);
              const isCurrent = current?.id === lesson.id;
              const state = isDone ? "done" : isCurrent ? "current" : "locked";
              const items = [...lesson.signs.map(label), ...(lesson.phrases ?? []).map((p) => phraseOf(p)?.english ?? p)];
              const detail = lesson.talk ? "A conversation" : items.length > 0 ? items.join(", ") : "Quiz on this unit";
              return (
                <li key={lesson.id} data-state={state} data-id={lesson.id}>
                  <button type="button" className="stone" disabled={state === "locked"}
                    aria-current={isCurrent ? "step" : undefined}
                    onClick={() => onStart(lesson.id)}>
                    <span className="mark" aria-hidden="true">
                      {isDone ? "✓" : state === "locked" ? "" : "▶"}
                    </span>
                    <span className="stone-text">
                      <strong>{lesson.title}</strong>
                      <small>{state === "locked" ? "Locked" : detail}{isDone ? " · Done" : ""}</small>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </main>
  );
}
