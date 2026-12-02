/**
 * Reads the English meaning aloud with the browser's own voice. ASL has no
 * sound, so the signer stays silent; this only helps hearing learners link the
 * sign to a word they know. Hidden where the browser can't speak.
 */
export function Say({ text }: { text: string }) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const say = () => {
    window.speechSynthesis.cancel();
    const words = new SpeechSynthesisUtterance(text);
    words.lang = "en-US";
    words.rate = 0.9;
    window.speechSynthesis.speak(words);
  };
  return (
    <button type="button" className="say" onClick={say} aria-label={`Hear “${text}” in English`}>
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path d="M3 8h3l4-3.5v11L6 12H3z" fill="currentColor" />
        <path d="M13 7.5a3.5 3.5 0 0 1 0 5M15.2 5.3a6.6 6.6 0 0 1 0 9.4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
      Hear it
    </button>
  );
}
