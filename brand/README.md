# Supergence brand

This folder is the only source for UI and taste. Agents and people change the product from here. They do not invent a parallel style in chat, in `DESIGN.md`, or in a one-off stylesheet.

The project’s root `DESIGN.md` is a reading guide to this system. Where it disagrees with this folder, this folder wins.

The same folder is kept in both places:

- `SIS1.0/brand`
- `Fobs/Silisleek/brand`

Edit the SIS1.0 copy, then copy it onto the Silisleek copy so they do not drift.

## Read this first

| Question | File |
| --- | --- |
| What should it feel like, and what is banned? | `TASTE.md` |
| Colors, type, sizes, spacing, radii | `TOKENS.md` and `tokens.css` |
| Motion, springs, what animates | `MOTION.md` |
| Buttons, composer, voice, panels, chat text | `COMPONENTS.md` |
| How to build a control without breaking the system | `HOW-TO.md` |
| Skills, plugins, and outside references | `SKILLS.md` |
| Spell UI source | `spell-ui/` |

## Product surfaces

| Surface | Where it lives | What it is |
| --- | --- | --- |
| The app | `client/index.html` at `http://127.0.0.1:3009/` | The product. Ship UI here. |
| Claude-styled preview | `client/claude.html` at `http://127.0.0.1:3027/claude.html` | A separate preview. Do not replace the app with it. |
| Setup sheet | `#sisOnboardingModal` via `client/styles/supergence-setup.css` | White sheet. This file loads last and wins conflicts. |

On localhost, an open tab reloads script changes and swaps stylesheets about once a second. Do not ask a person to hard-refresh for a normal save.

## Rule for every agent

1. Read the brand file that matches the change before editing UI.
2. Use the tokens in `tokens.css`. Do not add a new accent, radius, or font.
3. Put new motion in `MOTION.md` before using it in the app.
4. Spell UI is a reference library in `spell-ui/`. Translate a component into the existing HTML app. Do not convert Supergence to Next.js or Tailwind to use it.
5. Still text does not animate. Text animates only at the moment it appears.
6. Respect `prefers-reduced-motion`.
7. Do not show fake metrics, fake files, or fake memory.
