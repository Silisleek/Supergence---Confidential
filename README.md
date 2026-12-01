# Supergence (SIS 1.0)

[![Build & Release Status](https://img.shields.io/badge/Release_Status-Local_ready_%C2%B7_signing_required-yellow?style=flat-square)](docs/launch/launch-readiness.md)
[![Verification Suite](https://img.shields.io/badge/Tests-296_Passed-emerald?style=flat-square)](tests/)
[![Code Standard](https://img.shields.io/badge/Code_Quality-ESLint_0_Warnings-blue?style=flat-square)](eslint.config.js)
[![Architecture](https://img.shields.io/badge/Architecture-AREM_%2B_Continuous_Cognition-cyan?style=flat-square)](docs/supergence-architecture.md)
[![Security Policy](https://img.shields.io/badge/Security-Local--First_Zero--Trust-violet?style=flat-square)](docs/security-learning-review.md)
[![License](https://img.shields.io/badge/License-Proprietary-darkgray?style=flat-square)](LICENSE)

**Supergence (SIS 1.0)** is an enterprise-grade autonomous intelligence system and cognitive operating environment. Built on a local-first foundation with a high-performance Node.js core, the platform integrates **AREM** (Adaptive Rehearsal & Episodic Memory), biophysical continuous cognition, multi-agent swarms, and an adaptive Liquid Glass dual-space workspace.

Supergence operates with strict zero-trust local confinement: all telemetry reflects real system states without mock or synthetic approximations, communications bind exclusively to authenticated loopback endpoints, and agent operations execute under strict user authorization.

---

## Key Architectural Capabilities

### 1. AREM (Adaptive Rehearsal & Episodic Memory)

- **Dual-Phase Memory Consolidation**: Grounded in Google Sleep and Anthropic transcript-driven agent memory research, AREM perpetually ingests conversational episodes, sanitizes raw transcripts, and consolidates them into searchable knowledge graphs.
- **Hierarchical Knowledge Structure**:
  - _Bottom Layer_: Verifiable raw conversational transcripts with strict message provenance and cryptographic hashes.
  - _Middle Layer_: Structured semantic Markdown wiki pages featuring cross-reference links (`[[topic]]`) and topic relevance indexing.
  - _Top Layer_: Bounded, high-impact invariant rules injected dynamically into assistant system prompts.
- **Multi-Agent Dream Team**: Automated background consolidation executed by five specialized autonomous agents: `Arem-Inspector`, `Arem-Corrector`, `Arem-Curator`, `Arem-Cartographer`, and `Arem-DreamMaster`.

### 2. Continuous Cognition & Autonomous Life-Support

- **Non-Stop Cognitive Loop**: An adaptive 1-second background tick maintains stream-of-consciousness processing, default mode network (DMN) idle cognition, and proactive task generation.
- **Biophysical Substrate Emulation**: Regulates neuromodulatory states (Dopamine, Norepinephrine, Serotonin, Acetylcholine, Glutamate, GABA) and thalamocortical oscillatory pacemakers across Delta, Theta, Alpha, Beta, and Gamma frequency bands.
- **Dynamic Tool Genesis & Self-Healing**: Synthesizes, sandbox-verifies, and hot-registers runtime tools to overcome novel operational hurdles in real time.

### 3. Enterprise Security & Cryptographic Isolation

- **Loopback-Confined Architecture**: By default, network interfaces bind strictly to `127.0.0.1`, rejecting external host headers and unauthorized network calls.
- **OAuth 2.0 PKCE Authentication**: Secure pairing via cryptographic PKCE proofs and ephemeral session tokens. Session termination instantly terminates active subprocess trees.
- **Encrypted Local Vault**: Secrets and provider keys are encrypted locally using platform-specific hardware-backed keys, never exposed to client assets.
- **Sanitized Markdown & Isolated Previews**: Chat streams are sanitized with strict DOMPurify pipelines; browser project previews run in isolated sandboxed iframes detached from the workspace session.

### 4. Liquid Glass Cockpit & Dual-Space Interface

- **Dual-Pane Orchestration**: Seamless split-screen workspace offering an active conversation space on the left and an interactive tool/file/browser space pane on the right.
- **Low-Latency Live Terminal**: Real-time WebSocket streaming of tool actions, diff patches, test runs, and terminal output.
- **Continuous Voice Mode**: Hands-free voice conversation with visual audio waveform bars, mid-turn speech interruption, and continuous speech recognition.
- **Four Professional Pastel Palettes**: Charcoal (Warm), Midnight (Slate), Graphite (Cyber), and Obsidian (Deep Dark Void), strictly adhering to WCAG AA contrast standards.

---

## Deployment & Getting Started

### Method 1: Global NPM Command (Universal Terminal)

Install Supergence globally via `npm`:

```bash
npm install -g supergence
```

Or run instantly without installation using `npx`:

```bash
npx supergence
```

Once installed, launch Supergence from **any** terminal directory on Windows, macOS, or Linux:

```bash
Supergence
```

_(Case-insensitive: `supergence` and `Supergence` are both registered across all operating systems)._

**CLI Commands, Updates & Diagnostics:**

```bash
Supergence update               # Update Supergence to latest build & safely migrate data
Supergence check-update         # Check if a newer version is available online
Supergence status               # Inspect existing installation, databases & running instance
Supergence doctor               # Run diagnostic health check on installation & runtime
Supergence restart              # Restart active Supergence instance
Supergence stop                 # Stop active Supergence instance
Supergence --help               # Show CLI command options and flags
Supergence --version            # Show installed version
Supergence -p 8080              # Launch on a custom port
Supergence --headless           # Start server without auto-opening a browser
Supergence --install-autostart  # Register Supergence to auto-boot on system startup
Supergence --status-autostart   # Verify background boot status
Supergence --uninstall-autostart# Unregister from system startup
```

When installed globally, Supergence automatically detects existing installations, preserves previous user configurations, AREM memory graphs, and project workspaces safely in `~/.supergence` without requiring root permissions, seamlessly synchronizing new settings across updates with zero data loss.

---

### Method 2: Desktop Application (Enterprise End Users)

Download the production release bundle tailored to your operating system:

| Platform        | Format              | Package                         | Notes                                                                 |
| :-------------- | :------------------ | :------------------------------ | :-------------------------------------------------------------------- |
| **Windows x64** | Portable Executable | `Supergence-Portable-1.0.0.exe` | Zero-dependency, runs without administrator privileges.               |
| **Windows x64** | NSIS Installer      | `Supergence-Setup-1.0.0.exe`    | Enterprise install with auto-shortcut and clean registry uninstaller. |
| **macOS**       | DMG / Universal     | `Supergence-1.0.0.dmg`          | Native Apple Silicon & Intel support. Drag to `/Applications`.        |
| **Linux x64**   | AppImage / DEB      | `Supergence-1.0.0.AppImage`     | Portable binary with sandboxed execution.                             |

1. Launch the executable.
2. Select **"Continue in Local Offline Mode"** for immediate, completely air-gapped local execution, or **"Connect with Sleek"** for cloud identity federation.
3. Configure your desired model provider (Ollama, OpenRouter, OpenAI, Anthropic, or Gemini) in the model onboarding screen.

---

### Method 3: Enterprise CLI & Source Deployment (Developers & SREs)

Clone the repository and run the automated bootstrap CLI:

#### Unix (macOS / Linux):

```bash
git clone https://github.com/silisleek/supergence.git
cd supergence
chmod +x ./supergence
./supergence
```

#### Windows (PowerShell / Command Prompt):

```powershell
git clone https://github.com/silisleek/supergence.git
cd supergence
.\supergence
# Alternatively:
npm install
npm start
```

The bootstrap CLI automatically verifies environment requirements, provisions default configurations, starts the Express + WebSocket engine, and initializes the default browser session at `http://127.0.0.1:3001`.

---

### Method 4: Independent Microservice Architecture

For staging, containerization, or decoupled development environments, run the backend and client separately:

```powershell
# Terminal 1: Backend API & WebSocket Engine
$env:SIS_ALLOW_VITE_ORIGIN = '1'
npm run server

# Terminal 2: Production Vite Client
npm run client
```

Access the private session URL printed by the backend in your browser. All API requests require a valid bearer authorization token or signed session cookie.

---

## Environment Configuration

Supergence is configured via the `.env` file located in the root installation directory:

```ini
# Core LLM Gateway Configuration
API_KEY=your-provider-api-key
BASE_URL=https://openrouter.ai/api/v1
DEFAULT_MODEL=anthropic/claude-3.5-sonnet
FALLBACK_MODEL=openai/gpt-4o

# Server & Network Ports
PORT=3001

# AREM Memory Engine Configuration
ENABLE_AREM_SLEEP=true
AREM_BASE_URL=http://localhost:20128/v1
AREM_MODEL=opus-4.6
AREM_API_KEY=your-arem-key

# Autonomous Life-Support & Background Execution
# Leave false unless you intend to spend provider credits while the app is idle.
ENABLE_BACKGROUND_LLM_LOOPS=false

# Optional FigCraft Vector Engine Integration
SIS_FIGCRAFT_CLI=integrations/figcraft/bin/figcraft-cli.exe
```

### Configuration Parameters

| Parameter                     | Type    | Default                     | Description                                                                     |
| :---------------------------- | :------ | :-------------------------- | :------------------------------------------------------------------------------ |
| `API_KEY`                     | String  | _(Required)_                | Primary API authorization token for model inference.                            |
| `BASE_URL`                    | URL     | `http://localhost:20128/v1` | OpenAI-compatible completion endpoint.                                          |
| `DEFAULT_MODEL`               | String  | `opus-4.6`                  | Default model identifier for general reasoning and tool tasks.                  |
| `FALLBACK_MODEL`              | String  | `""`                        | Secondary failover model in the event of rate limits or service downtime.       |
| `PORT`                        | Integer | `3001`                      | Core listening port; automatically selects an open ephemeral port if busy.      |
| `ENABLE_AREM_SLEEP`           | Boolean | `true`                      | Enables automatic offline memory consolidation during cognitive idle phases.    |
| `AREM_BASE_URL`               | URL     | _(Derived)_                 | Dedicated LLM gateway for background memory distillation.                       |
| `ENABLE_BACKGROUND_LLM_LOOPS` | Boolean | `false`                     | Allows autonomous default mode network (DMN) reflections during idle intervals. Leave this off unless idle provider spend is intended. |
| `SIS_FIGCRAFT_CLI`            | Path    | `""`                        | Optional executable path to the FigCraft generative UI engine.                  |

---

## Quality Assurance & Release Gates

Supergence adheres to strict enterprise software engineering standards. Every release candidate must pass all automated quality gates before launch clearance:

```powershell
# Execute complete release check (Lint, Prettier, Unit Tests, Vite Build)
npm run check

# Execute unit test suite (296 tests covering memory, tools, and routers)
npm run test:unit

# Execute integration verification (12 specs covering Claude SIS integration)
npm run test:integration

# Execute end-to-end browser security & learning verification (Real Chrome via Playwright)
npm run test:security-learning

# Execute AREM sleep memory consolidation verification
node tests/browser/arem-sleep.mjs

# Execute Voice Mode continuous speech and waveform verification
node tests/browser/voice-mode.mjs
```

### Verification Metrics

- **Unit Suite**: 296 passed, 0 failed.
- **Integration Suite**: 12/12 passed cleanly.
- **Code Standards**: 0 ESLint warnings, 100% Prettier formatting.
- **Browser Automation**: End-to-end headless Chrome verification across PKCE auth, dual space pane interactions, responsive 390px mobile viewports, memory recall, and session cleanup.

---

## Repository Structure

```
SIS1.0/
├── bin/                       # Universal cross-platform launcher (supergence.mjs)
├── client/                    # Production client workspace application
│   ├── index.html             # Primary workspace interface (Liquid Glass dual cockpit)
│   ├── sleek-login.html       # Enterprise onboarding & authentication portal
│   ├── scripts/               # Reactive client controllers, AREM graph, voice, and shell
│   └── styles/                # Design tokens, motion curves, and palette themes
├── server/                    # Core orchestration backend
│   ├── arem/                  # AREM engine, multi-agent memory team, SQLite stores
│   ├── coder/                 # AST parser, diff patcher, TDD harness, code sandbox
│   ├── orchestrator/          # Supergence engine, auto-healer, dual-path swarm
│   ├── routes/                # Authenticated Express routes (REST & SSE streams)
│   ├── security/              # Session auth, PKCE exchange, encrypted vault
│   ├── services/              # Continuous cognition, biophysical substrate, DMN
│   └── tools/                 # 230+ system, file, code, browser, and custom tools
├── electron/                  # Native desktop application wrapper and lifecycle
├── tests/                     # Multi-tier verification suites
│   ├── unit/                  # Node.js native test runner test cases (296 tests)
│   ├── browser/               # Playwright headless Chrome automation suites
│   └── integration/           # Cross-subsystem integration harnesses
├── docs/                      # Architectural documentation, whitepapers, and guides
└── package.json               # Enterprise scripts, dependencies, and metadata
```

---

## Enterprise Governance & Security Principles

1. **Absolute Honesty in Telemetry**: No synthetic `Math.random()` numbers or canned metrics. All latency, node counts, and memory confidence values represent actual runtime data.
2. **Deterministic Data Residency**: Workspaces and conversations reside locally on the host file system. No telemetry or source code is broadcast to external telemetry collectors.
3. **Graceful Degradation**: In the event of provider disconnection or model downtime, system states accurately reflect "Unavailable" or "Connecting" without silent corruption or simulated outputs.
4. **Isolated Worktrees**: Automated tasks execute within isolated, per-thread workspace directories, preventing cross-project pollution or file conflicts.

---

## License & Support

Supergence and the AREM Memory Architecture are proprietary systems developed by Silisleek. For enterprise licensing, bespoke deployments, and SLA inquiries, please refer to the official documentation or contact the Silisleek Enterprise team.
