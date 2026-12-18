# Components

Build these in the existing app. The HTML shell is `client/index.html`. Behavior is in `client/scripts/workspace-liquid-glass.js` and `client/scripts/workspace-controller.js`. Later stylesheets beat earlier ones. `client/styles/supergence-setup.css` loads last.

## Rich button

From Spell UI `registry/spell-ui/rich-button.tsx`, translated to CSS.

- Height 30–32px, radius 6px, type 13px, weight 600
- Background `linear-gradient(to top, #5c3a24, rgb(139 90 58 / 85%))`
- Border `1px solid rgb(0 0 0 / 35%)`
- Shadow `inset 0 1px 0 rgb(255 255 255 / 25%)`, plus a soft drop shadow
- Text shadow `0 1px 0 #3a2416`
- Hover `brightness(1.1)`, active `brightness(0.95)`
- Used on the setup primary action

The Claude preview send, when the field has text, uses the clay gradient from `#c6613f` to `rgb(217 119 87 / 85%)`.

## Badge

Spell UI badge: 2px radius, 12px medium type, padding 4px 6px. Neutral dark fill. Used for the model name on the preview. Do not turn every label into a badge.

## Mode switch and tabs

A well at `#050608` or `#0c0e12`. The selected item is a `#6a4b3c` thumb that slides with `--sg-spring-control`. The thumb's width follows the label. Text on the selected item is `#f7f4f1`. Unselected text is muted.

Workspace tabs: Activity, Browser, Files, Team, Memory.

## Composer

Keep the rounded layered surface and give the message field its own full-width row. The action row puts context and dictation on the left, with model and Send on the right. The model picker opens above its trigger.

See the sizes in `TOKENS.md`. Keep the layered pill. Attach, notes, memory, workspace files, and specialist stay in the add menu. The main chat send button uses the warm brown primary fill and an upward arrow. Dictate uses the real microphone. If it cannot start, say so. Do not fake a transcript.

The capsule is one dark liquid-glass card (`client/scripts/liquid-glass/mount.js`, kind `field`). The send is the one tinted brown lens and may sit inside that card. Plus, dictate, the model pill, and the effort dial stay on the card; they are not separate lenses. The effort dial is a 28px liquid well with five stops: Light, Quick, Standard, Thorough, Deep. Drag up or press Arrow Up to spend more of the token and tool budget. Light answers in one step with no tools. Deep uses the installation ceilings. The choice is stored in `sis_effort_level` and sent as `effort` on the next turn. The model menu, context dialog, agent pins, and workspace actions menu are popup lenses. The mode thumb travels as one lens. Floating quick actions share one group. Draft starters, reading surfaces, navigation panels, and the white setup sheet stay solid. When a lens is ready, its painted fill yields in `supergence-setup.css`, which loads last. A double id beats an earlier `!important` fill.

## Chat

The agent controls, reading column and composer share an edge. Empty chats bring the composer up to a left-aligned serif greeting. Two quiet draft actions help people phrase a plan or research request. These actions focus the composer and leave an existing draft intact. Once there is a turn, the composer docks below the scrolling transcript. Keep long replies readable and the composer reachable on a phone.

User text sits in the light query bubble (`#e2e2e5`, dark text `#18181b`, 24px radius). In the main conversation, the reply sits directly on the reading surface, with the responding agent named beside the existing Supergence eyes glyph. Team chat uses the contained reply treatment.

Reactions sit in capsule pills (`.sg-reaction-capsule`) docked on the bottom border of bubbles (`#1c1c1f`, 1px hairline border, pill radius), showing emoji reactions with counts and interactive toggling.

While work is in progress, `.tasks-running-label` shows one short phrase such as "Reviewing tool results…". That phrase staggers. The timer does not.

Do not tell the person a folder count the app did not measure. Saved chats are files in `data/conversations`. Chat workspaces are records in `data/chat-workspaces`. Neither number is 405.

## Right panel

The workbench has a conversation rail, a central reading surface bounded by hairlines, and a separate workspace inspector. Dock the rail on wide screens and use an overlay on phones. The inspector opens by default at 1280px and above and respects an explicit open or closed preference. Its underline moves across Activity, Browser, Files, Team, and Memory. The inline range control resizes the split using its actual value.

Use translucent material on floating context and model controls so the person retains a sense of place. Keep reading and navigation surfaces solid. Fall back to opaque material with reduced transparency. [Apple materials](https://developer.apple.com/design/human-interface-guidelines/materials) · [Apple sliders](https://developer.apple.com/design/human-interface-guidelines/sliders)

YouTube’s compact seek controls inform the track and thumb. X’s persistent navigation and responsive timeline inform the division between navigation and content. Use Supergence’s own iconography, typography, surfaces and hierarchy. [YouTube player update](https://support.google.com/youtube/thread/380540176) · [X web rebuild](https://blog.x.com/en/engineering/rebuilding-the-global-town-square-from-scratch) · [X timeline](https://help.x.com/en/using-x/x-timeline)

Activity has the real month and recent conversations from this session's actual records. Browser controls do not pretend the shared Chrome is open when it is not. Files list real names. Team chat does not invent agent replies. Memory stays empty until AREM returns real nodes.

## Settings

Give the category rail its own neutral surface. Use a single reading column with hairlines between settings groups. On phones, keep the close control and category switch above the scrolling content. In Appearance, the preview shows the actual background and panel material as they change.

## Quick model picker

The composer model button opens a compact list immediately above it. Search by model or provider, group configured models by provider, and mark the active model with a check. Provide a direct path to Models & providers for configuration. Keep the menu available after a failed switch so the person can retry.

Settings uses Geist typography, a searchable category rail, and one page heading per section. On phones, a native category selector gives the content the full width. Settings sits on pure black. Space groups sections and profile rows. Fields and secondary buttons use solid control fills with visible keyboard focus. Inputs have a 44px filled surface and a visible focus outline. Settings and related dialogs follow [Geist Button](https://vercel.com/geist/button). Compact and medium actions have 32px and 36px minimum heights and a 6px radius. The 40px footer action has an 8px radius. Secondary actions use a neutral fill. Icon-only actions are square with transparent resting fills. On/off preferences follow [Geist Toggle](https://vercel.com/geist/toggle) with a 36 × 20px track, an inset light thumb, and a brown checked fill. Folder choices use square checks. Use the brown primary button for committing changes. Provider diagnostics and advanced gateway options remain accessible in the provider section. Dialog icons use Silisleek’s Lucide outlines at 16px with rounded strokes. Icons next to text are decorative, and icon-only buttons have explicit accessible labels.

## Voice

`#sgVoiceStage` in `workspace-liquid-glass.js`. Center visualizer orb, mic, return to chat. Heading and hint guide the voice loop. Transcript is hidden except for words the person is actually saying.

### Liquid Glass Orb Showcase

- Located at the bottom-right corner of `#sgVoiceStage` (`.sg-voice-orb-showcase`).
- Vendored from ReactDrops shadcn registry (`brand/liquid-glass-orb/`) and implemented natively via `client/scripts/liquid-glass-orb.js`.
- Renders real-time procedural simplex noise (`psrdnoise2.glsl`), procedural film grain, and spherical light refraction over WebGL.
- Features animated agent states (`idle`, `listening`, `thinking`, `searching`, `speaking`), dynamic voice response, and six selectable color palettes:
  - Azure (`#3898ff`)
  - Fuchsia (`#ff38ee`)
  - Mint (`#38ffbd`)
  - Coral (`#ff6038`)
  - Honey (`#ffd13b`)
  - Indigo (`#69027e`)
- Synchronizes with active voice state transitions and allows direct interactive testing and palette switching.

## Setup

Each step has a title and a short instruction where it helps the person make a choice. Keep the numbered rail, visible selection state, and brown next action on the white sheet.

`#sisOnboardingModal`. White, numbered, compact. Primary is the rich button. Secondary is `#f3f1ef` with ink `#1c1612`.

## Comments & Threaded Discussions

Used on feed posts (`Home.jsx`) and standalone post pages (`PostPage.jsx`) via `CommentTree.jsx` and `CommentTree.css`.

- **AI-Style Message Composer** (`.ai-comment-composer`):
  - Layered `22px`-radius pill (`linear-gradient(160deg, rgba(44, 42, 41, 0.92), rgba(20, 19, 19, 0.96))`), `1px solid rgba(255, 255, 255, 0.09)` hairline, and `::before` inset `3px` (`19px` radius) dark inner well.
  - Auto-growing borderless `<textarea>` (`min-height: 26px`, `max-height: 160px`, placeholder `#9a928c`), `Enter` to send / `Shift+Enter` for newline.
  - Footer row: `24px` circular user avatar + `"Enter to send · Shift+Enter for new line"` hint on the left; `34×34` (`12px` radius) warm-brown Spell UI send button (`--sg-brown-pill` → `--sg-brown`, `ArrowUp` icon) on the right (`#23252a` when disabled).
- **X-Grade Hairlined Thread Rows** (`.comment-row`):
  - Cardless, edge-to-edge rows separated by `1px solid var(--sg-line)` (`rgba(255, 255, 255, 0.08)`) hairlines between root threads—no floating dark boxes or duplicate discussion headers.
  - `36px` left avatar column with a continuous `2px` vertical thread spine (`.comment-avatar-spine`) connecting parent and nested replies.
  - Single-line inline header: bold Display Name + inline `VerifiedBadgeIcon` + `@handle · time` (`tabular-nums`).
  - Body tucked directly underneath (`0.92rem`, `#e7e9ea`, `1.45` line-height).
  - Minimal icon-first action bar (`MessageCircle` with reply count, `Bookmark`, `Trash2`, and `Hide` / `N replies` collapse toggle) with `scale(0.94)` press feedback.

## Files that own the look

| File | Owns |
| --- | --- |
| `client/styles/supergence-modern.css` | Dark chrome tokens |
| `client/styles/workspace-controls.css` | Composer, voice portrait, word stagger, tab thumb |
| `client/styles/supergence-setup.css` | Setup sheet, wins over glass |
| `client/styles/workspace-liquid-glass.css` | Shell structure. Do not revive the streaming caret |
| `client/styles/supergence-claude.css` | Preview only |
| `client/src/components/CommentTree.jsx` | Threaded comments & AI-style reply composer |
| `client/src/components/CommentTree.css` | Comments UI styles & hairline thread layout |
| `client/scripts/appearing-text.js` | Appear-only text animation |
| `client/scripts/workspace-task-status.js` | Status phrase animation |
