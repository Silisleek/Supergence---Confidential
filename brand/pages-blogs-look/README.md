# Pages, Blogs, and Launches Look (`pages-blogs-look`)

This directory defines the canonical visual system, layout architecture, animations, and interactive components for **all Silisleek public websites, product launch pages, blogs, legal documentation, and comparison guides**.

## Scope Boundary

- **Apply everywhere**: `silisleek.com`, `/supergence`, `/about`, `/blog`, `/compare`, `/pricing`, `/privacy`, `/terms`, `/cookie-policy`, `/refund-policy`, `/shipping-policy`, `/contact`, and all future product launch microsites.
- **Do NOT apply to main workspace apps**: `sleek.silisleek.com` (the interactive multi-tab social/research workspace) retains its own application shell (`TabManager`, `Sidebar`, workspace views).

## Core Principles

1. **Solid Deep Black Canvas (`#000000`)**: Every public/launch/blog page sits on pure `#000000`. Surfaces step gently to `#08090c` (cards/callouts) and `#0c0e13` (hover), bounded by `1px solid rgba(255, 255, 255, 0.08)` hairlines.
2. **Sticky Left Table of Contents (`220px`)**: Every editorial, launch, or legal page pairs a fixed-alongside sticky left navigation column with a `720px` reading column (`overflow-x: clip` on ancestors so `position: sticky` never breaks).
3. **Typography Contrast**:
   - **Headings**: Modern crisp sans-serif (`Geist`, `Instrument Sans`, `Plus Jakarta Sans`), tight tracking (`-0.025em` to `-0.03em`), weights `600`/`700`. Never serif for headings.
   - **Writing & Prose**: `Instrument Serif` (fallback `Newsreader`, `Georgia`), `1.2rem` to `1.25rem`, `line-height: 1.65` to `1.75`.
   - **Code & Telemetry**: `Geist Mono`, `JetBrains Mono`.
4. **Autumn Harvest Accents**: Bone (`#ede0d4`), Champagne (`#e6ccb2`), Caramel Sand (`#ddb892`), Walnut (`#b08968`), Roasted Earth (`#7f5539`).
5. **Zero AI Slop**: Zero em dashes, zero en dashes, zero neon green dots, zero mouse-following 3D tilt cards, and zero fake chat/confetti demos.

## Files in This Folder

- [LAYOUT.md](./LAYOUT.md): Two-column sticky TOC grid, `overflow-x: clip` rules, header/footer integration.
- [EFFECTS-AND-MOTION.md](./EFFECTS-AND-MOTION.md): Spell UI `WordsStagger`, `RichButton` specular physics, `OpenBook`, Desktop Window Frame, and `IntersectionObserver` scroll tracking.
- [TEMPLATE.md](./TEMPLATE.md): Ready-to-use React + CSS starter template for any new launch or blog page.
