import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BEATS, beatAt, Drums, fastestTempo, PATTERN, ROUNDS, type BeatState } from "./beat";
import { SignStage, type ViewName } from "./player/SignStage";
import type { SignData, SignInfo } from "./player/types";
import {
  byGroup, characterUrl, findSigns, loadIndex, loadSign, readSessions, saveSessions, type Sessions,
} from "./signs";
import { DotWord } from "./DotWord";
import { Timeline } from "./Timeline";

type Mode = "explore" | "slow" | "beat";
type Playing = { kind: "sign"; from: number; startedAt: number } | { kind: "beat"; startedAt: number };

const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: "explore", label: "Explore", hint: "Play the sign, then drag the signer to see it from another angle." },
  { id: "slow", label: "Try it slowly", hint: "The sign repeats, so both your hands are free. Copy it as you watch." },
  { id: "beat", label: "Make it stick", hint: "Rhythm helps signs stay in your memory. Watch for one bar, then copy the sign for one bar. The beat tells you when to start. The sign always plays at its recorded speed." },
];
const VIEWS: { id: ViewName; label: string }[] = [
  { id: "front", label: "Front" },
  { id: "side", label: "Side" },
  { id: "mine", label: "My view" },
];
const SPEEDS = [0.25, 0.5, 0.75];
const REST_BETWEEN_REPEATS = 0.8; // seconds

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<SignStage | null>(null);
  const drums = useRef(new Drums());

  const [stageReady, setStageReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [index, setIndex] = useState<SignInfo[]>([]);
  const [signId, setSignId] = useState<string | null>(null);
  const [sign, setSign] = useState<SignData | null>(null);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<Mode>("explore");
  const [view, setView] = useState<ViewName | null>("front");
  const [trail, setTrail] = useState(true);
  const [speed, setSpeed] = useState(0.25);
  const [bpm, setBpm] = useState(80);
  const [muted, setMuted] = useState(false);
  const [playing, setPlaying] = useState<Playing | null>(null);
  const [time, setTime] = useState(0);
  const [beat, setBeat] = useState<BeatState | null>(null);
  const [sessions, setSessions] = useState<Sessions>(readSessions);

  const show = useCallback((t: number) => {
    stageRef.current?.show(t);
    setTime(t);
  }, []);

  const stop = useCallback(() => {
    setPlaying(null);
    drums.current.stop();
  }, []);

  // Load the 3D stage once.
  useEffect(() => {
    let stage: SignStage;
    let gone = false;
    try {
      stage = new SignStage(canvasRef.current!);
    } catch {
      setError("Your browser couldn't start 3D graphics. Try another browser, or turn on hardware acceleration.");
      return;
    }
    stage.onOrbit = () => setView(null);
    const frame = frameRef.current!;
    const resize = new ResizeObserver(() => stage.resize(frame.clientWidth, frame.clientHeight));
    resize.observe(frame);
    stage.load(characterUrl).then(() => {
      if (gone) return;
      stageRef.current = stage;
      stage.start();
      setStageReady(true);
    }).catch(() => {
      if (!gone) setError("The 3D signer couldn't load. Check your connection, then reload the page.");
    });
    return () => {
      gone = true;
      resize.disconnect();
      stageRef.current = null;
      stage.dispose();
      drums.current.close();
    };
  }, []);

  // Load the sign list and open the sign named in the link, if there is one.
  useEffect(() => {
    loadIndex().then((list) => {
      setIndex(list);
      const pick = () => {
        const wanted = location.hash.slice(1);
        setSignId(list.some((s) => s.id === wanted) ? wanted : list[0].id);
      };
      pick();
      window.addEventListener("hashchange", pick);
    }).catch(() => setError("The signs couldn't load. Check your connection, then reload the page."));
  }, []);

  useEffect(() => {
    if (!signId) return;
    let current = true;
    stop();
    setBeat(null);
    loadSign(signId).then((data) => {
      if (current) setSign(data);
    }).catch(() => {
      if (current) setError("This sign couldn't load. Choose it again to retry.");
    });
    return () => { current = false; };
  }, [signId, stop]);

  const length = sign ? sign.tracked[1] - sign.tracked[0] : 0;
  const maxBpm = sign ? fastestTempo(length) : 120;
  const tempo = Math.min(bpm, maxBpm);

  useEffect(() => {
    const stage = stageRef.current;
    if (!sign || !stageReady || !stage) return;
    stage.setSign(sign);
    stage.setView("front", false);
    setView("front");
    setTime(sign.tracked[0]);
  }, [sign, stageReady]);

  // Playback. Every position comes from the clock, so a slow device drops frames
  // and never stretches the sign.
  useEffect(() => {
    if (!playing || !sign) return;
    const [start, end] = sign.tracked;
    let raf = 0;
    const tick = () => {
      const passed = Math.max(0, (performance.now() - playing.startedAt) / 1000);
      if (playing.kind === "beat") {
        const now = beatAt(passed, tempo);
        setBeat((old) => (old && old.phase === now.phase && old.round === now.round
          && old.step === now.step ? old : now));
        if (now.phase === "done") {
          show(start);
          stop();
          setSessions((old) => {
            const next = { ...old, [sign.id]: (old[sign.id] ?? 0) + 1 };
            saveSessions(next);
            return next;
          });
          return;
        }
        // On the learner's turn, the signer waits in the first position.
        show(now.phase === "watch" ? Math.min(end, start + now.inBar) : start);
      } else if (mode === "slow") {
        const cycle = (end - start) / speed + REST_BETWEEN_REPEATS;
        const into = ((playing.from - start) / speed + passed) % cycle;
        show(Math.min(end, start + into * speed));
      } else {
        const t = playing.from + passed;
        show(Math.min(end, t));
        if (t >= end) {
          stop();
          return;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, sign, mode, speed, tempo, show, stop]);

  // Nothing keeps playing in a hidden tab.
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop();
    };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, [stop]);

  const toggle = () => {
    if (!sign) return;
    if (playing) {
      stop();
      if (mode === "beat") setBeat(null);
      return;
    }
    if (mode === "beat") {
      const startedAt = performance.now() + 120;
      drums.current.start(startedAt, tempo, muted);
      setPlaying({ kind: "beat", startedAt });
    } else {
      const from = time >= sign.tracked[1] - 0.01 ? sign.tracked[0] : time;
      setPlaying({ kind: "sign", from, startedAt: performance.now() });
    }
  };

  const chooseMode = (next: Mode) => {
    if (next === mode) return;
    stop();
    setMode(next);
    setBeat(null);
    if (sign) show(sign.tracked[0]);
  };

  const chooseSign = (id: string) => {
    setError(null);
    if (id === signId) {
      // Choosing the same sign again retries it if it failed to load.
      if (sign?.id !== id) loadSign(id).then(setSign).catch(() => setError("This sign still couldn't load."));
      return;
    }
    history.replaceState(null, "", `#${id}`);
    setSignId(id);
  };

  const chooseView = (next: ViewName) => {
    setView(next);
    stageRef.current?.setView(next, !reducedMotion());
  };

  const changeSpeed = (next: number) => {
    // Carry on from the same moment, so changing speed doesn't make the hand jump.
    if (playing?.kind === "sign") setPlaying({ kind: "sign", from: time, startedAt: performance.now() });
    setSpeed(next);
  };

  const ready = stageReady && sign !== null && sign.id === signId;
  const found = useMemo(() => findSigns(index, query), [index, query]);
  const step = MODES.findIndex((m) => m.id === mode);
  const playLabel = playing ? "Stop" : { explore: "Play", slow: "Play slowly", beat: "Start the beat" }[mode];

  return (
    <div className="app">
      <header className="bar">
        <p className="brand">Kaff <span lang="ar" dir="rtl">كفّ</span></p>
        <p className="bar-note">Learn American Sign Language</p>
      </header>

      <main className="work">
        <section className="player" aria-label="Sign player">
          <div className="player-top">
            <h1 className="sign-name">{sign?.label ?? " "}</h1>
            <div className="segmented on-stage" role="group" aria-label="Camera view">
              {VIEWS.map((v) => (
                <button key={v.id} type="button" aria-pressed={view === v.id} disabled={!ready}
                  onClick={() => chooseView(v.id)}>{v.label}</button>
              ))}
            </div>
          </div>

          <div className="stage" ref={frameRef}>
            <canvas ref={canvasRef} role="img" data-ready={ready}
              aria-label={sign ? `3D signer showing ${sign.label}` : "3D signer"} />
            {!ready && !error && <p className="stage-message" role="status">Loading the signer…</p>}
            {error && <p className="stage-message" role="alert">{error}</p>}
            {mode === "beat" && beat?.phase === "done" && sign && <DotWord word={sign.label} />}
            {mode === "beat" && beat && <BeatCue beat={beat} />}
            <div className="turn">
              <button type="button" disabled={!ready} aria-label="Turn the view left"
                onClick={() => stageRef.current?.nudge(-1)}><Arrow flip /></button>
              <button type="button" disabled={!ready} aria-label="Turn the view right"
                onClick={() => stageRef.current?.nudge(1)}><Arrow /></button>
            </div>
          </div>
          <div className="deck">
            {mode === "beat"
              ? <BeatLine beat={playing ? beat : null} />
              : sign && (
                <Timeline sign={sign} time={time} disabled={!ready}
                  onSeek={(t) => { stop(); show(t); }} />
              )}
            <button type="button" className="play" onClick={toggle} disabled={!ready}>
              {playing ? <StopIcon /> : <PlayIcon />}{playLabel}
            </button>
            <p className="depth-note">
              Trust the front view most. Depth is estimated from one camera, so from other angles
              the hand may look too close to the body or too far away.
            </p>
          </div>
        </section>

        <div className="side">
          <section className="lesson" aria-label="Practice steps">
            <div className="steps" role="group" aria-label="Practice step">
              {MODES.map((m, i) => (
                <button key={m.id} type="button" aria-pressed={mode === m.id}
                  data-passed={i < step} onClick={() => chooseMode(m.id)}>{m.label}</button>
              ))}
            </div>
            <p className="hint">{MODES[step].hint}</p>

            {mode === "explore" && (
              <label className="check">
                <input type="checkbox" checked={trail} onChange={(e) => {
                  setTrail(e.target.checked);
                  stageRef.current?.setTrail(e.target.checked);
                }} />
                <span>Show the hand's path. Wider gaps between stitches mean faster movement.</span>
              </label>
            )}
            {mode === "slow" && (
              <div className="segmented" role="group" aria-label="Speed">
                {SPEEDS.map((s) => (
                  <button key={s} type="button" aria-pressed={speed === s}
                    onClick={() => changeSpeed(s)}>{s * 100}%</button>
                ))}
              </div>
            )}
            {mode === "beat" && (
              <div className="beat-settings">
                <label htmlFor="tempo">Beats per minute: <output>{tempo}</output></label>
                <input id="tempo" type="range" min={50} max={maxBpm} step={5} value={tempo}
                  disabled={playing !== null} onChange={(e) => setBpm(Number(e.target.value))} />
                <label className="check">
                  <input type="checkbox" checked={!muted} onChange={(e) => {
                    setMuted(!e.target.checked);
                    drums.current.setMuted(!e.target.checked);
                  }} />
                  <span>Drum sound. You can also follow the beat on screen.</span>
                </label>
                <p className="finished" role="status">
                  {beat?.phase === "done" && sign
                    ? `${ROUNDS} rounds done. ${sign.label} practised ${times(sessions[sign.id] ?? 0)} on this device.`
                    : ""}
                </p>
              </div>
            )}
            {step < MODES.length - 1 && (
              <button type="button" className="next" onClick={() => chooseMode(MODES[step + 1].id)}>
                Next: {MODES[step + 1].label.toLowerCase()} <Arrow />
              </button>
            )}
          </section>

          <section className="picker" aria-labelledby="picker-title">
            <h2 id="picker-title">Choose a sign</h2>
            <label className="search">
              <span className="sr-only">Find a sign by its English word</span>
              <input type="search" value={query} placeholder="Type a word" autoComplete="off"
                enterKeyHint="search" maxLength={40} onChange={(e) => setQuery(e.target.value)} />
            </label>
            {byGroup(found).map(([group, signs]) => (
              <div key={group} className="group">
                <h3 id={`group-${group}`}>{group}</h3>
                <ul className="signs" aria-labelledby={`group-${group}`}>
                  {signs.map((s) => (
                    <li key={s.id}>
                      <button type="button" aria-current={s.id === signId ? "true" : undefined}
                        onClick={() => chooseSign(s.id)}>
                        <span>{s.label}</span>
                        <Stitches count={sessions[s.id] ?? 0} />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <p className="missing" role="status">
              {index.length > 0 && found.length === 0
                ? `There's no recording for “${query.trim()}” yet. Kaff only shows signs it has a real recording for.`
                : ""}
            </p>
          </section>

          {sign && <About sign={sign} />}
        </div>
      </main>
    </div>
  );
}

const times = (n: number) => (n === 1 ? "once" : `${n} times`);

function BeatCue({ beat }: { beat: BeatState }) {
  const text = { ready: "Get ready", watch: "Watch", turn: "Your turn", done: "Finished" }[beat.phase];
  return (
    <div className="cue" data-phase={beat.phase}>
      <strong role="status">{text}</strong>
      {beat.phase !== "done" && <span aria-hidden="true">{beat.beat}</span>}
      {beat.round > 0 && <small>Round {beat.round} of {ROUNDS}</small>}
    </div>
  );
}

/** One bar of the rhythm. Large stitches are low drum hits; small ones are high hits. */
function BeatLine({ beat }: { beat: BeatState | null }) {
  return (
    <div className="beat-line" role="img" aria-label={`Drum pattern, ${BEATS} beats in each bar`}>
      {PATTERN.map((stroke, i) => (
        <i key={i} data-stroke={stroke ?? "rest"} data-now={beat?.step === i} />
      ))}
    </div>
  );
}

function Stitches({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className="sewn">
      <span className="sr-only">Practised {times(count)}</span>
      {Array.from({ length: Math.min(count, 8) }, (_, i) => <i key={i} aria-hidden="true" />)}
    </span>
  );
}

function About({ sign }: { sign: SignData }) {
  return (
    <section className="about" aria-labelledby="about-title">
      <h2 id="about-title">About this recording</h2>
      {sign.note && <p>{sign.note}</p>}
      {!sign.reviewed && (
        <p><strong>Not checked by a fluent Deaf signer yet.</strong> This is one person's version.
          Tracking can make mistakes, especially with fingers, depth and where a sign starts or
          ends. Check it with a Deaf teacher before relying on it.</p>
      )}
      <p>
        The movement comes from a clip in{" "}
        <a href="https://signdata.cc.gatech.edu/view/datasets/popsign_v1_0/index.html">
          {sign.source.dataset}</a>{" "}
        by {sign.source.by}, licensed under{" "}
        <a href="https://creativecommons.org/licenses/by/4.0/">{sign.source.licence}</a>.{" "}
        {sign.source.changes} The hand was found in {sign.foundPct}% of the video frames used.
      </p>
      <details>
        <summary>Source file</summary>
        <code>{sign.source.file}</code>
      </details>
    </section>
  );
}

const PlayIcon = () => (
  <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 3.5v13l10.5-6.5z" fill="currentColor" /></svg>
);
const StopIcon = () => (
  <svg viewBox="0 0 20 20" aria-hidden="true"><rect x="4.5" y="4.5" width="11" height="11" rx="2" fill="currentColor" /></svg>
);
const Arrow = ({ flip = false }: { flip?: boolean }) => (
  <svg viewBox="0 0 20 20" aria-hidden="true" className={flip ? "flip" : undefined}>
    <path d="M4 10h11M10.5 5.5 15 10l-4.5 4.5" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
