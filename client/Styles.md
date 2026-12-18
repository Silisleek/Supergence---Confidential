# Supergence — Styles (X + YouTube + iOS Liquid-Glass System)

Supergence uses a borderless pitch-black `#000000` stage, elevated `#0c0e12` / `#12151a` tonal surfaces, frosted glass popovers/drawers (`rgba(22, 22, 24, 0.82)` + `blur(24px) saturate(180%)`), soft floating shadows, rounded pill controls, and YouTube/iOS-style sliders and segmented controls. Keyboard `:focus-visible` outlines are preserved for accessibility.

## Source of truth

- `client/styles/supergence-tokens.css` — Root design tokens (`--sg-void`, `--sg-page`, `--sg-surface-1..3`, `--sg-glass-popover`, `--sg-glass-blur`, `--sg-line`, `--sg-hover-pill`, `--sg-pill-primary-*`, `--sg-accent`, `--sg-ease-out`, `--sg-ease-drawer`, `--sg-ease-spring`).
- `client/styles/workspace.css` — Reusable UI primitives: `.sg-icon-btn`, `.sg-pill-btn`, `.sg-pill-btn--primary`, `.sg-pill-btn--accent`, `.sg-pill-btn--ghost`, `.sg-hover-pill`, `.sg-search-pill`, `.sg-fab-stack`, `.sg-fab-pill`, `.sg-glass-popover`, `.sg-glass-drawer`, `.sg-segmented`, `.sg-segmented-tab`, `.sg-segmented-indicator`, `.sg-ios-slider`, `.sg-switch`.
- `client/styles/supergence-glass.css` — Frosted glass material tokens (`rgba(22, 22, 24, 0.82)`, `blur(24px) saturate(180%)`) and dialog/modal glass surfaces.
- `client/styles/supergence-modern.css` — Workspace HUD overrides (`body.sis-workspace-ui.hud-liquid-glass-pure`) for `#000000` canvas, frosted top bar & drawers, pill mode switch, and composer capsule.
- `client/styles/workspace-interaction-motion.css` — YouTube + iOS-style `.sg-workbench-range` slider (4px -> 8px track expansion, spring thumb scale) and `.sg-panel-divider`.
- `client/styles/panel-controls.css` — Pill panel buttons (`:active { transform: scale(0.97) }`) and iOS-style `input[type='checkbox'][role='switch']`.
- `client/styles/workspace-modern-panels.css` — Frosted glass dialogs (`#supergenceStylesWindow`, `#sgNotifications`, `#sgAppearanceEditor`) and pill navigation tabs.
- `client/styles/supergence-motion.css` — GPU-composited entrance animations (`.sg-window-enter`, `.sg-popover-enter`, `.sg-pill-press`) and `@media (prefers-reduced-motion: reduce)` guards.
- `client/styles/silisleek-supergence.css` — Portal header (`rgba(22, 22, 24, 0.82)` + `blur(24px) saturate(180%)`) and `#000000` stage.

## Color, Glass & Hairlines

| Token | Value | Usage |
| --- | --- | --- |
| `--sg-void` / `--sg-page` | `#000000` | Pitch-black stage & canvas |
| `--sg-surface-1` | `#07080b` | Recessed containers |
| `--sg-surface-2` | `#0c0e12` | Elevated cards & panels |
| `--sg-surface-3` | `#12151a` | Raised interactive surfaces |
| `--sg-glass-popover` | `rgba(22, 22, 24, 0.82)` | Frosted glass popovers, drawers, FABs (`backdrop-filter: blur(24px) saturate(180%)`) |
| `--sg-glass-nav` | `rgba(12, 14, 18, 0.72)` | Sticky top bars & navigation rails |
| `--sg-line` / `--sg-border` | `transparent` | Borderless tonal separation (no visible borders) |
| `--sg-hover-pill` | `rgba(255, 255, 255, 0.08)` | Clean hover pill fill |
| `--sg-pill-primary-bg` / `-ink` | `#eff3f4` / `#0f1419` | High-contrast X-style primary pill CTA |
| `--sg-accent` / `--sg-accent-hover` | `#d97757` / `#c6613f` | Clay/terracotta accent & active sliders/switches |

## Sliders, Segmented Controls & Floating Pills

- **Range Sliders (`.sg-ios-slider`, `.sg-workbench-range`)**: `4px` resting pill track (`rgba(255, 255, 255, 0.22)`) expanding to `8px` on hover/focus/active (`180ms cubic-bezier(0.23, 1, 0.32, 1)`), circular `14px` `#eff3f4` thumb scaling (`1.16` hover, `1.28` active) with `cubic-bezier(0.34, 1.56, 0.64, 1)` spring overshoot.
- **Segmented Controls (`.sg-segmented`, `.sg-segmented-tab`, `.sg-segmented-indicator`)**: Rounded `9999px` pill container with `1px solid rgba(255, 255, 255, 0.12)` hairline and sliding indicator (`260ms cubic-bezier(0.23, 1, 0.32, 1)`).
- **Floating Action Pills (`.sg-fab-stack`, `.sg-fab-pill`, `.sg-fab-pill--icon`)**: Fixed bottom-right `20px`, frosted glass surface (`blur(24px) saturate(180%)`), `44px` minimum touch target.

## Motion Discipline

- **Ease-out**: `--sg-ease-out: cubic-bezier(0.23, 1, 0.32, 1)` for UI transitions, popovers, and segmented tabs.
- **Drawer**: `--sg-ease-drawer: cubic-bezier(0.32, 0.72, 0, 1)` for slide-out drawers.
- **Spring**: `--sg-ease-spring: cubic-bezier(0.34, 1.56, 0.64, 1)` for slider thumbs and switch thumbs.
- **Tactile press**: `:active { transform: scale(0.97); }` on interactive pills, buttons, and tabs; hover states gated with `@media (hover: hover) and (pointer: fine)`.
- **GPU-composited only**: Animate `transform`, `opacity`, and `filter` only. Never animate from `scale(0)` (use `scale(0.95); opacity: 0`).
- **Reduced motion**: Every interactive component and keyframe honors `@media (prefers-reduced-motion: reduce)`.

## WebGL2 Liquid-Glass Host Contract (`bilalgursen/liquid-glass`)

- `[data-glass-host]`: Sets `position: relative; isolation: isolate; -webkit-tap-highlight-color: transparent;` with a borderless CSS fallback (`rgba(22, 22, 24, 0.82)` + `blur(24px) saturate(180%)` + `border: none`).
- `[data-glass-host][data-glass-ready]`: Strips CSS `background`, `border-color`, `box-shadow`, and `backdrop-filter` (`!important`) once WebGL2 draws frame 1.
- `[data-glass-in]` / `@keyframes glass-in`: `380ms cubic-bezier(0.2, 0.8, 0.2, 1)` (`blur(3px) translateY(4px)` -> `blur(0) translateY(0)`), disabled under `@media (prefers-reduced-motion: reduce)`.
