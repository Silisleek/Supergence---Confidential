# Taste

Supergence is a dark workbench. The name is **SUPERGENCE**, in capitals, in Instrument Sans at 13px with wide tracking. The voice is short. Status lines are one phrase. Voice mode is the orb and two buttons.

## Personality

- Energy: calm and exact. Not a launch page, not a toy.
- One warm brown for selection and primary actions. Cyan from the old design doc is not the live accent.
- Surfaces step from void to pane to control. Panels, the reading column, and the wordmark stay hairline. Liquid glass is the control material: the composer capsule, the brown send, the mode thumb, floating actions, and menus.
- The composer stays a rounded pill. It was darkened and made slightly smaller. Do not flatten it into a rectangle.
- The setup sheet is the exception: a white card, a numbered rail, compact brown buttons.

## Do

- Deep dark page `#050608`, panels `#07080b`, controls `#0c0e12`.
- Brown `#5c3a24` for primary fills, `#6a4b3c` for the selected pill.
- Spell UI rich button on primary actions: short vertical gradient, 1px top highlight, brighten on hover, 6px radius.
- Word stagger when text appears. Words already on screen stay still.
- Layout morphs for the Chat/Voice pill and the workspace tabs: the indicator slides. It does not pop.
- Empty and error states say what is true. "Unavailable" or "Connecting" when data is missing.

## Do not

- Neon, blue-purple gradients, or emoji as icons. Do not put a glass lens on a layout panel, a long form, or the setup sheet.
- A typewriter caret, or revealing a reply one character at a time.
- Animating the wordmark, tab labels, placeholders, or any text that was already visible.
- Replaying the stagger on the task timer.
- Inventing folder counts, file lists, memory nodes, or activity.
- Replacing the live app with the Claude preview.
- Importing `framer-motion` from product code. The package in use is `motion`. Springs are baked into CSS.
- Shipping Anthropic's proprietary fonts. Instrument Sans and Instrument Serif are the stand-ins.

## Voice

Voice mode shows the fluid orb in motion, the microphone, and return-to-chat. Hide the title, the hint, and instructional paragraphs. If the microphone fails, the only line is "Microphone unavailable." Spoken words can show while the person is talking. The reply is spoken, not pasted as a paragraph under the orb.

## Chat

Replies arrive whole. New words stagger up out of a 10px blur. Streaming adds only the new words. Code blocks are not split into animated words. Saved history does not need to perform. The blinking streaming caret is off.
