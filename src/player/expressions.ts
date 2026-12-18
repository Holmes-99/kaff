// The face is part of a sign. Recordings carry the signer's face, but faintly,
// so words whose meaning lives in the face get a clear expression on top: a
// smile for HAPPY, a frown for SAD, lowered brows for WHERE and WHY (ASL marks
// wh-questions that way). Values use Apple's ARKit names, 0 to 1, before the
// player's own strengthening (signer.ts).

type Face = Partial<Record<string, number>>;

const smile: Face = { mouthSmileLeft: 0.5, mouthSmileRight: 0.5, browOuterUpLeft: 0.25, browOuterUpRight: 0.25 };
const bigSmile: Face = { ...smile, mouthSmileLeft: 0.62, mouthSmileRight: 0.62, jawOpen: 0.12 };
const sad: Face = { mouthFrownLeft: 0.5, mouthFrownRight: 0.5, browInnerUp: 0.55 };
const cross: Face = { browDownLeft: 0.7, browDownRight: 0.7, mouthFrownLeft: 0.4, mouthFrownRight: 0.4 };
const asking: Face = { browDownLeft: 0.55, browDownRight: 0.55 };
const wanting: Face = { browInnerUp: 0.4, mouthFrownLeft: 0.15, mouthFrownRight: 0.15 };

export const EXPRESSIONS: Record<string, Face> = {
  happy: bigSmile, smile: bigSmile, dance: bigSmile, cute: bigSmile,
  fine: smile, like: smile, pretty: smile, "thank-you": smile, hello: smile, bye: smile,
  kiss: { mouthPucker: 0.6, mouthFunnel: 0.2 }, flower: smile, dream: smile, forever: smile, promise: smile,
  please: { ...wanting, mouthSmileLeft: 0.2, mouthSmileRight: 0.2 },
  sad: sad, cry: sad, sorry: sad, alone: sad,
  afraid: { browInnerUp: 0.8, browOuterUpLeft: 0.55, browOuterUpRight: 0.55, jawOpen: 0.3 },
  mad: cross, bad: cross,
  yucky: { ...cross, eyeSquintLeft: 0.5, eyeSquintRight: 0.5, mouthPucker: 0.3 },
  no: { browDownLeft: 0.3, browDownRight: 0.3, mouthFrownLeft: 0.3, mouthFrownRight: 0.3 },
  not: { browDownLeft: 0.3, browDownRight: 0.3, mouthFrownLeft: 0.25, mouthFrownRight: 0.25 },
  where: asking, why: asking,
  hungry: wanting, thirsty: wanting,
  think: { browDownLeft: 0.3, browDownRight: 0.3, eyeSquintLeft: 0.3, eyeSquintRight: 0.3 },
  remember: { browDownLeft: 0.25, browDownRight: 0.25 },
};

/** Seconds the expression takes to arrive at the start of a sign. */
const ARRIVE = 0.25;

/** The recorded face with the word's expression laid over it. */
export function withExpression(id: string, names: string[], recorded: number[], t: number, start: number) {
  const face = EXPRESSIONS[id];
  if (!face) return recorded;
  const k = Math.min(1, Math.max(0, (t - start) / ARRIVE));
  const w = k * k * (3 - 2 * k);
  return names.map((name, i) => Math.max(recorded[i] ?? 0, (face[name] ?? 0) * w));
}
