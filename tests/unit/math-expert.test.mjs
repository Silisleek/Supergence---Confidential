import test from 'node:test';
import assert from 'node:assert/strict';
import mathExpertEngine from '../../server/orchestrator/math-expert.js';

test('MathExpertEngine: evaluates scientific and arithmetic expressions accurately', async () => {
  const res = await mathExpertEngine.solveAndVerify('pow(2, 5) + sqrt(144) - round(3.6)');
  assert.equal(res.verified, true);
  assert.equal(res.solution, 40);
});

test('MathExpertEngine: solves linear, incomplete quadratic, and complex quadratic equations', async () => {
  const linear = await mathExpertEngine.solveAndVerify('3x + 5 = 14');
  assert.equal(linear.verified, true);
  assert.equal(linear.solution.x, 3);

  const zeroQuadraticCoeff = await mathExpertEngine.solveAndVerify('0x^2 + 2x - 6 = 0');
  assert.equal(zeroQuadraticCoeff.verified, true);
  assert.equal(zeroQuadraticCoeff.solution.x, 3);

  const missingB = await mathExpertEngine.solveAndVerify('x^2 - 9 = 0');
  assert.equal(missingB.verified, true);
  assert.equal(missingB.solution.x1, 3);
  assert.equal(missingB.solution.x2, -3);

  const negativeA = await mathExpertEngine.solveAndVerify('-x^2 + 2x - 5 = 0');
  assert.equal(negativeA.verified, true);
  assert.equal(negativeA.solution.complex, true);
  assert.ok(!negativeA.katex.includes('+-') && !negativeA.katex.includes('\\pm -'));
});

test('MathExpertEngine: differentiates polynomials symbolically', async () => {
  const deriv = await mathExpertEngine.solveAndVerify('d/dx (3x^2 - 4x + 7)');
  assert.equal(deriv.verified, true);
  assert.equal(deriv.solution, '6x - 4');
});

test('MathExpertEngine: does not fabricate verified solutions for unsupported problems', async () => {
  const res = await mathExpertEngine.solveAndVerify('Prove that P != NP');
  assert.equal(res.verified, false);
  assert.equal(res.unsupported, true);
  assert.equal(res.solution, null);
  assert.equal(res.katex, '');
});
