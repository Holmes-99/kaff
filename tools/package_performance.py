"""Turn a tracked signed performance (a whole song) into data for the player.

Usage:
  python tools/package_performance.py <motion.json> <anchors.json> <out.json>

<motion.json> comes from tools/extract_motion.py run on the performance video.
<anchors.json> is a list of [performance_seconds, song_seconds] pairs, one per
sung line, so the player can follow the official song even when the
performance starts later or drifts a little.

Both hands are kept. In fast moves the hand tracker often loses a blurred
hand while the body tracker still sees its wrist. Those gaps are filled: the
hand follows the seen wrist, and its shape blends between the nearest frames
where it was seen. Longer losses stay gaps and the player rests the arm.
Nothing from the video itself (no pictures, no sound) is written.
"""
import json
import pathlib
import sys

motion_path, anchors_path, out_path = map(pathlib.Path, sys.argv[1:4])
data = json.loads(motion_path.read_text(encoding="utf-8"))
anchors = json.loads(anchors_path.read_text(encoding="utf-8"))

FILL_WITHIN = 1.5  # seconds: fill a lost hand only if it was seen this close on both sides
WRIST_SEEN = 0.5   # how sure the body tracker must be of the wrist
WRIST = {"left": "wristL", "right": "wristR"}

frames = [{"t": f["t"], "left": f["left"], "right": f["right"],
           "pose": f["pose"], "head": f["head"], "face": f["face"]} for f in data["frames"]]


def wrist(frame, side):
    pose = frame["pose"]
    if not pose or pose[WRIST[side]]["seen"] < WRIST_SEEN:
        return None
    return pose[WRIST[side]]["at"]


def lerp(a, b, k):
    if isinstance(a, list):
        return [lerp(x, y, k) for x, y in zip(a, b)]
    return round(a + (b - a) * k, 4)


filled = {}
for side in ("left", "right"):
    seen = [i for i, f in enumerate(frames) if f[side]]
    count = 0
    for prev, nxt in zip(seen, seen[1:]):
        a, b = frames[prev], frames[nxt]
        if nxt - prev < 2 or b["t"] - a["t"] > FILL_WITHIN:
            continue
        wa, wb = wrist(a, side), wrist(b, side)
        # How far the hand's own wrist sits from the body tracker's, at each end.
        off_a = [a[side]["at"][0][j] - wa[j] for j in (0, 1)] if wa else [0, 0]
        off_b = [b[side]["at"][0][j] - wb[j] for j in (0, 1)] if wb else [0, 0]
        for i in range(prev + 1, nxt):
            f = frames[i]
            k = (f["t"] - a["t"]) / (b["t"] - a["t"])
            hand = {"at": lerp(a[side]["at"], b[side]["at"], k),
                    "shape": lerp(a[side]["shape"], b[side]["shape"], k)}
            w = wrist(f, side)
            if w:
                # Move the blended hand to where the wrist really was.
                off = lerp(off_a, off_b, k)
                dx = w[0] + off[0] - hand["at"][0][0]
                dy = w[1] + off[1] - hand["at"][0][1]
                hand["at"] = [[round(x + dx, 4), round(y + dy, 4)] for x, y in hand["at"]]
            f[side] = hand
            count += 1
    filled[side] = count

seen = {s: sum(f[s] is not None for f in frames) / len(frames) for s in ("left", "right")}
out = {
    "fps": data["fps"],
    "seconds": frames[-1]["t"],
    "faceShapes": data["faceShapes"],
    "anchors": sorted(anchors),
    "frames": frames,
}
out_path.parent.mkdir(parents=True, exist_ok=True)
out_path.write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
print(f"{len(frames)} frames, {out['seconds']:.1f}s, filled left {filled['left']} right {filled['right']}, "
      f"left seen {seen['left']:.0%}, right seen {seen['right']:.0%}, {out_path.stat().st_size / 1e6:.1f} MB")
