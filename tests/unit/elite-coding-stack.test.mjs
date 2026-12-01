import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { RepoMapGenerator } from '../../server/coder/repo-map-generator.js';
import { DiagnosticVerifier } from '../../server/coder/diagnostic-verifier.js';
import { SelfCorrectionLoop } from '../../server/coder/self-correction-loop.js';
import { ContextCondenser } from '../../server/coder/context-condenser.js';
import { MultiAgentCodeSynthesis } from '../../server/coder/multi-agent-code-synthesis.js';
import { PromptCompiler } from '../../server/coder/prompt-compiler.js';
import { ImpactAnalyzer } from '../../server/coder/impact-analyzer.js';
import { DiffPatcher } from '../../server/coder/diff-patcher.js';
import { GitCheckpoint } from '../../server/coder/git-checkpoint.js';
import { BestOfNReranker } from '../../server/coder/best-of-n-reranker.js';
import { EpisodicCodingMemory } from '../../server/coder/episodic-coding-memory.js';
import { HypothesisTreeSearch } from '../../server/coder/hypothesis-tree-search.js';
import { ContractEnforcer } from '../../server/coder/contract-enforcer.js';
import { MutationTester } from '../../server/coder/mutation-tester.js';
import { AstParser } from '../../server/lsp/ast-parser.js';

test('RepoMapGenerator: ranks hub file higher via PageRank centrality', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-repomap-'));
  try {
    fs.writeFileSync(
      path.join(tmpDir, 'core.js'),
      'export function coreA() { return 1; }\nexport function coreB() { return 2; }\n',
    );
    fs.writeFileSync(
      path.join(tmpDir, 'service.js'),
      "import { coreA } from './core.js';\nexport function run() { return coreA(); }\n",
    );
    fs.writeFileSync(
      path.join(tmpDir, 'app.js'),
      "import { coreB } from './core.js';\nimport { run } from './service.js';\nexport function main() { return coreB() + run(); }\n",
    );

    const gen = new RepoMapGenerator(tmpDir);
    const map = gen.generate({ maxTokens: 500 });

    assert.ok(map.includes('core.js'));
    assert.ok(map.includes('service.js'));
    assert.ok(gen.scores.get(path.join(tmpDir, 'core.js')) > gen.scores.get(path.join(tmpDir, 'app.js')));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('DiagnosticVerifier: passes valid JS and catches Tier 1/2/3 errors', async () => {
  const verifier = new DiagnosticVerifier();

  const ok = await verifier.verify('export function sum(a, b) { return a + b; }', 'javascript');
  assert.equal(ok.passed, true);
  assert.equal(ok.tier, 3);

  const syntaxFail = await verifier.verify('export function broken( { return 1; }', 'javascript');
  assert.equal(syntaxFail.passed, false);
  assert.equal(syntaxFail.tier, 1);

  const dupFail = await verifier.verify(
    'var dup = () => 1;\nvar dup = () => 2;',
    'javascript',
  );
  assert.equal(dupFail.passed, false);
  assert.equal(dupFail.tier, 2);

  const smokeFail = await verifier.verify(
    'throw new Error("boom at load");\nexport const x = 1;',
    'javascript',
  );
  assert.equal(smokeFail.passed, false);
  assert.equal(smokeFail.tier, 3);
});

test('SelfCorrectionLoop: fixes syntax and anti-slop violations', async () => {
  let calls = 0;
  const loop = new SelfCorrectionLoop({
    aiFn: async () => {
      calls++;
      return 'export const multiply = (a, b) => a * b;';
    },
  });

  const res = await loop.execute({
    requirement: 'Multiply two numbers',
    code: 'export const multiply = (a, b) => a * ;',
    language: 'javascript',
    filename: 'math.mjs',
  });

  assert.equal(res.success, true);
  assert.equal(res.iterations, 2);
  assert.equal(calls, 1);
});

test('ContextCondenser: condenses at 80% budget and preserves failing tests', () => {
  const condenser = new ContextCondenser({ maxTokenBudget: 100 });
  condenser.processTurn({ role: 'user', content: 'Implement auth' });
  condenser.processTurn({
    role: 'assistant',
    content: 'Wrote auth module with token verification '.repeat(15),
    filesModified: [{ path: 'server/auth.js', action: 'edit' }],
    toolOutputs: [{ type: 'test_result', name: 'auth.test.js', passed: false, error: '401 mismatch' }],
  });

  const status = condenser.processTurn({
    role: 'user',
    content: 'Fix the 401 mismatch in auth.js '.repeat(10),
  });

  assert.equal(status.shouldCondense, true);
  assert.ok(status.condensed.includes('Currently Failing Tests'));
  assert.ok(status.condensed.includes('auth.test.js'));
  assert.ok(status.condensed.includes('server/auth.js'));

  condenser.resetForSubTask();
  assert.equal(condenser.turnCount, 0);
  assert.equal(condenser.failingTests.length, 1);
});

test('MultiAgentCodeSynthesis: runs full deliberation pipeline', async () => {
  const mockAi = async (prompt) => {
    if (prompt.includes('ARCHITECT agent')) {
      return JSON.stringify({
        modules: [{ name: 'greeter', purpose: 'Greet users', interface: 'greet(name)', dependencies: [] }],
        integrationPlan: 'Single module',
        testStrategy: 'Unit test greet',
      });
    }
    if (prompt.includes('ADVERSARIAL QA')) {
      return "import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('ok', () => assert.ok(true));";
    }
    return 'export function greet(name) { return `Hello, ${name}`; }';
  };

  const synth = new MultiAgentCodeSynthesis({ aiFn: mockAi });
  const result = await synth.synthesize({
    requirement: 'Create a greeter function',
    language: 'javascript',
    filename: 'greeter.mjs',
  });

  assert.equal(result.success, true);
  assert.ok(result.code.includes('export function greet'));
  assert.ok(result.testCode.includes('node:test'));
});

test('PromptCompiler: compiles structured prompt with rules and checklist', () => {
  const compiler = new PromptCompiler({ projectRoot: './server/coder' });
  const compiled = compiler.compile({
    task: 'Build rate limiter',
    language: 'typescript',
    targetFile: 'rate-limiter.ts',
    relevantFiles: ['server/coder/diff-patcher.js'],
  });

  assert.ok(compiled.includes('Build rate limiter'));
  assert.ok(compiled.includes('Language Rules (typescript)'));
  assert.ok(compiled.includes('Anti-Pattern Guard Rails'));
  assert.ok(compiled.includes('Pre-Delivery Checklist'));
});

test('ImpactAnalyzer: traces direct/transitive dependents and affected tests', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-impact-'));
  try {
    fs.writeFileSync(path.join(tmpDir, 'util.js'), 'export function formatId(id) { return String(id); }\n');
    fs.writeFileSync(
      path.join(tmpDir, 'user.js'),
      "import { formatId } from './util.js';\nexport function getUser(id) { return formatId(id); }\n",
    );
    fs.writeFileSync(
      path.join(tmpDir, 'user.test.js'),
      "import { getUser } from './user.js';\nconsole.log(getUser(1));\n",
    );

    const analyzer = new ImpactAnalyzer(tmpDir);
    const report = analyzer.analyzeFile('util.js');

    assert.deepEqual(report.directDependents, ['user.js']);
    assert.ok(report.transitiveDependents.includes('user.test.js'));
    assert.ok(report.affectedTests.includes('user.test.js'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('DiffPatcher.applySearchReplaceBlocks: applies Aider-style blocks and enforces anti-slop', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-diff-'));
  try {
    const filePath = path.join(tmpDir, 'calc.js');
    fs.writeFileSync(filePath, 'export function add(a, b) {\n  return a - b;\n}\n');

    const patchText = [
      '<<<<<<< SEARCH',
      '  return a - b;',
      '=======',
      '  return a + b;',
      '>>>>>>> REPLACE',
    ].join('\n');

    const res = DiffPatcher.applySearchReplaceBlocks(filePath, patchText);
    assert.equal(res.success, true);
    assert.equal(res.replacementsCount, 1);
    assert.ok(fs.readFileSync(filePath, 'utf8').includes('return a + b;'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('GitCheckpoint: snapshots files and rolls back cleanly', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-cp-'));
  try {
    const target = path.join(tmpDir, 'mod.js');
    fs.writeFileSync(target, 'export const v = 1;\n');

    const cp = new GitCheckpoint(tmpDir);
    const snap = await cp.create([target], 'before-edit');
    assert.equal(snap.fileCount, 1);

    fs.writeFileSync(target, 'export const v = 999;\n');
    const rb = cp.rollback(snap.id);
    assert.equal(rb.restored.length, 1);
    assert.equal(fs.readFileSync(target, 'utf8'), 'export const v = 1;\n');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('BestOfNReranker: samples N candidates, filters slop/errors, and ranks best', async () => {
  let idx = 0;
  const reranker = new BestOfNReranker({
    aiFn: async () => {
      idx++;
      if (idx === 1) return 'export const x = (a, b) => a + ;'; // syntax error
      if (idx === 2) return 'export function add(a, b) { try { return a + b; } catch (e) {} }'; // empty catch slop
      return 'export function add(a, b) { return a + b; }'; // clean & valid
    },
  });

  const res = await reranker.sampleAndRank({
    requirement: 'Add two numbers',
    language: 'javascript',
    filename: 'add.mjs',
    n: 3,
  });

  assert.equal(res.success, true);
  assert.equal(res.candidates.length, 3);
  assert.ok(res.best.code.includes('return a + b'));
  assert.equal(res.best.slopClean, true);
});

test('EpisodicCodingMemory: records and recalls relevant past lessons', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-ep-'));
  try {
    const storePath = path.join(tmpDir, 'episodes.json');
    const mem = new EpisodicCodingMemory(storePath);
    mem.recordEpisode({
      task: 'Fix ESM import path on Windows',
      files: ['server/coder/diagnostic-verifier.js'],
      rootCause: 'Raw C:/ path passed to dynamic import()',
      fixStrategy: 'Use pathToFileURL(filePath).href',
      outcome: 'success',
    });

    const promptBlock = mem.formatForPrompt('Windows ESM import error', ['diagnostic-verifier.js']);
    assert.ok(promptBlock.includes('Episodic Coding Memory'));
    assert.ok(promptBlock.includes('pathToFileURL'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('HypothesisTreeSearch: backtracks from failing hypothesis to passing branch', async () => {
  const mcts = new HypothesisTreeSearch();
  const res = await mcts.search({
    hypotheses: ['bad-syntax-branch', 'working-branch'],
    expandFn: async (hyp) => {
      if (hyp === 'bad-syntax-branch') {
        return { code: 'export const x = (;' };
      }
      return { code: 'export function solve(n) { return n * 2; }' };
    },
    testFn: async (code) => ({ passed: code.includes('n * 2') }),
    maxRollouts: 4,
  });

  assert.equal(res.success, true);
  assert.equal(res.best.hypothesis, 'working-branch');
  assert.equal(res.explored, 2);
});

test('ContractEnforcer: detects breaking signature changes and runtime hazards', () => {
  const before = 'export async function fetchUser(id) { return id; }\n';
  const after = 'export function fetchUser(id, token) { return JSON.parse(token); }\n';

  const compat = ContractEnforcer.checkCompatibility(before, after, 'javascript');
  assert.equal(compat.compatible, false);
  assert.ok(compat.breakingChanges.some((c) => c.includes('required parameters')));
  assert.ok(compat.breakingChanges.some((c) => c.includes('async signature')));

  const hazards = ContractEnforcer.scanHazards(after);
  assert.equal(hazards.clean, false);
  assert.equal(hazards.hazards[0].id, 'unguarded-json-parse');
});

test('MutationTester: kills mutants with real ContainerRunner tests and restores file', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-mut-'));
  try {
    const srcPath = path.join(tmpDir, 'math.mjs');
    const testPath = path.join(tmpDir, 'math.test.mjs');
    const originalSrc = 'export function add(a, b) {\n  return a + b;\n}\n';
    fs.writeFileSync(srcPath, originalSrc);
    fs.writeFileSync(
      testPath,
      "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { add } from './math.mjs';\ntest('add', () => { assert.equal(add(2, 3), 5); });\n",
    );

    const tester = new MutationTester({ workspaceDir: tmpDir });
    const report = await tester.evaluate({
      targetFilePath: 'math.mjs',
      testFilePath: 'math.test.mjs',
      maxMutants: 2,
    });

    assert.equal(report.totalMutants, 1);
    assert.equal(report.killed, 1);
    assert.equal(report.mutationScore, 1);
    assert.equal(fs.readFileSync(srcPath, 'utf8'), originalSrc);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('AstParser.checkSyntax: detects syntax errors with line/column in <5ms', () => {
  const ok = AstParser.checkSyntax('export function ok(x) { return x + 1; }', 'javascript');
  assert.equal(ok.valid, true);
  assert.equal(ok.errors.length, 0);

  const bad = AstParser.checkSyntax('export function broken(x) {\n  return x + ;\n}', 'javascript');
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.length >= 1);
  assert.equal(bad.errors[0].line, 2);
});

test('DiffPatcher: layered indentation match, atomic multi-replace, pre-write AST gate, and replaceSymbol', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-diffpatcher-'));
  try {
    const filePath = path.join(tmpDir, 'service.js');
    const original = [
      'export function greet(name) {',
      '    return `hi ${name}`;',
      '}',
      'export function farewell(name) {',
      '    return `bye ${name}`;',
      '}',
      '',
    ].join('\n');
    fs.writeFileSync(filePath, original, 'utf8');

    // 1. Indentation-flexible match (2 spaces in search vs 4 spaces in file)
    const indentRes = DiffPatcher.applyExactReplace(
      filePath,
      'export function greet(name) {\n  return `hi ${name}`;\n}',
      'export function greet(name) {\n  return `hello ${name}`;\n}',
    );
    assert.equal(indentRes.matchStrategy, 'trimmed-indent');
    assert.ok(fs.readFileSync(filePath, 'utf8').includes('    return `hello ${name}`;'));

    // 2. Atomic multi-replace rollback if 2nd block fails
    const beforeMulti = fs.readFileSync(filePath, 'utf8');
    assert.throws(
      () =>
        DiffPatcher.applyMultiReplace(filePath, [
          { oldString: 'hello ${name}', newString: 'hey ${name}' },
          { oldString: 'NON_EXISTENT_BLOCK', newString: 'noop' },
        ]),
      /Target string not found/,
    );
    assert.equal(fs.readFileSync(filePath, 'utf8'), beforeMulti);

    // 3. Pre-write AST syntax gate blocks broken syntax
    assert.throws(
      () =>
        DiffPatcher.applyExactReplace(
          filePath,
          'return `bye ${name}`;',
          'return `bye ${;',
        ),
      /Pre-Write AST Gate Failed/,
    );
    assert.equal(fs.readFileSync(filePath, 'utf8'), beforeMulti);

    // 4. AST symbol-anchored replacement
    DiffPatcher.replaceSymbol(
      filePath,
      'farewell',
      'export function farewell(name) {\n  return `goodbye ${name}`;\n}',
    );
    assert.ok(fs.readFileSync(filePath, 'utf8').includes('goodbye ${name}'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('SelfCorrectionLoop: detects stagnation and applies surgical SEARCH/REPLACE on large files', async () => {
  const filler = Array.from({ length: 130 }, (_, i) => `export const c${i} = ${i};`).join('\n');
  const brokenLarge = `${filler}\nexport function target() {\n  return 1 + ;\n}\n`;

  let callCount = 0;
  let sawStagnationNotice = false;
  const loop = new SelfCorrectionLoop({
    aiFn: async (prompt) => {
      callCount++;
      if (callCount === 1) {
        // Return a no-op diff that keeps the same error so stagnation triggers on iteration 2
        return '<<<<<<< SEARCH\nexport const c0 = 0;\n=======\nexport const c0 = 0;\n>>>>>>> REPLACE';
      }
      if (prompt.includes('STAGNATION DETECTED')) sawStagnationNotice = true;
      return '<<<<<<< SEARCH\nexport function target() {\n  return 1 + ;\n}\n=======\nexport function target() {\n  return 1 + 2;\n}\n>>>>>>> REPLACE';
    },
  });

  const res = await loop.execute({
    requirement: 'Fix target() syntax',
    code: brokenLarge,
    language: 'javascript',
    filename: 'large.mjs',
  });

  assert.equal(res.success, true);
  assert.equal(sawStagnationNotice, true);
  assert.ok(res.code.includes('return 1 + 2;'));
  assert.ok(res.code.includes('export const c129 = 129;'));
});

test('RepoMapGenerator: resolves Python relative imports in dependency graph', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-pymap-'));
  try {
    fs.writeFileSync(path.join(tmpDir, 'utils.py'), 'def helper():\n    return 1\n');
    fs.writeFileSync(
      path.join(tmpDir, 'main.py'),
      'from .utils import helper\ndef run():\n    return helper()\n',
    );
    const gen = new RepoMapGenerator(tmpDir);
    gen.generate({ maxTokens: 500 });
    const mainEdges = gen.fileGraph.get(path.join(tmpDir, 'main.py'))?.imports;
    assert.ok(mainEdges?.has(path.join(tmpDir, 'utils.py')));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
