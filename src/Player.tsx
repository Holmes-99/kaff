import { useEffect, useRef, useState } from "react";
import { SignStage, type ViewName } from "./player/SignStage";
import type { Performance, SignData } from "./player/types";
import { chooseSigner, SIGNERS, useSigner } from "./signers";
import { TIPS } from "./tips";
import type { SongClock } from "./YouTube";

export type Speed = "slow" | "medium" | "real";

// Recordings are at natural signing speed, often half a second for a whole
// sign, which is too fast to follow at first.
const SPEEDS: { id: Speed; label: string; rate: number }[] = [
  { id: "slow", label: "Slow", rate: 0.35 },
  { id: "medium", label: "Medium", rate: 0.6 },
  { id: "real", label: "Real", rate: 1 },
];
const VIEWS: { id: ViewName; label: string }[] = [
  { id: "front", label: "Front" },
  { id: "side", label: "Side" },
  { id: "mine", label: "My view" },
  { id: "hand", label: "Hand" },
];
const PATH_KEY = "kaff.path.v1";
const VOICE_KEY = "kaff.voice.v1";
const CAN_SPEAK = typeof window !== "undefined" && "speechSynthesis" in window;

/** Whether words are said aloud as she signs them: on unless the learner turned it off. */
function readVoice() {
  try {
    return localStorage.getItem(VOICE_KEY) !== "off";
  } catch {
    return true;
  }
}

/** Say a word in English with the browser's voice, slower when she signs slowly. */
function say(word: string, rate: number) {
  window.speechSynthesis.cancel();
  const words = new SpeechSynthesisUtterance(word);
  words.lang = "en-US";
  words.rate = rate < 0.5 ? 0.8 : 1;
  window.speechSynthesis.speak(words);
}
/** Where a performance is when the song is `time` seconds in, from its line anchors. */
function songToPerformance(p: Performance, time: number) {
  const a = p.anchors;
  if (a.length === 0) return time;
  if (time <= a[0][1]) return time - (a[0][1] - a[0][0]);
  for (let i = 1; i < a.length; i++) {
    if (time <= a[i][1]) {
      const k = (time - a[i - 1][1]) / (a[i][1] - a[i - 1][1]);
      return a[i - 1][0] + k * (a[i][0] - a[i - 1][0]);
    }
  }
  const last = a[a.length - 1];
  return time - (last[1] - last[0]);
}

/** With a song, how long before and after its moment a word stays lit, in seconds. */
const LEAD_IN = 0.45;
const LIT_FOR = 2.2;

function readPath() {
  try {
    return localStorage.getItem(PATH_KEY) === "on";
  } catch {
    return false;
  }
}

/**
 * The signer, signing on repeat: the hand rises from rest, signs, then lowers.
 * The movement always comes from the clock, so a slow device drops frames
 * instead of stretching the sign.
 */
export function Player({ signs, speed: startSpeed = "medium", controls = true, tips = true, captions, voice, music, label }: {
  /** One sign, or the signs of a phrase in order. */
  signs: SignData[] | null;
  /** The speed each new step starts at. The learner can change it. */
  speed?: Speed;
  /** Show the view, speed and path buttons. */
  controls?: boolean;
  /** Show how to make each sign, with its name. Off while it is being guessed. */
  tips?: boolean;
  /** What a screen reader hears, e.g. "The signer is signing a word". */
  label: string;
  /** One word per sign. Shown over the stage as she signs; tap one to go back to it. */
  captions?: string[];
  /**
   * One English word per sign, said aloud as she starts signing it, so hearing
   * learners hear the word while they see the sign. Left out where hearing it
   * would give an answer away. The learner can turn it off.
   */
  voice?: string[];
  /** Follow a song instead of looping: when each sign's word is sung, and the song's clock. */
  music?: { cues: number[]; clock: SongClock | null; performance?: Performance | null };
}) {
  const signer = useSigner();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<SignStage | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [speed, setSpeed] = useState<Speed>(startSpeed);
  const [path, setPath] = useState(readPath);
  const [speaking, setSpeaking] = useState(readVoice);
  const voiceRef = useRef<string[] | undefined>(undefined);
  // Only with the controls, where the Voice button can turn it off.
  voiceRef.current = CAN_SPEAK && controls && speaking && !music ? voice : undefined;
  const [view, setView] = useState<ViewName | null>("front");
  /** The sign she is on, for the captions. */
  const [on, setOn] = useState(0);
  /** With a song: whether her word is being sung right now, or the song is between signed words. */
  const [live, setLive] = useState(true);
  const beganRef = useRef(0);
  const rateRef = useRef(1);
  const trackRef = useRef<HTMLOListElement>(null);
  const musicRef = useRef(music);
  musicRef.current = music;
  const following = !!music;

  // Effects follow the signs by name, so a new array of the same signs changes nothing.
  const whole = music?.performance ?? null;
  const signKey = signs?.map((s) => s.id).join(" ") ?? null;
  const key = whole ? `performance ${signKey ?? ""}` : signKey;
  const signsRef = useRef(signs);
  signsRef.current = signs;

  useEffect(() => setSpeed(startSpeed), [startSpeed, key]);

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
    setReady(false);
    stage.load(signer.model).then(() => {
      if (gone) return;
      stageRef.current = stage;
      stage.start();
      setReady(true);
    }).catch(() => {
      if (!gone) setError("The signer couldn't load. Check your connection, then reload the page.");
    });
    return () => {
      gone = true;
      resize.disconnect();
      stageRef.current = null;
      stage.dispose();
    };
  }, [signer.model]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!ready || !stage) return;
    const whole = musicRef.current?.performance;
    if (!whole && !signsRef.current) return;
    if (signsRef.current) stage.setSigns(signsRef.current);
    if (whole) stage.setPerformance(whole);
    stage.setView("front", false);
    setView("front");
  }, [key, ready]);

  useEffect(() => {
    // Without controls there is no way to turn the path off, so it stays hidden.
    stageRef.current?.setPath(controls && path);
    if (!controls) return;
    try {
      localStorage.setItem(PATH_KEY, path ? "on" : "off");
    } catch {
      // Storage can be blocked. The choice still holds for this visit.
    }
  }, [path, ready, controls]);

  useEffect(() => {
    if (CAN_SPEAK && !speaking) window.speechSynthesis.cancel();
    try {
      localStorage.setItem(VOICE_KEY, speaking ? "on" : "off");
    } catch {
      // Storage can be blocked. The choice still holds for this visit.
    }
  }, [speaking]);

  // Repeat the sign: rise from rest, sign, hold, lower, pause.
  useEffect(() => {
    const stage = stageRef.current;
    if (!key || !ready || !stage) return;
    const rate = SPEEDS.find((s) => s.id === speed)!.rate;
    const loop = stage.loopSeconds(rate);
    rateRef.current = rate;
    beganRef.current = performance.now();
    let raf = 0;
    let last = -1;
    let wasLive = true;
    /** The last word said: which time round the loop, and which sign. */
    let said = "";
    setLive(true);
    const tick = (now: number) => {
      const song = musicRef.current;
      let index: number;
      let isLive = true;
      const songTime = song?.clock ? song.clock.time() : 0;
      if (song?.performance) {
        // A signed performance: follow it, mapped onto the song's time. Past
        // its end she rests; she never fills in with single words, which would
        // leave her standing still between them.
        stage.showPerformance(songToPerformance(song.performance, songTime));
        index = 0;
        isLive = false;
      } else if (song) {
        // The song is the clock. Before it starts she waits at rest.
        const time = song.clock ? song.clock.time() : -1;
        index = stage.showTimeline(time, song.cues);
        // A word lights up from just before it is sung until she has signed it,
        // then dims while the song sings lines she has no sign for.
        const cue = song.cues[index];
        isLive = time >= cue - LEAD_IN && time < cue + LIT_FOR;
        // Before the first word no word has been sung yet.
        if (time < cue - LEAD_IN) index = -1;
      } else {
        const elapsed = (now - beganRef.current) / 1000;
        const at = ((elapsed % loop) + loop) % loop;
        stage.showLoop(at, rate);
        index = stage.signAt(at, rate);
        // Say each word as her hand sets off into its sign, every time round.
        const words = voiceRef.current;
        const round = `${Math.floor(elapsed / loop)}:${index}`;
        if (words?.[index] && round !== said && at >= stage.signStart(index, rate)) {
          said = round;
          say(words[index], rate);
        }
      }
      if (index !== last) setOn((last = index));
      if (isLive !== wasLive) setLive((wasLive = isLive));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      // A new step or speed starts quiet; the old word doesn't run on.
      if (CAN_SPEAK) window.speechSynthesis.cancel();
    };
  }, [key, ready, speed]);


  /** Jump back (or forward) to a sign: the hand moves into it from where it is now. */
  const jump = (index: number) => {
    const stage = stageRef.current;
    if (!stage) return;
    const song = musicRef.current;
    if (song) {
      // Back up a moment so the word is heard from its start.
      song.clock?.seek(song.cues[index] - 1);
      return;
    }
    beganRef.current = performance.now() - stage.signStart(index, rateRef.current) * 1000;
  };

  // Keep the current word in the middle of the caption line, like a ticker.
  useEffect(() => {
    const track = trackRef.current;
    const word = track?.children[Math.max(0, on)] as HTMLElement | undefined;
    if (!track || !word) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollTo({ left: word.offsetLeft - track.clientWidth / 2 + word.offsetWidth / 2,
      behavior: still ? "auto" : "smooth" });
  }, [on, captions]);

  const chooseView = (next: ViewName) => {
    setView(next);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    stageRef.current?.setView(next, !still);
  };

  const shown = ready && (signs !== null || !!whole);
  // How to make the sign she is on, in a few words. With a song, only while its word is sung.
  const tip = tips && controls && shown && live && signs ? TIPS[signs[Math.max(0, on)]?.id ?? ""] : undefined;
  return (
    <div className="player">
      <div className="stage" ref={frameRef}>
        <canvas ref={canvasRef} role="img" aria-label={label} data-ready={shown} />
        {!shown && !error && <p className="stage-message" role="status">Loading the signer…</p>}
        {shown && captions && captions.length > 1 && (
          <ol className="captions" ref={trackRef} aria-label="The signed words. Choose one to see it again.">
            {captions.map((word, i) => (
              <li key={i}>
                <button type="button" data-on={i === on && live ? "now" : i <= on ? "past" : "next"}
                  aria-current={i === on && live ? "true" : undefined} onClick={() => jump(i)}>{word}</button>
              </li>
            ))}
          </ol>
        )}
        {tip && <p className="tip" aria-live="polite"><span className="tip-word">{signs![Math.max(0, on)].label}</span> {tip}</p>}
        {error && <p className="stage-message" role="alert">{error}</p>}
      </div>
      {controls && <div className="player-controls">
        <div className="segmented" role="group" aria-label="Camera view">
          {VIEWS.map((v) => (
            <button key={v.id} type="button" aria-pressed={view === v.id} disabled={!shown}
              onClick={() => chooseView(v.id)}>{v.label}</button>
          ))}
        </div>
        <button type="button" className="path-toggle" aria-pressed={path} disabled={!shown}
          onClick={() => setPath((p) => !p)}>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M3 15c3-8 6 2 9-5s4-4 5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          Path
        </button>
        {CAN_SPEAK && voice && !following && (
          <button type="button" className="path-toggle" aria-pressed={speaking} disabled={!shown}
            onClick={() => setSpeaking((s) => !s)}>
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M3 8h3l4-3.5v11L6 12H3z" fill="currentColor" />
              {speaking
                ? <path d="M13 7.5a3.5 3.5 0 0 1 0 5M15.2 5.3a6.6 6.6 0 0 1 0 9.4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                : <path d="M13 7.5l5 5M18 7.5l-5 5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />}
            </svg>
            Voice
          </button>
        )}
        <div className="signer-pick" role="group" aria-label="Who signs">
          {SIGNERS.map((s) => (
            <button key={s.id} type="button" aria-pressed={signer.id === s.id} aria-label={s.name}
              title={s.name} onClick={() => chooseSigner(s.id)}>
              <img src={s.face} alt="" width="32" height="32" />
            </button>
          ))}
        </div>
        {!following && <div className="segmented" role="group" aria-label="Speed">
          {SPEEDS.map((s) => (
            <button key={s.id} type="button" aria-pressed={speed === s.id} disabled={!shown}
                data-guide={s.id === "slow" ? "slow" : undefined}
              onClick={() => setSpeed(s.id)}>{s.label}</button>
          ))}
        </div>}
      </div>}
    </div>
  );
}
