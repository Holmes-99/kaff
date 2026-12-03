import { useEffect, useRef, useState } from "react";
import { currentLesson, LESSONS, PHRASES, UNITS } from "./course";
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
  { title: "Meet the sign", text: "She signs it on repeat. Turn her to see it from the side, zoom in on the hand, switch on Path, or tap Slow and sign along." },
  { title: "Check it straight away", text: "Right after each new sign she asks: is this HELLO, yes or no? For a phrase, you tap its signs into ASL order." },
  { title: "Test yourself", text: "She signs a word and you pick what it means. Anything you miss comes back at the end, and older signs return in later lessons." },
];

const FAQ = [
  { q: "Is Kaff free?", a: "Yes. There is no payment, no account and no sign up." },
  { q: "Where is my progress saved?", a: "Only in this browser, on this device. Kaff sends nothing anywhere, so clearing your browser data starts you from lesson 1 again." },
  { q: "Is this real ASL?", a: "Every sign comes from a recording of a real person signing, from Georgia Tech's PopSign dataset. Each recording is one person's version, tracked from phone video, so small details can be off. No sign has been checked by a fluent Deaf signer yet." },
  { q: "Why does she sign some words with her left hand?", a: "Because the person in that recording did. Kaff never mirrors a recording, since flipping a sign can change it. Those signs say so on screen." },
  { q: "Why doesn't the signer talk?", a: "ASL has no sound, and Deaf signers don't speak while they sign. The Hear it button reads the English meaning aloud if that helps you remember." },
  { q: "Are phrases real ASL sentences?", a: "They follow ASL word order, such as MY CAT CUTE for “My cat is cute.” Each sign comes from a different recording, so a fluent signer would flow them together more smoothly." },
  { q: "Will there be an Arabic version?", a: "A Palestinian Sign Language course is planned. It will be its own course with its own signs and grammar, not a translated copy of this one." },
];

export function Home({ done, index }: { done: string[]; index: SignInfo[] }) {
  const [hello, setHello] = useState<SignData[] | null>(null);
  useReveal();
  useEffect(() => {
    loadSign("hello").then((s) => setHello([s])).catch(() => undefined);
  }, []);

  const next = currentLesson(done);
  const started = done.length > 0;
  const cta = !started ? "Start lesson 1" : next ? `Continue: ${next.title}` : "Practise your signs";
  const href = !next ? "#/practice" : started ? `#/lesson/${next.id}` : "#/lesson/hello";
  const phrases = PHRASES.length;

  return (
    <main className="home" id="main">
      <section className="hero">
        <div className="hero-text">
          <h1>Learn American Sign Language<br />one sign at a time</h1>
          <p className="hero-sub">Short guided lessons with a 3D signer moved by recordings of real
            people. Watch from any angle, slow it down, then test yourself.</p>
          <div className="hero-actions">
            <a className="primary cta" href={href}>{cta}</a>
            <span className="quiet">Free. No account. About 3 minutes a lesson.</span>
          </div>
          <p className="hero-proof">{index.length} signs and {phrases} phrases in {LESSONS.length} lessons,
            from <a href="https://signdata.cc.gatech.edu/view/datasets/popsign_v1_0/index.html">PopSign</a> recordings.</p>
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
        <p className="section-sub">{UNITS.length} units that unlock in order. Each one ends with a review.</p>
        <ol className="units">
          {UNITS.map((u) => {
            const signs = u.lessons.flatMap((l) => l.signs).length;
            const said = u.lessons.flatMap((l) => l.phrases ?? []).length;
            return (
              <li key={u.title}>
                <strong>{u.title}</strong>
                <span>{signs} signs{said > 0 ? `, ${said} ${said === 1 ? "phrase" : "phrases"}` : ""}</span>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="songs-teaser" aria-labelledby="songs" data-reveal>
        <h2 id="songs">Learn with songs</h2>
        <p className="section-sub">Signing along to music is how many people find ASL on TikTok.
          Pick a song, learn the signs for words sung in it, then catch them when you play it.</p>
        <ul className="song-names">
          {SONGS.map((s) => <li key={s.id}><a href={`#/songs/${s.id}`}>{s.title}</a> <span>{s.artist}</span></li>)}
        </ul>
      </section>

      <section className="limits" aria-labelledby="limits" data-reveal>
        <h2 id="limits">Read this before you start</h2>
        <ul>
          <li><strong>Not checked by a Deaf signer yet.</strong> Use Kaff alongside a teacher or a
            Deaf community class, not instead of one.</li>
          <li><strong>One hand only, for now.</strong> The recordings were made holding a phone, so
            signs that usually need two hands are shown with one, and the app says so.</li>
          <li><strong>Depth is estimated.</strong> Each sign was tracked from a single camera, so how
            far the hand sits from the body can be slightly off from the side.</li>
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
