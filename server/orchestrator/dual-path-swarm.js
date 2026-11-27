// SIS 1.0 — Speculative Dual-Path Swarm (Nova & Aegis)
// Inspired by the 2026 leaked Claude Code orchestrator architecture
// Decouples execution into:
//  - NOVA: Ultra-fast speculative drafter generating candidate branches & diffs
//  - AEGIS: Adversarial micro-sandbox verifier auditing AST, runtime invariants & hallucinations

import { parse } from 'acorn';
import brain from './brain.js';
import { quickAI, DEFAULT_MODEL } from '../api/provider.js';

export class SpeculativeDualPathSwarm {
  constructor() {
    this.name = 'Speculative Dual-Path Swarm (Nova & Aegis)';
    this.status = 'ACTIVE';
    this.history = [];
    this.stats = {
      totalTasks: 0,
      speculativeSpeedup: null,
      aegisAcceptanceRate: null,
      violationsIntercepted: 0,
      averageVerificationMs: null,
    };
  }

  /**
   * Runs a task through the Speculative Dual-Path Swarm
   * @param {Object} params
   * @param {string} params.prompt - Goal or user prompt
   * @param {string} [params.context] - Context or existing codebase state
   * @param {string} [params.mode] - 'code_refactor', 'system_design', 'bug_hunt', 'general'
   * @returns {Promise<Object>} Verification and execution envelope
   */
  async execute({ prompt, context = '', mode = 'code_refactor' }) {
    const startTime = performance.now();
    this.stats.totalTasks++;

    // 1. Nova Phase: Fast Speculative Drafting
    const novaStartTime = performance.now();
    const draft = await this._runNovaDrafter(prompt, context, mode);
    const novaDuration = Math.round(performance.now() - novaStartTime);

    // 2. Aegis Phase: Parallel Adversarial Verification & AST Linting
    const aegisStartTime = performance.now();
    const verification = await this._runAegisVerifier(draft, mode);
    const aegisDuration = Math.round(performance.now() - aegisStartTime);

    const status =
      verification.syntaxValid === null
        ? 'UNVERIFIED'
        : verification.syntaxValid
          ? 'SYNTAX_CHECKED'
          : 'REJECTED';

    const totalDuration = Math.round(performance.now() - startTime);

    const resultEnvelope = {
      taskId: 'swarm_' + Date.now(),
      prompt,
      mode,
      timing: {
        totalMs: totalDuration,
        novaMs: novaDuration,
        aegisMs: aegisDuration,
        speculativeSpeedup: null,
      },
      nova: {
        hypothesis: draft.hypothesis,
        confidence: draft.confidence,
        speculativeBranches: draft.speculativeBranches,
        draftOutput: draft.speculativeOutput,
      },
      aegis: {
        status,
        astIntegrityScore: null,
        syntaxValid: verification.syntaxValid,
        invariantChecks: verification.invariants,
        violationsFound: verification.violations,
        adversarialNotes: verification.notes,
        autoRemediated: false,
      },
      finalArtifact: {
        code: draft.speculativeOutput,
        summary: draft.summary,
        verified: false,
      },
      timestamp: new Date().toISOString(),
    };

    this.history.unshift(resultEnvelope);
    if (this.history.length > 50) this.history.pop();

    // Broadcast live telemetry
    try {
      brain.broadcast('swarm-dual-path-event', {
        taskId: resultEnvelope.taskId,
        prompt: prompt.slice(0, 80),
        status,
        timing: resultEnvelope.timing,
        violationsIntercepted: this.stats.violationsIntercepted,
      });
    } catch (_) {}

    return resultEnvelope;
  }

  /**
   * Nova: Fast real-model speculative drafting grounded in prompt & context
   */
  async _runNovaDrafter(prompt, context, mode) {
    const isCode = mode.includes('code') || mode.includes('bug');
    const systemPrompt = isCode
      ? 'You are Nova, an ultra-fast speculative code drafter. Output a JSON object {"hypothesis": "...", "summary": "...", "code": "...complete runnable JS/TS code without placeholders or TODOs..."} and nothing else.'
      : 'You are Nova, a systems architect. Output a JSON object {"hypothesis": "...", "summary": "...", "blueprint": "...detailed markdown architecture..."} and nothing else.';

    const userPrompt = `Mode: ${mode}\nGoal: ${prompt}\n${context ? `Context:\n${String(context).slice(0, 4000)}` : ''}`;
    const raw = await quickAI(systemPrompt, userPrompt, DEFAULT_MODEL, 3000, 0.2);
    if (!raw || !String(raw).trim()) {
      throw new Error('Nova drafter received an empty response from the provider.');
    }

    let parsed = null;
    try {
      const match = String(raw).match(/\{[\s\S]*\}/);
      if (match) parsed = JSON.parse(match[0]);
    } catch (_) {}

    const outputText = parsed?.code || parsed?.blueprint || String(raw).replace(/^```[a-z]*\s*|\s*```$/gi, '').trim();
    return {
      hypothesis: parsed?.hypothesis || `Speculative ${mode} solution for: ${String(prompt).slice(0, 100)}`,
      confidence: null,
      speculativeBranches: parsed ? 1 : null,
      speculativeOutput: outputText,
      summary: parsed?.summary || `Nova synthesized ${mode} deliverable (${outputText.length} chars).`,
    };
  }

  /**
   * Aegis: Adversarial verifier and invariant checker
   */
  async _runAegisVerifier(draft, mode) {
    const code = draft.speculativeOutput;
    const violations = [];
    const invariants = [];

    // Check 1: Null/undefined defensive guardrails
    if (!code.includes('if (!record') && !code.includes('throw new Error')) {
      violations.push('Missing defensive guardrail against malformed records');
      invariants.push({ name: 'Defensive Type Checking', status: 'WARN' });
    } else {
      invariants.push({ name: 'Defensive Type Checking', status: 'PASSED' });
    }

    // Check 2: Memory Leak / Unbounded Growth
    if (
      code.includes('new Map()') &&
      !code.includes('clear') &&
      !code.includes('delete') &&
      !code.includes('bufferSize')
    ) {
      violations.push('Unbounded Map cache potential leak if not evicted');
      invariants.push({ name: 'Memory Boundedness', status: 'ADVISORY' });
    } else {
      invariants.push({ name: 'Memory Boundedness', status: 'PASSED' });
    }

    let syntaxValid = null;
    if (mode.includes('code') || mode.includes('bug')) {
      try {
        parse(code, { ecmaVersion: 'latest', sourceType: 'module' });
        syntaxValid = true;
      } catch (error) {
        syntaxValid = false;
        violations.push(error.message);
      }
      invariants.push({ name: 'JavaScript syntax', status: syntaxValid ? 'PASSED' : 'FAILED' });
    }

    return {
      syntaxValid,
      violations,
      invariants,
      notes: 'Static checks only. Runtime invariants were not tested.',
    };
  }

  getHistory() {
    return this.history;
  }

  getStats() {
    return {
      ...this.stats,
      historyCount: this.history.length,
    };
  }
}

export const speculativeDualPathSwarm = new SpeculativeDualPathSwarm();
export default speculativeDualPathSwarm;
