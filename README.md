# Kaff (كفّ)

Kaff helps beginners learn American Sign Language (ASL) signs. Each sign comes
from a recording of a real person, shown on a 3D signer you can turn to see from
any angle. *Kaff* means "palm of the hand" in Arabic.

You learn each sign in three steps:

1. **Explore:** watch the sign and turn the signer to see it from the side.
2. **Try it slowly:** the sign repeats at a slower speed while you copy it.
3. **Make it stick:** copy the sign in time with a drum beat. Rhythm helps words
   stay in your memory, in any language. The beat is only there to help you
   remember. It never changes how the sign is made.

> **This is an early prototype. No sign has been checked by a fluent Deaf signer.**
> Don't use it as your only source, and get the signs reviewed before sharing it as
> a learning tool.

## Run it

```
npm install
npm run dev
```

Then open http://localhost:5180. `npm run build` creates a static site in `dist/`.

## How a sign gets here

1. `tools/extract_motion.py` tracks the hands, body and face in a video clip. It
   skips repeated pictures, because some "120 fps" clips are really 30 fps.
2. `tools/package_signs.py` keeps the tracked part and records its source. It
   rejects a clip if the tracker keeps finding two hands in a one-handed sign.
3. `src/player/handPose.ts` applies the movement to the 3D hand, whose bones have
   fixed lengths.
4. With the dev server running, open `/dev/compare.html`. Add `?view=side` or
   `?view=mine` for other views. Compare each sign with the same moments in its
   video, and **zoom in on any contact points**.

`tools/build_character.py` builds the character in Blender. The two Python tools
that process video need MediaPipe and OpenCV. Video clips stay out of this
repository because they show people's faces.

## Known limits

- **Depth is estimated from one camera.** In WATER, the hand touches the chin from
  the front but is too far forward from the side.
- The hand is moved so the joint nearest the face lines up with the video. Signers'
  hands look larger because they are close to the camera, so other joints can be
  slightly off.
- Where tracking loses the hand for a frame, its movement is filled in and the
  timeline shows an empty stitch.
- The eyes, eyebrows and mouth are simplified, so facial grammar may be unclear.
- All 20 recordings are one-handed. HAPPY is often signed with both hands.
  HOME, NO and ORANGE are signed left-handed.
- No letters or numbers: the source has no recordings of them.
- Left out after checking: YES and YELLOW (wrong hand shape in 3D), WHITE (unusual
  form) and WHO (hand tracked in under 80% of frames).
- NO is the least precise sign, because its fast finger snap is hard to track.
- Each recording shows one person's version. Nothing is mirrored.
- A sign may start or end too early or too late.

## Credits

The movement comes from
[PopSign v1.0](https://signdata.cc.gatech.edu/view/datasets/popsign_v1_0/index.html)
by Georgia Tech, licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). It was tracked, trimmed
and applied to a 3D character. Each sign in the app names its source file.

The fonts are Lemonada and Readex Pro (SIL Open Font License). The character and
drum sounds were made for this project.

A licence for this project's own code hasn't been chosen yet.
