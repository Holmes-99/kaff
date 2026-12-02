import { useEffect, useRef, useState } from "react";
import {
  LESSONS, PHRASES, phraseOf, quizItems, shuffle, spoken, startHint, type Lesson as LessonData,
} from "./course";
import type { SignData, SignInfo } from "./player/types";
import { Player } from "./Player";
import { Say } from "./Say";
import { loadSign } from "./signs";

// An item is a sign id or a phrase id. A phrase is several signs in a row.
type Step =
  | { kind: "meet"; item: string }
  | { kind: "phrase"; item: string }
  | { kind: "copy"; item: string }
  | { kind: "quiz"; item: string; options: string[] };

function quiz(item: string, pool: string[]): Step {
  const others = shuffle(pool.filter((s) => s !== item)).slice(0, 2);
  return { kind: "quiz", item, options: shuffle([item, ...others]) };
}

function buildSteps(lesson: LessonData, learned: string[], allSigns: string[]): Step[] {
  const steps: Step[] = [
    ...lesson.signs.flatMap((item) => [{ kind: "meet", item }, { kind: "copy", item }] as Step[]),
    ...(lesson.phrases ?? []).flatMap((item) => [{ kind: "phrase", item }, { kind: "copy", item }] as Step[]),
  ];
  const own = quizItems(lesson);
  // Wrong choices are the same kind of thing: signs for a sign, phrases for a phrase.
  // They come from what was met so far, or the whole course early on.
  const choices = (item: string) => {
    const isPhrase = !!phraseOf(item);
    const all = isPhrase ? PHRASES.map((p) => p.id) : allSigns;
    const met = [...new Set([...own, ...learned])].filter((x) => !!phraseOf(x) === isPhrase);
    return met.length >= 3 ? met : all;
  };
  // One earlier sign comes back, so older signs stay fresh.
  const older = shuffle(learned.filter((s) => !own.includes(s) && !phraseOf(s))).slice(0, 1);
  return [...steps, ...shuffle([...own, ...older]).map((s) => quiz(s, choices(s)))];
}

export function Lesson({ lesson, index, learned, onFinish, onClose }: {
  lesson: LessonData;
  index: SignInfo[];
  /** Signs and phrases from lessons already done. */
  learned: string[];
  onFinish: () => void;
  onClose: () => void;
}) {
  const [steps, setSteps] = useState<Step[]>(() =>
    buildSteps(lesson, learned, index.map((s) => s.id)));
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [mistakes, setMistakes] = useState(0);
  const [signs, setSigns] = useState<SignData[] | null>(null);
  const [failed, setFailed] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const finished = at >= steps.length;
  const step = steps[Math.min(at, steps.length - 1)];
  const phrase = phraseOf(step.item);
  const signLabel = (id: string) => index.find((s) => s.id === id)?.label ?? id;
  /** What a learner reads for an item: a sign's name, or a phrase's meaning. */
  const label = (id: string) => phraseOf(id)?.english ?? signLabel(id);
  const english = (id: string) => phraseOf(id)?.english ?? spoken(signLabel(id));
  const gloss = (id: string) => (phraseOf(id)?.signs ?? [id]).map(signLabel).join(" ");

  useEffect(() => {
    if (finished) return;
    let current = true;
    setSigns(null);
    setFailed(false);
    Promise.all((phraseOf(step.item)?.signs ?? [step.item]).map(loadSign))
      .then((data) => current && setSigns(data))
      .catch(() => current && setFailed(true));
    return () => { current = false; };
  }, [step.item, finished]);

  // Each new step starts at its heading, for keyboard and screen reader users.
  useEffect(() => headingRef.current?.focus(), [at]);

  const next = () => {
    setPicked(null);
    setAt((n) => n + 1);
  };

  const pick = (option: string) => {
    if (picked || step.kind !== "quiz") return;
    setPicked(option);
    if (option !== step.item) {
      setMistakes((n) => n + 1);
      // Missed questions come back at the end, with fresh choices.
      setSteps((list) => [...list, { ...step, options: shuffle(step.options) }]);
    }
  };

  if (finished) {
    const nextLesson = LESSONS[LESSONS.indexOf(lesson) + 1];
    const newItems = [...lesson.signs.map(signLabel), ...(lesson.phrases ?? []).map(label)];
    return (
      <main className="lesson-done">
        <h1 ref={headingRef} tabIndex={-1}>Lesson complete</h1>
        {newItems.length > 0
          ? <p>New: {newItems.join(", ")}.</p>
          : <p>You reviewed {quizItems(lesson).length} signs and phrases.</p>}
        <p className="quiet">{mistakes === 0 ? "No mistakes."
          : `${mistakes} wrong ${mistakes === 1 ? "answer" : "answers"}, each one asked again until you got it.`}</p>
        <button type="button" className="primary" onClick={onFinish}>
          {nextLesson ? "Continue" : "Finish the course"}
        </button>
      </main>
    );
  }

  const correct = picked !== null && step.kind === "quiz" && picked === step.item;
  const heading = {
    meet: `New sign: ${label(step.item)}`,
    phrase: `New phrase: “${label(step.item)}”`,
    copy: "Your turn",
    quiz: phrase ? "What does this phrase mean?" : "What does this sign mean?",
  }[step.kind];
  const playerLabel = step.kind === "quiz"
    ? `The signer is signing the ${phrase ? "phrase" : "word"} to guess`
    : `The signer is signing ${gloss(step.item)}`;
  const first = signs?.[0];

  return (
    <main className="lesson">
      <div className="lesson-top">
        <button type="button" className="close" onClick={onClose} aria-label="Leave the lesson">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
        </button>
        <div className="progress" role="progressbar" aria-label="Lesson progress"
          aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={at}>
          <span style={{ inlineSize: `${(at / steps.length) * 100}%` }} />
        </div>
      </div>

      <div className="step-head">
        <h1 ref={headingRef} tabIndex={-1} className="step-title">{heading}</h1>
        {(step.kind === "meet" || step.kind === "phrase") && <Say text={english(step.item)} />}
      </div>
      {step.kind === "meet" && first && <p className="step-note">{startHint(first)} Watch it a few times.</p>}
      {step.kind === "phrase" && phrase && (
        <p className="step-note">
          Signed <strong className="gloss">{gloss(step.item)}</strong>. {phrase.note}
        </p>
      )}
      {step.kind === "copy" && (
        <p className="step-note">Now slower. Sign <strong className="gloss">{gloss(step.item)}</strong> with
          your own hands, along with her. Turn on Path to see how the hand moves.</p>
      )}

      {failed
        ? <p className="stage-message" role="alert">This couldn't load. Check your connection.</p>
        : <Player signs={signs} speed={step.kind === "copy" ? "slow" : "medium"} label={playerLabel} />}

      {step.kind === "quiz" && (
        <div className="choices" role="group" aria-label="Choose an answer">
          {step.options.map((o) => (
            <button key={o} type="button" disabled={picked !== null}
              data-state={picked === null ? undefined : o === step.item ? "right" : o === picked ? "wrong" : undefined}
              onClick={() => pick(o)}>{label(o)}</button>
          ))}
        </div>
      )}

      <div className="answer" data-state={picked === null ? undefined : correct ? "right" : "wrong"}>
        <div className="answer-line">
          <p role="status">
            {picked === null ? "" : correct ? "Correct!" : `Not quite. This is “${label(step.item)}”.`}
          </p>
          {picked !== null && <Say text={english(step.item)} />}
        </div>
        {(step.kind !== "quiz" || picked !== null) && (
          <button type="button" className="primary" onClick={next} disabled={!signs && !failed}>
            Continue
          </button>
        )}
      </div>
    </main>
  );
}
