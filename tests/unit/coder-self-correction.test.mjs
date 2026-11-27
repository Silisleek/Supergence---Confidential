import test from 'node:test';
import assert from 'node:assert/strict';
import { AutonomousTestGenerator } from '../../server/coder/autonomous-test-generator.js';
import sandbox from '../../server/coder/sandbox.js';
import { CoderPart } from '../../server/coder/coder-part.js';

test('Pillar 2 - AutonomousTestGenerator: extracts function signatures correctly', () => {
  const gen = new AutonomousTestGenerator();
  const sampleCode = `
export async function calculateHash(data, algorithm = 'sha256') {
  return 'abc';
}
export function sum(a, b) {
  return a + b;
}
export const multiply = (x, y) => x * y;
`;
  const sigs = gen.extractSignatures(sampleCode);
  assert.equal(sigs.length, 3);
  assert.equal(sigs[0].name, 'calculateHash');
  assert.equal(sigs[1].name, 'sum');
  assert.equal(sigs[2].name, 'multiply');
});

const addTestGeneratorAi = async (_system, prompt) => {
  const match = prompt.match(/from '\.\/([^']+)'/);
  const file = match ? match[1] : 'math.mjs';
  return `import test from 'node:test';
import assert from 'node:assert/strict';
import { add } from './${file}';

test('add sums two numbers correctly', () => {
  assert.equal(add(2, 3), 5);
  assert.equal(add(-4, 4), 0);
});`;
};

test('Pillar 2 - AutonomousTestGenerator: executes real node:test verification', async () => {
  const gen = new AutonomousTestGenerator({ aiFn: addTestGeneratorAi });
  const validCode = `
export function add(a, b) {
  return a + b;
}
`;
  const result = await gen.executeVerification({
    code: validCode,
    targetFile: 'math.mjs',
    requirement: 'add two numbers together',
    timeoutMs: 8000,
  });

  assert.equal(result.exitCode, 0);
  assert.equal(result.success, true);
  assert.ok(result.testSummary.passed >= 1);
});

test('Pillar 2 - AutonomousTestGenerator: detects failing tests and returns non-zero code', async () => {
  const gen = new AutonomousTestGenerator({ aiFn: addTestGeneratorAi });
  const brokenCode = `
export function add(a, b) {
  throw new Error('Intentional crash');
}
`;
  const result = await gen.executeVerification({
    code: brokenCode,
    targetFile: 'math-broken.mjs',
    requirement: 'add two numbers together',
    timeoutMs: 8000,
  });

  assert.equal(result.success, false);
  assert.notEqual(result.exitCode, 0);
});

test('Pillar 2 - SandboxRunner: verifies C# syntax via native compiler', async () => {
  const csDraft = {
    targetFile: 'Hello.cs',
    language: 'csharp',
    code: `
using System;
class Program {
    static void Main() {
        Console.WriteLine("Verified C# Compilation");
    }
}
`,
  };

  const res = await sandbox.execute(csDraft, 'test-cs-sandbox');
  assert.equal(res.syntaxValid, true);
  assert.equal(res.success, true);
  assert.equal(res.exitCode, 0);
});

test('Pillar 2 - SandboxRunner: catches syntax errors in C#', async () => {
  const badCsDraft = {
    targetFile: 'Bad.cs',
    language: 'csharp',
    code: `
using System;
class Broken {
    syntax error here without semicolon or type
}
`,
  };

  const res = await sandbox.execute(badCsDraft, 'test-cs-bad-sandbox');
  assert.equal(res.syntaxValid, false);
  assert.equal(res.success, false);
  assert.notEqual(res.exitCode, 0);
});

test('Pillar 2 - SandboxRunner: verifies PowerShell script syntax', async () => {
  const psDraft = {
    targetFile: 'tool.ps1',
    language: 'powershell',
    code: `
param([string]$Path)
if (Test-Path $Path) {
    Write-Host "Path exists"
}
`,
  };

  const res = await sandbox.execute(psDraft, 'test-ps-sandbox');
  assert.equal(res.syntaxValid, true);
  assert.equal(res.success, true);
  assert.equal(res.exitCode, 0);
});

test('Pillar 2 - CoderPart: initializes with maxCorrectionAttempts of 5', () => {
  const coder = new CoderPart();
  assert.equal(coder.maxCorrectionAttempts, 5);
});
