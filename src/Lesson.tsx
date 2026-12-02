import { useEffect, useMemo, useRef, useState } from "react";
import { LESSONS, quizSigns, shuffle, startHint, type Lesson as LessonData } from "./course";
import type { SignData, SignInfo } from "./player/types";
import { Player } from "./Player";
import { loadSign } from "./signs";

type Step =
  | { kind: "meet"; sign: string }
  | { kind: "copy"; sign: string }
  | { kind: "quiz"; sign: string; options: string[] };

function quiz(sign: string, pool: string[]): Step {
  const others = shuffle(pool.filter((s) => s !== sign)).slice(0, 2);
  return { kind: "quiz", sign, options: shuffle([sign, ...others]) };
}

function buildSteps(lesson: LessonData, learned: string[], all: string[]): Step[] {
  const steps: Step[] = lesson.signs.flatMap((sign) => [
    { kind: "meet", sign } as Step,
    { kind: "copy", sign } as Step,
  ]);
  const own = quizSigns(lesson);
  // Wrong choices come from signs met so far; early on, from the whole course.
  const pool = [...new Set([...own, ...learned])];
  const choices = pool.length >= 3 ? pool : all;
  // One earlier sign comes back, so older signs stay fresh.
  const older = shuffle(learned.filter((s) => !own.includes(s))).slice(0, 1);
  return [...steps, ...shuffle([...own, ...older]).map((s) => quiz(s, choices))];
}

export function Lesson({ lesson, index, learned, onFinish, onClose }: {
  lesson: LessonData;
  index: SignInfo[];
  learned: string[];
  onFinish: () => void;
  onClose: () => void;
}) {
  const [steps, setSteps] = useState<Step[]>(() =>
    buildSteps(lesson, learned, index.map((s) => s.id)));
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [mistakes, setMistakes] = useState(0);
  const [sign, setSign] = useState<SignData | null>(null);
  const [failed, setFailed] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const finished = at >= steps.length;
  const step = steps[Math.min(at, steps.length - 1)];
  const label = (id: string) => index.find((s) => s.id === id)?.label ?? id;
  const total = useMemo(() => steps.length, [steps]);

  useEffect(() => {
    if (finished) return;
    let current = true;
    setSign(null);
    setFailed(false);
    loadSign(step.sign).then((data) => current && setSign(data)).catch(() => current && setFailed(true));
    return () => { current = false; };
  }, [step.sign, finished]);

  // Each new step starts at its heading, for keyboard and screen reader users.
  useEffect(() => headingRef.current?.focus(), [at]);

  const next = () => {
    setPicked(null);
    setAt((n) => n + 1);
  };

  const pick = (option: string) => {
    if (picked || step.kind !== "quiz") return;
    setPicked(option);
    if (option !== step.sign) {
      setMistakes((n) => n + 1);
      // Missed questions come back at the end, with fresh choices.
      setSteps((list) => [...list, { ...step, options: shuffle(step.options) }]);
    }
  };

  if (finished) {
    const nextLesson = LESSONS[LESSONS.indexOf(lesson) + 1];
    return (
      <main className="lesson-done">
        <h1 ref={headingRef} tabIndex={-1}>Lesson complete</h1>
        {lesson.signs.length > 0
          ? <p>New signs: {lesson.signs.map(label).join(", ")}.</p>
          : <p>You reviewed {quizSigns(lesson).length} signs.</p>}
        <p className="quiet">{mistakes === 0 ? "No mistakes."
          : `${mistakes} wrong ${mistakes === 1 ? "answer" : "answers"}, each one asked again until you got it.`}</p>
        <button type="button" className="primary" onClick={onFinish}>
          {nextLesson ? "Continue" : "Finish the course"}
        </button>
      </main>
    );
  }

  const correct = picked !== null && step.kind === "quiz" && picked === step.sign;
  const heading = {
    meet: `New sign: ${label(step.sign)}`,
    copy: "Your turn",
    quiz: "What does this sign mean?",
  }[step.kind];
  const playerLabel = step.kind === "quiz"
    ? "The signer is signing the word to guess"
    : `The signer is signing ${label(step.sign)}`;

  return (
    <main className="lesson">
      <div className="lesson-top">
        <button type="button" className="close" onClick={onClose} aria-label="Leave the lesson">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
        </button>
        <div className="progress" role="progressbar" aria-label="Lesson progress"
          aria-valuemin={0} aria-valuemax={total} aria-valuenow={at}>
          <span style={{ inlineSize: `${(at / total) * 100}%` }} />
        </div>
      </div>

      <h1 ref={headingRef} tabIndex={-1} className="step-title">{heading}</h1>
      {step.kind === "meet" && sign && <p className="step-note">{startHint(sign)} Watch it a few times.</p>}
      {step.kind === "copy" && (
        <p className="step-note">Now slower. Sign {label(step.sign)} with your own hand, along with her. Turn on Path to see how the hand moves.</p>
      )}

      {failed
        ? <p className="stage-message" role="alert">This sign couldn't load. Check your connection.</p>
        : <Player sign={sign} speed={step.kind === "copy" ? "slow" : "medium"} label={playerLabel} />}

      {step.kind === "quiz" && (
        <div className="choices" role="group" aria-label="Choose an answer">
          {step.options.map((o) => (
            <button key={o} type="button" disabled={picked !== null}
              data-state={picked === null ? undefined : o === step.sign ? "right" : o === picked ? "wrong" : undefined}
              onClick={() => pick(o)}>{label(o)}</button>
          ))}
        </div>
      )}

      <div className="answer" data-state={picked === null ? undefined : correct ? "right" : "wrong"}>
        <p role="status">
          {picked === null ? "" : correct ? "Correct!" : `Not quite. This is ${label(step.sign)}.`}
        </p>
        {(step.kind !== "quiz" || picked !== null) && (
          <button type="button" className="primary" onClick={next} disabled={!sign && !failed}>
            Continue
          </button>
        )}
      </div>
    </main>
  );
}
