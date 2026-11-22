import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DESKS,
  assignDesks,
  blocked,
  createWorld,
  deskObstacles,
  goToAgent,
  goToDesk,
  homePoint,
  planPath,
  sense,
  step,
} from '../../client/scripts/spatial-room-sim.js';

test('roles land at different desks and every home spot is walkable', () => {
  const assigned = assignDesks([
    { id: 'ada', name: 'Ada', role: 'Code engineer' },
    { id: 'kai', name: 'Kai', role: 'Memory archivist' },
    { id: 'noor', name: 'Noor', role: 'Design lead' },
  ]);
  assert.equal(assigned.ada, 'code');
  assert.equal(assigned.kai, 'memory');
  assert.equal(assigned.noor, 'design');
  const obstacles = deskObstacles();
  for (const desk of DESKS) {
    const spot = homePoint(desk, 0);
    assert.equal(blocked(spot.x, spot.z, obstacles), false, desk.id);
  }
});

test('a path across a desk goes around it', () => {
  const obstacles = deskObstacles();
  const path = planPath({ x: -6.7, z: -3.55 }, { x: -3.4, z: -3.55 }, obstacles);
  assert.ok(path.length > 1);
  for (const point of path) assert.equal(blocked(point.x, point.z, obstacles), false);
  assert.ok(path.some((point) => Math.abs(point.z + 3.55) > 0.7));
});

test('people see each other from their real positions', () => {
  const world = createWorld([
    { id: 'ada', name: 'Ada', role: 'Code engineer' },
    { id: 'kai', name: 'Kai', role: 'Memory archivist' },
  ]);
  sense(world);
  const ada = world.occupants.find((person) => person.id === 'ada');
  const kai = world.occupants.find((person) => person.id === 'kai');
  const seen = ada.seen.find((other) => other.id === 'kai');
  assert.equal(seen.x, kai.x);
  assert.equal(seen.z, kai.z);
  assert.ok(Math.abs(seen.distance - Math.hypot(kai.x - ada.x, kai.z - ada.z)) < 1e-6);
});

test('an agent walks to where the other agent is, then follows if they move', () => {
  const world = createWorld([
    { id: 'ada', name: 'Ada', role: 'Code engineer' },
    { id: 'kai', name: 'Kai', role: 'Memory archivist' },
  ]);
  const ada = world.occupants.find((person) => person.id === 'ada');
  const kai = world.occupants.find((person) => person.id === 'kai');
  assert.equal(goToAgent(world, 'ada', 'kai', 'Come look at this'), true);
  const first = { ...ada.goal };
  kai.x += 2;
  world.time = 1;
  ada.replanAt = 0;
  step(world, 0.016);
  assert.ok(Math.hypot(ada.goal.x - first.x, ada.goal.z - first.z) > 0.5);

  world.snap = true;
  const events = step(world, 0.016);
  assert.equal(ada.state, 'talking');
  assert.equal(ada.partnerId, 'kai');
  assert.equal(events[0].targetId, 'kai');
  assert.equal(events[0].message, 'Come look at this');
  assert.ok(Math.hypot(ada.x - kai.x, ada.z - kai.z) < 1.4);
});

test('sending someone to a desk keeps them on a walkable spot', () => {
  const world = createWorld([
    { id: 'ada', name: 'Ada', role: 'Code engineer' },
    { id: 'kai', name: 'Kai', role: 'Memory archivist' },
  ]);
  goToDesk(world, 'ada', 'research', 'Read the notes');
  world.snap = true;
  const events = step(world, 0.016);
  const ada = world.occupants.find((person) => person.id === 'ada');
  assert.equal(ada.deskId, 'research');
  assert.equal(blocked(ada.x, ada.z, world.obstacles), false);
  assert.equal(events[0].message, 'Read the notes');
  assert.equal(events[0].kind, 'desk');
});
