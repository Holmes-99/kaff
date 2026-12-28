import { useEffect, useRef, useState } from "react";
import { currentLesson, UNITS } from "./course";
import type { SignData, SignInfo } from "./player/types";
import { Player } from "./Player";
import { loadSign } from "./signs";
import { SONGS } from "./songList";

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Sections rise into place once, the first time they scroll into view. */
function useReveal() {
  useEffect(() => {
    const items = document.querySelectorAll<HTMLElement>("[data-reveal]");
    if (still() || !("IntersectionObserver" in window)) {
      items.forEach((el) => (el.dataset.reveal = "shown"));
      return;
    }
    const seen = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        (entry.target as HTMLElement).dataset.reveal = "shown";
        seen.unobserve(entry.target);
      }
    }, { rootMargin: "0px 0px -10% 0px" });
    items.forEach((el) => seen.observe(el));
    return () => seen.disconnect();
  }, []);
}

/** A line that lights up word by word as it crosses the middle of the screen. */
function Tagline({ lines }: { lines: string[] }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const words = ref.current!.querySelectorAll<HTMLElement>(".word");
    if (still() || !("IntersectionObserver" in window)) {
      words.forEach((w) => (w.dataset.on = "true"));
      return;
    }
    const lit = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        (entry.target as HTMLElement).dataset.on = "true";
        lit.unobserve(entry.target);
      }
    }, { rootMargin: "0px 0px -45% 0px" });
    words.forEach((w) => lit.observe(w));
    return () => lit.disconnect();
  }, []);
  return (
    <section className="tagline" aria-label="What Kaff is about">
      <p ref={ref}>
        {lines.map((line, l) => (
          <span key={l} className="tagline-line">
            {line.split(" ").map((word, w) => <span key={w} className="word">{word} </span>)}
          </span>
        ))}
      </p>
    </section>
  );
}

const STEPS = [
  { title: "Watch", text: "The signer signs it. Turn them, zoom in or slow them down." },
  { title: "Check", text: "Is it HELLO? Yes or no." },
  { title: "Test", text: "Pick what was signed. Anything you miss comes back." },
];

const FAQ = [
  { q: "Is Kaff free?", a: "Yes. No payment, no account." },
  { q: "Where is my progress saved?", a: "Only in this browser. Clearing your browser data starts you again from lesson 1." },
  { q: "Is this real ASL?", a: "Every sign comes from a recording of a real person, from Georgia Tech's PopSign dataset. No fluent Deaf signer has checked them yet, and some two handed signs are shown with one hand, so learn alongside a teacher or a Deaf community class." },
  { q: "Will there be an Arabic version?", a: "Yes. A Palestinian Sign Language course is planned, with its own signs and grammar." },
];

export function Home({ done }: { done: string[]; index: SignInfo[] }) {
  const [hello, setHello] = useState<SignData[] | null>(null);
  useReveal();
  useEffect(() => {
    loadSign("hello").then((s) => setHello([s])).catch(() => undefined);
  }, []);

  const next = currentLesson(done);
  const started = done.length > 0;
  const cta = !started ? "Start lesson 1" : next ? `Continue: ${next.title}` : "Practise your signs";
  const href = !next ? "#/practice" : started ? `#/lesson/${next.id}` : "#/lesson/hello";

  return (
    <main className="home" id="main">
      <section className="hero">
        <div className="hero-text">
          <h1>Learn American Sign Language<br />one sign at a time</h1>
          <p className="hero-sub">Short lessons with a 3D signer. Turn them, slow them down, then test yourself.</p>
          <div className="hero-actions">
            <a className="primary cta" href={href}>{cta}</a>
            <span className="quiet">Free. No account.</span>
          </div>
        </div>
        <div className="hero-signer">
          <Player signs={hello} controls={false} label="The signer is signing HELLO" />
        </div>
      </section>

      <Tagline lines={["Watching a sign is not knowing it.", "Every lesson ends with your own hands."]} />

      <section className="steps-section" aria-labelledby="how" data-reveal>
        <h2 id="how">How a lesson works</h2>
        <ol className="how">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <span className="how-number" aria-hidden="true">{i + 1}</span>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="units" data-reveal>
        <h2 id="units">What you will learn</h2>
        <ol className="units">
          {UNITS.map((u) => {
            const signs = u.lessons.flatMap((l) => l.signs).length;
            const said = u.lessons.flatMap((l) => l.phrases ?? []).length;
            const talks = u.lessons.filter((l) => l.talk).length;
            return (
              <li key={u.title}>
                <strong>{u.title}</strong>
                <span>{signs} signs{said > 0 ? `, ${said} ${said === 1 ? "phrase" : "phrases"}` : ""}{talks > 0 ? `, ${talks} ${talks === 1 ? "conversation" : "conversations"}` : ""}</span>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="songs-teaser" aria-labelledby="songs" data-reveal>
        <h2 id="songs">Learn with songs</h2>
        <p className="section-sub">Learn a few words from a song, then sign along while it plays.</p>
        <ul className="song-names">
          {SONGS.map((s) => <li key={s.id}><a href={`#/songs/${s.id}`}>{s.title}</a> <span>{s.artist}</span></li>)}
        </ul>
      </section>

      <section aria-labelledby="faq" data-reveal>
        <h2 id="faq">Questions</h2>
        <div className="faq">
          {FAQ.map((f) => (
            <details key={f.q}>
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="final" aria-labelledby="final" data-reveal>
        <h2 id="final">Your first sign takes about a minute</h2>
        <a className="primary cta" href={href}>{cta}</a>
      </section>
    </main>
  );
}
