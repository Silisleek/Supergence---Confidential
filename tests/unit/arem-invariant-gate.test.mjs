import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  aremInvariantGate,
  AREM_INDEX_PATH,
  AREM_MISTAKES_PATH,
  INDEX_MAX_LINES,
  INDEX_MAX_BYTES,
} from '../../server/arem/arem-invariant-gate.js';

test('Pillar 3 - AremInvariantGate: detects and blocks synthetic random numbers in telemetry', () => {
  const badTelemetryCode = `
export function getSystemVitals() {
  return {
    cpu: Math.random() * 100,
    latency: Math.floor(Math.random() * 20),
  };
}
`;
  const audit = aremInvariantGate.auditActionAgainstInvariants({
    action: 'code_generation',
    code: badTelemetryCode,
    toolName: 'sys_vitals',
  });

  assert.equal(audit.allowed, false);
  assert.ok(audit.violations.length >= 1);
  assert.ok(audit.violations[0].includes('FP-001'));
});

test('Pillar 3 - AremInvariantGate: allows genuine telemetry code without synthetic noise', () => {
  const goodTelemetryCode = `
import os from 'node:os';
export function getSystemVitals() {
  return {
    cpus: os.cpus().length,
    freeMemory: os.freemem(),
    totalMemory: os.totalmem(),
  };
}
`;
  const audit = aremInvariantGate.auditActionAgainstInvariants({
    action: 'code_generation',
    code: goodTelemetryCode,
    toolName: 'sys_vitals',
  });

  assert.equal(audit.allowed, true);
  assert.equal(audit.violations.length, 0);
});

test('Pillar 3 - AremInvariantGate: blocks anti-slop stub placeholders', () => {
  const slopCode = `
export function processTransaction(data) {
  // TODO: implement later
  throw new Error('Not implemented');
}
`;
  const audit = aremInvariantGate.auditActionAgainstInvariants({
    action: 'code_generation',
    code: slopCode,
    toolName: 'tx_processor',
  });

  assert.equal(audit.allowed, false);
  assert.ok(audit.violations.some((v) => v.includes('Anti-Slop')));
});

test('Pillar 3 - AremInvariantGate: blocks UTF-8 BOM in PowerShell scripts', () => {
  const bomScript = '\uFEFFWrite-Host "hello"';
  const audit = aremInvariantGate.auditActionAgainstInvariants({
    action: 'write_ps1',
    code: bomScript,
    toolName: 'installer.ps1',
  });

  assert.equal(audit.allowed, false);
  assert.ok(audit.violations.some((v) => v.includes('BOM')));
});

test('Pillar 3 - AremInvariantGate: synthesizes invariant from failure and updates memory wiki', () => {
  const res = aremInvariantGate.recordFailureAndSynthesizeInvariant({
    category: 'socket_inspection_timeout',
    error: 'Get-Process took 8200ms in CIM loop',
    context: 'Server system primitives toolchain',
  });

  assert.equal(res.success, true);
  assert.ok(res.rule.includes('ALWAYS'));

  // Verify entry in mistakes-and-invariants.md
  const mistakesContent = fs.readFileSync(AREM_MISTAKES_PATH, 'utf8');
  assert.ok(mistakesContent.includes('socket_inspection_timeout'));

  // Verify index.md was consolidated
  const indexContent = fs.readFileSync(AREM_INDEX_PATH, 'utf8');
  const lines = indexContent.split('\n');
  assert.ok(lines.length <= INDEX_MAX_LINES, `Index must not exceed ${INDEX_MAX_LINES} lines`);
  assert.ok(Buffer.byteLength(indexContent, 'utf8') <= INDEX_MAX_BYTES, 'Index must not exceed 25KB');
  assert.ok(indexContent.includes('[[mistakes-and-invariants]]'));
});
