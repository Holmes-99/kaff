import { useEffect, useMemo, useState } from "react";
import { spoken, startHint, type Phrase } from "./course";
import type { SignData, SignInfo } from "./player/types";
import { Player } from "./Player";
import { Say } from "./Say";
import { loadSign } from "./signs";

/** Free practice with any sign or phrase the learner has unlocked. */
export function Practice({ unlocked, phrases, index, openId, onOpen }: {
  unlocked: string[];
  phrases: Phrase[];
  index: SignInfo[];
  openId: string | null;
  onOpen: (id: string | null) => void;
}) {
  const signs = index.filter((s) => unlocked.includes(s.id));
  const label = (id: string) => index.find((s) => s.id === id)?.label ?? id;
  const openSign = signs.find((s) => s.id === openId) ?? null;
  const openPhrase = phrases.find((p) => p.id === openId) ?? null;
  const ids = useMemo(() => openPhrase?.signs ?? (openSign ? [openSign.id] : []),
    [openPhrase, openSign]);
  const [data, setData] = useState<SignData[] | null>(null);

  useEffect(() => {
    if (ids.length === 0) return;
    let current = true;
    setData(null);
    Promise.all(ids.map(loadSign)).then((d) => current && setData(d)).catch(() => undefined);
    return () => { current = false; };
  }, [ids]);

  if (signs.length === 0) {
    return (
      <main className="practice">
        <h1>Practice</h1>
        <p className="quiet">Signs appear here after you finish their lesson.</p>
      </main>
    );
  }

  const title = openPhrase ? `“${openPhrase.english}”` : openSign?.label;
  return (
    <main className="practice">
      <h1>Practice</h1>
      {title && (
        <section className="practice-sign" aria-labelledby="practice-sign">
          <div className="step-head">
            <h2 id="practice-sign" className="step-title">{title}</h2>
            <Say text={openPhrase ? openPhrase.english : spoken(openSign!.label)} />
          </div>
          {openPhrase && (
            <p className="step-note">Signed <strong className="gloss">
              {openPhrase.signs.map(label).join(" ")}</strong>. {openPhrase.note}</p>
          )}
          {openSign && data?.[0] && <p className="step-note">{startHint(data[0])}</p>}
          <Player signs={data} captions={openPhrase?.signs.map(label)} label={`The signer is signing ${openPhrase
            ? openPhrase.signs.map(label).join(" ") : openSign?.label}`} />
          {data && (
            <details className="about">
              <summary>About {data.length > 1 ? "these recordings" : "this recording"}</summary>
              <p><strong>Not checked by a fluent Deaf signer yet.</strong> Each sign is one person's
                version, tracked from video, so fingers and depth can be off.
                {data.length > 1 && " A phrase joins separate recordings, so real signers flow it together more smoothly."}</p>
              {data.map((sign) => (
                <p key={sign.id}>{sign.note && `${sign.note} `}{sign.label}: from{" "}
                  <a href="https://signdata.cc.gatech.edu/view/datasets/popsign_v1_0/index.html">
                    {sign.source.dataset}</a> by {sign.source.by},{" "}
                  <a href="https://creativecommons.org/licenses/by/4.0/">{sign.source.licence}</a>.
                  {" "}{sign.source.changes}</p>
              ))}
            </details>
          )}
        </section>
      )}
      <h2 className="list-title">Signs</h2>
      <ul className="sign-grid" aria-label="Your signs">
        {signs.map((s) => (
          <li key={s.id}>
            <button type="button" aria-current={s.id === openId} onClick={() => onOpen(s.id)}>
              {s.label}
            </button>
          </li>
        ))}
      </ul>
      {phrases.length > 0 && (
        <>
          <h2 className="list-title">Phrases</h2>
          <ul className="sign-grid phrase-grid" aria-label="Your phrases">
            {phrases.map((p) => (
              <li key={p.id}>
                <button type="button" aria-current={p.id === openId} onClick={() => onOpen(p.id)}>
                  {p.english}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
