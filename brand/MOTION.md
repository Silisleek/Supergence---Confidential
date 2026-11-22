# Motion

Motion is purposeful. Controls feel like they arrive. Text that was already there does not perform.

## Springs

Sampled from Motion 12 `spring(visualDuration, bounce)` with bounce `0`. The CSS duration includes the settle. The motion should read as about 180ms and 220ms.

| Name | Call | CSS |
| --- | --- | --- |
| Control | `spring(0.18, 0)` | `--sg-spring-control` in `tokens.css` |
| Panel | `spring(0.22, 0)` | `--sg-spring-panel` in `tokens.css` |

Use these for tab thumbs, mode pills, pane width, and panel content. Do not use a 150ms ease when a spring already exists.

Press feedback on icon buttons is `scale(0.94)` over 160ms. Rich buttons use `filter: brightness(1.1)` on hover and `brightness(0.95)` on press instead of a bounce.

## Text

Spell UI **words stagger**, not the character typewriter.

- Hidden: `opacity: 0`, `translateY(10px)`, `blur(10px)`
- Shown: `opacity: 1`, no transform, `blur(0)`
- Duration: `0.45s` ease-out. Status labels use `0.55s` and `0.06s` between words.
- Stagger: `0.045s` per new word, capped so the last new word starts by `0.6s`
- Words already revealed get class `is-in` and do not animate again
- Skip `pre`, `code`, KaTeX, inputs, and the task timer
- Implementation: `client/scripts/appearing-text.js` for text that shows up in the watched regions, and `paintAgentResponse` in `client/scripts/workspace-controller.js` for the live reply
- Status phrases: `show()` in `client/scripts/workspace-task-status.js`

Blur reveal (per letter) is in `brand/spell-ui/registry/spell-ui/blur-reveal.tsx`. Do not use it on long replies. Words stagger is the chat animation.

The streaming caret is off. `createSmoothTokenStreamer` delivers the text it has. It does not drip characters.

## What moves

- New chat words, new status phrases, new list rows, new titles
- Chat/Voice thumb and workspace tab thumb
- Panel content: 8px rise and 8px blur, using the panel spring
- Copy, Listen, and Retry under a finished reply
- Voice fluid orb only. Dock and picker orbs stay still

## What stays still

- Wordmark, navigation labels, placeholders, greeting already on screen
- Text that did not change
- The elapsed-time counter
- Code blocks

## Reduced motion

`prefers-reduced-motion: reduce` removes the stagger, the panel morph, and the orb spin. Do not ship a path that ignores it.

## Voice orb

The fluid mascot rotates on its arms at about 9s, 7s, 5s, and 3.6s so it reads as alive. `transform-box: view-box`. The small dock copies of the same SVG do not animate.
