# Design

Describes the first version as built. The values live in `src/styles.css`.

## Idea

**A path of stones on a thread.** The course is one column of lessons joined by a
dashed stitch line. Done lessons are turquoise, the next one is fuchsia, and
locked ones are flat outlines. A lesson is one screen at a time: the signer, one
question, and a Continue button that stays in view.

**The home page reads like a website, not an app.** A hero with the signer
signing HELLO and one button, a large tagline whose words light up as you scroll,
then how a lesson works, the units, honest limits, questions, and the same button
again. Sections rise into place once as they scroll into view.

## Colour

The colours are inspired by Majdalawi weaving. No traditional motifs are copied or named.

| Name | Value | Use |
|---|---|---|
| Turquoise | `#39a796` | Stage only |
| Deep turquoise | `#082c31` | Text, buttons and focus rings on the stage |
| Indigo | `#1b2257` | Page |
| Raised indigo | `#283072` | Lessons, answers and sign buttons |
| Fuchsia | `#d3136f` | Continue and the next lesson only |
| Light fuchsia | `#ff6fae` | Lesson progress and unit labels |
| Green / red | `#2f9a6c` / `#b8324a` | Right and wrong answers |
| Cotton | `#f4f2fb` | Text and the selected item |

Don't rely on colour alone: right and wrong answers also get ✓ and ✗, and lesson
states also show a mark or the word "Locked".

## Type

- **Lemonada:** product name and headings.
- **Readex Pro:** everything else.

Both fonts are bundled with the site and support Arabic.

## Layout

- The signer is always the largest thing on a lesson or practice screen.
- Everything is one centred column, at most 40rem wide. In lessons, the answer
  bar with Continue sticks to the bottom so it never hides below the fold.
- At 60rem and wider, Practice puts the sign list beside the signer.
- Use logical CSS properties so right-to-left text works.
- Controls are at least 44px tall. Use space to separate sections, not cards.

## Surfaces (clay)

Panels and controls look pressed out of soft clay: a light edge on top, a shaded
edge below and a soft drop shadow (`--clay-*` in `src/styles.css`). The player,
lesson stones and answer bar use a 28px radius; buttons are pills or circles.

- Use the shadow that matches the surface colour. Don't invent new ones.
- Pressed controls sink (`--clay-pressed`). The progress bar and the
  marks on locked lessons are sunken grooves.
- Only the player, lessons, choices and active controls get clay. Plain text
  and unselected options stay flat, so the raised things are the ones that matter.
- Clay is shape only. The colours stay the weaving palette above, and contrast
  rules still apply.

## Motion

- Every sign position is calculated from the clock. Never add easing inside a sign.
- "Slow" slows the whole sign evenly. Each loop eases the arm up from rest into
  the first pose, plays the sign, holds the last pose, lowers and rests. In a
  phrase the hand eases from one sign into the next.
- The signer breathes, blinks and sways slightly. This life layer never touches
  the hands. Face expressions are boosted a little so they read on a small screen.
- **Path** draws the hand's route as an indigo tube that fills in as the hand
  moves, with a dot at the start and an arrow at the end. It is off by default.
- The main interface movement is the camera moving between views (550 ms). It
  jumps straight there when reduced motion is on. Buttons give brief press feedback.

## Camera

Depth is an estimate, so dragging is limited to about 60° either side of the front,
or 34° in My view. My view shows only the signing arm. Hand view zooms in on the
signing hand and follows it, staying at chest height while the arm rests. Say in the About section of each sign that depth is estimated.

## Writing

Use short, plain sentences. Say what is missing or uncertain. "Correct" only ever
describes a quiz answer. Never call a sign "verified".
