"""Find a rendered avatar's face the way the tracker finds a signer's:
  python tools/measure_face.py <work dir> <holistic_landmarker.task>

Reads <work dir>/front.png and camera.json from tools/build_avaturn_signer.py
and writes face.json: the forehead (MediaPipe landmark 10), chin and both
cheeks, in Blender metres (x, z) on the face's plane.
"""
import json
import pathlib
import sys

import mediapipe as mp
from mediapipe.tasks import python as mpt
from mediapipe.tasks.python import vision

work, model = pathlib.Path(sys.argv[1]), sys.argv[2]
cam = json.loads((work / "camera.json").read_text())
landmarker = vision.HolisticLandmarker.create_from_options(
    vision.HolisticLandmarkerOptions(base_options=mpt.BaseOptions(model_asset_path=model)))
found = landmarker.detect(mp.Image.create_from_file(str(work / "front.png")))
face = found.face_landmarks
if not face:
    raise SystemExit("No face found in front.png")


def metres(i):
    p = face[i]
    return [cam["x"] + (p.x - 0.5) * cam["size"], cam["z"] + (0.5 - p.y) * cam["size"]]


points = {"forehead": metres(10), "chin": metres(152), "cheekA": metres(234), "cheekB": metres(454)}
(work / "face.json").write_text(json.dumps(points, indent=1))
print(json.dumps(points))
