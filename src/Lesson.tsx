import { useEffect, useRef, useState } from "react";
import {
  LESSONS, PHRASES, TALKS, phraseOf, quizItems, shuffle, spoken, startHint, talkOf, type Lesson as LessonData, type Talk,
} from "./course";
import type { SignData, SignInfo } from "./player/types";
import { CameraCoach } from "./camera/CameraCoach";
import { cameraChoice, chooseCamera } from "./camera/choice";
import { remember } from "./memory";
import { Player } from "./Player";
import { Say } from "./Say";
import { loadSign } from "./signs";

// An item is a sign id or a phrase id. A phrase is several signs in a row.
type Step =
  | { kind: "meet"; item: string }
  | { kind: "phrase"; item: string }
  /** "Is she signing X?" She signs `shown`, which is the item or another sign. */
  | { kind: "check"; item: string; shown: string }
  /** Tap a phrase's signs into ASL order. */
  | { kind: "order"; item: string; tiles: string[] }
  | { kind: "quiz"; item: string; options: string[] }
  /** Your turn: sign it to the camera. */
  | { kind: "sign"; item: string }
  /** In a conversation (`item` is its id): what did the signer just say? */
  | { kind: "hear"; item: string; line: number; options: string[] }
  /** In a conversation: reply by putting signs in order, among a few extra. */
  | { kind: "say"; item: string; line: number; tiles: string[] };

function quiz(item: string, pool: string[]): Step {
  const others = shuffle(pool.filter((s) => s !== item)).slice(0, 2);
  return { kind: "quiz", item, options: shuffle([item, ...others]) };
}

function check(item: string, pool: string[]): Step {
  const others = pool.filter((s) => s !== item);
  const shown = others.length > 0 && Math.random() < 0.5
    ? others[Math.floor(Math.random() * others.length)] : item;
  return { kind: "check", item, shown };
}

function order(item: string): Step {
  const signs = phraseOf(item)!.signs;
  let tiles = shuffle(signs);
  // Never hand out the answer already in order.
  for (let tries = 0; tiles.join() === signs.join() && tries < 10; tries++) tiles = shuffle(signs);
  return { kind: "order", item, tiles };
}

/** Wrong meanings for a line: what others say in the course's conversations and phrases. */
function hear(talk: Talk, line: number): Step {
  const english = talk.lines[line].english;
  const pool = [...new Set([...TALKS.flatMap((t) => t.lines.map((l) => l.english)), ...PHRASES.map((p) => p.english)])]
    .filter((e) => e !== english);
  return { kind: "hear", item: talk.id, line, options: shuffle([english, ...shuffle(pool).slice(0, 2)]) };
}

function say(talk: Talk, line: number): Step {
  const { signs, extra = [] } = talk.lines[line];
  let tiles = shuffle([...signs, ...extra]);
  for (let tries = 0; tiles.slice(0, signs.length).join() === signs.join() && tries < 10; tries++) tiles = shuffle(tiles);
  return { kind: "say", item: talk.id, line, tiles };
}

/**
 * What kind of thing an item is: a letter, a number, a word or a phrase. Wrong
 * choices are always the same kind, so a letter is never told apart from a word.
 */
type Kind = (id: string) => string;

/** Tries on camera before a learner may go on without getting it. */
const SIGN_TRIES = 3;

const REVIEW_SIZE = 12;
/** In a spaced review: signs also signed on camera. */
const REVIEW_SIGNED = 4;

function buildSteps(lesson: LessonData, learned: string[], allSigns: string[], kindOf: Kind, camera: boolean,
  review?: string[]): Step[] {
  if (review) {
    // What is due: recognise each one, and sign a few of the signs yourself.
    const pool = (item: string) => {
      const same = learned.filter((x) => kindOf(x) === kindOf(item));
      return same.length >= 3 ? same : [...allSigns, ...PHRASES.map((p) => p.id)].filter((x) => kindOf(x) === kindOf(item));
    };
    let signed = 0;
    return review.flatMap((item): Step[] => [quiz(item, pool(item)),
      ...(camera && !phraseOf(item) && signed++ < REVIEW_SIGNED ? [{ kind: "sign", item } as Step] : [])]);
  }
  const talk = lesson.talk ? talkOf(lesson.talk) : undefined;
  if (talk) {
    // Line by line: understand theirs, build yours, and sign a one-sign reply.
    return talk.lines.flatMap((l, i): Step[] => l.who === "them" ? [hear(talk, i)]
      : [say(talk, i), ...(camera && l.signs.length === 1 ? [{ kind: "sign", item: l.signs[0] } as Step] : [])]);
  }
  const own = quizItems(lesson);
  const met = [...new Set([...own, ...learned])];
  const alike = (pool: string[], item: string) => pool.filter((x) => kindOf(x) === kindOf(item));
  const toCheck = (item: string) => {
    const pool = alike(met, item);
    return pool.length >= 2 ? pool : alike(allSigns, item);
  };
  const steps: Step[] = [
    // Meet it, tell it apart, then sign it yourself.
    ...lesson.signs.flatMap((item) => [{ kind: "meet", item }, check(item, toCheck(item)),
      ...(camera ? [{ kind: "sign", item }] : [])] as Step[]),
    ...(lesson.phrases ?? []).flatMap((item) => [{ kind: "phrase", item }, order(item)] as Step[]),
  ];
  // Wrong choices are the same kind of thing. They come from what was met so
  // far, or the whole course early on.
  const choices = (item: string) => {
    const same = alike(met, item);
    return same.length >= 3 ? same : alike([...allSigns, ...PHRASES.map((p) => p.id)], item);
  };
  // One earlier sign comes back, so older signs stay fresh.
  const older = shuffle(learned.filter((s) => !own.includes(s) && !phraseOf(s))).slice(0, 1);
  // A review asks about a dozen of the unit's items, a different dozen each time.
  const asked = lesson.signs.length === 0 && !lesson.phrases?.length ? shuffle(own).slice(0, REVIEW_SIZE) : own;
  return [...steps, ...shuffle([...asked, ...older]).map((s) => quiz(s, choices(s)))];
}

export function Lesson({ lesson, review, index, learned, onFinish, onClose }: {
  lesson: LessonData;
  /** A spaced review of these items, instead of the lesson's own. */
  review?: string[];
  index: SignInfo[];
  /** Signs and phrases from lessons already done. */
  learned: string[];
  onFinish: () => void;
  onClose: () => void;
}) {
  const allSigns = index.map((s) => s.id);
  const kindOf = (id: string) => {
    if (phraseOf(id)) return "phrase";
    const group = index.find((s) => s.id === id)?.group;
    return group === "Letters" ? "letter" : group === "Numbers" ? "number" : "sign";
  };
  const [steps, setSteps] = useState<Step[]>(() =>
    buildSteps(lesson, learned, allSigns, kindOf, cameraChoice() !== "later", review));
  /** What this lesson asks about. */
  const own = review ?? quizItems(lesson);
  /** On a Your turn step: tries so far, and whether one was right. */
  const [tries, setTries] = useState(0);
  const [signed, setSigned] = useState(false);
  const [cameraOn, setCameraOn] = useState(() => cameraChoice() === "on");
  const [at, setAt] = useState(0);
  /** The chosen option in a quiz, or "yes" / "no" in a check. */
  const [picked, setPicked] = useState<string | null>(null);
  /** Tiles placed so far in an order step, as positions in `tiles`. */
  const [built, setBuilt] = useState<number[]>([]);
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
  const lineNo = step.kind === "hear" || step.kind === "say" ? step.line : -1;
  const talk = lineNo >= 0 ? talkOf(step.item) : undefined;
  const line = talk?.lines[lineNo];

  // Each new step starts at its heading, for keyboard and screen reader users.
  useEffect(() => headingRef.current?.focus(), [at]);

  const next = () => {
    setPicked(null);
    setBuilt([]);
    setTries(0);
    setSigned(false);
    setAt((n) => n + 1);
  };

  /** "Can't use the camera now": no Your turn steps for an hour. */
  const skipCamera = () => {
    chooseCamera("later");
    setCameraOn(false);
    setTries(0);
    setSigned(false);
    setSteps((list) => list.filter((s, i) => i < at || s.kind !== "sign"));
  };

  /** A wrong answer comes back at the end of the lesson, freshly mixed. */
  const missed = () => {
    setMistakes((n) => n + 1);
    const pool = [...new Set([...own, ...learned])].filter((x) => kindOf(x) === kindOf(step.item));
    const retry: Step = step.kind === "quiz" || step.kind === "hear" ? { ...step, options: shuffle(step.options) }
      : step.kind === "say" ? say(talk!, lineNo)
      : step.kind === "check" ? check(step.item, pool.length >= 2 ? pool : allSigns.filter((x) => kindOf(x) === kindOf(step.item)))
      : step.kind === "order" ? order(step.item) : step;
    setSteps((list) => [...list, retry]);
  };

  const answered = step.kind === "order"
    ? built.length === step.tiles.length
    : step.kind === "say" ? built.length === line!.signs.length
    : step.kind === "sign" ? signed || tries >= SIGN_TRIES
    : picked !== null;
  const correct = !answered ? false
    : step.kind === "sign" ? signed
    : step.kind === "quiz" ? picked === step.item
    : step.kind === "check" ? (picked === "yes") === (step.shown === step.item)
    : step.kind === "order" ? built.map((i) => step.tiles[i]).join() === phrase!.signs.join()
    : step.kind === "hear" ? picked === line!.english
    : step.kind === "say" ? built.map((i) => step.tiles[i]).join() === line!.signs.join()
    : true;

  // What the signer signs. Before a reply is built, the line being answered.
  const cue = talk?.lines.slice(0, lineNo).reverse().find((l) => l.who === "them");
  const playList = line ? (step.kind === "say" && !answered && cue ? cue.signs : line.signs)
    : phraseOf(step.kind === "check" ? step.shown : step.item)?.signs ?? [step.kind === "check" ? step.shown : step.item];
  const playKey = playList.join(" ");

  useEffect(() => {
    if (finished) return;
    let current = true;
    setSigns(null);
    setFailed(false);
    Promise.all(playKey.split(" ").map(loadSign))
      .then((data) => current && setSigns(data))
      .catch(() => current && setFailed(true));
    return () => { current = false; };
  }, [playKey, at, finished]);

  const pick = (option: string) => {
    if (picked || (step.kind !== "quiz" && step.kind !== "check" && step.kind !== "hear")) return;
    setPicked(option);
    const right = step.kind === "quiz" ? option === step.item
      : step.kind === "hear" ? option === line!.english
      : (option === "yes") === (step.shown === step.item);
    if (step.kind !== "hear") remember(step.item, right);
    if (!right) missed();
  };

  const place = (tile: number) => {
    if ((step.kind !== "order" && step.kind !== "say") || answered || built.includes(tile)) return;
    const now = [...built, tile];
    setBuilt(now);
    const want = step.kind === "say" ? line!.signs : phrase!.signs;
    if (now.length !== want.length) return;
    const right = now.map((i) => step.tiles[i]).join() === want.join();
    if (step.kind === "order") remember(step.item, right);
    if (!right) missed();
  };

  if (finished) {
    const nextLesson = LESSONS[LESSONS.indexOf(lesson) + 1];
    const newItems = [...lesson.signs.map(signLabel), ...(lesson.phrases ?? []).map(label)];
    return (
      <main className="lesson-done">
        <h1 ref={headingRef} tabIndex={-1}>Lesson complete</h1>
        {review
          ? <p>You reviewed {review.length} {review.length === 1 ? "sign" : "signs and phrases"}. They'll come back when you're about to forget them.</p>
          : lesson.talk
          ? <p>You held a conversation in ASL.</p>
          : newItems.length > 0
          ? <p>New: {newItems.join(", ")}.</p>
          : <p>You reviewed {Math.min(REVIEW_SIZE, own.length)} of this unit's signs and phrases.</p>}
        <p className="quiet">{mistakes === 0 ? "No mistakes."
          : `${mistakes} wrong ${mistakes === 1 ? "answer" : "answers"}, each one asked again until you got it.`}</p>
        <button type="button" className="primary" onClick={onFinish}>
          {review || nextLesson ? "Continue" : "Finish the course"}
        </button>
      </main>
    );
  }

  const heading = {
    meet: `New ${kindOf(step.item)}: ${label(step.item)}`,
    phrase: `New phrase: “${label(step.item)}”`,
    check: `Is this ${label(step.item)}?`,
    order: `Put “${label(step.item)}” in ASL order`,
    sign: `Your turn: sign ${label(step.item)}`,
    hear: "What did they sign?",
    say: `Reply: “${line?.english}”`,
    quiz: phrase ? "What does this phrase mean?" : kindOf(step.item) === "sign" ? "What does this sign mean?"
      : `Which ${kindOf(step.item)} is this?`,
  }[step.kind];
  const playerLabel = (step.kind === "quiz" || step.kind === "hear" || step.kind === "check") && !answered
    ? `The signer is signing a ${phrase ? "phrase" : "word"} to guess`
    : `The signer is signing ${playList.map(signLabel).join(" ")}`;
  const result = !answered ? ""
    : step.kind === "check"
      ? `${correct ? "Correct!" : "Not quite."} That was ${label(step.shown)}${
        step.shown === step.item ? "." : `, not ${label(step.item)}.`}`
    : step.kind === "order"
      ? correct ? "Correct!" : `Not quite. In ASL it's ${gloss(step.item)}.`
    : step.kind === "hear"
      ? correct ? "Correct!" : `Not quite. They signed “${line!.english}”.`
    : step.kind === "say"
      ? correct ? "Correct!" : `Not quite. In ASL it's ${line!.signs.map(signLabel).join(" ")}.`
    : step.kind === "sign"
      ? correct ? "You signed it!" : `Keep practising ${label(step.item)}: it's in Practice whenever you want it.`
    : correct ? "Correct!" : `Not quite. This is “${label(step.item)}”.`;
  const first = signs?.[0];
  const asks = step.kind === "quiz" || step.kind === "check" || step.kind === "order" || step.kind === "sign"
    || step.kind === "hear" || step.kind === "say";
  const info = index.find((s) => s.id === step.item);
  // On camera, a try is matched against the signs of the same kind met so far.
  const met = new Set([...own, ...learned]);
  const rivals = index.filter((s) => met.has(s.id) && kindOf(s.id) === kindOf(step.item));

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
      {step.kind === "meet" && first && (
        <p className="step-note">{kindOf(step.item) === "sign" ? startHint(first) : first.note} Tap Slow and sign it along.</p>
      )}
      {step.kind === "phrase" && phrase && (
        <p className="step-note">
          Signed <strong className="gloss">{gloss(step.item)}</strong>. {phrase.note}
        </p>
      )}
      {step.kind === "order" && (
        <p className="step-note">Watch, then tap the signs in the order they come.</p>
      )}
      {talk && (
        <ol className="chat" aria-label={talk.title}>
          {/* The last few lines, so the signer stays in view. */}
          {talk.lines.map((l, i) => ({ l, i })).slice(Math.max(0, lineNo - 2), lineNo + 1).map(({ l, i }) => {
            const now = i === lineNo;
            return (
              <li key={i} data-who={l.who} data-now={now || undefined}>
                <span className="who">{l.who === "them" ? "Signer" : "You"}</span>
                {now && !answered ? <span className="quiet">…</span>
                  : <>{l.english} <small className="gloss">{l.signs.map(signLabel).join(" ")}</small></>}
              </li>
            );
          })}
        </ol>
      )}
      {line?.note && (step.kind === "hear" ? answered : true) && <p className="step-note">{line.note}</p>}
      {step.kind === "say" && !answered && (
        <p className="step-note">Tap the signs in ASL order. Not every sign belongs.</p>
      )}
      {step.kind === "sign" && (
        <p className="step-note">Sign it to your camera, then hold your hand still or lower it. Watch the
          signer again any time.</p>
      )}

      {failed
        ? <p className="stage-message" role="alert">This couldn't load. Check your connection.</p>
        : <Player signs={signs} label={playerLabel} tips={!asks || answered || step.kind === "sign"}
          captions={step.kind === "phrase" ? phrase?.signs.map(signLabel)
            : line && answered ? line.signs.map(signLabel) : undefined}
          // Heard while learning a sign or phrase, never while it is being tested.
          voice={step.kind === "phrase" ? phrase?.signs.map((id) => spoken(signLabel(id)))
            : step.kind === "meet" ? [english(step.item)] : undefined} />}

      {step.kind === "sign" && info && (
        <div className="your-turn">
          <CameraCoach key={`${at}-${step.item}`} target={info} options={rivals} startOn={cameraOn}
            onStart={() => { chooseCamera("on"); setCameraOn(true); }}
            onResult={(right) => {
              if (answered) return;
              if (right) { setSigned(true); remember(step.item, true); }
              else setTries((n) => { if (n + 1 >= SIGN_TRIES) remember(step.item, false); return n + 1; });
            }} />
          {!answered && (
            <button type="button" className="skip-camera" onClick={skipCamera}>Can't use the camera now</button>
          )}
        </div>
      )}

      {step.kind === "hear" && (
        <div className="choices" role="group" aria-label="Choose an answer">
          {step.options.map((o) => (
            <button key={o} type="button" disabled={picked !== null}
              data-state={picked === null ? undefined : o === line!.english ? "right" : o === picked ? "wrong" : undefined}
              onClick={() => pick(o)}>{o}</button>
          ))}
        </div>
      )}

      {step.kind === "quiz" && (
        <div className="choices" role="group" aria-label="Choose an answer">
          {step.options.map((o) => (
            <button key={o} type="button" disabled={picked !== null}
              data-state={picked === null ? undefined : o === step.item ? "right" : o === picked ? "wrong" : undefined}
              onClick={() => pick(o)}>{label(o)}</button>
          ))}
        </div>
      )}

      {step.kind === "check" && (
        <div className="choices yes-no" role="group" aria-label="Choose an answer">
          {["yes", "no"].map((o) => {
            const right = (o === "yes") === (step.shown === step.item);
            return (
              <button key={o} type="button" disabled={picked !== null}
                data-state={picked === null ? undefined : right ? "right" : o === picked ? "wrong" : undefined}
                onClick={() => pick(o)}>{o === "yes" ? "Yes" : "No"}</button>
            );
          })}
        </div>
      )}

      {(step.kind === "order" || step.kind === "say") && (
        <div className="order">
          <ol className="built" aria-label="Your order">
            {(step.kind === "say" ? line!.signs : step.tiles).map((_, slot) => {
              const tile = built[slot];
              return (
                <li key={slot}>
                  {tile === undefined
                    ? <span className="slot" aria-label="Empty" />
                    : <button type="button" className="tile" disabled={answered}
                      data-state={answered ? (correct ? "right" : "wrong") : undefined}
                      aria-label={`Remove ${signLabel(step.tiles[tile])}`}
                      onClick={() => setBuilt(built.slice(0, slot))}>{signLabel(step.tiles[tile])}</button>}
                </li>
              );
            })}
          </ol>
          <div className="tiles" role="group" aria-label="Signs to place">
            {step.tiles.map((id, i) => (
              <button key={i} type="button" className="tile" disabled={answered || built.includes(i)}
                onClick={() => place(i)}>{signLabel(id)}</button>
            ))}
          </div>
        </div>
      )}

      <div className="answer" data-state={!answered ? undefined : correct ? "right" : "wrong"}>
        <div className="answer-line">
          <p role="status">{result}</p>
          {answered && <Say text={line ? line.english : english(step.kind === "check" ? step.shown : step.item)} />}
        </div>
        {(!asks || answered) && (
          <button type="button" className="primary" onClick={next} disabled={!signs && !failed}>
            Continue
          </button>
        )}
      </div>
    </main>
  );
}
