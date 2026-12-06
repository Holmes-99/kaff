export type Side = "left" | "right";
export type Vec2 = [number, number];
export type Vec3 = [number, number, number];

export interface TrackedHand {
  /** Where each of the 21 joints appears in the video, in face heights. */
  at: Vec2[];
  /** Hand shape in metres, relative to the wrist. */
  shape: Vec3[];
}

export interface PosePoint {
  at: Vec2;
  world: Vec3;
  seen: number;
}

export type PoseName =
  | "shoulderL" | "shoulderR" | "elbowL" | "elbowR" | "wristL" | "wristR";

export interface SignFrame {
  t: number;
  hand: TrackedHand | null;
  /** The other hand, in two-handed signs: mirroring the first, or held still as a base it touches. */
  other?: TrackedHand | null;
  pose: Record<PoseName, PosePoint> | null;
  /** Unit right, up and forward vectors of the head. */
  head: [Vec3, Vec3, Vec3] | null;
  face: number[] | null;
}

export interface SignInfo {
  id: string;
  label: string;
  group: string;
  hand: Side;
  note: string | null;
  seconds: number;
  fps: number;
  /** First and last moment the hand was tracked. Only this part plays. */
  tracked: [number, number];
  foundPct: number;
  reviewed: boolean;
  source: {
    dataset: string;
    by: string;
    licence: string;
    file: string;
    clipStart: number;
    changes: string;
  };
}

export interface SignData extends SignInfo {
  faceShapes: string[];
  frames: SignFrame[];
}

/** One frame of a whole signed performance: both hands at once. */
export interface PerformanceFrame {
  t: number;
  left: TrackedHand | null;
  right: TrackedHand | null;
  pose: Record<PoseName, PosePoint> | null;
  head: [Vec3, Vec3, Vec3] | null;
  face: number[] | null;
}

/** A song signed by real signers, tracked from their videos. It may cover only part of the song. */
export interface Performance {
  /** Who signed it, in order, shown with the song. */
  credits?: { name: string; url: string }[];
  fps: number;
  seconds: number;
  faceShapes: string[];
  /** [performance seconds, song seconds] for each sung line, in order. */
  anchors: [number, number][];
  frames: PerformanceFrame[];
}
