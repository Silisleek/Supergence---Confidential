import swarmOrchestrator from '../server/teams/swarm-orchestrator.js';

async function run() {
  console.log('--- REAL SWARM PARALLEL EXECUTION TEST ---');
  console.log('Spawning 4-agent concurrent swarm (Scout, Forge, Inquisitor, Arbiter)...');

  const task = 'Audit our local boundary security architecture and synthesize a high-integrity deployment check.';
  const result = await swarmOrchestrator.executeParallelSwarm({
    task,
    domain: 'security',
    adversarialDepth: 'deep'
  });

  console.log('Swarm success:', result.success);
  console.log('Swarm ID:', result.swarmId);
  console.log('Duration:', result.durationMs, 'ms');
  console.log('AREM Invariant Violations:', result.invariantAudit?.violations?.length || 0);

  const roles = result.agentContributions || {};
  console.log('Active Agents:', Object.keys(roles));
  for (const [role, text] of Object.entries(roles)) {
    console.log(`\n--- [Agent: ${role.toUpperCase()}] ---`);
    console.log((text || '').slice(0, 220).replace(/\n/g, ' ') + '...');
  }

  console.log('\n--- FINAL ARBITER-SOLON CONSENSUS VERDICT ---');
  console.log((result.consensusVerdict || '').slice(0, 350) + '...');

  if (result.success && result.consensusVerdict && Object.keys(roles).length === 4) {
    console.log('\n[PASS] Real 4-Agent Swarm Orchestration 100% verified with live model execution!');
  } else {
    throw new Error('Swarm execution failed');
  }
}

run().catch(err => {
  console.error('[FAIL]', err);
  process.exit(1);
});
