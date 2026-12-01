import { useMemo } from "react";
import type { SignData } from "./player/types";

interface Props {
  sign: SignData;
  time: number;
  disabled: boolean;
  onSeek: (t: number) => void;
}

/**
 * One stitch per recorded video frame. Empty stitches are frames where the hand
 * was lost and its movement is blended. An invisible native slider on top makes
 * this work with touch, a keyboard and screen readers.
 */
export function Timeline({ sign, time, disabled, onSeek }: Props) {
  const [start, end] = sign.tracked;
  const frames = useMemo(
    () => sign.frames.filter((f) => f.t >= start - 1e-4 && f.t <= end + 1e-4),
    [sign, start, end]);
  const lost = frames.filter((f) => !f.hand).length;
  const at = Math.min(end, Math.max(start, time)) - start;
  // Each slider step is one frame, so the arrow keys move frame by frame.
  const current = Math.max(0, frames.filter((f) => f.t - start <= at + 1e-3).length - 1);

  return (
    <div className="timeline">
      <div className="thread">
        <div className="stitches" aria-hidden="true">
          {frames.map((f) => (
            <i key={f.t} data-lost={!f.hand} data-done={f.t - start <= at + 1e-3} />
          ))}
        </div>
        <input type="range" min={0} max={frames.length - 1} step={1} value={current} disabled={disabled}
          aria-label="Position in the sign"
          aria-valuetext={`Frame ${current + 1} of ${frames.length}, ${at.toFixed(2)} of ${(end - start).toFixed(2)} seconds${frames[current].hand ? "" : ", hand not tracked"}`}
          onChange={(e) => onSeek(frames[Number(e.target.value)].t)} />
      </div>
      <p className="timeline-note">
        <span>Each stitch is one video frame.
          {lost > 0 && ` ${lost === 1 ? "The empty stitch is a frame" : "Empty stitches are frames"} where tracking lost the hand, so the movement there is filled in.`}
        </span>
        <span className="clock">{at.toFixed(2)} / {(end - start).toFixed(2)} s</span>
      </p>
    </div>
  );
}
