/** Positions, desks, and paths for the studio. No rendering and no invented activity. */

export const DESKS = [
  {
    id: 'code',
    label: 'Code',
    detail: 'Build and change the project',
    x: -5.15,
    z: -3.55,
    facing: 0,
    match: /code|engineer|develop|software|program|implement|neural|machine|architect/i,
  },
  {
    id: 'research',
    label: 'Research',
    detail: 'Read, compare, and gather',
    x: 0,
    z: -3.85,
    facing: 0,
    match: /research|science|analy|study|investigat|math|bio|genom|pharmac|physic|financial|quant/i,
  },
  {
    id: 'memory',
    label: 'Memory',
    detail: 'Keep and retrieve what the team knows',
    x: 5.15,
    z: -3.55,
    facing: 0,
    match: /memory|archiv|recall|librarian|knowledge/i,
  },
  {
    id: 'design',
    label: 'Design',
    detail: 'Shape what people see and use',
    x: -5.15,
    z: 3.45,
    facing: Math.PI,
    match: /design|visual|interface|creative|brand/i,
  },
  {
    id: 'operations',
    label: 'Operations',
    detail: 'Run, watch, and repair the system',
    x: 5.15,
    z: 3.45,
    facing: Math.PI,
    match: /ops|operat|infra|security|sre|deploy|monitor|telemetry|health|process|execution|hardware|circuit/i,
  },
  {
    id: 'conversation',
    label: 'Conversation',
    detail: 'Talk with people and the rest of the team',
    x: 0,
    z: 3.75,
    facing: Math.PI,
    match: /chat|writer|language|conversation|editor|general|reason|epistem|cognit/i,
  },
];

export const ROOM = { minX: -7.2, maxX: 7.2, minZ: -5.15, maxZ: 5.15, cell: 0.42 };

const HALF = { x: 0.92, z: 0.42, pad: 0.2 };
const WALK_SPEED = 1.7;

export function deskObstacles() {
  return DESKS.map((desk) => {
    const hx = HALF.x + HALF.pad;
    const hz = HALF.z + HALF.pad;
    const c = Math.abs(Math.cos(desk.facing));
    const s = Math.abs(Math.sin(desk.facing));
    return {
      minX: desk.x - (hx * c + hz * s),
      maxX: desk.x + (hx * c + hz * s),
      minZ: desk.z - (hx * s + hz * c),
      maxZ: desk.z + (hx * s + hz * c),
    };
  });
}

export function blocked(x, z, obstacles = deskObstacles()) {
  if (x <= ROOM.minX || x >= ROOM.maxX || z <= ROOM.minZ || z >= ROOM.maxZ) return true;
  return obstacles.some((box) => x > box.minX && x < box.maxX && z > box.minZ && z < box.maxZ);
}

export function nearestOpen(x, z, obstacles) {
  if (!blocked(x, z, obstacles)) return { x, z };
  for (let radius = 1; radius <= 10; radius += 1) {
    for (let step = 0; step < 20; step += 1) {
      const angle = (step / 20) * Math.PI * 2;
      const point = {
        x: x + Math.cos(angle) * radius * ROOM.cell,
        z: z + Math.sin(angle) * radius * ROOM.cell,
      };
      if (!blocked(point.x, point.z, obstacles)) return point;
    }
  }
  return { x: 0, z: 0 };
}

export function homePoint(desk, index) {
  const side = index === 0 ? 0 : Math.ceil(index / 2) * 0.74 * (index % 2 === 0 ? 1 : -1);
  const distance = 1.18;
  return {
    x: desk.x + Math.sin(desk.facing) * distance + Math.cos(desk.facing) * side,
    z: desk.z + Math.cos(desk.facing) * distance - Math.sin(desk.facing) * side,
  };
}

export function assignDesks(people, saved = {}) {
  const counts = Object.fromEntries(DESKS.map((desk) => [desk.id, 0]));
  const result = {};
  const pending = [];
  for (const person of people) {
    const chosen = saved[person.id];
    if (chosen && DESKS.some((desk) => desk.id === chosen)) {
      result[person.id] = chosen;
      counts[chosen] += 1;
    } else pending.push(person);
  }
  for (const person of pending) {
    const text = `${person.role || ''} ${person.domain || ''} ${person.name || ''}`;
    const matches = DESKS.filter((desk) => desk.match.test(text));
    const pool = (matches.length ? matches : DESKS).slice().sort((a, b) => {
      return counts[a.id] - counts[b.id] || DESKS.indexOf(a) - DESKS.indexOf(b);
    });
    result[person.id] = pool[0].id;
    counts[pool[0].id] += 1;
  }
  return result;
}

function cellOf(x, z) {
  return {
    ix: Math.round((x - ROOM.minX) / ROOM.cell),
    iz: Math.round((z - ROOM.minZ) / ROOM.cell),
  };
}

function worldOf(ix, iz) {
  return { x: ROOM.minX + ix * ROOM.cell, z: ROOM.minZ + iz * ROOM.cell };
}

export function planPath(from, to, obstacles) {
  const goal = nearestOpen(to.x, to.z, obstacles);
  const startPoint = nearestOpen(from.x, from.z, obstacles);
  const start = cellOf(startPoint.x, startPoint.z);
  const end = cellOf(goal.x, goal.z);
  const cols = Math.round((ROOM.maxX - ROOM.minX) / ROOM.cell);
  const rows = Math.round((ROOM.maxZ - ROOM.minZ) / ROOM.cell);
  const inside = (ix, iz) => ix >= 0 && iz >= 0 && ix <= cols && iz <= rows;
  const open = (ix, iz) => {
    if (!inside(ix, iz)) return false;
    const point = worldOf(ix, iz);
    return !blocked(point.x, point.z, obstacles);
  };
  if (!open(start.ix, start.iz) || !open(end.ix, end.iz)) return [];
  if (start.ix === end.ix && start.iz === end.iz) return [goal];

  const key = (ix, iz) => `${ix},${iz}`;
  const openSet = [start];
  const came = new Map();
  const score = new Map([[key(start.ix, start.iz), 0]]);
  const estimate = new Map([
    [key(start.ix, start.iz), Math.hypot(end.ix - start.ix, end.iz - start.iz)],
  ]);
  const steps = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];

  while (openSet.length) {
    openSet.sort(
      (a, b) => estimate.get(key(a.ix, a.iz)) - estimate.get(key(b.ix, b.iz)),
    );
    const current = openSet.shift();
    if (current.ix === end.ix && current.iz === end.iz) {
      const path = [goal];
      let cursor = key(current.ix, current.iz);
      while (came.has(cursor)) {
        const previous = came.get(cursor);
        if (previous.ix === start.ix && previous.iz === start.iz) break;
        path.push(worldOf(previous.ix, previous.iz));
        cursor = key(previous.ix, previous.iz);
      }
      path.reverse();
      return path;
    }
    for (const [dx, dz] of steps) {
      const ix = current.ix + dx;
      const iz = current.iz + dz;
      if (!open(ix, iz)) continue;
      if (dx !== 0 && dz !== 0 && (!open(current.ix + dx, current.iz) || !open(current.ix, current.iz + dz)))
        continue;
      const nextKey = key(ix, iz);
      const cost = score.get(key(current.ix, current.iz)) + Math.hypot(dx, dz);
      if (cost >= (score.get(nextKey) ?? Infinity)) continue;
      came.set(nextKey, current);
      score.set(nextKey, cost);
      estimate.set(nextKey, cost + Math.hypot(end.ix - ix, end.iz - iz));
      if (!openSet.some((item) => item.ix === ix && item.iz === iz)) openSet.push({ ix, iz });
    }
  }
  return [];
}

function find(world, id) {
  return world.occupants.find((person) => person.id === id) || null;
}

function slotIndex(world, person) {
  return world.occupants
    .filter((other) => other.deskId === person.deskId)
    .sort((a, b) => a.id.localeCompare(b.id))
    .findIndex((other) => other.id === person.id);
}

function standOff(from, target, obstacles) {
  const dx = from.x - target.x;
  const dz = from.z - target.z;
  const length = Math.hypot(dx, dz) || 1;
  return nearestOpen(target.x + (dx / length) * 0.95, target.z + (dz / length) * 0.95, obstacles);
}

function setPath(world, person, point) {
  person.goal = point;
  person.path = planPath(person, point, world.obstacles);
  person.state = 'walking';
  person.partnerId = null;
}

export function createWorld(people, saved = {}) {
  const assigned = assignDesks(people, saved.desks || {});
  const obstacles = deskObstacles();
  const groups = new Map();
  for (const person of people) {
    const deskId = assigned[person.id];
    if (!groups.has(deskId)) groups.set(deskId, []);
    groups.get(deskId).push(person);
  }
  const occupants = [];
  for (const [deskId, group] of groups) {
    const desk = DESKS.find((item) => item.id === deskId);
    group.sort((a, b) => String(a.id).localeCompare(String(b.id)));
    group.forEach((person, index) => {
      const spot = nearestOpen(homePoint(desk, index).x, homePoint(desk, index).z, obstacles);
      const stored = saved.positions?.[person.id];
      const point =
        stored && Number.isFinite(stored.x) && !blocked(stored.x, stored.z, obstacles)
          ? { x: stored.x, z: stored.z }
          : spot;
      occupants.push({
        id: String(person.id),
        name: person.name || String(person.id),
        role: person.role || 'Specialist',
        domain: person.domain || '',
        status: person.status || '',
        color: person.color || '',
        x: point.x,
        z: point.z,
        heading: desk.facing + Math.PI,
        deskId,
        state: 'idle',
        path: [],
        intent: null,
        partnerId: null,
        goal: { ...point },
        seen: [],
        replanAt: 0,
      });
    });
  }
  return { occupants, obstacles, time: 0, snap: false, pending: [] };
}

export function syncPeople(world, people, saved = {}) {
  const ids = new Set(people.map((person) => String(person.id)));
  for (const person of world.occupants) {
    if (person.partnerId && !ids.has(person.partnerId)) person.partnerId = null;
    if (person.intent?.targetId && !ids.has(person.intent.targetId)) person.intent = null;
  }
  world.occupants = world.occupants.filter((person) => ids.has(person.id));
  const present = new Set(world.occupants.map((person) => person.id));
  const arrivals = people.filter((person) => !present.has(String(person.id)));
  if (arrivals.length) world.occupants.push(...createWorld(arrivals, saved).occupants);
  for (const person of people) {
    const occupant = find(world, String(person.id));
    if (!occupant) continue;
    occupant.name = person.name || occupant.name;
    occupant.role = person.role || occupant.role;
    occupant.domain = person.domain || '';
    occupant.status = person.status || '';
    if (person.color) occupant.color = person.color;
  }
}

export function sense(world) {
  for (const person of world.occupants) {
    person.seen = world.occupants
      .filter((other) => other.id !== person.id)
      .map((other) => ({
        id: other.id,
        name: other.name,
        x: other.x,
        z: other.z,
        deskId: other.deskId,
        state: other.state,
        distance: Math.hypot(other.x - person.x, other.z - person.z),
        place: placeName(other, world),
      }))
      .sort((a, b) => a.distance - b.distance);
  }
}

export function placeName(person, world) {
  if (person.state === 'talking') {
    const other = find(world, person.partnerId);
    return other ? `With ${other.name}` : 'In conversation';
  }
  if (person.state === 'walking' && person.intent?.type === 'agent') {
    const other = find(world, person.intent.targetId);
    return other ? `Walking to ${other.name}` : 'Walking across the room';
  }
  if (person.state === 'walking' && person.intent?.type === 'desk') {
    const desk = DESKS.find((item) => item.id === person.intent.deskId);
    return desk ? `Walking to ${desk.label}` : 'Walking across the room';
  }
  if (person.state === 'walking') return 'Crossing the room';
  const desk = DESKS.find((item) => item.id === person.deskId);
  if (!desk) return 'In the room';
  const spot = homePoint(desk, Math.max(0, slotIndex(world, person)));
  if (Math.hypot(person.x - spot.x, person.z - spot.z) < 0.55) return `At ${desk.label}`;
  return 'In the room';
}

function finish(world, person, events) {
  const intent = person.intent;
  person.path = [];
  person.state = 'idle';
  if (!intent) return;
  if (intent.type === 'desk') {
    person.deskId = intent.deskId;
    person.heading =
      (DESKS.find((desk) => desk.id === intent.deskId)?.facing ?? 0) + Math.PI;
  }
  if (intent.type === 'agent') {
    const target = find(world, intent.targetId);
    person.partnerId = intent.targetId;
    person.state = 'talking';
    if (target) {
      person.heading = Math.atan2(target.x - person.x, target.z - person.z);
      if (target.state === 'idle' || target.state === 'talking') {
        target.partnerId = person.id;
        target.state = 'talking';
        target.heading = Math.atan2(person.x - target.x, person.z - target.z);
      }
    }
  }
  if (!intent.delivered && (intent.message || intent.type === 'agent')) {
    intent.delivered = true;
    events.push({
      type: 'met',
      id: person.id,
      targetId: intent.type === 'agent' ? intent.targetId : person.id,
      deskId: intent.type === 'desk' ? intent.deskId : person.deskId,
      message: intent.message || '',
      kind: intent.type,
    });
  }
  if (intent.type !== 'agent') person.intent = null;
}

export function step(world, dt) {
  const events = world.pending.splice(0);
  const elapsed = Math.max(0, Math.min(dt, 0.05));
  world.time += elapsed;
  for (const person of world.occupants) {
    if (person.intent?.type === 'agent' && person.state === 'walking') {
      const target = find(world, person.intent.targetId);
      const aim = person.intent.aim;
      if (target && aim && world.time >= person.replanAt) {
        if (Math.hypot(target.x - aim.x, target.z - aim.z) > 0.55) {
          person.intent.aim = { x: target.x, z: target.z };
          const spot = standOff(person, target, world.obstacles);
          person.goal = spot;
          person.path = planPath(person, spot, world.obstacles);
          person.replanAt = world.time + 0.35;
        }
      }
    }
    if (!person.path.length) continue;
    if (world.snap) {
      const end = person.path[person.path.length - 1];
      person.x = end.x;
      person.z = end.z;
      person.path = [];
      finish(world, person, events);
      continue;
    }
    const next = person.path[0];
    const dx = next.x - person.x;
    const dz = next.z - person.z;
    const distance = Math.hypot(dx, dz);
    const travel = WALK_SPEED * elapsed;
    if (distance <= travel || distance === 0) {
      person.x = next.x;
      person.z = next.z;
      person.path.shift();
      if (!person.path.length) finish(world, person, events);
    } else {
      person.x += (dx / distance) * travel;
      person.z += (dz / distance) * travel;
      person.heading = Math.atan2(dx, dz);
      person.state = 'walking';
    }
  }
  return events;
}

export function goToPoint(world, id, x, z) {
  const person = find(world, id);
  if (!person) return false;
  clearPair(world, person);
  person.intent = { type: 'point', message: '', delivered: true };
  setPath(world, person, nearestOpen(x, z, world.obstacles));
  return true;
}

export function goToDesk(world, id, deskId, message = '') {
  const person = find(world, id);
  const desk = DESKS.find((item) => item.id === deskId);
  if (!person || !desk) return false;
  clearPair(world, person);
  person.intent = { type: 'desk', deskId, message: String(message || ''), delivered: !message };
  const index =
    person.deskId === deskId
      ? Math.max(0, slotIndex(world, person))
      : world.occupants.filter((other) => other.deskId === deskId).length;
  setPath(
    world,
    person,
    nearestOpen(homePoint(desk, index).x, homePoint(desk, index).z, world.obstacles),
  );
  return true;
}

export function goToAgent(world, id, targetId, message = '') {
  const person = find(world, id);
  const target = find(world, targetId);
  if (!person || !target || person.id === target.id) return false;
  clearPair(world, person);
  const spot = standOff(person, target, world.obstacles);
  person.intent = {
    type: 'agent',
    targetId,
    message: String(message || ''),
    delivered: false,
    aim: { x: target.x, z: target.z },
  };
  person.replanAt = world.time + 0.35;
  setPath(world, person, spot);
  if (!person.path.length) {
    person.x = spot.x;
    person.z = spot.z;
    finish(world, person, world.pending);
  }
  return true;
}

function clearPair(world, person) {
  for (const other of world.occupants) {
    if (other.partnerId === person.id) {
      other.partnerId = null;
      if (other.state === 'talking') other.state = 'idle';
    }
  }
  person.partnerId = null;
}

export function sendHome(world, id) {
  const person = find(world, id);
  if (!person) return false;
  return goToDesk(world, id, person.deskId);
}
