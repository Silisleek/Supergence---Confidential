import test from 'node:test';
import assert from 'node:assert/strict';
import { effortInstruction, resolveEffort } from '../../server/services/effort.js';

const ceilings = { maxOutputTokens: 16384, maxToolSteps: 24 };

test('a missing effort keeps the installation ceilings', () => {
  const effort = resolveEffort(undefined, ceilings);
  assert.equal(effort.explicit, false);
  assert.equal(effort.maxOutputTokens, 16384);
  assert.equal(effort.maxToolSteps, 24);
  assert.equal(effort.toolMode, 'auto');
  assert.equal(effort.includeArchive, true);
});

test('a low dial spends fewer tokens and steps than a high dial', () => {
  const low = resolveEffort(1, ceilings);
  const high = resolveEffort(5, ceilings);
  assert.equal(low.name, 'Light');
  assert.equal(low.toolMode, 'none');
  assert.equal(low.maxToolSteps, 1);
  assert.equal(low.includeArchive, false);
  assert.equal(low.review, false);
  assert.ok(low.maxOutputTokens < high.maxOutputTokens);
  assert.ok(low.maxToolSteps < high.maxToolSteps);
  assert.ok(low.contextBudget < high.contextBudget);
  assert.equal(high.name, 'Deep');
  assert.equal(high.toolMode, 'auto');
  assert.equal(high.maxOutputTokens, 16384);
  assert.equal(high.maxToolSteps, 24);
  assert.equal(high.review, true);
});

test('quick effort can read and cannot start a long tool loop', () => {
  const effort = resolveEffort(2, ceilings);
  assert.equal(effort.name, 'Quick');
  assert.equal(effort.toolMode, 'read');
  assert.equal(effort.maxToolSteps, 3);
  assert.equal(effort.maxOutputTokens, 2048);
  assert.equal(effort.review, false);
});

test('effort cannot exceed the installation ceiling', () => {
  const effort = resolveEffort(5, { maxOutputTokens: 2048, maxToolSteps: 4 });
  assert.equal(effort.maxOutputTokens, 2048);
  assert.equal(effort.maxToolSteps, 4);
});

test('a non numeric effort uses the standard stop', () => {
  const effort = resolveEffort('high', ceilings);
  assert.equal(effort.level, 3);
  assert.equal(effort.name, 'Standard');
  assert.equal(effort.maxOutputTokens, 4096);
  assert.equal(effort.maxToolSteps, 8);
});

test('the prompt tells the model the dial limit', () => {
  const text = effortInstruction(resolveEffort(1, ceilings));
  assert.match(text, /Light, 1 of 5/);
  assert.match(text, /1024 output tokens/);
  assert.match(text, /Do not call tools/);
  assert.equal(effortInstruction(resolveEffort(undefined, ceilings)), '');
});
