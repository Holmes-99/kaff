import { useEffect, useRef, useState } from "react";
import { SignStage, type ViewName } from "./player/SignStage";
import type { SignData } from "./player/types";
import { characterUrl } from "./signs";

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
export function Player({ signs, speed: startSpeed = "medium", controls = true, label }: {
  /** One sign, or the signs of a phrase in order. */
  signs: SignData[] | null;
  /** The speed each new step starts at. The learner can change it. */
  speed?: Speed;
  /** Show the view, speed and path buttons. */
  controls?: boolean;
  /** What a screen reader hears, e.g. "The signer is signing a word". */
  label: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<SignStage | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [speed, setSpeed] = useState<Speed>(startSpeed);
  const [path, setPath] = useState(readPath);
  const [view, setView] = useState<ViewName | null>("front");

  // Effects follow the signs by name, so a new array of the same signs changes nothing.
  const key = signs?.map((s) => s.id).join(" ") ?? null;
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
    stage.load(characterUrl).then(() => {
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
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    if (!signsRef.current || !ready || !stage) return;
    stage.setSigns(signsRef.current);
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

  // Repeat the sign: rise from rest, sign, hold, lower, pause.
  useEffect(() => {
    const stage = stageRef.current;
    if (!key || !ready || !stage) return;
    const rate = SPEEDS.find((s) => s.id === speed)!.rate;
    const loop = stage.loopSeconds(rate);
    const began = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      stage.showLoop(((now - began) / 1000) % loop, rate);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [key, ready, speed]);

  const chooseView = (next: ViewName) => {
    setView(next);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    stageRef.current?.setView(next, !still);
  };

  const shown = ready && signs !== null;
  return (
    <div className="player">
      <div className="stage" ref={frameRef}>
        <canvas ref={canvasRef} role="img" aria-label={label} data-ready={shown} />
        {!shown && !error && <p className="stage-message" role="status">Loading the signer…</p>}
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
        <div className="segmented" role="group" aria-label="Speed">
          {SPEEDS.map((s) => (
            <button key={s.id} type="button" aria-pressed={speed === s.id} disabled={!shown}
              onClick={() => setSpeed(s.id)}>{s.label}</button>
          ))}
        </div>
      </div>}
    </div>
  );
}
