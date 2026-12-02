import { useEffect, useRef } from "react";

// The reward at the end of "Make it stick": the word just practised gathers out
// of dots, and a hand (mouse or finger) moving over the stage scatters them.
// The canvas ignores the pointer, so dragging the signer still works, and the
// same movement pushes the dots. The real words are announced by the status text.

const RADIUS = 90; // px around the pointer that pushes dots
const FORCE = 5;
const SPRING = 0.06;
const FRICTION = 0.86;
// Cotton thread blending into fuchsia, left to right.
const FROM = [244, 242, 251];
const TO = [255, 111, 174];
const colourAt = (k: number) => `rgb(${FROM.map((f, i) => Math.round(f + (TO[i] - f) * k)).join(" ")})`;
// The signer is dimmed behind the word so it reads clearly.
const VEIL = "8 44 49"; // --turquoise-deep, so both cotton and fuchsia dots stand out
const VEIL_ALPHA = 0.82;
const VEIL_MS = 300;

type Dot = { hx: number; hy: number; x: number; y: number; vx: number; vy: number; c: string };

export function DotWord({ word }: { word: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const stage = canvas.parentElement!;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const hand = { x: -1e4, y: -1e4 };
    let dots: Dot[] = [];
    let w = 0, h = 0, gap = 4, raf = 0, gone = false, shownAt = 0;

    const build = (fly: boolean) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = stage.clientWidth;
      h = stage.clientHeight;
      if (!w || !h) return;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      gap = w < 500 ? 5 : 4;

      // Draw the word once at CSS size, then turn its filled pixels into dots.
      const off = document.createElement("canvas");
      off.width = w;
      off.height = h;
      const o = off.getContext("2d", { willReadFrequently: true })!;
      const font = (px: number) => `700 ${px}px "Lemonada Variable", sans-serif`;
      o.font = font(100);
      const size = Math.min((100 * w * 0.8) / o.measureText(word).width, h * 0.3);
      o.font = font(size);
      o.textAlign = "center";
      o.textBaseline = "middle";
      o.fillText(word, w / 2, h * 0.46);
      const pixels = o.getImageData(0, 0, w, h).data;

      dots = [];
      for (let y = 0; y < h; y += gap) {
        for (let x = 0; x < w; x += gap) {
          if (pixels[(y * w + x) * 4 + 3] < 128) continue;
          dots.push({
            hx: x, hy: y,
            x: fly && !still ? Math.random() * w : x,
            y: fly && !still ? Math.random() * h : y,
            vx: 0, vy: 0,
            c: colourAt(x / w),
          });
        }
      }
    };

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      const k = still ? 1 : Math.min(1, (performance.now() - shownAt) / VEIL_MS);
      ctx.fillStyle = `rgb(${VEIL} / ${VEIL_ALPHA * (1 - (1 - k) ** 3)})`;
      ctx.fillRect(0, 0, w, h);
      for (const d of dots) {
        ctx.fillStyle = d.c;
        ctx.fillRect(d.x, d.y, gap - 1.5, gap - 1.5);
      }
    };

    const tick = () => {
      raf = 0;
      let moving = false;
      for (const d of dots) {
        const dx = d.x - hand.x, dy = d.y - hand.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < RADIUS * RADIUS) {
          const dist = Math.sqrt(d2) || 1;
          const f = (1 - dist / RADIUS) * FORCE;
          d.vx += (dx / dist) * f;
          d.vy += (dy / dist) * f;
        }
        d.vx = (d.vx + (d.hx - d.x) * SPRING) * FRICTION;
        d.vy = (d.vy + (d.hy - d.y) * SPRING) * FRICTION;
        d.x += d.vx;
        d.y += d.vy;
        if (Math.abs(d.vx) + Math.abs(d.vy) > 0.02) moving = true;
      }
      draw();
      // Sleep once every dot has settled; the next hand movement wakes it.
      if (moving || performance.now() - shownAt < VEIL_MS) wake();
    };
    const wake = () => {
      if (!raf && !gone && !still) raf = requestAnimationFrame(tick);
    };

    const point = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      hand.x = e.clientX - r.left;
      hand.y = e.clientY - r.top;
      wake();
    };
    const leave = () => {
      hand.x = hand.y = -1e4;
    };
    stage.addEventListener("pointermove", point);
    stage.addEventListener("pointerdown", point);
    stage.addEventListener("pointerleave", leave);

    let resizeTimer = 0;
    const resize = new ResizeObserver(() => {
      clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        build(false);
        draw();
      }, 150);
    });

    // Wait for the display font, or the dots would take the fallback's shape.
    document.fonts.load('700 100px "Lemonada Variable"').catch(() => undefined).then(() => {
      if (gone) return;
      build(true);
      shownAt = performance.now();
      draw();
      wake();
      resize.observe(stage);
    });

    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      clearTimeout(resizeTimer);
      resize.disconnect();
      stage.removeEventListener("pointermove", point);
      stage.removeEventListener("pointerdown", point);
      stage.removeEventListener("pointerleave", leave);
    };
  }, [word]);

  return <canvas ref={ref} className="dot-word" aria-hidden="true" />;
}
