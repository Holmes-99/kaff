# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Delegated: React + TypeScript + Vite, with Three.js for the 3D player. The site is
static and saves progress in the browser, so version 1 needs no account or server.
It deploys to Netlify.

## Users

The project's creator and other hearing beginners who are learning ASL in short
daily sessions, on a phone or laptop. The creator is Palestinian and wants to learn
to sign. A Palestinian Sign Language version is planned for later.

## Product Purpose

Help beginners learn real ASL signs through a guided course: short lessons that
unlock in order, where learners meet each sign in 3D, copy it slowly and are
quizzed on it. Free practice covers every sign unlocked so far. Version 1 succeeds if the creator
wants to come back and use it for two weeks, and can remember the signs.

## Positioning

Each sign's movement comes from a recording of a person signing. Learners can look
at it from different angles and slow it down. Quizzes bring back missed and older signs so they stick.

## Operating Context

- First visit: the home page shows the signer and one "Start lesson 1" button
  in the first screen. Everything else on the page is optional reading.
- Learners often need both hands free while they practise.

## Capabilities and Constraints

- **The app never invents a sign.** Every sign names its source. If a sign is
  missing, the app says so.
- Single-camera depth is an estimate. Signs whose 3D fails review use video, or
  are limited to the camera angles that passed.
- Missing tracking data stays visible as missing. Signs are never mirrored
  automatically, because that can change them.
- The current samples are one-handed phone recordings. They can't test two-handed
  signs. HOME is left-handed, and HAPPY needs a check because it is often signed
  with two hands.
- Interface motion must never change the timing or movement of a sign. Slow motion
  changes the speed of the whole sign evenly.
- ASL has its own grammar. The app doesn't present word-by-word signs as translation.
- Version 1 leaves out accounts, leaderboards, AI scoring, VR and live translation.
- Undecided: which signs pass review, the fluent Deaf reviewer,
  and whether reference videos will be public.

## Brand Commitments

- It should feel cute, warm and playful, but not childish.
- It must not look like a generic AI-made site or feel like homework.
- The 3D must not look stiff or ugly. It is the main focus, not decoration.

## Evidence on Hand

- Clips for 49 signs from PopSign v1.0 (Georgia Tech), CC BY 4.0:
  https://signdata.cc.gatech.edu/view/datasets/popsign_v1_0/index.html
- The clips are kept outside this project. Signers' faces are visible, so raw clips
  don't belong in the repository.
- **No sign has been reviewed by a fluent Deaf signer yet.** Don't label any sign
  "verified", and don't invent reviewers, users, testimonials or learning results.

## Product Principles

1. Accuracy comes before polish.
2. Let people do something before asking them to read.
3. Show what is measured, what is estimated and what is missing.
4. Build with Deaf signers, and credit them and pay them where possible.
5. Keep each language separate. Palestinian Sign Language needs its own signs,
   grammar and lessons, not a translated copy of the ASL course.

## Accessibility & Inclusion

- The target is WCAG 2.2 AA. All controls work with a keyboard and touch.
- Nothing needs sound. The signer never speaks, because ASL has no sound. An
  optional **Hear it** button reads the English meaning with the browser's voice.
- Reduced motion limits interface motion. Signs still play, because they are the content.
- Use layouts that support right-to-left text, ready for Arabic.
- Left-handed learners need recordings checked by a signer, not mirrored copies.
