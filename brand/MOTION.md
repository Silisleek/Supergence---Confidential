# Motion

Motion is purposeful. Controls feel like they arrive. Text that was already there does not perform.

## Springs

The inspector tab underline uses the control spring. The split track grows from 4px to 7px on hover, focus, or drag, with a fixed hit target. Slider and divider values follow input immediately. Opening history, workspace tools, Settings, Setup, and popovers uses one short ease-out on the new surface. The underlying transcript and settled labels stay still. Reduced motion keeps all state changes immediate.

Range thumbs grow into a small lozenge while pressed, and the divider grip gains weight on hover, focus, or drag. Use the existing control spring for the thumb and grip. The divider keeps the pointer’s starting offset so grabbing anywhere on the grip preserves the current split.

Sampled from Motion 12 `spring(visualDuration, bounce)` with bounce `0`. The CSS duration includes the settle. The motion should read as about 180ms and 220ms.

| Name | Call | CSS |
| --- | --- | --- |
| Control | `spring(0.18, 0)` | `--sg-spring-control` in `tokens.css` |
| Panel | `spring(0.22, 0)` | `--sg-spring-panel` in `tokens.css` |

Use these for tab thumbs, mode pills, pane width, and panel content. Do not use a 150ms ease when a spring already exists.

Press feedback on icon buttons is `scale(0.94)` over 160ms. Rich buttons use `filter: brightness(1.1)` on hover and `brightness(0.95)` on press instead of a bounce.

Chat draft shortcuts and Send respond to press immediately. Draft insertion and the switch from greeting to transcript use the resulting layout directly so focus and typing stay under the person's control. Opening a new chat starts with the greeting already visible.

The quick model picker grows from its trigger on the liquid-glass menu spring (open period 0.94s, close 0.56s). The near edge leads and the far edge follows, and the corners stay round until the shape settles. The menu’s words fade in across that motion and leave as the close begins. Reduced motion opens it in place. Its status message tracks the real switch request. Settings and Setup change sections in place with no entrance replay.

Liquid-glass controls use the vendored engine. The brown send, icon buttons, and the floating action group swell with the engine press and hover springs. The Chat/Voice thumb travels on the engine slide spring. Reduced motion skips the swell, the menu grow, and the thumb travel.

The composer edge is a brown water stroke: a conic wash travels the rim over 5.5s and brightens over 3.8s. It replaces the flat focus stroke. Reduced motion holds the stroke still.

Each new character in the composer rises 5px out of a short blur and settles in 200ms, once. Text already in the field stays still. Pastes longer than 24 characters appear at once. Reduced motion shows the letters immediately.

An empty chat carries two slow brown drifts behind the greeting, 14s and 18s. The greeting itself does not move. Reduced motion holds the drifts in place.

Geist buttons in Settings and related dialogs change fill and text color over 150ms ease. Geist toggles use the same timing for the track fill and thumb travel. Both respond immediately when reduced motion is enabled.

## Text

Newly sent chat bubbles and newly received progress bubbles enter from 8px below at 97% scale, settling over 400ms with the control spring. Restored messages stay still. Reduced motion shows each bubble immediately.

Spell UI **words stagger**, not the character typewriter.

- Hidden: `opacity: 0`, `translateY(10px)`, `blur(10px)`
- Shown: `opacity: 1`, no transform, `blur(0)`
- Duration: `0.45s` ease-out. Status labels use `0.55s` and `0.06s` between words.
- Stagger: `0.045s` per new word, capped so the last new word starts by `0.6s`
- Words already revealed get class `is-in` and do not animate again
- Skip `pre`, `code`, KaTeX, inputs, and the task timer
- Implementation: `client/scripts/appearing-text.js` for text that shows up in the watched regions, and `paintAgentResponse` in `client/scripts/workspace-controller.js` for the live reply
- Status phrases: `show()` in `client/scripts/workspace-task-status.js`
- The active chat uses one 20px Thinking Orbs canvas, with working, searching, and composing states driven by task events. Freeze it for reduced motion and stop rendering when the task ends or leaves the chat.

Blur reveal (per letter) is in `brand/spell-ui/registry/spell-ui/blur-reveal.tsx`. Do not use it on long replies. Words stagger is the chat animation.

The streaming caret is off. `createSmoothTokenStreamer` delivers the text it has. It does not drip characters.

## What moves

- New chat words, new status phrases, new list rows, new titles
- Chat/Voice thumb and workspace tab thumb
- Effort dial: the brown liquid level and the needle follow the stop immediately. The liquid crest drifts on a 2.8s loop. Dragging up raises the stop.
- Panel content: 8px rise and 8px blur, using the panel spring
- Copy, Listen, and Retry under a finished reply
- Voice fluid orb only. Dock and picker orbs stay still

## What stays still

- Wordmark, navigation labels, placeholders, greeting already on screen
- Text that did not change
- The elapsed-time counter
- Code blocks

## Light rails

The empty conversation carries a perspective fan. Fine lines of brown and warm reflected text color gather at the welcome mark. Three staggered highlights travel inward over 7, 9 and 12 seconds, beneath a still logo, heading and controls. Keep the strokes above the reading area. Hide the fan in voice, in short windows and as soon as there is a transcript. Pause when the page is hidden. With motion off or reduced, show the still lines alone.

## Reduced motion

`prefers-reduced-motion: reduce` removes the stagger, the panel morph, the orb spin, and the effort dial crest. The dial level still changes immediately. Do not ship a path that ignores it.

## Voice orb

The fluid mascot rotates on its arms at about 9s, 7s, 5s, and 3.6s so it reads as alive. `transform-box: view-box`. The small dock copies of the same SVG do not animate.

## Scroll-Driven Editorial Animations (Aukret / Web Surfaces)

- **Redacted Box Word Reveal (`scroll-redacted-reveal`)**: Words start behind pill-shaped token blocks (`.ak-redact-box`) whose opacity tapers down across the paragraph; key highlight words use the surface accent. On scroll (GSAP `ScrollTrigger` scrub), each block fades/scales out (`opacity: 0, scale: 0.94`) while the underlying text un-blurs (`blur(4px)` to `0`, `opacity: 0` to `1`). Disabled under `prefers-reduced-motion: reduce`.
- **Cascade Line Settle (`scroll-cascade-lines`)**: Lines of editorial copy start staggered toward the right (`translateX` increasing per line, widened word gap, dimmed opacity) and scrub smoothly to flush-left (`x: 0`, normal word spacing, `opacity: 1`) as the reader scrolls through the section. Disabled under `prefers-reduced-motion: reduce`.
- **Showcase Carousel (`showcase-carousel`)**: Centered feature/image carousel with `<` / `>` circular controls and a dot-to-pill morphing indicator (`--sg-spring-control`), subtle precision crosshairs inside a large rounded stage, and a docked bottom command/caption bar. Supports keyboard arrows and touch swipe.
- **3D Scroll Rolling Text (`scroll-rolling-text-3d`)**: Lines of copy arranged around a 3D cylindrical drum (`perspective` + `preserve-3d` + `rotateX` + `translateZ`) that rolls smoothly on scroll via GSAP `ScrollTrigger` (`pin: true, scrub`), bringing each line through the front focal plane while top/bottom lines curve away. Disabled under `prefers-reduced-motion: reduce`.
- **Multilingual Words Preloader (`words-preloader`)**: Full-viewport curtain that cycles the brand name across multiple languages/scripts on initial page load, settles on the primary wordmark, and swipes upward (`translateY(-100%)` over `650ms cubic-bezier(0.76, 0, 0.24, 1)`). Runs once per page reload (never on client-side route transitions) and skips immediately under `prefers-reduced-motion: reduce`.
- **Cursor Sticker Trail (`cursor-sticker-trail`)**: Distance-throttled (`>= 42px`) pointer/tap sticker trail scoped to a container (e.g. footer) with spring pop-in, slight rotation, and automatic fade-out. `pointer-events: none` so underlying links remain interactive; disabled under `prefers-reduced-motion: reduce`.
- **Figma Selection Highlight (`selection-highlight`)**: Inline or block highlight wrapper that reveals a `#3b82f6` selection border, 4 corner anchor squares, and a live measured `W × H` dimension pill on hover, focus, or tap using `--sg-spring-control`.
- **Ambient Glyph Matrix (`glyph-matrix-bg`)**: Sparse monospace character canvas behind the opening header with very low continuous random column rain, subtle `#3b82f6` / `#60a5fa` cell glow, and cursor-following illumination. Automatically pauses when off-screen or hidden, includes a pause control (`R-39`), and renders static under `prefers-reduced-motion: reduce`.
