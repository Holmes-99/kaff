# Kaff (كفّ)

Kaff helps beginners learn American Sign Language (ASL) signs. Each sign comes
from a recording of a real person, shown on a 3D signer you can turn to see from
any angle. *Kaff* means "palm of the hand" in Arabic.

The home page explains the course. The course itself is a path of 30 short
lessons in 7 units, teaching 53 signs and 13 short phrases such as MY CAT CUTE
("My cat is cute."). Lessons unlock in order. In each lesson you:

1. **Meet a sign or phrase:** watch it repeat, and turn the signer to see it from
   the side or close up on the hand (**Hand** view). **Path** draws the line the
   hand travels. **Hear it** reads the English meaning aloud; the signer herself
   stays silent, as signers do.
2. **Check it:** she signs, and you answer "Is she signing HELLO?" with yes or
   no. For a phrase you tap its signs into ASL order. **Slow** lets you sign
   along at any time.
3. **Answer a quiz:** the signer signs a word and you pick what it means. Missed
   questions come back at the end of the lesson, and older signs come back in
   later lessons so they stay fresh.

Every unit ends with a review lesson. **Practice** lists every sign and phrase
you have unlocked, so you can go back to any of them.

**Learn with songs** picks songs people often sign along to on TikTok and
YouTube (I Thought I Saw Your Face Today, Mystery of Love, Happy, A Thousand Years, Love Yourself and Moral of
the Story). Each song teaches the signs for a few single words sung in it, as a
short lesson. **Play the song** plays the official YouTube video in the page and
the signer signs each word as it is sung. Under her, the lyrics run like
captions, and tapping any word moves the song there. Kaff never copies the
music: it embeds YouTube's player (from youtube-nocookie.com, only after you
press play). The timed lyrics are fetched from [LRCLIB](https://lrclib.net) in
the browser while the song plays, and are not stored in this repo. Each song's
offset from LRCLIB's timing (`src/songList.ts`) was measured against the
official video's audio. `tools/time_songs.mjs` takes speech-recognition word
times from that audio (faster-whisper, run locally; the audio stays out of the
repo) and writes only times: when each signed word is sung
(`src/songTimings.json`) and when each word in a line starts
(`src/lyricTimes.json`). Lines the recogniser couldn't follow spread their
words across the line.

Between signs the arm rises from rest and lowers again, and in a phrase the hand
moves smoothly from one sign into the next. The signer breathes, blinks and
sways a little, and her face is a little more expressive than the tracking alone. Her finger joints bend like hinges, so tracking noise can't twist them sideways, and her resting face has a soft smile that fades for sad or angry signs.

When she signs several words in a row (a phrase, or a song's words), captions
glide along the top of the stage with the current word lit. Tap any word to go
back to it.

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

Learners choose who signs: Hana, Lina or Maya, Microsoft Rocketbox's
Female_Adult_03, Female_Adult_01 and Female_Adult_02. Hana is restyled by
`tools/restyle_signer.py` (white top, brown hair, blush) between the two steps
below.
`tools/shrink_textures.py` (Pillow) turns each one's textures into small web
images, then `tools/build_signer.py` builds `public/signers/signer-<id>.glb` in
Blender. Each model carries its own face measurements; the hand measurements in
`src/player/hand-rest.json` come from Female_Adult_01:

```
blender --background --factory-startup --python tools/build_signer.py -- <avatar_dir> public/signers/signer-a.glb [preview.png] src/player/hand-rest.json
```

The two Python tools that process video need MediaPipe and OpenCV. Avatar source
files stay out of this repository. Video clips stay out of this
repository because they show people's faces.

## Known limits

- **Depth is estimated from one camera.** In WATER, the hand touches the chin from
  the front but is too far forward from the side.
- The hand is moved so the joint nearest the face lines up with the video. Signers'
  hands look larger because they are close to the camera, so other joints can be
  slightly off.
- Where tracking loses the hand for a frame, its movement is filled in.
- The face uses 16 tracked expressions (blinks, brows, jaw and mouth), so facial
  grammar may still be unclear.
- In HOME, the left hand moves out beside the head. That is in the recording itself.
- All 62 recordings are one-handed. CAT, DANCE, EVERY, FALL, GO, HAPPY, ROOM,
  SAD, STORY and TIME are usually signed with both hands, and the app says so.
  BAD, DANCE, DOG, EVERY, FOOD, GIRL, HOME, LATER, MAD, MILK, NO, ORANGE, ROOM,
  SEE, TOMORROW, WE and YUCKY are signed left-handed.
- A phrase joins separate recordings of different people, so a fluent signer
  would flow it together more smoothly.
- No letters or numbers: the source has no recordings of them.
- Left out after checking: YES and YELLOW (wrong hand shape in 3D), WHITE (unusual
  form) WHO (hand tracked in under 80% of frames) THINK (the hand misses the forehead), and
  WAIT, PERSON, SAY, FIND (no usable clip in the part downloaded), FEET (looks fingerspelled) and TREE (hand not tracked well enough).
- NO is the least precise sign, because its fast finger snap is hard to track.
- Each recording shows one person's version. Nothing is mirrored.
- A sign may start or end too early or too late.

## Credits

The movement comes from
[PopSign v1.0](https://signdata.cc.gatech.edu/view/datasets/popsign_v1_0/index.html)
by Georgia Tech, licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). It was tracked, trimmed
and applied to a 3D character. Each sign in the app names its source file.

The signer is from [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox)
(MIT licence), with its textures resized and its unused face shapes removed.
The fonts are Lemonada and Readex Pro (SIL Open Font License).

This project's own code is released under the [MIT License](LICENSE). The
assets credited above keep their own licences.
