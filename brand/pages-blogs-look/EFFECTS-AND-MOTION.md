# Effects, UI Elements, and Motion (`pages-blogs-look`)

Use these exact effects on every public launch, blog, legal, and marketing page (never inside main workspace apps like `sleek.silisleek.com`).

## 1. Modern Animated Header (`SilisleekNav` & `editorial-header`)

- **Floating Nav Dock (`SilisleekNav`)**:
  - Enters with a smooth spring drop (`translateY(-10px) -> 0`, `blur(6px) -> 0`).
  - Subtle animated top specular rim sweep (`rgba(221, 184, 146, 0.35)`).
  - Compresses cleanly on scroll (`max-width: 1180px -> 1040px`, `height: 56px -> 52px`).
  - Active link receives an Autumn Harvest capsule highlight and bottom hairline dot.
- **Editorial Hero Header (`editorial-header`)**:
  - Eyebrow and metadata rise cleanly out of a `4px` blur.
  - Title animates via `WordsStagger`.
  - Bottom hairline rule sweeps left-to-right (`scaleX(0) -> 1`).

## 2. Text Entrance: `WordsStagger` (Spell UI)

- **Import**: `import { WordsStagger } from '../components/spell-ui';`
- **Usage**:
  - Hero `title`: `<WordsStagger delayMs={80} staggerMs={45} inView={false}>...</WordsStagger>`
  - Section `<h2>` headings: `<WordsStagger inView={true}>...</WordsStagger>`
- **Physics**: Words rise `10px-12px` out of `8px-10px` blur over `0.45s ease-out` with `0.045s` stagger. Runs once per appearance and respects `prefers-reduced-motion: reduce`.

## 2. Tactile Buttons: `RichButton` (Spell UI)

- **Import**: `import { RichButton } from '../components/spell-ui';`
- **Variants**:
  - `default`: Bone solid (`#f7ede2` -> `#ede0d4`) with dark text (`#121110`) and 1px top specular highlight.
  - `outline`: Translucent obsidian glass with `rgba(255, 255, 255, 0.12)` border and `#e6ccb2` text.
  - `amber`: Autumn Harvest gold (`#e6ccb2` -> `#ddb892`) for high-emphasis download or verification actions.
  - `secondary`: Deep charcoal (`#242228` -> `#17161a`) for utility actions like Copy.
- **Feedback**: Press scales cleanly (`scale(0.975)`), hover lifts brightness without bouncy overshoot.

## 3. Desktop Window Frame

Every product screenshot or live workspace capture must sit inside `.sg-window-frame` (or `.system-preview-frame`):
- `14px` border radius, `#08090c` background, `1px solid rgba(255, 255, 255, 0.08)`.
- `36px` top chrome bar (`#07080c`) with 3 muted window dots on the left and a centered monospace address pill (e.g. `supergence.silisleek.com`).

## 4. Interactive 3D OpenBook (Spell UI)

For launch changelogs and release notes, use `<OpenBook />` (`client/src/components/spell-ui/OpenBook.jsx`) showing facing pages, center binding gutter, champagne silk ribbon, and spread selector tabs.

## 5. Callout Cards, Tables & Checkmarks

- Cards (`editorial-info-card`, `editorial-callout`): `#08090c` surface, `1px solid rgba(255, 255, 255, 0.08)`, `border-radius: 12px`, hover border `rgba(221, 184, 146, 0.35)`.
- Status indicators: Use `<Check size={13} color="#ddb892" />` or monospace pills. Never use pulsing neon green dots.

## 6. Strictly Banned

- Mouse-following 3D `TiltCard` distortions.
- Toy chat bubbles with emoji reaction counters (`+2`, confetti bursts).
- Typewriter character-by-character loops.
- Em dashes or en dashes anywhere in copy or labels.
