# Tokens

Live values are in `tokens.css`. The app currently sets the same values on `body.sis-workspace-ui.hud-liquid-glass-pure` in `client/styles/supergence-modern.css`. If you change a token, change `tokens.css` first, then the app.

## Color

| Token | Value | Use |
| --- | --- | --- |
| `--sg-void` | `#050608` | Page, chat well, toolbar |
| `--sg-settings-base` | `#000000` | Settings background |
| `--sg-material-pane` | `#07080b` | Panels, side browser, right tools |
| `--sg-surface-2` | `#0c0e12` | Controls, fields, mode well |
| `--sg-surface-3` | `#12151a` | Hover, picked day, raised row |
| `--sg-brown` | `#5c3a24` | Primary, focus, caret |
| `--sg-brown-hover` | `#4a2e1c` | Primary press |
| `--sg-brown-pill` | `#6a4b3c` | Selected Chat pill, tab thumb, send family |
| `--sg-text` | `#f4f4f5` | Primary text |
| `--sg-text-dim` | `#94a3b8` | Secondary, placeholders on the app |
| `--sg-text-muted` | `#8b939e` | Panel empty states |
| `--sg-line` | `rgba(255, 255, 255, 0.08)` | Hairline |
| `--sg-line-strong` | `rgba(255, 255, 255, 0.14)` | Field border |
| `--sg-clay` | `#d97757` | Claude preview send only, when the field has text |
| `--sg-setup-paper` | `#ffffff` | Setup sheet |
| `--sg-setup-ink` | `#1c1612` | Setup text |
| `--sg-setup-soft` | `#f3f1ef` | Setup secondary button |

Do not use `#8B5E3C` or `#D4A86A`. Do not bring back `#06b6d4` as the main accent.

## Type

| Role | Family | Size |
| --- | --- | --- |
| UI | Instrument Sans, then DM Sans, Segoe UI | 13–16px |
| Settings | Vercel Geist Sans | 13–15px controls, 26px section titles |
| Settings model IDs and endpoints | Vercel Geist Mono | 12px |
| Wordmark | Instrument Sans 600, tracking `0.12em` | 13px |
| Display / greeting | Instrument Serif 400 | 40px standard, 60px in empty chat, 40px on phones |
| Status | Instrument Sans 500 | 12–13px |
| Mono | JetBrains Mono | code only |

Files live in `client/fonts/`.

## Size and spacing

| Element | Size |
| --- | --- |
| Top bar | 52px tall, 16px side padding |
| Icon button | 32px, radius 8px |
| Mode and tab control | 28px tall inside a 3px padded well |
| Setup buttons | 30px tall |
| Rich primary | 6px radius |
| Selected pills | 8–10px radius |
| Workspace panes | 14px radius |
| Preview panes | 16px radius |
| Page gap | 12px |
| Panel padding | 16px |
| Stack gap | 16px |
| Hairline | 0.5px or 1px, never a heavy border |
| Chat reading column | 760px maximum, 24px desktop gutter, 16px phone gutter |
| Workbench | 56px toolbar, 240px desktop conversation rail, 44px mobile targets |
| Split control | 4px resting track, 7px engaged track, 14px thumb. Mix the selected brown with 45% foreground for the track and tab indicator. |

## Composer

Keep the existing pill. Do not redesign it.

- Min height 52px, padding 7px 9px, radius 22px
- Outer fill `linear-gradient(160deg, rgb(52 50 49 / 88%), rgb(28 27 26 / 94%))`
- Inner `::before` inset 4px, radius 18px, darker gradient
- Placeholder `#9a928c`
- Input 14px, min height 24px
- Plus control 30px
- Send 34px, radius 12px, brown `#674632` / `#60483d`, white label

## Setup sheet

White card. The 15px dialog title sits above the current step’s 40px Instrument Serif heading (32px on phones). Steps are a vertical rail: 22px circles, 1px connector, done state is a check, current circle is `#5c3a24`. Choices are rows with a warm off-white selection. Under 680px the rail is horizontal.

## Claude preview only

Canvas `#1f1f1e`, raised `#2c2c2a`, well `#171716`, ink `#f8f8f6`, muted `#97958a`, line `rgba(228, 228, 215, 0.15)`. Composer radius 20px. This palette does not leak into the app.
