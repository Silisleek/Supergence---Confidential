# Developer & Team Agreements

UI and taste have one source: `brand/`. Read `brand/README.md` before any visual change. Do not invent colors, type, motion, or components outside that folder. `DESIGN.md` loses when the two disagree. Spell UI is vendored at `brand/spell-ui`.

This document outlines the core principles and engineering practices for anyone working on Supergence.

## UI workflow for every interface change

1. **Plan before coding.** Read `PRODUCT.md`, `DESIGN.md` and the relevant brand guide. Use `frontend-design` and Impeccable’s `shape` workflow to state the user’s task, primary action, visual hierarchy, type roles, palette tokens and spacing rhythm before writing components. For a small edit, a few lines covering the affected control suffice.
2. **Remove generic patterns.** Never use glowing purple or indigo corner blobs, generic three-card grids, raw emoji icons, invented vanity statistics or single-word gradient headlines. Reuse the existing icon set. Choose a consistent Lucide or Phosphor SVG when adding an icon and give icon-only controls an accessible name.
3. **Choose motion by interaction.** Use Emil Kowalski’s skills for micro-interactions, gestures, springs and easing. Use the brand’s ease-out or spring curves and tactile `:active` feedback. High-frequency actions such as typing and keyboard repeats get 0ms. Honor `prefers-reduced-motion`. Use the GSAP skills for hero reveals, ScrollTrigger storytelling and complex timelines where those features belong.
4. **Verify the rendered app.** Before finishing any UI change, run Impeccable’s critique and audit and the `web-design-guidelines` check. Open the changed flow in real Chrome in the main app at **1440px** and **390px** viewport widths. Exercise its states, keyboard navigation and reduced motion. Fix spacing, contrast, overflow and janky transitions, then recheck and report any verification limits.

---

## 1. The App Is What Matters Most

Supergence has two distinct surfaces in this repository:

| Surface          | Path                                        | Notes                                                                                 |
| :--------------- | :------------------------------------------ | :------------------------------------------------------------------------------------ |
| **The Main App** | `client/index.html` + `client/scripts/*.js` | **This is the actual product.** Served at `http://localhost:3009/` (or current port). |
| Standalone Demos | `demos/*.html` or root demos                | Standalone experiments used for prototyping only.                                     |

Whenever you build a UI feature, fix a bug, or add new capabilities, **always apply it to the main app**. Standalone demo pages are great for experimenting, but our users interact with the app in `client/index.html`.

Before building a new control or UI component, check what's already there. The workspace contains working `VOICE`, `DICTATE`, and `CHAT` modules wired through `client/scripts/workspace-controller.js`, `client/scripts/voice-input.js`, and `client/styles/workspace.css`. Extend and improve existing components rather than building redundant duplicate widgets.

---

## 2. Verify with Real Browsers, Not Just Source Inspection

Code that looks right on paper doesn't always work in reality. We verify our features in real browser environments:

- Start the server using `npm run server` and note the port printed in the console.
- Run tests in real Chrome via Playwright (`npm run test:browser`).
- **Synchronize using actual state**: Don't use arbitrary fixed sleeps (e.g. `setTimeout(..., 2500)`). APIs like `AudioContext` and `getUserMedia` take time to spin up; poll for the expected state instead.
- **Be transparent about test limitations**: Headless Chrome with mock audio devices emits silence, so real-time speech transcription can't be headlessly simulated. Test callback paths directly and document what was tested.

---

## 3. Real Data Only — No Canned or Seeded Values

Honesty in telemetry and state is a foundational principle of Supergence:

- Never display synthetic `Math.random()` numbers for latency, system load, or metrics.
- Never show hardcoded fake log entries or dummy activity.
- If data is temporarily unavailable or disconnected, clearly show it as "Unavailable" or "Connecting" rather than displaying simulated figures.

_Note on endpoints_: The `GET /api/state` endpoint can return large payloads that block Node's event loop. For real-time updates, prefer lightweight dedicated endpoints like `/api/health`, `/api/brain/lifecycle`, `/api/survival`, and WebSocket events.

---

## 4. Code Cleanliness & Professionalism

- Write clean, expressive, self-documenting code.
- Avoid unnecessary commentary or noisy inline remarks between lines of code.
- Keep functions focused and well-typed where appropriate.
- Always run `npm run test:unit` and `npm run lint` before committing your changes.

---

## 5. Elite Coding Engine Architecture

Supergence's coding pipeline uses a **closed-loop self-correction** architecture. The following modules in `server/coder/` power the system:

| Module | Purpose |
|--------|---------|
| `repo-map-generator.js` | PageRank-ranked AST-based repository map for context grounding |
| `diagnostic-verifier.js` | 3-tier verification cascade: Syntax → Semantic → Smoke Import |
| `self-correction-loop.js` | Plan→Code→Verify→Fix cycle with model escalation (max 5 iterations) |
| `context-condenser.js` | Prevents context-window exhaustion in long sessions |
| `multi-agent-code-synthesis.js` | Architect/Dev/QA/Integrator multi-agent deliberation |
| `prompt-compiler.js` | Compiles task + repo context + rules into optimal system prompts |
| `impact-analyzer.js` | AST call-graph blast-radius & diff-aware test selection |
| `git-checkpoint.js` | Atomic file/Git checkpointing & rollback on failure loops |
| `best-of-n-reranker.js` | Parallel Best-of-N patch sampling & execution-based reranking |
| `episodic-coding-memory.js` | CoALA Read-Before-Reason / Write-After-Act coding lesson recall |
| `hypothesis-tree-search.js` | UCB1 MCTS-style hypothesis exploration & backtracking |
| `contract-enforcer.js` | AST export/signature compatibility & runtime hazard scanner |
| `mutation-tester.js` | Deterministic mutant injection & ContainerRunner mutation scoring |
| `context-scanner.js` | 5-stage retrieval funnel (BM25 + TF-IDF + RRF) |
| `diff-patcher.js` | Surgical exact-match editing with 40-line diff budget |
| `tdd-harness.js` | Red-Green-Refactor TDD loop with trajectory logging |
| `anti-slop.js` | Anti-pattern scanner that blocks unjustified lint suppressions |

### Verification Order
```
Tier 1: Syntax      → Node --check / py_compile / tsc
Tier 2: Semantic     → Duplicate identifiers, unreachable code, bracket matching
Tier 3: Smoke Import → Dynamic import() to verify exports load
Tier 4: Test Run     → node:test + node:assert/strict (AutonomousTestGenerator)
Tier 5: Anti-Slop    → Banned pattern scan on every diff
```

### Anti-Slop Hard Gates
These patterns cause **automatic rejection** unless accompanied by a 10+ character justification:
`eslint-disable`, `noqa`, `@ts-ignore`, `@ts-expect-error`, `as any`, `eval()`, `new Function()`, empty `catch {}`, `if (false)`.

---

## 6. Context Engineering Rules

- **Repository Map**: Always consult the PageRank-ranked repo map before coding. Files with high centrality (many importers/exporters) are the most critical to understand.
- **Symbol-Level Retrieval**: Use AST-parsed symbols (functions, classes, exports) instead of reading entire files. This saves context window budget.
- **Context Condensation**: In sessions longer than 10 turns, the ContextCondenser automatically compresses history while preserving active goals, failing tests, and recent file modifications.
- **Stateless Sub-Tasks**: For large features, decompose into atomic sub-tasks. Each sub-task gets a fresh context with only the condensed state carried forward.
