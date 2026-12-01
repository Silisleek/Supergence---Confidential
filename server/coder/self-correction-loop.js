// SIS 1.0 — Self-Correction Loop Engine
// Implements the state-of-the-art closed-loop coding cycle:
// Plan → Code → Verify → Diagnose → Fix → Re-Verify
// With hard exit after N iterations to prevent infinite loops.
// Integrates DiagnosticVerifier, DiffPatcher, and TrajectoryLogger.

import { DiagnosticVerifier } from './diagnostic-verifier.js';
import { DiffPatcher } from './diff-patcher.js';
import { scanCodeForSlop } from '../improvement/anti-slop.js';
import { quickAI, DEFAULT_MODEL, PREMIUM_MODEL } from '../api/provider.js';

const MAX_ITERATIONS = 5;
const ESCALATION_THRESHOLD = 3; // After 3 fails, escalate to premium model
const SURGICAL_DIFF_LINE_THRESHOLD = 120;

function formatNumberedCode(code) {
  const lines = String(code || '').split(/\r?\n/);
  if (lines.length <= 250) {
    return lines.map((l, idx) => `L${idx + 1}: ${l}`).join('\n');
  }
  const head = lines.slice(0, 120).map((l, idx) => `L${idx + 1}: ${l}`);
  const tail = lines.slice(-80).map((l, idx) => `L${lines.length - 80 + idx + 1}: ${l}`);
  return [...head, `... (${lines.length - 200} lines omitted) ...`, ...tail].join('\n');
}

export class SelfCorrectionLoop {
  constructor({ aiFn, logger } = {}) {
    this.verifier = new DiagnosticVerifier();
    this.aiFn = typeof aiFn === 'function' ? aiFn : quickAI;
    this.logger = logger || null;
    this.history = [];
  }

  /**
   * Execute the full self-correction loop.
   * @param {Object} params
   * @param {string} params.requirement - What the code should do
   * @param {string} params.code - Initial code attempt
   * @param {string} params.language - Programming language
   * @param {string} params.filename - Target filename
   * @returns {Promise<{ success: boolean, code: string, iterations: number, trajectory: Object[] }>}
   */
  async execute({
    requirement,
    code,
    language = 'javascript',
    filename = 'module.js',
    skipSmokeImport = false,
  }) {
    let currentCode = code;
    let iteration = 0;
    let lastErrorSignature = null;
    const trajectory = [];

    while (iteration < MAX_ITERATIONS) {
      iteration++;
      const stepLog = { iteration, phase: 'verify', input: currentCode.length };

      // Step 1: Anti-Slop Gate
      const slopResult = scanCodeForSlop(currentCode);
      if (!slopResult.clean) {
        stepLog.slopViolations = slopResult.unjustified.length;
        const slopFixes = slopResult.unjustified
          .map(
            (v) =>
              `Line ${v.lineNumber}: Remove "${v.id}" (${v.why}) or add explicit justification`,
          )
          .join('\n');

        const errSig = `slop:${slopFixes}`;
        const stagnated = errSig === lastErrorSignature;
        lastErrorSignature = errSig;

        currentCode = await this._requestFix({
          code: currentCode,
          error: `Anti-Slop Gate Failed:\n${slopFixes}`,
          requirement,
          language,
          iteration,
          stagnated,
        });
        trajectory.push({ ...stepLog, phase: 'slop-fix', fixed: true, stagnated });
        continue;
      }

      // Step 2: 3-Tier Diagnostic Verification
      const verifyResult = await this.verifier.verify(currentCode, language, filename, {
        skipSmokeImport,
      });
      stepLog.verifyPassed = verifyResult.passed;
      stepLog.tier = verifyResult.tier;
      stepLog.diagnostics = verifyResult.diagnostics;

      if (verifyResult.passed) {
        trajectory.push({ ...stepLog, phase: 'verified-pass', success: true });
        this._log('LOOP_SUCCESS', { iteration, requirement: requirement.slice(0, 100) });
        return { success: true, code: currentCode, iterations: iteration, trajectory };
      }

      // Step 3: Diagnose and Fix (with stagnation/oscillation escalation)
      const errorContext = verifyResult.diagnostics.join('\n');
      const stagnated = errorContext === lastErrorSignature;
      lastErrorSignature = errorContext;
      const hints = verifyResult.fixHints || [];

      currentCode = await this._requestFix({
        code: currentCode,
        error: errorContext,
        hints,
        requirement,
        language,
        iteration,
        stagnated,
      });

      trajectory.push({ ...stepLog, phase: 'diagnostic-fix', fixed: true, stagnated });
    }

    // Exhausted iterations — return best effort
    this._log('LOOP_EXHAUSTED', {
      iterations: MAX_ITERATIONS,
      requirement: requirement.slice(0, 100),
    });
    return { success: false, code: currentCode, iterations: iteration, trajectory };
  }

  async _requestFix({
    code,
    error,
    hints = [],
    requirement,
    language,
    iteration,
    stagnated = false,
  }) {
    const escalated = iteration >= ESCALATION_THRESHOLD || stagnated;
    const model = escalated ? PREMIUM_MODEL : DEFAULT_MODEL;
    const lineCount = String(code || '').split(/\r?\n/).length;
    const useSurgicalDiff = lineCount > SURGICAL_DIFF_LINE_THRESHOLD;

    const codeSection = useSurgicalDiff ? formatNumberedCode(code) : code;
    const outputRules = useSurgicalDiff
      ? `1. Output surgical Aider-style SEARCH/REPLACE blocks ONLY (no explanations):
<<<<<<< SEARCH
exact existing lines
=======
corrected lines
>>>>>>> REPLACE
2. Only touch the lines needed to fix the reported errors.`
      : `1. Output ONLY the complete, corrected source code.
2. No markdown fences, no explanations, no comments about what you changed.`;

    const prompt = `You are the Supergence Self-Correction Engine.
The following ${language} code has verification errors that must be fixed.

## REQUIREMENT
${requirement}

## CURRENT CODE (${lineCount} lines)
\`\`\`${language}
${codeSection}
\`\`\`

## VERIFICATION ERRORS
${error}

${hints.length ? `## FIX HINTS\n${hints.map((h, i) => `${i + 1}. ${h}`).join('\n')}` : ''}

## ITERATION ${iteration}/${MAX_ITERATIONS}
${escalated ? '⚠️ ESCALATED to premium reasoning — be thorough and precise.' : ''}
${stagnated ? '⚠️ STAGNATION DETECTED: Your previous fix produced the exact same error. Pivot your strategy and fix the root cause.' : ''}

## RULES
${outputRules}
3. Fix ALL reported errors while preserving the original architecture.
4. Do NOT introduce new lint suppressions (eslint-disable, noqa, ts-ignore).
5. Ensure all brackets, braces, and parentheses are properly matched.`;

    try {
      const response = await this.aiFn(prompt, model);
      let fixed =
        typeof response === 'string' ? response : response?.content || response?.text || '';
      fixed = fixed
        .replace(/^```[\w]*\n?/, '')
        .replace(/\n?```\s*$/, '')
        .trim();
      if (!fixed) return code;

      if (useSurgicalDiff) {
        const blocks = DiffPatcher.parseSearchReplaceBlocks(fixed);
        if (blocks.length > 0) {
          let working = code;
          for (const block of blocks) {
            working = DiffPatcher.applyInMemoryReplace(working, block.oldString, block.newString, {
              maxDiffLines: 120,
              isRefactor: true,
            }).updated;
          }
          return working;
        }
      }
      return fixed;
    } catch (err) {
      this._log('FIX_REQUEST_FAILED', { iteration, error: err.message });
      return code;
    }
  }

  _log(event, data) {
    if (this.logger && typeof this.logger.logStep === 'function') {
      this.logger.logStep({
        state: { event },
        action: { type: event },
        observation: data,
        reward: 0,
      });
    }
  }
}

export default SelfCorrectionLoop;
