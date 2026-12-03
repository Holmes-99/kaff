"""Package the chosen recordings for the website.

Usage: python tools/package_signs.py <motion_dir> <clip_manifest.json> <project_dir>

Keeps only the tracked part of each clip plus a short lead-in and lead-out.
Missing hand frames stay `null`. Nothing is mirrored or filled in.
"""
import json
import pathlib
import sys

motion, manifest_path, project = map(pathlib.Path, sys.argv[1:4])
PAD = 0.12  # seconds kept on each side
MAX_DOUBLED = 0.05

EVERYDAY = [  # id, label, clip, note shown to learners
    ("hello", "HELLO", "hello_04", None),
    ("thank-you", "THANK YOU", "thankyou_01", None),
    ("please", "PLEASE", "please_02", None),
    ("mom", "MOM", "mom_02", None),
    ("dad", "DAD", "dad_01", None),
    ("water", "WATER", "water_02", None),
    ("drink", "DRINK", "drink_02", None),
    ("where", "WHERE", "where_02", None),
    ("home", "HOME", "home_01", "This signer uses their left hand."),
    ("happy", "HAPPY", "happy_02",
     "Recorded with one hand. HAPPY is often signed with both hands."),
    ("no", "NO", "no_01", "This signer uses their left hand."),
    ("bye", "BYE", "bye_01", None),
    ("why", "WHY", "why_01", None),
    ("fine", "FINE", "fine_03", None),
]
COLOURS = [
    ("red", "RED", "red_02", None),
    ("orange", "ORANGE", "orange_01", "This signer uses their left hand."),
    ("green", "GREEN", "green_01", None),
    ("blue", "BLUE", "blue_01", None),
    ("brown", "BROWN", "brown_05", None),
    ("black", "BLACK", "black_02", None),
]
LEFT = "This signer uses their left hand."
FAMILY = [
    ("grandma", "GRANDMA", "grandma_02", None),
    ("grandpa", "GRANDPA", "grandpa_01", None),
    ("aunt", "AUNT", "aunt_04", None),
    ("uncle", "UNCLE", "uncle_02", None),
    ("boy", "BOY", "boy_01", None),
    ("girl", "GIRL", "girl_02", LEFT),
    ("my", "MY", "minemy_02", None),
    ("we", "WE", "weus_01", LEFT),
    ("he-she", "HE / SHE", "hesheit_01", "Point to the person. If they aren't here, point to a spot beside you."),
]
FOOD = [
    ("food", "FOOD", "food_01", LEFT),
    ("milk", "MILK", "milk_02", LEFT),
    ("hungry", "HUNGRY", "hungry_03", None),
    ("thirsty", "THIRSTY", "thirsty_01", None),
]
FEELINGS = [
    ("cat", "CAT", "cat_04", "Often signed with both hands, one on each cheek."),
    ("dog", "DOG", "dog_01", LEFT),
    ("mad", "MAD", "mad_02", LEFT),
    ("bad", "BAD", "bad_03", LEFT),
    ("yucky", "YUCKY", "yucky_01", LEFT),
    ("like", "LIKE", "like_05", None),
    ("not", "NOT", "not_02", None),
    ("cute", "CUTE", "cute_01", None),
]
WORLD = [
    ("see", "SEE", "see_02", LEFT),
    ("outside", "OUTSIDE", "outside_01", None),
    ("that", "THAT", "that_01", None),
    ("there", "THERE", "there_03", None),
]
TIME = [
    ("later", "LATER", "later_01", LEFT),
    ("tomorrow", "TOMORROW", "tomorrow_01", LEFT),
    ("yesterday", "YESTERDAY", "yesterday_01", None),
    ("will", "WILL", "will_01", None),
]
BOTH = "Usually signed with both hands. This recording shows one."
SONGS = [
    ("because", "BECAUSE", "because_02", None),
    ("room", "ROOM", "room_02", LEFT + " " + BOTH),
    ("sun", "SUN", "sun_01", None),
    ("time", "TIME", "time_02", "Usually tapped on the back of the other wrist. This recording shows one hand."),
    ("every", "EVERY", "every_01", LEFT + " " + BOTH),
    ("yourself", "YOURSELF", "yourself_01", None),
    ("go", "GO", "go_04", BOTH),
    ("story", "STORY", "story_02", BOTH),
    ("fall", "FALL", "fall_03", "Usually two fingers fall from the other hand's palm. This recording shows one hand."),
    ("sad", "SAD", "sad_04", BOTH),
    ("cry", "CRY", "cry_03", None),
    ("smile", "SMILE", "smile_03", None),
    ("dance", "DANCE", "dance_01", LEFT + " Usually the fingers swing over the other hand's palm. This recording shows one hand."),
]
MORE_SONGS = [
    ("eye", "EYE", "eye_03", LEFT),
    ("first", "FIRST", "first_01", "Usually the other hand's thumb is tapped. This recording shows one hand."),
    ("kiss", "KISS", "kiss_02", None),
    ("touch", "TOUCH", "touch_01", "Usually the middle finger touches the back of the other hand. This recording shows one hand."),
    ("brother", "BROTHER", "brother_03", "Usually ends on the other hand. This recording shows one hand."),
    ("now", "NOW", "now_01", BOTH),
    ("face", "FACE", "face_02", None),
    ("head", "HEAD", "head_02", None),
    ("stay", "STAY", "stay_02", None),
    ("think", "THINK", "think_01", LEFT),
]
SIGNS = ([("Everyday", *s) for s in EVERYDAY] + [("Colours", *s) for s in COLOURS]
         + [("Family", *s) for s in FAMILY] + [("Food", *s) for s in FOOD]
         + [("Feelings", *s) for s in FEELINGS] + [("World", *s) for s in WORLD]
         + [("Time", *s) for s in TIME] + [("Songs", *s) for s in SONGS] + [("Songs", *s) for s in MORE_SONGS])

sources = {m["file"].removesuffix(".mp4"): m["source"]
           for m in json.loads(manifest_path.read_text(encoding="utf-8"))}
out = project / "public" / "signs"
out.mkdir(parents=True, exist_ok=True)
index = []

for group, sign_id, label, clip, note in SIGNS:
    data = json.loads((motion / f"{clip}.json").read_text(encoding="utf-8"))
    q, fps, frames = data["quality"], data["fps"], data["frames"]
    hand, (a, b) = q["hand"], q["run"]
    # Every sign here is one-handed. If the tracker often reports two hands, it is
    # confusing the thumb side with the little-finger side, so the shape is wrong.
    run = frames[a:b + 1]
    doubled = sum(1 for f in run if f["left"] and f["right"]) / len(run)
    if doubled > MAX_DOUBLED:
        raise SystemExit(f"{clip}: two hands reported in {doubled:.0%} of frames. Use another clip.")
    pad = round(PAD * fps)
    start, end = max(0, a - pad), min(len(frames) - 1, b + pad)
    kept = []
    for f in frames[start:end + 1]:
        kept.append({"t": round(f["t"] - frames[start]["t"], 4), "hand": f[hand],
                     "pose": f["pose"], "head": f["head"], "face": f["face"]})
    entry = {
        "id": sign_id, "label": label, "group": group, "hand": hand, "note": note,
        "seconds": kept[-1]["t"], "fps": fps,
        "tracked": [round(frames[a]["t"] - frames[start]["t"], 4),
                    round(frames[b]["t"] - frames[start]["t"], 4)],
        "foundPct": q["found_pct"], "reviewed": False,
        "source": {"dataset": "PopSign v1.0", "by": "Georgia Tech", "licence": "CC BY 4.0",
                   "file": sources[clip], "clipStart": frames[start]["t"],
                   "changes": "Motion was tracked from the video, trimmed and applied to a 3D character."},
    }
    (out / f"{sign_id}.json").write_text(json.dumps(
        {**entry, "faceShapes": data["faceShapes"], "frames": kept},
        separators=(",", ":")), encoding="utf-8")
    index.append(entry)
    print(f"{label:10} {hand:5} {entry['seconds']:.2f}s  {len(kept)} frames  {entry['source']['file']}")

(out / "index.json").write_text(json.dumps(index, indent=1), encoding="utf-8")
