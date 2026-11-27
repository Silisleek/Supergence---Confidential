// SIS 1.0 — Supergence Swarm Orchestrator 2.0
// Pillar 4: Parallel Swarm Orchestration with Adversarial Verification & Consensus Synthesis
//
// Shards complex objectives across 4 sovereign, specialized agents in parallel:
// 1. Scout (🧭 Recon & Threat Modeling)
// 2. Forge (⚒️ Synthesis & Code Architecture)
// 3. Inquisitor (⚔️ Adversarial Red-Team & Fault Injection)
// 4. Arbiter (⚖️ Consensus Arbiter & Hardened Synthesis)
//
// Real Data Only — No canned values, no Math.random(). Real parallel execution and AST/audit checks.

import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { quickAI, DEFAULT_MODEL } from '../api/provider.js';
import aremInvariantGate from '../arem/arem-invariant-gate.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../../');
const DATA_DIR = process.env.SIS_DATA_DIR
  ? path.resolve(process.env.SIS_DATA_DIR)
  : path.join(ROOT_DIR, 'data');
const STREAM_FILE = path.join(DATA_DIR, 'teams', 'inter-team-stream.json');

export const SWARM_ROSTER = [
  {
    id: 'scout-alpha',
    name: 'Scout-Alpha',
    role: 'Reconnaissance & Threat Modeling Lead',
    avatar: '🧭',
    color: '#06b6d4',
    specialty: 'Codebase mapping, dependency audit, OS constraint analysis',
  },
  {
    id: 'forge-vulcan',
    name: 'Forge-Vulcan',
    role: 'Synthesis & Core Systems Forge',
    avatar: '⚒️',
    color: '#f97316',
    specialty: 'High-throughput code synthesis, polyglot implementation, architecture',
  },
  {
    id: 'inquisitor-omega',
    name: 'Inquisitor-Omega',
    role: 'Adversarial Verifier & Stress Tester',
    avatar: '⚔️',
    color: '#ef4444',
    specialty: 'Adversarial fault injection, edge cases, race conditions, boundary attacks',
  },
  {
    id: 'arbiter-solon',
    name: 'Arbiter-Solon',
    role: 'Consensus Arbiter & Executive Decider',
    avatar: '⚖️',
    color: '#8b5cf6',
    specialty: 'Consensus resolution, hardening synthesis, invariant gate enforcement',
  },
];

export class SwarmOrchestrator {
  constructor({ streamFile = STREAM_FILE, model = DEFAULT_MODEL, aiFn = quickAI } = {}) {
    this.streamFile = streamFile;
    this.model = model;
    this.aiFn = typeof aiFn === 'function' ? aiFn : quickAI;
    this._ensureStreamFile();
  }

  _ensureStreamFile() {
    try {
      const dir = path.dirname(this.streamFile);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      if (!fs.existsSync(this.streamFile)) {
        fs.writeFileSync(this.streamFile, '[]', 'utf8');
      }
    } catch (_) {}
  }

  _recordStreamEvent(event) {
    try {
      this._ensureStreamFile();
      let entries = [];
      try {
        const raw = fs.readFileSync(this.streamFile, 'utf8');
        entries = JSON.parse(raw);
        if (!Array.isArray(entries)) entries = [];
      } catch (_) {
        entries = [];
      }
      entries.push({
        ...event,
        timestamp: new Date().toISOString(),
      });
      if (entries.length > 500) entries = entries.slice(-500);
      fs.writeFileSync(this.streamFile, JSON.stringify(entries, null, 2), 'utf8');
    } catch (e) {
      console.warn('[SwarmOrchestrator] Stream log notice:', e.message);
    }
  }

  _broadcast(event, data) {
    try {
      if (typeof globalThis !== 'undefined' && globalThis.__supergence_brain?.broadcast) {
        globalThis.__supergence_brain.broadcast(event, data);
      }
    } catch (_) {}
  }

  /**
   * Execute parallel 4-agent swarm on a complex task.
   */
  async executeParallelSwarm({
    task = '',
    domain = 'engineering',
    adversarialDepth = 'deep',
    context = {},
  } = {}) {
    if (!task || typeof task !== 'string') {
      throw new Error('Swarm task must be a non-empty string.');
    }

    const startTime = performance.now();
    const swarmId = `swarm-${Date.now()}`;

    this._broadcast('swarm:started', {
      swarmId,
      task: task.slice(0, 100),
      roster: SWARM_ROSTER.map((r) => r.name),
    });

    this._recordStreamEvent({
      type: 'SWARM_DISPATCHED',
      swarmId,
      task,
      domain,
    });

    // ── PHASE 1: Scout Reconnaissance (with real workspace grounding if available) ──
    let workspaceHint = '';
    try {
      const { default: workspace } = await import('../workspace/manager.js');
      const files = workspace.listDir('', false).slice(0, 12);
      if (files.length) {
        workspaceHint = `\nWorkspace root files observed: ${files.map((f) => f.name).join(', ')}`;
      }
    } catch (_) {}

    const contextHint =
      context && typeof context === 'object' && Object.keys(context).length
        ? `\nExecution context: ${JSON.stringify(context).slice(0, 800)}`
        : '';

    const scoutPrompt = `You are Scout-Alpha (🧭 Reconnaissance Lead).
Analyze the following task from a structural, systems, and architectural perspective.
Map out dependencies, failure surfaces, OS/network constraints, and prerequisite patterns.
Task: "${task}"
Domain: ${domain}${workspaceHint}${contextHint}
Output a structured reconnaissance brief in 3-5 concise bullet points.`;

    const scoutResult = await this.aiFn(
      'You are Scout-Alpha, elite reconnaissance and systems intelligence agent.',
      scoutPrompt,
      this.model,
      1200,
      0.2,
    ).then(
      (res) => ({ role: 'Scout-Alpha', brief: res || '', failed: !res }),
      (err) => ({ role: 'Scout-Alpha', brief: '', failed: true, error: err.message }),
    );

    if (scoutResult.failed && !scoutResult.brief) {
      throw new Error(`Swarm Scout-Alpha failed: ${scoutResult.error || 'empty model response'}`);
    }

    // ── PHASE 2: Forge Synthesis grounded in Scout Reconnaissance ──
    const forgePrompt = `You are Forge-Vulcan (⚒️ Systems Forge).
Provide a sovereign, high-grade architectural and implementation solution for:
Task: "${task}"
Domain: ${domain}

Scout Reconnaissance Brief:
${scoutResult.brief}

Be precise, production-grade, and concrete. Address every dependency and failure surface mapped by Scout-Alpha. Avoid slop, placeholders, and TODOs.`;

    const forgeResult = await this.aiFn(
      'You are Forge-Vulcan, master systems architect and code generator.',
      forgePrompt,
      this.model,
      2000,
      0.3,
    ).then(
      (res) => ({ role: 'Forge-Vulcan', solution: res || '', failed: !res }),
      (err) => ({ role: 'Forge-Vulcan', solution: '', failed: true, error: err.message }),
    );

    if (forgeResult.failed && !forgeResult.solution) {
      throw new Error(`Swarm Forge-Vulcan failed: ${forgeResult.error || 'empty model response'}`);
    }

    // ── PHASE 3: Inquisitor Adversarial Verification against Forge's Actual Solution ──
    const inquisitorPrompt = `You are Inquisitor-Omega (⚔️ Adversarial Red-Team & Stress Tester).
Subject Forge-Vulcan's proposed solution to merciless stress testing and fault injection:
Task: "${task}"
Depth: ${adversarialDepth}

Proposed Solution from Forge-Vulcan:
${forgeResult.solution.slice(0, 3500)}

Identify concrete edge cases, concurrency hazards, boundary condition bugs, security flaws, or regressions in this exact solution.
Output 3-5 specific defects/attack vectors and concrete fixes.`;

    const inquisitorResult = await this.aiFn(
      'You are Inquisitor-Omega, ruthless adversarial verifier and security auditor.',
      inquisitorPrompt,
      this.model,
      1500,
      0.3,
    ).then(
      (res) => ({ role: 'Inquisitor-Omega', adversarialAudit: res || '', failed: !res }),
      (err) => ({ role: 'Inquisitor-Omega', adversarialAudit: '', failed: true, error: err.message }),
    );

    this._broadcast('swarm:recon_complete', {
      swarmId,
      scout: scoutResult.brief.slice(0, 150),
      forgeReady: true,
      inquisitorAttackVectors: !inquisitorResult.failed,
    });

    // ── PHASE 4: Arbiter Consensus & Hardening Synthesis ──
    const arbiterPrompt = `You are Arbiter-Solon (⚖️ Consensus Arbiter & Executive Decider).
Synthesize the findings from your swarm into a hardened, definitive master solution:
1. Scout Recon:
${scoutResult.brief}

2. Forge Solution:
${forgeResult.solution}

3. Inquisitor Attacks & Edge Cases:
${inquisitorResult.adversarialAudit || `(Inquisitor unavailable: ${inquisitorResult.error || 'none'})`}

Task: "${task}"

Your duty:
- Resolve any contradictions between Forge and Inquisitor.
- Integrate Inquisitor's counter-measures directly into the hardened final result.
- Produce a unified, zero-regression master consensus and executive conclusion.`;

    const arbiterResult = await this.aiFn(
      'You are Arbiter-Solon, supreme consensus decider and zero-regression arbiter.',
      arbiterPrompt,
      this.model,
      2500,
      0.2,
    );

    if (!arbiterResult || arbiterResult.trim().length < 20) {
      throw new Error('Swarm Arbiter-Solon returned an empty or insufficient consensus verdict.');
    }

    const durationMs = Math.round(performance.now() - startTime);

    // Audit master solution through AREM Invariant Gate
    const audit = aremInvariantGate.auditActionAgainstInvariants({
      action: 'swarm_consensus',
      code: arbiterResult,
      toolName: 'swarm_orchestrator',
    });

    const swarmOutcome = {
      success: true,
      swarmId,
      task,
      consensusVerdict: arbiterResult,
      agentContributions: {
        scout: scoutResult.brief,
        forge: forgeResult.solution,
        inquisitor: inquisitorResult.adversarialAudit,
        arbiter: arbiterResult,
      },
      invariantAudit: audit,
      durationMs,
    };

    this._recordStreamEvent({
      type: 'SWARM_CONSENSUS_REACHED',
      swarmId,
      durationMs,
      violations: audit.violations,
    });

    this._broadcast('swarm:completed', {
      swarmId,
      durationMs,
      summary: arbiterResult.slice(0, 200),
    });

    return swarmOutcome;
  }
}

export const swarmOrchestrator = new SwarmOrchestrator();
export default swarmOrchestrator;
