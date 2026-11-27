// SIS 1.0 — Best-of-N Parallel Patch Sampler & Multi-Stage Reranker
// Implements SWE-bench SOTA exploration:
// 1. Sample N diverse candidate patches in parallel (minimal-diff, defensive, clean-refactor)
// 2. Filter through Anti-Slop Gate
// 3. Verify through 3-Tier DiagnosticVerifier (Syntax → Semantic → Smoke Import)
// 4. Optional custom testFn execution
// 5. Rerank survivors by verification depth, zero warnings, and minimal change footprint

import { DiagnosticVerifier } from './diagnostic-verifier.js';
import { scanCodeForSlop } from '../improvement/anti-slop.js';
import { quickAI, DEFAULT_MODEL, PREMIUM_MODEL } from '../api/provider.js';

const PERSONAS = [
  {
    name: 'minimal-surgical',
    instruction: 'Produce the smallest, most surgical fix possible with zero unnecessary changes.',
  },
  {
    name: 'defensive-hardened',
    instruction:
      'Produce a defensive implementation with explicit input validation, boundary checks, and clear error handling.',
  },
  {
    name: 'clean-idiomatic',
    instruction:
      'Produce a clean, idiomatic implementation with clear naming, shallow nesting, and optimal data structures.',
  },
];

export class BestOfNReranker {
  constructor({ aiFn, verifier } = {}) {
    this.aiFn = typeof aiFn === 'function' ? aiFn : quickAI;
    this.verifier = verifier || new DiagnosticVerifier();
  }

  /**
   * Generate N candidate implementations in parallel, verify each, and select the best one.
   * @param {Object} params
   * @param {string} params.requirement
   * @param {string} [params.existingCode='']
   * @param {string} [params.language='javascript']
   * @param {string} [params.filename='solution.mjs']
   * @param {number} [params.n=3]
   * @param {Function} [params.testFn] - Optional async (code) => { passed: boolean, score?: number }
   * @returns {Promise<{ success: boolean, best: Object|null, candidates: Object[] }>}
   */
  async sampleAndRank({
    requirement,
    existingCode = '',
    language = 'javascript',
    filename = 'solution.mjs',
    n = 3,
    testFn = null,
  }) {
    const count = Math.max(1, Math.min(n, PERSONAS.length));
    const selectedPersonas = PERSONAS.slice(0, count);

    const rawCandidates = await Promise.all(
      selectedPersonas.map(async (persona, idx) => {
        const model = idx === 0 ? PREMIUM_MODEL : DEFAULT_MODEL;
        const prompt = `You are an elite ${language} engineer (${persona.name} strategy).
${persona.instruction}

REQUIREMENT:
${requirement}

${existingCode ? `EXISTING CODE:\n\`\`\`${language}\n${existingCode.slice(0, 5000)}\n\`\`\`` : ''}

RULES:
1. Output ONLY complete, runnable ${language} code for "${filename}".
2. No markdown fences, no explanations, no TODOs, no lint suppressions.`;

        try {
          const resp = await this.aiFn(prompt, model);
          const raw = typeof resp === 'string' ? resp : resp?.content || resp?.text || '';
          const code = raw
            .replace(/^```[\w]*\n?/, '')
            .replace(/\n?```\s*$/, '')
            .trim();
          return { persona: persona.name, code, generated: Boolean(code) };
        } catch (err) {
          return { persona: persona.name, code: '', generated: false, error: err.message };
        }
      }),
    );

    const evaluated = [];
    for (const cand of rawCandidates) {
      if (!cand.generated) {
        evaluated.push({ ...cand, passed: false, score: -1 });
        continue;
      }

      const slop = scanCodeForSlop(cand.code);
      if (!slop.clean) {
        evaluated.push({
          ...cand,
          passed: false,
          slopClean: false,
          score: 0,
        });
        continue;
      }

      const diag = await this.verifier.verify(cand.code, language, filename);
      if (!diag.passed) {
        evaluated.push({
          ...cand,
          passed: false,
          slopClean: true,
          diagnosticTier: diag.tier,
          diagnostics: diag.diagnostics,
          score: diag.tier * 10,
        });
        continue;
      }

      let customPassed = true;
      let customBonus = 0;
      if (typeof testFn === 'function') {
        try {
          const tRes = await testFn(cand.code);
          customPassed = Boolean(tRes?.passed);
          customBonus = typeof tRes?.score === 'number' ? tRes.score : customPassed ? 50 : 0;
        } catch (_) {
          customPassed = false;
        }
      }

      const lineCount = cand.code.split(/\r?\n/).length;
      const compactnessBonus = Math.max(0, 20 - Math.floor(lineCount / 25));
      const score = (customPassed ? 100 : 30) + diag.tier * 10 + customBonus + compactnessBonus;

      evaluated.push({
        ...cand,
        passed: customPassed,
        slopClean: true,
        diagnosticTier: diag.tier,
        diagnostics: diag.diagnostics,
        score,
      });
    }

    evaluated.sort((a, b) => b.score - a.score);
    const best = evaluated[0] || null;

    return {
      success: Boolean(best && best.passed),
      best,
      candidates: evaluated,
    };
  }
}

export default BestOfNReranker;
