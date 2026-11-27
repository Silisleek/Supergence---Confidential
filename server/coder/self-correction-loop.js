// SIS 1.0 — Self-Correction Loop Engine
// Implements the state-of-the-art closed-loop coding cycle:
// Plan → Code → Verify → Diagnose → Fix → Re-Verify
// With hard exit after N iterations to prevent infinite loops.
// Integrates DiagnosticVerifier, DiffPatcher, and TrajectoryLogger.

import { DiagnosticVerifier } from './diagnostic-verifier.js';
import { scanCodeForSlop } from '../improvement/anti-slop.js';
import { quickAI, DEFAULT_MODEL, PREMIUM_MODEL } from '../api/provider.js';

const MAX_ITERATIONS = 5;
const ESCALATION_THRESHOLD = 3; // After 3 fails, escalate to premium model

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
  async execute({ requirement, code, language = 'javascript', filename = 'module.js' }) {
    let currentCode = code;
    let iteration = 0;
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

        currentCode = await this._requestFix({
          code: currentCode,
          error: `Anti-Slop Gate Failed:\n${slopFixes}`,
          requirement,
          language,
          iteration,
        });
        trajectory.push({ ...stepLog, phase: 'slop-fix', fixed: true });
        continue;
      }

      // Step 2: 3-Tier Diagnostic Verification
      const verifyResult = await this.verifier.verify(currentCode, language, filename);
      stepLog.verifyPassed = verifyResult.passed;
      stepLog.tier = verifyResult.tier;
      stepLog.diagnostics = verifyResult.diagnostics;

      if (verifyResult.passed) {
        trajectory.push({ ...stepLog, phase: 'verified-pass', success: true });
        this._log('LOOP_SUCCESS', { iteration, requirement: requirement.slice(0, 100) });
        return { success: true, code: currentCode, iterations: iteration, trajectory };
      }

      // Step 3: Diagnose and Fix
      const errorContext = verifyResult.diagnostics.join('\n');
      const hints = verifyResult.fixHints || [];

      currentCode = await this._requestFix({
        code: currentCode,
        error: errorContext,
        hints,
        requirement,
        language,
        iteration,
      });

      trajectory.push({ ...stepLog, phase: 'diagnostic-fix', fixed: true });
    }

    // Exhausted iterations — return best effort
    this._log('LOOP_EXHAUSTED', {
      iterations: MAX_ITERATIONS,
      requirement: requirement.slice(0, 100),
    });
    return { success: false, code: currentCode, iterations: iteration, trajectory };
  }

  async _requestFix({ code, error, hints = [], requirement, language, iteration }) {
    const model = iteration >= ESCALATION_THRESHOLD ? PREMIUM_MODEL : DEFAULT_MODEL;

    const prompt = `You are the Supergence Self-Correction Engine.
The following ${language} code has verification errors that must be fixed.

## REQUIREMENT
${requirement}

## CURRENT CODE
\`\`\`${language}
${code.slice(0, 6000)}
\`\`\`

## VERIFICATION ERRORS
${error}

${hints.length ? `## FIX HINTS\n${hints.map((h, i) => `${i + 1}. ${h}`).join('\n')}` : ''}

## ITERATION ${iteration}/${MAX_ITERATIONS}
${iteration >= ESCALATION_THRESHOLD ? '⚠️ ESCALATED to premium reasoning — be thorough and precise.' : ''}

## RULES
1. Output ONLY the complete, corrected source code.
2. No markdown fences, no explanations, no comments about what you changed.
3. Fix ALL reported errors while preserving the original architecture.
4. Do NOT introduce new lint suppressions (eslint-disable, noqa, ts-ignore).
5. Ensure all brackets, braces, and parentheses are properly matched.`;

    try {
      const response = await this.aiFn(prompt, model);
      let fixed =
        typeof response === 'string' ? response : response?.content || response?.text || '';
      // Strip any markdown fences the model might have added
      fixed = fixed
        .replace(/^```[\w]*\n?/, '')
        .replace(/\n?```\s*$/, '')
        .trim();
      return fixed || code;
    } catch (err) {
      this._log('FIX_REQUEST_FAILED', { iteration, error: err.message });
      return code; // Return unchanged if AI call fails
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
