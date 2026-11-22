# Skills and connectors

Use these. Do not go around them for UI work.

## Brand

This folder. It overrides memory and older design docs.

## Motion

Plugin: Motion, formerly Framer Motion. MCP server `plugin-motion-Motion`. Docs search is `search-motion-docs`. Free. Do not use Motion+ and do not reconstruct its source.

In product CSS, do not import the library in the browser. Sample a spring in Node:

```js
import { spring } from "motion";
String(spring(0.18, 0));
```

Record the linear() result in `tokens.css` and `MOTION.md`.

`motion` is already a dependency. Do not import `framer-motion` from app code.

## Spell UI

Repo: https://github.com/xxtomm/spell-ui.git  
Local: `brand/spell-ui`  
Registry: `brand/spell-ui/registry.json`  
License: MIT

The app is not a Tailwind project. Translate components. Do not add a second React app to host them.

## Antislop

Mode chosen for this product: during the work, not only at the end. No canned metrics, no decorative glass, no card grids for their own sake, no emoji icons.

## Impeccable

Craft checks live in the Impeccable skill. `DESIGN.md` exists. For UI taste, the brand folder is the contract. Do not block a scoped UI fix on a missing PRODUCT.md.

## App agreements

`AGENTS.md` at the repo root. The main app is `client/index.html`. Verify in a browser. Real data only.

## Servers

| Port | What |
| --- | --- |
| `127.0.0.1:3009` | The app. `npm run server`. Do not start a second engine on 3010. |
| `127.0.0.1:3027` | Static preview of `client/claude.html` when that server is running. |

`localhost` can refuse or 401. Use `127.0.0.1`.

## What not to connect

- Do not install Motion+.
- Do not paste Anthropic Sans or Anthropic Serif.
- Do not point agents at a random Dribbble frame when this folder already answers the question.
