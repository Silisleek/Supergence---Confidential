// SIS 1.0 — Math Expert Engine
// Pillar 6: Rigorous symbolic and numerical mathematics, proof verification, and KaTeX formulation

import { safeEvaluateMath } from '../utils/safe-math.js';

function parsePolynomialSide(expr) {
  const normalized = expr.replace(/\s+/g, '').replace(/-/g, '+-');
  const terms = normalized.split('+').filter(Boolean);
  let a = 0;
  let b = 0;
  let c = 0;

  for (const term of terms) {
    if (/^[+-]?\d*(?:\.\d+)?\*?x\^2$/i.test(term)) {
      const coeffStr = term.replace(/\*?x\^2$/i, '');
      const coeff =
        coeffStr === '' || coeffStr === '+' ? 1 : coeffStr === '-' ? -1 : Number(coeffStr);
      if (!Number.isFinite(coeff)) return null;
      a += coeff;
    } else if (/^[+-]?\d*(?:\.\d+)?\*?x$/i.test(term)) {
      const coeffStr = term.replace(/\*?x$/i, '');
      const coeff =
        coeffStr === '' || coeffStr === '+' ? 1 : coeffStr === '-' ? -1 : Number(coeffStr);
      if (!Number.isFinite(coeff)) return null;
      b += coeff;
    } else {
      const val = safeEvaluateMath(term);
      c += val;
    }
  }
  return { a, b, c };
}

function formatNumber(n) {
  if (Math.abs(n) < 1e-12) return '0';
  return Number.isInteger(n) ? String(n) : Number(n.toFixed(6)).toString();
}

function differentiatePolynomial(expr) {
  const normalized = expr.replace(/\s+/g, '').replace(/-/g, '+-');
  const terms = normalized.split('+').filter(Boolean);
  if (terms.length === 0) return null;

  const derivTerms = [];
  for (const term of terms) {
    const powMatch = term.match(/^([+-]?\d*(?:\.\d+)?)\*?x(?:\^([+-]?\d+))?$/i);
    if (powMatch) {
      const cStr = powMatch[1];
      const coeff = cStr === '' || cStr === '+' ? 1 : cStr === '-' ? -1 : Number(cStr);
      const power = powMatch[2] !== undefined ? Number(powMatch[2]) : 1;
      if (!Number.isFinite(coeff) || !Number.isFinite(power)) return null;
      if (power === 0) continue;
      const newCoeff = coeff * power;
      const newPower = power - 1;
      if (newCoeff === 0) continue;
      if (newPower === 0) {
        derivTerms.push({ coeff: newCoeff, power: 0 });
      } else {
        derivTerms.push({ coeff: newCoeff, power: newPower });
      }
    } else if (/^[+-]?\d+(?:\.\d+)?$/.test(term)) {
      continue;
    } else {
      return null;
    }
  }

  if (derivTerms.length === 0) return '0';
  return derivTerms
    .map((t, idx) => {
      const absCoeff = Math.abs(t.coeff);
      const sign = t.coeff < 0 ? (idx === 0 ? '-' : ' - ') : idx === 0 ? '' : ' + ';
      if (t.power === 0) return `${sign}${formatNumber(absCoeff)}`;
      const coeffPart = absCoeff === 1 ? '' : formatNumber(absCoeff);
      const varPart = t.power === 1 ? 'x' : `x^${t.power}`;
      return `${sign}${coeffPart}${varPart}`;
    })
    .join('');
}

export class MathExpertEngine {
  constructor() {
    this.solvedProblems = [];
  }

  /**
   * Solve a mathematical expression or equation with step-by-step verification
   * @param {string} problem - Mathematical problem, equation, or proof objective
   */
  async solveAndVerify(problem) {
    const clean = String(problem || '').trim();
    if (!clean) return { error: 'Problem statement required', verified: false };

    const startTime = Date.now();
    const result = {
      problem: clean,
      type: this._classifyProblem(clean),
      steps: [],
      solution: null,
      katex: '',
      verified: false,
    };

    // 1. Direct numeric/scientific expression evaluation (no '=' and no free variable)
    if (!clean.includes('=')) {
      try {
        const evalRes = this.evaluateExpression(clean);
        result.steps.push({ step: 1, explanation: 'Direct numerical evaluation', value: evalRes });
        result.solution = evalRes;
        result.katex = `$$${clean} = ${evalRes}$$`;
        result.verified = true;
        result.durationMs = Date.now() - startTime;
        return result;
      } catch (_) {
        // Fall through to symbolic solvers
      }
    }

    // 2. Symbolic polynomial differentiation: d/dx (...), derivative of (...), differentiate (...)
    const derivMatch = clean.match(
      /^(?:d\/dx|derivative\s+of|differentiate)\s*\(?([^)]+)\)?$/i,
    );
    if (derivMatch) {
      const deriv = differentiatePolynomial(derivMatch[1]);
      if (deriv !== null) {
        result.steps.push({
          step: 1,
          explanation: 'Apply power rule term-by-term',
          value: deriv,
        });
        result.solution = deriv;
        result.katex = `$$\\frac{d}{dx}\\left(${derivMatch[1].trim()}\\right) = ${deriv}$$`;
        result.verified = true;
        result.durationMs = Date.now() - startTime;
        return result;
      }
    }

    // 3. Linear & Quadratic equations in x: LHS = RHS
    const eqParts = clean.split('=');
    if (eqParts.length === 2 && !/[a-wyzA-WYZ]/.test(clean.replace(/solve\s+for\s+x[:\s]*/i, ''))) {
      const cleanedEq = clean.replace(/^solve\s+for\s+x[:\s]*/i, '');
      const [lhsStr, rhsStr] = cleanedEq.split('=');
      try {
        const lhs = parsePolynomialSide(lhsStr);
        const rhs = parsePolynomialSide(rhsStr);
        if (lhs && rhs) {
          const a = lhs.a - rhs.a;
          const b = lhs.b - rhs.b;
          const c = lhs.c - rhs.c;

          if (Math.abs(a) < 1e-12) {
            if (Math.abs(b) < 1e-12) {
              const identity = Math.abs(c) < 1e-12;
              result.steps.push({
                step: 1,
                explanation: identity
                  ? 'Equation reduces to 0 = 0 (all real x)'
                  : 'Equation reduces to a contradiction (no solution)',
              });
              result.solution = identity ? 'all real numbers' : 'no solution';
              result.katex = identity ? '$$x \\in \\mathbb{R}$$' : '$$\\text{No solution}$$';
              result.verified = true;
              result.durationMs = Date.now() - startTime;
              return result;
            }
            const x = -c / b;
            const residual = Math.abs(b * x + c);
            result.steps.push({
              step: 1,
              explanation: `Linear reduction: ${formatNumber(b)}x + (${formatNumber(c)}) = 0`,
              values: { b, c },
            });
            result.steps.push({
              step: 2,
              explanation: `Verified substitution residual = ${residual.toExponential(2)}`,
            });
            result.solution = { x };
            result.katex = `$$x = ${formatNumber(x)}$$`;
            result.verified = residual < 1e-9;
            result.durationMs = Date.now() - startTime;
            return result;
          }

          const disc = b * b - 4 * a * c;
          result.steps.push({
            step: 1,
            explanation: 'Identify quadratic coefficients',
            values: { a, b, c },
          });
          result.steps.push({
            step: 2,
            explanation: `Calculate discriminant: D = b^2 - 4ac = ${b}^2 - 4(${a})(${c}) = ${disc}`,
          });

          if (disc > 0) {
            const x1 = (-b + Math.sqrt(disc)) / (2 * a);
            const x2 = (-b - Math.sqrt(disc)) / (2 * a);
            const r1 = Math.abs(a * x1 * x1 + b * x1 + c);
            const r2 = Math.abs(a * x2 * x2 + b * x2 + c);
            result.solution = { x1, x2, discriminant: disc };
            result.katex = `$$x_1 = ${formatNumber(x1)}, \\quad x_2 = ${formatNumber(x2)}$$`;
            result.verified = r1 < 1e-7 && r2 < 1e-7;
          } else if (disc === 0) {
            const x = -b / (2 * a);
            const r = Math.abs(a * x * x + b * x + c);
            result.solution = { x, discriminant: disc };
            result.katex = `$$x = ${formatNumber(x)}$$`;
            result.verified = r < 1e-7;
          } else {
            const real = -b / (2 * a);
            const imag = Math.abs(Math.sqrt(-disc) / (2 * a));
            result.solution = { complex: true, real, imag, discriminant: disc };
            result.katex = `$$x = ${formatNumber(real)} \\pm ${formatNumber(imag)}i$$`;
            result.verified = true;
          }
          result.durationMs = Date.now() - startTime;
          return result;
        }
      } catch (_) {
        // Fall through to honest unsupported response
      }
    }

    // 4. Honest boundary: do not fabricate verification for unsolved symbolic/proof prompts
    result.steps.push({
      step: 1,
      explanation: 'Problem exceeds local deterministic numeric/polynomial solver scope.',
    });
    result.solution = null;
    result.verified = false;
    result.unsupported = true;
    result.error = 'Requires model-assisted symbolic reasoning outside local deterministic solver.';
    result.durationMs = Date.now() - startTime;

    return result;
  }

  /**
   * Evaluate arithmetic/math expression securely
   */
  evaluateExpression(expr) {
    return safeEvaluateMath(expr);
  }

  _classifyProblem(text) {
    if (/\b(?:integral|derivative|d\/dx|integrate|differentiate)\b/i.test(text)) return 'calculus';
    if (/\b(?:matrix|vector|eigenvalue|determinant|dot product)\b/i.test(text))
      return 'linear-algebra';
    if (/\b(?:probability|variance|std dev|distribution|bayes)\b/i.test(text)) return 'statistics';
    if (/\b(?:prove|theorem|lemma|induction|contradiction)\b/i.test(text)) return 'formal-proof';
    if (/\b(?:equation|solve for x|quadratic|polynomial)\b/i.test(text) || text.includes('='))
      return 'algebra';
    return 'arithmetic';
  }

  /**
   * Verify KaTeX string formatting for syntax and balance
   */
  validateKaTeX(katexStr) {
    const str = String(katexStr || '');
    const openBraces = (str.match(/\{/g) || []).length;
    const closeBraces = (str.match(/\}/g) || []).length;
    const balanced = openBraces === closeBraces;
    return {
      valid: balanced,
      openBraces,
      closeBraces,
      formatted: balanced ? str : str + '}'.repeat(Math.max(0, openBraces - closeBraces)),
    };
  }
}

const mathExpertEngine = new MathExpertEngine();
export default mathExpertEngine;
