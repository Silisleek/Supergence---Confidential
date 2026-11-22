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

See the sizes in `TOKENS.md`. Do not replace the pill. Attach, notes, memory, workspace files, and specialist stay in the add menu. Dictate uses the real microphone. If it cannot start, say so. Do not fake a transcript.

## Chat

User text sits in the query pill. The agent body is `.response-body-markdown`. While work is in progress, `.tasks-running-label` shows one short phrase such as "Reviewing tool results…". That phrase staggers. The timer does not.

Do not tell the person a folder count the app did not measure. Saved chats are files in `data/conversations`. Chat workspaces are records in `data/chat-workspaces`. Neither number is 405.

## Right panel

Activity has the real month and recent conversations from this session's actual records. Browser controls do not pretend the shared Chrome is open when it is not. Files list real names. Team chat does not invent agent replies. Memory stays empty until AREM returns real nodes.

## Voice

`#sgVoiceStage` in `workspace-liquid-glass.js`. Orb, mic, return to chat. Heading and hint are visually hidden. Transcript is hidden except for words the person is actually saying.

## Setup

`#sisOnboardingModal`. White, numbered, compact. Primary is the rich button. Secondary is `#f3f1ef` with ink `#1c1612`.

## Files that own the look

| File | Owns |
| --- | --- |
| `client/styles/supergence-modern.css` | Dark chrome tokens |
| `client/styles/workspace-controls.css` | Composer, voice portrait, word stagger, tab thumb |
| `client/styles/supergence-setup.css` | Setup sheet, wins over glass |
| `client/styles/workspace-liquid-glass.css` | Shell structure. Do not revive the streaming caret |
| `client/styles/supergence-claude.css` | Preview only |
| `client/scripts/appearing-text.js` | Appear-only text animation |
| `client/scripts/workspace-task-status.js` | Status phrase animation |
