import { useEffect, useRef, useState } from "react";
import type { SignInfo, TrackedHand, Vec2 } from "../player/types";
import { loadSign } from "../signs";
import { CLOSE_ENOUGH, rank, reference, type Reference, type Score } from "./match";
import { startTracker, type Tracker } from "./tracker";

/** Bones to draw over the camera, so learners see their hand is followed. */
const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]];

type Status =
  | { kind: "starting" }
  | { kind: "blocked" }
  | { kind: "failed" }
  | { kind: "ready"; face: boolean }
  | { kind: "watching" }
  | { kind: "result"; score: Score; best: Score; right: boolean };

/** How still a hand must be to count as held, in face heights per second. */
const STILL = 0.35;

/**
 * Sign along on camera. Each time the learner raises their hand, signs and
 * holds or lowers it, Kaff says which of the signs they know it looked like,
 * and what to fix when it isn't the one asked for. `onResult` hears every try;
 * `startOn` opens the camera straight away (the learner already turned it on).
 */
export function CameraCoach({ target, options, onResult, startOn = false, onStart }: {
  target: SignInfo;
  options: SignInfo[];
  onResult?: (right: boolean) => void;
  startOn?: boolean;
  onStart?: () => void;
}) {
  const [on, setOn] = useState(startOn);
  return on
    ? <CameraOn target={target} options={options} onResult={onResult} onClose={() => setOn(false)} />
    : (
      <div className="coach-off">
        <button type="button" className="coach-start" onClick={() => { setOn(true); onStart?.(); }}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><rect x="2" y="5" width="11" height="10" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M13 9l5-3v8l-5-3z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /></svg>
          Try it on camera
        </button>
        <span className="quiet">Your video stays on this device.</span>
      </div>
    );
}

function CameraOn({ target, options, onResult, onClose }: {
  target: SignInfo;
  options: SignInfo[];
  onResult?: (right: boolean) => void;
  onClose: () => void;
}) {
  const report = useRef(onResult);
  report.current = onResult;
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<Status>({ kind: "starting" });
  const refs = useRef<Reference[]>([]);
  const labels = useRef(new Map<string, SignInfo>());

  // The signs this try could be: the one asked for and others of the same kind.
  useEffect(() => {
    let current = true;
    const all = [target, ...options.filter((o) => o.id !== target.id)];
    labels.current = new Map(all.map((s) => [s.id, s]));
    Promise.all(all.map((s) => loadSign(s.id).then(reference).catch(() => null)))
      .then((r) => { if (current) refs.current = r.filter((x): x is Reference => !!x); });
    return () => { current = false; };
  }, [target, options]);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let tracker: Tracker | null = null;
    let raf = 0;
    let stopped = false;
    // The current try: the hand's frames since it came up.
    let frames: { t: number; hand: TrackedHand }[] = [];
    let lastSeen = 0;
    let stillSince = 0;
    let moved = 0;
    let showingUntil = 0;

    const finish = (now: number) => {
      const tried = frames.map((f) => f.hand);
      frames = [];
      moved = 0;
      if (tried.length < 6 || refs.current.length === 0) return;
      const ranked = rank(tried, refs.current);
      const score = ranked.find((s) => s.id === target.id)!;
      const best = ranked[0];
      const right = best.id === target.id && score.cost < CLOSE_ENOUGH;
      setStatus({ kind: "result", score, best, right });
      report.current?.(right);
      showingUntil = now + 3200;
    };

    const draw = (joints: Vec2[] | null) => {
      const c = canvas.current, v = video.current;
      if (!c || !v) return;
      const ctx = c.getContext("2d")!;
      if (c.width !== v.videoWidth) { c.width = v.videoWidth; c.height = v.videoHeight; }
      ctx.clearRect(0, 0, c.width, c.height);
      if (!joints) return;
      ctx.lineWidth = Math.max(2, c.width / 220);
      ctx.lineCap = "round";
      ctx.strokeStyle = "rgba(255, 246, 236, 0.85)";
      ctx.beginPath();
      for (const [a, b] of BONES) {
        ctx.moveTo(joints[a][0] * c.width, joints[a][1] * c.height);
        ctx.lineTo(joints[b][0] * c.width, joints[b][1] * c.height);
      }
      ctx.stroke();
      ctx.fillStyle = "#ff5fa2";
      for (const [x, y] of joints) {
        ctx.beginPath();
        ctx.arc(x * c.width, y * c.height, ctx.lineWidth * 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const tick = () => {
      if (stopped) return;
      raf = requestAnimationFrame(tick);
      const v = video.current;
      if (!tracker || !v || v.readyState < 2) return;
      const now = performance.now();
      const seen = tracker.read(v, now);
      draw(seen.joints);
      if (now < showingUntil) return;
      const t = now / 1000;
      if (seen.hand) {
        const prev = frames[frames.length - 1];
        if (!prev) setStatus({ kind: "watching" });
        if (prev) {
          const dt = Math.max(1e-3, t - prev.t);
          const speed = Math.hypot(seen.hand.at[9][0] - prev.hand.at[9][0], seen.hand.at[9][1] - prev.hand.at[9][1]) / dt;
          if (speed > STILL) { stillSince = t; moved += speed * dt; } else if (!stillSince) stillSince = t;
        } else {
          stillSince = t;
        }
        frames.push({ t, hand: seen.hand });
        lastSeen = t;
        const length = t - frames[0].t;
        // A held sign (most letters) counts once the hand settles; a moving one once it stops after moving.
        const settled = t - stillSince > 0.7 && length > 0.9;
        if ((settled && (moved > 0.4 || length > 1.2)) || length > 5) finish(now);
      } else {
        if (frames.length && t - lastSeen > 0.35) finish(now);
        else if (!frames.length) setStatus((s) => (s.kind === "ready" && s.face === seen.face ? s : { kind: "ready", face: seen.face }));
      }
    };

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      } catch {
        if (!stopped) setStatus({ kind: "blocked" });
        return;
      }
      if (stopped) { stream.getTracks().forEach((tr) => tr.stop()); return; }
      const v = video.current!;
      v.srcObject = stream;
      // Not awaited: some browsers only start playing once the page is in view.
      v.play().catch(() => undefined);
      try {
        tracker = await startTracker();
      } catch {
        if (!stopped) setStatus({ kind: "failed" });
        return;
      }
      if (!stopped) { setStatus({ kind: "ready", face: true }); raf = requestAnimationFrame(tick); }
    })();

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((tr) => tr.stop());
      tracker?.close();
    };
  }, [target]);

  const name = (id: string) => labels.current.get(id)?.label ?? id;
  const kind = target.group === "Letters" ? "letter" : target.group === "Numbers" ? "number" : "sign";
  let line = "";
  if (status.kind === "starting") line = "Starting your camera…";
  else if (status.kind === "blocked") line = "Kaff can't see your camera. Allow it in your browser's settings, then try again.";
  else if (status.kind === "failed") line = "The hand tracker couldn't start on this device.";
  else if (status.kind === "ready") line = status.face ? `Sign ${target.label} when you're ready.` : "Move back a little so your face is in view.";
  else if (status.kind === "watching") line = "Watching…";
  else line = feedback(status, target, name, kind);

  return (
    <div className="coach" data-result={status.kind === "result" ? (status.right ? "right" : "wrong") : undefined}>
      <div className="coach-view">
        <video ref={video} playsInline muted aria-label="Your camera, mirrored" />
        <canvas ref={canvas} aria-hidden="true" />
      </div>
      <p className="coach-line" role="status" aria-live="polite">{line}</p>
      <button type="button" className="coach-stop" onClick={onClose}>Turn off camera</button>
    </div>
  );
}

function feedback(s: Extract<Status, { kind: "result" }>, target: SignInfo, name: (id: string) => string, kind: string) {
  if (s.right) return `That's ${target.label}.`;
  const [shape, facing, place] = s.score.parts;
  // The part furthest from the recording, measured against how much each part usually varies.
  const worst = [shape / 0.35, facing / 0.5, place / 0.6];
  const fix = worst.indexOf(Math.max(...worst));
  const hint = fix === 0
    ? kind === "sign" ? "Check your handshape against the signer's in Hand view." : `Check the handshape: ${target.note ?? ""}`
    : fix === 1 ? "Turn your palm to face the way the signer's does."
    : "Move your hand to where the signer's is.";
  if (s.best.id === target.id) return `Nearly. ${hint}`;
  return `That looked more like ${name(s.best.id)}. ${hint}`;
}
