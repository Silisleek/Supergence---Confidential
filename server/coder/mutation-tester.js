// SIS 1.0 — Deterministic Mutation Tester
// Injects small, single-site semantic mutants into a target JS/ESM module and runs
// the test file in ContainerRunner to measure whether tests actually catch real bugs.

import fs from 'node:fs';
import path from 'node:path';
import { ContainerRunner } from '../sandbox/container-runner.js';

const MUTATION_OPERATORS = [
  { id: 'strict-eq-flip', pattern: /===/, replacement: '!==' },
  { id: 'strict-neq-flip', pattern: /!==/, replacement: '===' },
  { id: 'add-to-sub', pattern: /(\w)\s*\+\s*(\w)/, replacement: '$1 - $2' },
  { id: 'gt-to-lte', pattern: /(\w)\s*>\s*(\w)/, replacement: '$1 <= $2' },
  { id: 'bool-true-flip', pattern: /\breturn\s+true\b/, replacement: 'return false' },
];

export class MutationTester {
  constructor({ workspaceDir } = {}) {
    this.workspaceDir = path.resolve(workspaceDir || process.cwd());
    this.runner = new ContainerRunner({ workspaceDir: this.workspaceDir });
  }

  /**
   * Generate up to `maxMutants` single-site mutations of `sourceCode`.
   */
  generateMutants(sourceCode = '', maxMutants = 5) {
    const mutants = [];
    const lines = String(sourceCode).split(/\r?\n/);

    for (let i = 0; i < lines.length && mutants.length < maxMutants; i++) {
      const line = lines[i];
      if (/^\s*\/\//.test(line) || /^\s*import\b/.test(line)) continue;

      for (const op of MUTATION_OPERATORS) {
        if (op.pattern.test(line)) {
          const mutatedLine = line.replace(op.pattern, op.replacement);
          if (mutatedLine !== line) {
            const copy = [...lines];
            copy[i] = mutatedLine;
            mutants.push({
              id: `${op.id}_L${i + 1}`,
              operator: op.id,
              line: i + 1,
              code: copy.join('\n'),
            });
            break;
          }
        }
      }
    }
    return mutants;
  }

  /**
   * Run `testFilePath` against each mutant of `targetFilePath`, restoring the original file afterward.
   * @returns {Promise<{ totalMutants: number, killed: number, survived: number, mutationScore: number, details: Object[] }>}
   */
  async evaluate({ targetFilePath, testFilePath, maxMutants = 5 }) {
    const absTarget = path.isAbsolute(targetFilePath)
      ? targetFilePath
      : path.resolve(this.workspaceDir, targetFilePath);
    const original = fs.readFileSync(absTarget, 'utf8');
    const mutants = this.generateMutants(original, maxMutants);

    let killed = 0;
    const details = [];

    try {
      for (const mutant of mutants) {
        fs.writeFileSync(absTarget, mutant.code, 'utf8');
        const run = await this.runner.executeTest(testFilePath, { timeoutMs: 8000 });
        const wasKilled = run.exitCode !== 0;
        if (wasKilled) killed++;
        details.push({
          id: mutant.id,
          operator: mutant.operator,
          line: mutant.line,
          killed: wasKilled,
        });
      }
    } finally {
      fs.writeFileSync(absTarget, original, 'utf8');
    }

    const totalMutants = mutants.length;
    const survived = totalMutants - killed;
    const mutationScore = totalMutants > 0 ? Number((killed / totalMutants).toFixed(2)) : 1.0;

    return { totalMutants, killed, survived, mutationScore, details };
  }
}

export default MutationTester;
