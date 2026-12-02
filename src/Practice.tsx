import { useEffect, useState } from "react";
import { startHint } from "./course";
import type { SignData, SignInfo } from "./player/types";
import { Player } from "./Player";
import { loadSign } from "./signs";

/** Free practice with any sign the learner has unlocked. */
export function Practice({ unlocked, index, openId, onOpen }: {
  unlocked: string[];
  index: SignInfo[];
  openId: string | null;
  onOpen: (id: string | null) => void;
}) {
  const signs = index.filter((s) => unlocked.includes(s.id));
  const open = signs.find((s) => s.id === openId) ?? null;
  const [sign, setSign] = useState<SignData | null>(null);

  useEffect(() => {
    if (!open) return;
    let current = true;
    setSign(null);
    loadSign(open.id).then((data) => current && setSign(data)).catch(() => undefined);
    return () => { current = false; };
  }, [open]);

  if (signs.length === 0) {
    return (
      <main className="practice">
        <h1>Practice</h1>
        <p className="quiet">Signs appear here after you finish their lesson.</p>
      </main>
    );
  }

  return (
    <main className="practice">
      <h1>Practice</h1>
      {open && (
        <section className="practice-sign" aria-labelledby="practice-sign">
          <h2 id="practice-sign" className="step-title">{open.label}</h2>
          {sign && <p className="step-note">{startHint(sign)}</p>}
          <Player sign={sign} label={`The signer is signing ${open.label}`} />
          {sign && (
            <details className="about">
              <summary>About this recording</summary>
              {sign.note && <p>{sign.note}</p>}
              <p><strong>Not checked by a fluent Deaf signer yet.</strong> This is one person's
                version, tracked from video, so fingers and depth can be off.</p>
              <p>From <a href="https://signdata.cc.gatech.edu/view/datasets/popsign_v1_0/index.html">
                {sign.source.dataset}</a> by {sign.source.by},{" "}
                <a href="https://creativecommons.org/licenses/by/4.0/">{sign.source.licence}</a>.
                {" "}{sign.source.changes}</p>
            </details>
          )}
        </section>
      )}
      <ul className="sign-grid" aria-label="Your signs">
        {signs.map((s) => (
          <li key={s.id}>
            <button type="button" aria-current={s.id === open?.id} onClick={() => onOpen(s.id)}>
              {s.label}
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}
