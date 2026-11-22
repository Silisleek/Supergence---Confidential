# How to make UI

1. Read `TASTE.md` and the component you are touching in `COMPONENTS.md`.
2. Reuse a token from `tokens.css`. If a value is missing, add it there and say why in `TASTE.md`.
3. Edit the product file that already owns that control. Do not add a second composer, voice stage, or tab bar.
4. If a later stylesheet will beat you, put the override in `supergence-setup.css` with the real id, or update the winning file directly.
5. New text that appears goes through the stagger. Pass still text through unchanged.
6. Check `prefers-reduced-motion`.
7. On localhost, save and look. The open tab picks up CSS and reloads scripts. Confirm the behavior, not only the file.

## Specificity

`supergence-modern.css` loads in the head. `workspace-controls.css`, glass, and `supergence-setup.css` load at the end of the body. A head rule without `!important` loses. The setup sheet must stay in the last file.

## Copy

No em dash in interface copy. No eyebrow labels like "INTRODUCING". No fake precision. A status is a sentence a person can check.

## Preview versus app

Experiments can live on `client/claude.html`. Anything a person does every day lands in `client/index.html`.

## Spell UI

The upstream repo is https://github.com/xxtomm/spell-ui and the tree is `brand/spell-ui`, MIT license. Docs are at https://spell.sh/docs.

Allowed translations:

- `registry/spell-ui/words-stagger.tsx` for appearing text
- `registry/spell-ui/rich-button.tsx` for primary buttons
- `registry/spell-ui/badge.tsx` for a single compact label
- `registry/spell-ui/blur-reveal.tsx` only for a short line, never a full answer

Leave alone, unless someone asks: exploding input, light rays, gradient wave text, 3D pop button, tweets, Spotify cards.

To translate a component: read the registry file, copy the motion and the geometry, express it in the app's CSS and vanilla DOM, and use brand colors instead of the Tailwind palette.
