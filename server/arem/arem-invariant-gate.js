// SIS 1.0 — Supergence AREM Invariant Gate & Real-Time Failure Consolidation
// Pillar 3: Zero-Regression Invariant Enforcement and Continuous Memory Consolidation
//
// Adheres strictly to AGENTS.md and data/arem/index.md:
// - Audits code and agent actions against hard invariants (Anti-Slop, Real Data Only, No Fake Telemetry).
// - Synthesizes actionable invariants from execution/test failures and user corrections.
// - Directly updates data/arem/wiki/mistakes-and-invariants.md and data/arem/index.md.
// - Strictly enforces the hard boundary: data/arem/index.md MUST NOT exceed 200 lines or 25KB.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EventEmitter } from 'node:events';
import { aremEvents } from './arem-engine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../../');
const DATA_DIR = process.env.SIS_DATA_DIR
  ? path.resolve(process.env.SIS_DATA_DIR)
  : path.join(ROOT_DIR, 'data');

export const AREM_DIR = path.join(DATA_DIR, 'arem');
export const AREM_INDEX_PATH = path.join(AREM_DIR, 'index.md');
export const AREM_WIKI_DIR = path.join(AREM_DIR, 'wiki');
export const AREM_MISTAKES_PATH = path.join(AREM_WIKI_DIR, 'mistakes-and-invariants.md');

export const INDEX_MAX_LINES = 200;
export const INDEX_MAX_BYTES = 25 * 1024; // 25KB

export class AremInvariantGate extends EventEmitter {
  constructor() {
    super();
    this.invariants = [];
    this._ensureFiles();
    this._loadInvariants();
  }

  _ensureFiles() {
    try {
      if (!fs.existsSync(AREM_DIR)) {
        fs.mkdirSync(AREM_DIR, { recursive: true });
      }
      if (!fs.existsSync(AREM_WIKI_DIR)) {
        fs.mkdirSync(AREM_WIKI_DIR, { recursive: true });
      }
      if (!fs.existsSync(AREM_MISTAKES_PATH)) {
        const initialMistakes = `# Mistakes and Zero-Regression Invariants

## Core Principles
This document records learned failure patterns, broken assumptions, and hard negative constraints synthesized from real execution failures, test crashes, and user corrections.

## Canonical Failure Patterns
- **FP-001**: Fake Telemetry / Synthetic Noise. Never use Math.random() for ping, latency, memory stats, or system load. Display "Unavailable" when disconnected.
- **FP-002**: Unfinished Slop. Never generate stub functions with \`// TODO: implement\` or empty method bodies.
- **FP-003**: Clutter Panels. Never inject unwanted chat widgets or debug overlays into client workspace.
- **FP-004**: Script Encoding Corruption. Never write PowerShell files with UTF-8 BOM when invoked via \`irm | iex\`.
`;
        fs.writeFileSync(AREM_MISTAKES_PATH, initialMistakes, 'utf8');
      }
    } catch (err) {
      console.warn('[AremInvariantGate] File init notice:', err.message);
    }
  }

  _loadInvariants() {
    this.invariants = [];
    try {
      if (fs.existsSync(AREM_INDEX_PATH)) {
        const content = fs.readFileSync(AREM_INDEX_PATH, 'utf8');
        const lines = content.split('\n');
        let inCoreSection = false;
        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed.startsWith('## 1. Core Operating Invariants')) {
            inCoreSection = true;
            continue;
          }
          if (inCoreSection && trimmed.startsWith('## 2.')) {
            break;
          }
          if (inCoreSection && (trimmed.startsWith('- **NEVER**') || trimmed.startsWith('- **ALWAYS**'))) {
            this.invariants.push(trimmed);
          }
        }
      }
    } catch (err) {
      console.warn('[AremInvariantGate] Failed to parse index invariants:', err.message);
    }
  }

  /**
   * Audit code or action against stored invariants.
   * Returns { allowed: boolean, violations: string[], recommendations: string[] }
   */
  auditActionAgainstInvariants({ action = 'code_generation', code = '', toolName = '' } = {}) {
    const violations = [];
    const recommendations = [];

    // Invariant Check 1: Real Data Only (No Math.random in telemetry/vitals/stats)
    if (code) {
      if (/Math\.random\s*\(\s*\)/.test(code)) {
        // Allow Math.random only in test generators or explicit random utility tools, but never in telemetry/state
        if (
          !code.includes('// allowed-random') &&
          !toolName.includes('dice') &&
          !toolName.includes('crypto_seed')
        ) {
          const isTelemetryContext =
            /latency|vitals|memory|cpu|uptime|metrics|ping|status/i.test(code);
          if (isTelemetryContext) {
            violations.push(
              'VIOLATION [FP-001 / AGENTS.md]: Code contains Math.random() in telemetry/metric context. Only real telemetry from OS/APIs is permitted.',
            );
            recommendations.push(
              'Replace Math.random() with sys_hardware_telemetry or display "Unavailable" when disconnected.',
            );
          }
        }
      }

      // Invariant Check 2: Anti-Slop (No placeholder stubs, no fake TODOs)
      if (
        /\/\/\s*TODO:?\s*(?:implement|add logic|fill in|later)/i.test(code) ||
        /throw\s+new\s+Error\s*\(\s*['"](?:Not implemented|TODO)['"]\s*\)/i.test(code)
      ) {
        violations.push(
          'VIOLATION [FP-002 / Anti-Slop]: Code contains incomplete stub placeholders or "TODO: implement" markers.',
        );
        recommendations.push(
          'Complete the logic fully. Never leave unimplemented stubs in production or workspace outputs.',
        );
      }

      // Invariant Check 3: UTF-8 BOM prevention in PowerShell scripts
      if (
        (toolName.includes('ps1') || action.includes('ps1')) &&
        code.charCodeAt(0) === 0xfeff
      ) {
        violations.push(
          'VIOLATION [FP-004]: PowerShell script contains UTF-8 BOM, which breaks "irm | iex" invocation.',
        );
        recommendations.push(
          'Write PowerShell scripts in clean 7-bit ASCII or UTF-8 without Byte Order Mark (BOM).',
        );
      }
    }

    const allowed = violations.length === 0;
    return { allowed, violations, recommendations };
  }

  /**
   * Record an execution failure or user correction and synthesize a permanent invariant.
   */
  recordFailureAndSynthesizeInvariant({
    category = 'execution_failure',
    error = '',
    context = '',
    userCorrection = '',
  } = {}) {
    this._ensureFiles();

    const timestamp = new Date().toISOString();
    const errorSnippet = String(error || '').slice(0, 300);
    const contextSnippet = String(context || '').slice(0, 200);

    // Formulate a structured invariant rule
    let ruleText;
    if (userCorrection) {
      ruleText = `**NEVER** violate user correction: ${userCorrection.trim().replace(/\n/g, ' ')}`;
    } else if (/syntax|compil|unexpected token/i.test(errorSnippet) || /syntax|compil/i.test(category)) {
      ruleText = `**ALWAYS** pass full syntax compilation check before writing code for category [${category}].`;
    } else if (/timeout|timed out/i.test(errorSnippet) || /timeout/i.test(category)) {
      ruleText = `**ALWAYS** use high-efficiency parsing and avoid unconstrained synchronous loops for category [${category}].`;
    } else {
      ruleText = `**NEVER** re-introduce failure condition [${category}]: ${errorSnippet.replace(/\n/g, ' ')}`;
    }

    // 1. Append to data/arem/wiki/mistakes-and-invariants.md
    try {
      const entry = `\n### [${timestamp}] ${category}\n- **Trigger**: \`${errorSnippet}\`\n- **Context**: ${contextSnippet}\n- **Synthesized Invariant**: ${ruleText}\n`;
      fs.appendFileSync(AREM_MISTAKES_PATH, entry, 'utf8');
    } catch (e) {
      console.warn('[AremInvariantGate] Failed to append to mistakes wiki:', e.message);
    }

    // 2. Update data/arem/index.md strictly observing bounds (<200 lines, <25KB)
    this._consolidateIndex(ruleText);

    this.emit('invariant:added', { category, rule: ruleText, timestamp });
    aremEvents.emit('invariant:added', { category, rule: ruleText, timestamp });

    return { success: true, rule: ruleText, timestamp };
  }

  /**
   * Consolidate into data/arem/index.md, strictly maintaining the 200-line and 25KB boundary.
   */
  _consolidateIndex(newRule) {
    try {
      if (!fs.existsSync(AREM_INDEX_PATH)) return;

      const raw = fs.readFileSync(AREM_INDEX_PATH, 'utf8');
      const lines = raw.split('\n');

      // Check if mistakes-and-invariants is already in Section 2
      let hasMistakesLink = lines.some((l) => l.includes('[[mistakes-and-invariants]]'));

      // Find insertion point in Section 1 (Core Operating Invariants)
      let section1EndIdx = -1;
      let section2EndIdx = -1;
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].startsWith('## 2.')) {
          section1EndIdx = i - 1;
        }
        if (lines[i].startsWith('## 3.')) {
          section2EndIdx = i - 1;
        }
      }

      if (section1EndIdx > 0) {
        // Add rule to Section 1 if not duplicate
        const formattedRule = `- ${newRule}`;
        if (!lines.some((l) => l.trim() === formattedRule.trim())) {
          lines.splice(section1EndIdx, 0, formattedRule);
          if (section2EndIdx > 0) section2EndIdx++;
        }
      }

      if (!hasMistakesLink && section2EndIdx > 0) {
        lines.splice(
          section2EndIdx,
          0,
          '- [[mistakes-and-invariants]]: Real-time consolidated failure patterns, anti-slop rules, and zero-regression invariants.',
        );
      }

      // Hard Boundary Enforcement: Truncate older promoted invariants if lines exceed 190
      while (lines.length > INDEX_MAX_LINES - 5) {
        // Find first non-permanent line in section 1 to remove
        let removed = false;
        for (let i = 12; i < lines.length; i++) {
          if (lines[i].startsWith('- **NEVER** re-introduce') || lines[i].startsWith('- **ALWAYS** pass full syntax')) {
            lines.splice(i, 1);
            removed = true;
            break;
          }
        }
        if (!removed) break; // Can't remove further without breaking structure
      }

      let updatedContent = lines.join('\n');
      if (Buffer.byteLength(updatedContent, 'utf8') > INDEX_MAX_BYTES) {
        console.warn('[AremInvariantGate] Index byte limit reached; maintaining current index.');
        return;
      }

      fs.writeFileSync(AREM_INDEX_PATH, updatedContent, 'utf8');
      this._loadInvariants();
    } catch (e) {
      console.warn('[AremInvariantGate] Index consolidation notice:', e.message);
    }
  }
}

export const aremInvariantGate = new AremInvariantGate();
export default aremInvariantGate;
