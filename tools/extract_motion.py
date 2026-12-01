"""Turn short sign clips into motion data for the 3D player.

Usage:
  python tools/extract_motion.py <clips_dir> <holistic_landmarker.task> <output_dir>

Clip names look like `<sign>_<number>.mp4`. Missing detections stay `null`: this
script never interpolates, mirrors or invents a pose.

Output space (one unit = the signer's face height, forehead to chin):
  origin = centre of the face in that frame, which also cancels phone shake
  +x = viewer's right, +y = up, +z = towards the viewer
x and y come from the image. z is estimated from a single camera and can be wrong.
"""
import json
import pathlib
import sys

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision

FOREHEAD, CHIN, CHEEK_A, CHEEK_B, NOSE = 10, 152, 234, 454, 1
POSE = {"shoulderL": 11, "shoulderR": 12, "elbowL": 13, "elbowR": 14,
        "wristL": 15, "wristR": 16}
FACE_SHAPES = [
    "browDownLeft", "browDownRight", "browInnerUp", "browOuterUpLeft",
    "browOuterUpRight", "eyeBlinkLeft", "eyeBlinkRight", "eyeSquintLeft",
    "eyeSquintRight", "jawOpen", "mouthFunnel", "mouthPucker",
    "mouthSmileLeft", "mouthSmileRight", "mouthFrownLeft", "mouthFrownRight",
]
FLIP = np.array([1.0, -1.0, -1.0])  # MediaPipe axes -> player axes


def image_points(landmarks, width, height):
    # MediaPipe's z uses roughly the same scale as x, so it is scaled by width.
    return np.array([[p.x * width, p.y * height, p.z * width] for p in landmarks])


def world_points(landmarks):
    return np.array([[p.x, p.y, p.z] for p in landmarks])


def tidy(values):
    return np.round(values, 4).tolist()


def hand_data(image_lm, world_lm, size, centre, face_height):
    if not image_lm or not world_lm:
        return None
    image = image_points(image_lm, *size)
    world = world_points(world_lm) * FLIP
    placed = (image - centre) * FLIP / face_height
    return {
        # Where each joint appears in the picture; only x and y are measured.
        "at": tidy(placed[:, :2]),
        # The shape of the hand in metres, relative to the wrist.
        "shape": tidy(world - world[0]),
    }


def head_axes(face):
    """Unit right/up/forward vectors for the head, in player axes."""
    pts = face * FLIP
    right = pts[CHEEK_B] - pts[CHEEK_A]
    up = pts[FOREHEAD] - pts[CHIN]
    right /= np.linalg.norm(right)
    up -= right * np.dot(up, right)
    up /= np.linalg.norm(up)
    return tidy(np.stack([right, up, np.cross(right, up)]))


REPEAT = 0.4  # average grey-level change (0-255) below which a picture is a repeat


def thumbnail(bgr):
    grey = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    return cv2.resize(grey, (270, 480), interpolation=cv2.INTER_AREA).astype(np.int16)


def extract(path, model):
    options = vision.HolisticLandmarkerOptions(
        base_options=mp_python.BaseOptions(model_asset_path=str(model)),
        running_mode=vision.RunningMode.VIDEO,
        output_face_blendshapes=True,
    )
    cap = cv2.VideoCapture(str(path))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    frames, index, last = [], -1, None
    with vision.HolisticLandmarker.create_from_options(options) as tracker:
        while True:
            ok, bgr = cap.read()
            if not ok:
                break
            index += 1
            # Some "120 fps" clips are 30 fps video with each picture saved four
            # times. Tracking the copies makes the hand freeze, jump and jitter.
            if fps > 45:
                small = thumbnail(bgr)
                if last is not None and np.abs(small - last).mean() < REPEAT:
                    continue
                last = small
            size = (bgr.shape[1], bgr.shape[0])
            image = mp.Image(image_format=mp.ImageFormat.SRGB,
                             data=cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB))
            r = tracker.detect_for_video(image, int(index * 1000 / fps))
            frame = {"t": round(index / fps, 4), "left": None, "right": None,
                     "pose": None, "head": None, "face": None}
            frames.append(frame)
            if not r.face_landmarks:
                continue  # nothing to measure the hand against
            face = image_points(r.face_landmarks, *size)
            centre = face[[FOREHEAD, CHIN, CHEEK_A, CHEEK_B]].mean(axis=0)
            height = float(np.linalg.norm((face[FOREHEAD] - face[CHIN])[:2]))
            frame["head"] = head_axes(face)
            for side in ("left", "right"):
                frame[side] = hand_data(
                    getattr(r, f"{side}_hand_landmarks"),
                    getattr(r, f"{side}_hand_world_landmarks"), size, centre, height)
            if r.pose_landmarks and r.pose_world_landmarks:
                img = image_points(r.pose_landmarks, *size)
                wld = world_points(r.pose_world_landmarks) * FLIP
                frame["pose"] = {
                    name: {"at": tidy(((img[k] - centre) * FLIP / height)[:2]),
                           "world": tidy(wld[k]),
                           "seen": round(float(r.pose_landmarks[k].visibility or 0), 3)}
                    for name, k in POSE.items()}
            if r.face_blendshapes:
                scores = {c.category_name: c.score for c in r.face_blendshapes}
                frame["face"] = [round(float(scores.get(n, 0)), 3) for n in FACE_SHAPES]
    cap.release()
    if len(frames) > 1:
        fps = (len(frames) - 1) / (frames[-1]["t"] - frames[0]["t"])  # real picture rate
    return fps, frames


def main_run(flags, max_gap):
    """Longest stretch of detections, allowing short gaps inside it."""
    hits = [i for i, f in enumerate(flags) if f]
    if not hits:
        return None
    runs = [[hits[0], hits[0]]]
    for i in hits[1:]:
        if i - runs[-1][1] - 1 <= max_gap:
            runs[-1][1] = i
        else:
            runs.append([i, i])
    return max(runs, key=lambda r: r[1] - r[0])


def quality(fps, frames):
    counts = {s: sum(f[s] is not None for f in frames) for s in ("left", "right")}
    side = max(counts, key=counts.get)
    flags = [f[side] is not None for f in frames]
    run = main_run(flags, max_gap=round(fps / 6))  # gaps of up to about 0.17 s
    if run is None:
        return {"hand": None}
    span = flags[run[0]:run[1] + 1]
    gap = worst = 0
    for ok in span:
        gap = 0 if ok else gap + 1
        worst = max(worst, gap)
    # Jitter: how far the hand shape jumps between neighbouring tracked frames.
    jumps = []
    for a, b in zip(frames[run[0]:run[1]], frames[run[0] + 1:run[1] + 1]):
        if a[side] and b[side]:
            d = np.array(a[side]["shape"]) - np.array(b[side]["shape"])
            jumps.append(float(np.linalg.norm(d, axis=1).mean()) * fps)
    return {
        "hand": side, "run": run,
        "seconds": round((run[1] - run[0] + 1) / fps, 2),
        "found_pct": round(100 * sum(span) / len(span)),
        "worst_gap_ms": round(1000 * worst / fps),
        "shape_speed_m_s": round(float(np.median(jumps)), 3) if jumps else None,
    }


def main():
    clips, model, out = map(pathlib.Path, sys.argv[1:4])
    out.mkdir(parents=True, exist_ok=True)
    report = {}
    for path in sorted(clips.glob("*.mp4")):
        fps, frames = extract(path, model)
        report[path.stem] = quality(fps, frames)
        (out / f"{path.stem}.json").write_text(json.dumps({
            "clip": path.stem, "fps": round(fps, 3), "faceShapes": FACE_SHAPES,
            "quality": report[path.stem], "frames": frames,
        }, separators=(",", ":")), encoding="utf-8")
        print(f"{path.stem:14}", json.dumps(report[path.stem]), flush=True)
    (out / "_report.json").write_text(json.dumps(report, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
