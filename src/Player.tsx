import { useEffect, useRef, useState } from "react";
import { SignStage, type ViewName } from "./player/SignStage";
import type { SignData } from "./player/types";
import { characterUrl } from "./signs";

const REST_BETWEEN_REPEATS = 0.9; // seconds
const SLOW = 0.5;
const VIEWS: { id: ViewName; label: string }[] = [
  { id: "front", label: "Front" },
  { id: "side", label: "Side" },
  { id: "mine", label: "My view" },
];

/**
 * The signer, signing on repeat. `slow` forces half speed; otherwise the
 * learner can switch it. The movement always comes from the clock, so a slow
 * device drops frames instead of stretching the sign.
 */
export function Player({ sign, slow: forceSlow = false, label }: {
  sign: SignData | null;
  slow?: boolean;
  /** What a screen reader hears, e.g. "The signer is signing a word". */
  label: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<SignStage | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [slowChoice, setSlowChoice] = useState(false);
  const [view, setView] = useState<ViewName | null>("front");
  const slow = forceSlow || slowChoice;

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
    if (!sign || !ready || !stage) return;
    stage.setSign(sign);
    stage.setView("front", false);
    setView("front");
  }, [sign, ready]);

  // Repeat the sign with a short rest between, so the learner can copy along.
  useEffect(() => {
    const stage = stageRef.current;
    if (!sign || !ready || !stage) return;
    const [start, end] = sign.tracked;
    const speed = slow ? SLOW : 1;
    const began = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const cycle = (end - start) / speed + REST_BETWEEN_REPEATS;
      const into = (((now - began) / 1000) % cycle) * speed;
      stage.show(Math.min(end, start + into));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [sign, ready, slow]);

  const chooseView = (next: ViewName) => {
    setView(next);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    stageRef.current?.setView(next, !still);
  };

  const shown = ready && sign !== null;
  return (
    <div className="player">
      <div className="stage" ref={frameRef}>
        <canvas ref={canvasRef} role="img" aria-label={label} data-ready={shown} />
        {!shown && !error && <p className="stage-message" role="status">Loading the signer…</p>}
        {error && <p className="stage-message" role="alert">{error}</p>}
      </div>
      <div className="player-controls">
        <div className="segmented" role="group" aria-label="Camera view">
          {VIEWS.map((v) => (
            <button key={v.id} type="button" aria-pressed={view === v.id} disabled={!shown}
              onClick={() => chooseView(v.id)}>{v.label}</button>
          ))}
        </div>
        {!forceSlow && (
          <button type="button" className="slow" aria-pressed={slowChoice} disabled={!shown}
            onClick={() => setSlowChoice((s) => !s)}>Slow</button>
        )}
      </div>
    </div>
  );
}
