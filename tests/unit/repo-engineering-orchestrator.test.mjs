import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { RepoEngineeringOrchestrator } from '../../server/coder/repo-engineering-orchestrator.js';

test('RepoEngineeringOrchestrator: builds multi-file project, verifies math & tests, and records memory', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-repo-orch-'));
  const memoryPath = path.join(tmpRoot, 'episodes.json');

  try {
    const orchestrator = new RepoEngineeringOrchestrator({
      workspaceRoot: tmpRoot,
      memoryPath,
      aiFn: async (prompt) => {
        if (prompt.includes('Implement module "src/pricing.js"')) {
          return 'export function calcTotal(price, qty) { return price * qty; }';
        }
        if (prompt.includes('Implement module "src/invoice.js"')) {
          return "import { calcTotal } from './pricing.js';\nexport function createInvoice(price, qty) { return { total: calcTotal(price, qty) }; }";
        }
        if (prompt.includes('Write a comprehensive node:test')) {
          return "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { createInvoice } from '../src/invoice.js';\ntest('invoice computes total', () => { assert.equal(createInvoice(25, 4).total, 100); });";
        }
        return JSON.stringify({
          modules: [
            {
              path: 'src/pricing.js',
              purpose: 'Compute line item totals',
              exports: ['calcTotal'],
              dependencies: [],
              mathChecks: [{ expression: '25 * 4', expected: 100 }],
            },
            {
              path: 'src/invoice.js',
              purpose: 'Build invoice summary',
              exports: ['createInvoice'],
              dependencies: ['src/pricing.js'],
            },
          ],
          tests: [{ path: 'tests/invoice.test.mjs', purpose: 'Verify invoice calculation' }],
        });
      },
    });

    const result = await orchestrator.buildProject({
      projectName: 'billing-app',
      specification: 'Build a billing module with pricing and invoice generation.',
    });

    assert.equal(result.success, true);
    assert.equal(result.modules.length, 3);
    assert.equal(result.mathResults[0].verified, true);
    assert.equal(result.testRunResults[0].passed, true);
    assert.ok(fs.existsSync(path.join(tmpRoot, 'billing-app', 'src', 'invoice.js')));
    assert.equal(orchestrator.memory.recall('billing').length, 1);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('RepoEngineeringOrchestrator: rolls back atomically on breaking contract or failing tests', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-repo-rollback-'));
  const projectDir = path.join(tmpRoot, 'existing-app');
  fs.mkdirSync(path.join(projectDir, 'src'), { recursive: true });
  const corePath = path.join(projectDir, 'src', 'core.js');
  const originalContent = 'export function compute(x) { return x + 1; }\n';
  fs.writeFileSync(corePath, originalContent, 'utf8');

  try {
    const orchestrator = new RepoEngineeringOrchestrator({
      workspaceRoot: tmpRoot,
      memoryPath: path.join(tmpRoot, 'episodes.json'),
      aiFn: async () => 'export function renamedCompute(x) { return x + 1; }\n',
    });

    const result = await orchestrator.buildProject({
      projectName: 'existing-app',
      specification: 'Update core compute function without breaking exports.',
      plan: {
        modules: [
          {
            path: 'src/core.js',
            purpose: 'Update compute',
            exports: ['compute'],
            dependencies: [],
          },
        ],
        tests: [],
      },
    });

    assert.equal(result.success, false);
    assert.equal(result.rolledBack, true);
    assert.match(result.error, /Contract violation/);
    assert.equal(fs.readFileSync(corePath, 'utf8'), originalContent);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('RepoEngineeringOrchestrator: recovers via BestOfNReranker when SelfCorrectionLoop exhausts retries', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-repo-bestofn-'));
  try {
    let rerankCalled = false;
    const orchestrator = new RepoEngineeringOrchestrator({
      workspaceRoot: tmpRoot,
      memoryPath: path.join(tmpRoot, 'episodes.json'),
      aiFn: async (prompt) => {
        if (prompt.includes('minimal-surgical') || prompt.includes('defensive-hardened')) {
          rerankCalled = true;
          return 'export function add(a, b) { return a + b; }\n';
        }
        return 'export function add(a, b) { return a + ;\n';
      },
    });

    const result = await orchestrator.buildProject({
      projectName: 'rerank-app',
      specification: 'Build a math add module',
      plan: {
        modules: [{ path: 'src/add.js', purpose: 'Add two numbers', exports: ['add'], dependencies: [] }],
        tests: [],
      },
    });

    assert.equal(result.success, true);
    assert.equal(rerankCalled, true);
    assert.ok(fs.readFileSync(path.join(tmpRoot, 'rerank-app', 'src', 'add.js'), 'utf8').includes('return a + b;'));
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
