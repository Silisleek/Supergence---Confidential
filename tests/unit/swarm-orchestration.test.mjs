import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const testData = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-swarm-test-'));
process.env.SIS_DATA_DIR = testData;

const {
  SwarmOrchestrator,
  SWARM_ROSTER,
  swarmOrchestrator,
} = await import('../../server/teams/swarm-orchestrator.js');

test.after(() => {
  try {
    fs.rmSync(testData, { recursive: true, force: true });
  } catch {}
});

test('Pillar 4 - SwarmOrchestrator: roster defines 4 specialized agents', () => {
  assert.equal(SWARM_ROSTER.length, 4);
  const roles = SWARM_ROSTER.map((r) => r.id);
  assert.ok(roles.includes('scout-alpha'));
  assert.ok(roles.includes('forge-vulcan'));
  assert.ok(roles.includes('inquisitor-omega'));
  assert.ok(roles.includes('arbiter-solon'));
});

test('Pillar 4 - SwarmOrchestrator: stream event logging works reliably', () => {
  const tmpStream = path.join(testData, 'inter-team-stream.json');
  const orchestrator = new SwarmOrchestrator({ streamFile: tmpStream });

  orchestrator._recordStreamEvent({
    type: 'TEST_DISPATCH',
    task: 'Map network boundaries',
  });

  assert.ok(fs.existsSync(tmpStream));
  const entries = JSON.parse(fs.readFileSync(tmpStream, 'utf8'));
  assert.equal(entries.length, 1);
  assert.equal(entries[0].type, 'TEST_DISPATCH');
});

test('Pillar 4 - SwarmOrchestrator: executes 4-agent parallel swarm with consensus synthesis', async () => {
  const tmpStream = path.join(testData, 'swarm-run-stream.json');
  const seenPrompts = [];
  const orchestrator = new SwarmOrchestrator({
    streamFile: tmpStream,
    aiFn: async (_system, prompt) => {
      seenPrompts.push(prompt);
      if (prompt.startsWith('You are Scout-Alpha')) {
        return '- Memory pressure eviction race under concurrent writes';
      }
      if (prompt.startsWith('You are Forge-Vulcan')) {
        assert.ok(
          prompt.includes('Memory pressure eviction race'),
          'Forge must receive Scout reconnaissance brief',
        );
        return 'class LruCache { constructor(cap = 64) { this.cap = cap; this.map = new Map(); } }';
      }
      if (prompt.startsWith('You are Inquisitor-Omega')) {
        assert.ok(
          prompt.includes('class LruCache'),
          'Inquisitor must attack Forge concrete solution',
        );
        return '1. Guard cap <= 0 in constructor.\n2. Promote key on get() hit.';
      }
      assert.ok(prompt.startsWith('You are Arbiter-Solon'));
      assert.ok(prompt.includes('Guard cap <= 0'), 'Arbiter must incorporate Inquisitor audit');
      return 'Hardened consensus LRU cache architecture incorporating capacity validation and O(1) Map LRU promotion.';
    },
  });

  const outcome = await orchestrator.executeParallelSwarm({
    task: 'Design an ultra-low-latency in-memory cache with eviction',
    domain: 'systems_engineering',
    adversarialDepth: 'deep',
  });

  assert.equal(seenPrompts.length, 4);
  assert.equal(outcome.success, true);
  assert.ok(outcome.swarmId.startsWith('swarm-'));
  assert.ok(outcome.durationMs >= 0);
  assert.ok(outcome.consensusVerdict.length > 50);

  // Contributions from all roles present
  assert.ok(outcome.agentContributions.scout.includes('eviction race'));
  assert.ok(outcome.agentContributions.forge.includes('LruCache'));
  assert.ok(outcome.agentContributions.inquisitor.includes('Guard cap'));
  assert.ok(outcome.agentContributions.arbiter.includes('Hardened consensus'));

  // Stream logged event
  const entries = JSON.parse(fs.readFileSync(tmpStream, 'utf8'));
  assert.ok(entries.some((e) => e.type === 'SWARM_DISPATCHED'));
  assert.ok(entries.some((e) => e.type === 'SWARM_CONSENSUS_REACHED'));
});

test('Pillar 4 - SwarmOrchestrator: propagates real provider failure instead of fabricating consensus', async () => {
  const tmpStream = path.join(testData, 'swarm-fail-stream.json');
  const orchestrator = new SwarmOrchestrator({
    streamFile: tmpStream,
    aiFn: async () => {
      throw new Error('Upstream 503 unavailable');
    },
  });

  await assert.rejects(
    orchestrator.executeParallelSwarm({ task: 'Verify failure propagation' }),
    /Swarm Scout-Alpha failed: Upstream 503 unavailable/,
  );
});

test('Pillar 4 - SwarmOrchestrator: instance is exported and callable', () => {
  assert.ok(swarmOrchestrator);
  assert.equal(typeof swarmOrchestrator.executeParallelSwarm, 'function');
});
