import { useEffect, useState } from "react";

/**
 * A first-visit guide: the page dims and only the thing to tap next stays
 * bright, with one short line beside it. Tapping that thing moves the guide on.
 * Skip ends it for good. It never shows again once finished or skipped.
 */
const KEY = "kaff.guide.v1";
const STEPS: { target: string; text: string; ok?: string }[] = [
  { target: ".hero .cta", text: "Start here. Your first sign takes about a minute." },
  { target: ".lesson .tip", text: "This line tells you how to make the sign. Copy the signer with your own hand.", ok: "Got it" },
  { target: ".lesson [data-guide=slow]", text: "Too fast? Slow the signer down.", ok: "Got it" },
  { target: ".lesson .answer .primary", text: "Ready? Tap here for the next step." },
];
const PAD = 8;

function seen() {
  try {
    return localStorage.getItem(KEY) === "done";
  } catch {
    return false;
  }
}

export function Guide({ firstVisit }: { firstVisit: boolean }) {
  const [step, setStep] = useState(() => (firstVisit && !seen() ? 0 : -1));
  const [box, setBox] = useState<DOMRect | null>(null);

  const finish = () => {
    setStep(-1);
    try {
      localStorage.setItem(KEY, "done");
    } catch {
      // Storage can be blocked. The guide still stays closed for this visit.
    }
  };
  const advance = () => (step + 1 < STEPS.length ? setStep(step + 1) : finish());

  // Follow the target every frame, so scrolling and resizing never leave the light behind.
  useEffect(() => {
    if (step < 0) return;
    let raf = 0;
    let last = "";
    let target: Element | null = null;
    const onTap = () => advance();
    const tick = () => {
      const el = document.querySelector(STEPS[step].target);
      if (el !== target) {
        target?.removeEventListener("click", onTap);
        target = el;
        target?.addEventListener("click", onTap);
        const r = target?.getBoundingClientRect();
        if (r && (r.top < 0 || r.bottom > window.innerHeight)) target!.scrollIntoView({ block: "center" });
      }
      const r = el?.getBoundingClientRect();
      const now = r && r.width > 0 ? `${r.x} ${r.y} ${r.width} ${r.height}` : "";
      if (now !== last) {
        last = now;
        setBox(now ? r! : null);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") finish(); };
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(raf);
      target?.removeEventListener("click", onTap);
      window.removeEventListener("keydown", onKey);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  if (step < 0 || !box) return null;
  const { ok, text } = STEPS[step];
  // The line goes below the bright part, or above it when there is no room below.
  const below = box.bottom + 140 < window.innerHeight;
  const left = Math.min(Math.max(12, box.left), window.innerWidth - 12 - Math.min(320, window.innerWidth - 24));

  return (
    <div className="guide">
      <div className="guide-hole" aria-hidden="true" style={{
        transform: `translate(${box.left - PAD}px, ${box.top - PAD}px)`,
        width: box.width + PAD * 2, height: box.height + PAD * 2,
      }} />
      <div className="guide-line" role="dialog" aria-label="Guide" aria-live="polite" style={below
        ? { top: box.bottom + PAD + 12, left }
        : { bottom: window.innerHeight - box.top + PAD + 12, left }}>
        <p>{text}</p>
        <div className="guide-actions">
          <button type="button" className="guide-skip" onClick={finish}>Skip</button>
          {ok && <button type="button" className="guide-ok" onClick={advance}>{ok}</button>}
        </div>
      </div>
    </div>
  );
}
