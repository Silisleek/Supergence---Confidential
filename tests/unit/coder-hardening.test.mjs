import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DiagnosticVerifier } from '../../server/coder/diagnostic-verifier.js';
import { SelfCorrectionLoop } from '../../server/coder/self-correction-loop.js';
import { RepoEngineeringOrchestrator } from '../../server/coder/repo-engineering-orchestrator.js';
import { WorkspaceManager } from '../../server/workspace/manager.js';
import toolRegistry from '../../server/tools/registry.js';
import { selectWorkspaceTools } from '../../server/services/workspaceToolSelection.js';

test('DiagnosticVerifier allows scoped helpers with the same name and catches top-level duplicates', async () => {
  const verifier = new DiagnosticVerifier();

  const scopedCode = `
export function alpha() {
  const helper = (x) => x + 1;
  return helper(1);
}

export function beta() {
  const helper = (x) => x * 2;
  return helper(3);
}
`;
  const scopedRes = await verifier.verify(scopedCode, 'javascript', 'scoped.mjs');
  assert.equal(scopedRes.passed, true, `Expected scoped code to pass, got: ${scopedRes.diagnostics.join('; ')}`);

  const dupCode = `
var alpha = 1;
var alpha = 2;
export { alpha };
`;
  const dupRes = await verifier.verify(dupCode, 'javascript', 'dup.mjs');
  assert.equal(dupRes.passed, false);
  assert.ok(dupRes.diagnostics.some((d) => d.includes('Duplicate identifier "alpha"')));
});

test('DiagnosticVerifier._extractHints provides actionable guidance for ESM and Python errors', () => {
  const verifier = new DiagnosticVerifier();
  const esmHints = verifier._extractHints('ERR_MODULE_NOT_FOUND: Cannot find module foo');
  assert.ok(esmHints.some((h) => h.includes('import paths')));
  const pyHints = verifier._extractHints('IndentationError: unexpected indent');
  assert.ok(pyHints.some((h) => h.includes('indentation')));
});

test('SelfCorrectionLoop detects oscillation and triggers a strategy pivot', async () => {
  const prompts = [];
  const stateA = 'export function broken( { return 1; }';
  const stateB = 'export function broken() { return (; }';
  let callCount = 0;

  const loop = new SelfCorrectionLoop({
    aiFn: async (prompt) => {
      prompts.push(prompt);
      callCount++;
      if (callCount === 1) return stateB;
      if (callCount === 2) return stateA; // oscillates back to initial stateA
      return 'export function fixed() { return 42; }';
    },
  });

  const res = await loop.execute({
    requirement: 'Return 42',
    code: stateA,
    language: 'javascript',
    filename: 'oscillate.mjs',
  });

  assert.equal(res.success, true);
  assert.ok(prompts.some((p) => p.includes('OSCILLATION DETECTED')));
});

test('SelfCorrectionLoop rejects truncated replacements on large files when no SEARCH/REPLACE blocks are used', async () => {
  const lines = Array.from({ length: 140 }, (_, i) => `export const v${i} = ${i};`);
  lines.push('export function broken( { return 1; }'); // syntax error on line 141
  const largeCode = lines.join('\n');

  let calls = 0;
  const loop = new SelfCorrectionLoop({
    aiFn: async () => {
      calls++;
      if (calls === 1) {
        return 'export function broken() { return 1; }'; // truncated snippet (<40% of 141 lines)
      }
      return `<<<<<<< SEARCH
export function broken( { return 1; }
=======
export function broken() { return 1; }
>>>>>>> REPLACE`;
    },
  });

  const res = await loop.execute({
    requirement: 'Fix syntax error without truncating file',
    code: largeCode,
    language: 'javascript',
    filename: 'large.mjs',
  });

  assert.equal(res.success, true);
  assert.ok(res.code.includes('export const v0 = 0;'));
  assert.ok(res.code.includes('export function broken() { return 1; }'));
});

test('RepoEngineeringOrchestrator repairs a failing runtime test instead of immediately rolling back', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-orch-repair-'));
  try {
    let repairCalls = 0;
    const orchestrator = new RepoEngineeringOrchestrator({
      workspaceRoot: tmpRoot,
      aiFn: async (prompt) => {
        if (prompt.includes('Implement module "src/math.mjs"')) {
          return 'export function add(a, b) { return a - b; }'; // intentional bug
        }
        if (prompt.includes('Write a comprehensive node:test')) {
          return `import test from 'node:test';
import assert from 'node:assert/strict';
import { add } from '../src/math.mjs';
test('add', () => { assert.equal(add(2, 3), 5); });`;
        }
        if (prompt.includes('A generated test failed at runtime')) {
          repairCalls++;
          return JSON.stringify({
            targetPath: 'src/math.mjs',
            code: 'export function add(a, b) { return a + b; }',
          });
        }
        return '';
      },
    });

    const result = await orchestrator.buildProject({
      projectName: 'calc-app',
      specification: 'Create an add(a, b) helper',
      plan: {
        modules: [
          { path: 'src/math.mjs', purpose: 'Addition helper', exports: ['add'], dependencies: [] },
        ],
        tests: [{ path: 'tests/math.test.mjs', purpose: 'Verify add(2, 3) === 5' }],
      },
      executeTests: true,
    });

    assert.equal(result.success, true);
    assert.equal(repairCalls, 1);
    assert.equal(result.testRunResults[0].passed, true);
    assert.equal(result.testRunResults[0].repairAttempts, 1);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('WorkspaceManager.editFile preserves $ patterns, handles CRLF/indent fallback, and reports TS/Python syntax + slop warnings', () => {
  const ws = new WorkspaceManager();
  const prefix = `_test_hardening_${Date.now()}`;
  const jsFile = `${prefix}_sample.js`;
  const pyFile = `${prefix}_bad.py`;
  const slopFile = `${prefix}_sloppy.js`;
  try {
    ws.createFile(jsFile, 'const a = 1;\r\nconst b = 2;\r\n');

    // CRLF file edited with LF target + literal $$ / $& replacement
    const editRes = ws.editFile(jsFile, {
      targetContent: 'const a = 1;\nconst b = 2;',
      replacementContent: 'const a = "$&";\nconst b = "$$100";',
    });
    assert.equal(editRes.success, true);
    const readBack = ws.readFile(jsFile, { startLine: 1, endLine: 10 });
    assert.ok(readBack.content.includes('const a = "$&";'));
    assert.ok(readBack.content.includes('const b = "$$100";'));

    const regexFile = `${prefix}_regex.js`;
    ws.createFile(regexFile, 'alpha\nalpha\n');
    const regexEdit = ws.editFile(regexFile, {
      targetContent: 'alpha',
      replacementContent: 'beta $&',
      isRegex: true,
      allowMultiple: false,
    });
    assert.equal(regexEdit.success, true);
    const regexRead = ws.readFile(regexFile, { startLine: 1, endLine: 10 });
    assert.match(regexRead.content, /beta \$&/);
    assert.match(regexRead.content, /alpha/);
    assert.equal((regexRead.content.match(/beta/g) || []).length, 1);

    // Python syntax error detection
    const pyRes = ws.createFile(pyFile, 'def broken(:\n    pass\n');
    assert.ok(pyRes.syntaxWarning && pyRes.syntaxWarning.includes('Syntax error'));

    // Anti-slop warning detection
    const slopRes = ws.createFile(slopFile, '// eslint-disable-next-line\nexport function f() { return 1; }\n');
    assert.ok(slopRes.slopWarning && slopRes.slopWarning.includes('Anti-slop warning'));
  } finally {
    for (const f of [jsFile, pyFile, slopFile, `${prefix}_regex.js`]) {
      try { ws.deleteFile(f); } catch {}
    }
  }
});

test('toolRegistry exposes get_repo_map, verify_code, analyze_impact and selectWorkspaceTools wires coding + personal triggers', async () => {
  const defs = toolRegistry.getToolDefinitions();
  const names = defs.map((d) => d.function.name);
  assert.ok(names.includes('get_repo_map'));
  assert.ok(names.includes('verify_code'));
  assert.ok(names.includes('analyze_impact'));

  const codingTools = selectWorkspaceTools(defs, 'Inspect this codebase and refactor').map((d) => d.function.name);
  assert.ok(codingTools.includes('get_repo_map'));
  assert.ok(codingTools.includes('verify_code'));
  assert.ok(codingTools.includes('analyze_impact'));

  const routineTools = selectWorkspaceTools(defs, 'Schedule a daily morning routine to summarize my notes').map((d) => d.function.name);
  assert.ok(routineTools.includes('schedule_autonomous_routine'));

  const emailTools = selectWorkspaceTools(defs, 'Check my email inbox and upcoming meetings').map((d) => d.function.name);
  assert.ok(emailTools.includes('composio_discover'));
  assert.ok(emailTools.includes('composio_request_action'));

  const mapRes = await toolRegistry.execute('get_repo_map', { max_tokens: 400 });
  assert.equal(mapRes.success, true);
  assert.equal(typeof mapRes.repoMap, 'string');
});
