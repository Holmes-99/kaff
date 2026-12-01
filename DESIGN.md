# Design

Describes the first version as built. The values live in `src/styles.css`.

## Idea

**Time becomes stitches.** On the timeline, each stitch is one recorded video
frame. In 3D, the hand leaves evenly timed stitches, so wide gaps mean fast
movement. A finished beat session adds a stitch beside the sign's name. Stitches
always show real data; they're never used as decoration.

## Colour

The colours are inspired by Majdalawi weaving. No traditional motifs are copied or named.

| Name | Value | Use |
|---|---|---|
| Turquoise | `#39a796` | Stage only |
| Deep turquoise | `#082c31` | Text, buttons and focus rings on the stage |
| Indigo | `#1b2257` | Page |
| Raised indigo | `#283072` | Controls below the stage |
| Fuchsia | `#d3136f` | Main button only |
| Light fuchsia | `#ff6fae` | Played stitches and the current step |
| Cotton | `#f4f2fb` | Text and the selected item |

Don't rely on colour alone: played stitches are also taller, and lost frames are outlined.

## Type

- **Lemonada:** product name, sign names and the beat count.
- **Readex Pro:** everything else.

Both fonts are bundled with the site and support Arabic.

## Layout

- The signer is always the largest thing on the page.
- Below 60rem, everything is one column. At the tested phone size (375 × 812),
  Play is visible without scrolling.
- At 60rem and wider, the stage stays in view beside a 25rem column.
- Use logical CSS properties so right-to-left text works.
- Controls are at least 44px tall. Use space to separate sections, not cards.

## Motion

- Every sign position is calculated from the clock. Never add easing to a sign.
- "Try it slowly" slows the whole sign evenly. The beat never changes its speed.
- The main interface movement is the camera moving between views (550 ms). It
  jumps straight there when reduced motion is on. Buttons give brief press feedback.
- The current beat changes instantly, because a transition would look late.

## Camera

Depth is an estimate, so dragging is limited to about 60° either side of the front,
or 34° in My view. My view shows only the signing arm. Keep the depth note visible
in every view.

## Writing

Use short, plain sentences. Say what is missing or uncertain. Say "practised",
never "learned", "correct" or "verified".
