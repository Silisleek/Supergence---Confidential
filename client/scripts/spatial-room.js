import * as THREE from 'three';
import {
  DESKS,
  blocked,
  createWorld,
  goToAgent,
  goToDesk,
  goToPoint,
  nearestOpen,
  placeName,
  sense,
  step,
  syncPeople,
} from './spatial-room-sim.js';

const STORAGE_KEY = 'sis-studio-room';

function readStore() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeStore(patch) {
  const next = { ...readStore(), ...patch };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* The room still runs when storage is blocked. */
  }
  return next;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function cssColor(name, fallback) {
  const value = getComputedStyle(document.body).getPropertyValue(name).trim();
  try {
    return new THREE.Color(value || fallback);
  } catch {
    return new THREE.Color(fallback);
  }
}

function faceColor(person) {
  if (person.color) {
    try {
      return new THREE.Color(person.color);
    } catch {
      /* Use the studio palette below. */
    }
  }
  const palette = ['#9a8f86', '#6f8f86', '#8d7d6b', '#7d8794', '#6e8478', '#8a7968'];
  let hash = 0;
  for (const char of person.id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return new THREE.Color(palette[hash % palette.length]);
}

function statusLine(person) {
  if (person.status === 'RUNNING') return 'Working';
  if (person.status === 'ERROR') return 'Last request failed';
  return 'Available';
}

async function loadTeam() {
  const response = await fetch('/api/agents/team', { signal: AbortSignal.timeout(12000) });
  const type = response.headers.get('content-type') || '';
  if (!type.includes('json')) {
    throw new Error('The team list is unavailable. Restart Supergence, then open the studio again.');
  }
  const data = await response.json();
  if (!response.ok || data.success === false) {
    throw new Error(data.error || 'The team list could not be loaded.');
  }
  const profiles = window.SupergenceProfiles?.list?.() || [];
  return (Array.isArray(data.agents) ? data.agents : [])
    .filter((agent) => agent && agent.id)
    .map((agent) => {
      const profile = profiles.find((item) => item.id === agent.id);
      return {
        id: String(agent.id),
        name: profile?.name || agent.name || String(agent.id),
        role: agent.role || profile?.specialtyName || profile?.role || 'Specialist',
        domain: agent.domain || '',
        status: agent.status || '',
        color: agent.color || profile?.mascotColor || '',
      };
    });
}

function buildStudio(scene, accent) {
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(16.4, 0.16, 12.4),
    new THREE.MeshStandardMaterial({ color: 0x3a414c, roughness: 0.9, metalness: 0.02 }),
  );
  floor.position.y = -0.08;
  floor.receiveShadow = true;
  scene.add(floor);

  const rug = new THREE.Mesh(
    new THREE.CircleGeometry(1.7, 40),
    new THREE.MeshStandardMaterial({ color: 0x3a2c24, roughness: 1 }),
  );
  rug.rotation.x = -Math.PI / 2;
  rug.position.y = 0.012;
  rug.receiveShadow = true;
  scene.add(rug);

  const wallMaterial = new THREE.MeshStandardMaterial({ color: 0x4a5362, roughness: 0.92 });
  const wall = (width, height, depth, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), wallMaterial);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };
  wall(16.6, 3.15, 0.18, 0, 1.57, -6.05);
  wall(7.2, 3.15, 0.18, -4.55, 1.57, 6.05);
  wall(7.2, 3.15, 0.18, 4.55, 1.57, 6.05);
  wall(0.18, 3.15, 12.2, -8.15, 1.57, 0);
  wall(0.18, 3.15, 12.2, 8.15, 1.57, 0);
  wall(2.1, 2.15, 0.18, 0, 2.05, 6.05);
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(16.4, 12.2),
    new THREE.MeshStandardMaterial({ color: 0x2c3340, roughness: 1 }),
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = 3.14;
  scene.add(ceiling);

  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 1.35),
    new THREE.MeshStandardMaterial({
      color: 0x8ea0ae,
      roughness: 0.18,
      metalness: 0.04,
      emissive: 0x8ea8b8,
      emissiveIntensity: 0.55,
    }),
  );
  glass.position.set(0, 1.85, -5.9);
  scene.add(glass);

  const wood = new THREE.MeshStandardMaterial({ color: 0x6d4c34, roughness: 0.72 });
  const top = new THREE.MeshStandardMaterial({ color: 0x7c5840, roughness: 0.58 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x2a2e33, roughness: 0.4, metalness: 0.5 });
  const screen = new THREE.MeshStandardMaterial({
    color: 0x101418,
    roughness: 0.35,
    emissive: accent.clone().multiplyScalar(0.18),
    emissiveIntensity: 0.6,
  });
  const leg = new THREE.BoxGeometry(0.07, 0.74, 0.07);
  const desks = new Map();

  for (const desk of DESKS) {
    const group = new THREE.Group();
    group.position.set(desk.x, 0, desk.z);
    group.rotation.y = desk.facing;
    const surface = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.07, 0.84), top);
    surface.position.y = 0.76;
    surface.castShadow = true;
    surface.receiveShadow = true;
    surface.userData = { kind: 'desk', id: desk.id };
    group.add(surface);
    for (const [x, z] of [
      [-0.82, -0.32],
      [0.82, -0.32],
      [-0.82, 0.32],
      [0.82, 0.32],
    ]) {
      const post = new THREE.Mesh(leg, wood);
      post.position.set(x, 0.37, z);
      post.castShadow = true;
      group.add(post);
    }
    const display = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.38, 0.035), screen);
    display.position.set(0, 1.08, -0.28);
    display.castShadow = true;
    group.add(display);
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.06), metal);
    stand.position.set(0, 0.86, -0.28);
    group.add(stand);
    const chair = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.42), wood);
    seat.position.y = 0.46;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.05), wood);
    back.position.set(0, 0.7, -0.18);
    chair.add(seat, back);
    chair.position.set(0, 0, 0.95);
    group.add(chair);
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.05, 12, 10),
      new THREE.MeshStandardMaterial({
        color: accent,
        emissive: accent,
        emissiveIntensity: 0.85,
        roughness: 0.4,
      }),
    );
    bulb.position.set(0.7, 1.18, -0.2);
    group.add(bulb);
    const lamp = new THREE.PointLight(accent, 6, 4.5, 2);
    lamp.position.copy(bulb.position);
    group.add(lamp);
    const plaque = deskPlaque(desk.label);
    plaque.position.set(0, 0.68, 0.43);
    group.add(plaque);
    scene.add(group);
    desks.set(desk.id, group);
  }
  return desks;
}

function deskPlaque(label) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const context = canvas.getContext('2d');
  context.fillStyle = '#1a1613';
  context.fillRect(0, 0, 256, 64);
  context.fillStyle = '#f4f1ea';
  context.font = '600 28px Manrope, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(label, 128, 34);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(
    new THREE.PlaneGeometry(0.48, 0.12),
    new THREE.MeshBasicMaterial({ map: texture }),
  );
}

function buildPerson(person) {
  const group = new THREE.Group();
  group.userData = { kind: 'agent', id: person.id };
  const color = faceColor(person);
  const cloth = new THREE.MeshStandardMaterial({ color, roughness: 0.78 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xd7c4b0, roughness: 0.7 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.42, 4, 10), cloth);
  body.position.y = 0.78;
  body.castShadow = true;
  body.userData = group.userData;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), skin);
  head.position.y = 1.18;
  head.castShadow = true;
  head.userData = group.userData;
  group.add(body, head);
  group.userData.body = body;
  return group;
}

function mount() {
  const root = element('section', 'spatial-room');
  root.id = 'spatialRoom';
  root.hidden = true;
  root.setAttribute('aria-label', 'Studio');

  const canvas = document.createElement('canvas');
  canvas.className = 'spatial-room-canvas';
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', 'Studio floor. Drag to look. Use WASD to walk.');

  const bar = element('div', 'spatial-room-bar');
  const title = element('div', 'spatial-room-title');
  title.append(element('h2', '', 'Studio'), element('p', '', 'The team shares one room.'));
  const modes = element('div', 'spatial-room-modes');
  const walkButton = element('button', 'spatial-room-mode', 'Walk');
  const overviewButton = element('button', 'spatial-room-mode is-on', 'Overview');
  walkButton.type = 'button';
  overviewButton.type = 'button';
  walkButton.setAttribute('aria-pressed', 'false');
  overviewButton.setAttribute('aria-pressed', 'true');
  modes.append(walkButton, overviewButton);
  const closeButton = element('button', 'spatial-room-close', 'Close');
  closeButton.type = 'button';
  bar.append(title, modes, closeButton);

  const dock = element('aside', 'spatial-room-dock');
  const status = element('p', 'spatial-room-status', 'Loading the team');
  status.setAttribute('role', 'status');
  const peopleWrap = element('div', 'spatial-room-block');
  peopleWrap.append(element('h3', '', 'In the room'));
  const peopleList = element('div', 'spatial-room-people');
  peopleWrap.append(peopleList);
  const selectedWrap = element('div', 'spatial-room-block');
  selectedWrap.append(element('h3', '', 'Selected'));
  const selectedName = element('p', 'spatial-room-selected', 'Select someone on the floor or in the list.');
  const selectedPlace = element('p', 'spatial-room-place', '');
  const seen = element('ul', 'spatial-room-seen');
  seen.setAttribute('aria-label', 'Where the selected person can see the others');
  const actions = element('div', 'spatial-room-actions');
  const callButton = element('button', 'spatial-room-action', 'Call to where I stand');
  const homeButton = element('button', 'spatial-room-action', 'Send back to their desk');
  callButton.type = 'button';
  homeButton.type = 'button';
  actions.append(callButton, homeButton);
  const talk = element('form', 'spatial-room-talk');
  const targetLabel = element('label', '', 'Walk over to');
  const targetSelect = document.createElement('select');
  targetSelect.setAttribute('aria-label', 'Person to walk to');
  targetLabel.append(targetSelect);
  const lineLabel = element('label', '', 'Say');
  const line = document.createElement('textarea');
  line.rows = 3;
  line.maxLength = 4000;
  line.placeholder = 'What should they say when they arrive?';
  line.setAttribute('aria-label', 'What to say on arrival');
  lineLabel.append(line);
  const returnLabel = element('label', 'spatial-room-check');
  const returnBox = document.createElement('input');
  returnBox.type = 'checkbox';
  returnBox.checked = true;
  returnLabel.append(returnBox, document.createTextNode('Return to their desk after'));
  const sendTalk = element('button', 'spatial-room-action', 'Walk over and talk');
  sendTalk.type = 'submit';
  talk.append(targetLabel, lineLabel, returnLabel, sendTalk);
  selectedWrap.append(selectedName, selectedPlace, seen, actions, talk);

  const deskWrap = element('div', 'spatial-room-block');
  deskWrap.append(element('h3', '', 'Desks'));
  const deskList = element('div', 'spatial-room-desks');
  const notes = readStore().notes || {};
  for (const desk of DESKS) {
    const card = element('article', 'spatial-room-desk');
    card.dataset.desk = desk.id;
    card.append(element('h4', '', desk.label), element('p', 'spatial-room-desk-detail', desk.detail));
    const who = element('p', 'spatial-room-desk-who', 'Empty');
    who.dataset.deskWho = desk.id;
    const noteLabel = element('label', '', 'Work on this desk');
    const note = document.createElement('textarea');
    note.rows = 2;
    note.maxLength = 2000;
    note.value = typeof notes[desk.id] === 'string' ? notes[desk.id] : '';
    note.setAttribute('aria-label', `Work on the ${desk.label} desk`);
    noteLabel.append(note);
    const sendDesk = element('button', 'spatial-room-action', 'Send the selected person here');
    sendDesk.type = 'button';
    sendDesk.dataset.sendDesk = desk.id;
    card.append(who, noteLabel, sendDesk);
    deskList.append(card);
    note.addEventListener('input', () => {
      const stored = readStore().notes || {};
      stored[desk.id] = note.value;
      writeStore({ notes: stored });
    });
  }
  deskWrap.append(deskList);

  const logWrap = element('div', 'spatial-room-block');
  logWrap.append(element('h3', '', 'Meetings'));
  const log = element('div', 'spatial-room-log');
  log.setAttribute('role', 'log');
  log.append(element('p', 'spatial-room-empty', 'No one has walked over to anyone yet.'));
  logWrap.append(log);
  dock.append(status, peopleWrap, selectedWrap, deskWrap, logWrap);

  const hint = element(
    'p',
    'spatial-room-hint',
    'Drag to look. WASD to walk. Click the floor to send the selected person.',
  );
  root.append(canvas, bar, dock, hint);
  document.body.append(root);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setClearColor(cssColor('--sg-void', '#050608'), 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(cssColor('--sg-page', '#12151c'), 16, 36);
  const camera = new THREE.PerspectiveCamera(52, 1, 0.08, 40);
  const hemi = new THREE.HemisphereLight(0xd5dde6, 0x3a342c, 1.65);
  const sun = new THREE.DirectionalLight(0xfff6ea, 3.1);
  sun.position.set(4.5, 7.2, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 18;
  sun.shadow.camera.left = -10;
  sun.shadow.camera.right = 10;
  sun.shadow.camera.top = 10;
  sun.shadow.camera.bottom = -10;
  const windowLight = new THREE.DirectionalLight(0xd7e4ee, 1.35);
  windowLight.position.set(0, 2.4, -4);
  scene.add(hemi, sun, windowLight);
  const accent = cssColor('--sg-accent', '#06b6d4');
  buildStudio(scene, accent);

  const figures = new Map();
  const labelLayer = element('div', 'spatial-room-labels');
  root.append(labelLayer);
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const look = { yaw: 0, pitch: -0.12 };
  const orbit = { theta: 0.62, phi: 0.78, radius: 17.5 };
  const walkPose = { x: 0, y: 1.62, z: 5.05 };
  const keys = new Set();
  let world = createWorld([]);
  let mode = 'overview';
  let selectedId = '';
  let open = false;
  let frameId = 0;
  let last = 0;
  let poll = 0;
  let rosterKey = '';
  let talking = false;
  const clock = { reduce: window.matchMedia('(prefers-reduced-motion: reduce)').matches };

  function resize() {
    const width = root.clientWidth;
    const height = root.clientHeight;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }

  function applyCamera() {
    if (mode === 'overview') {
      const flat = orbit.radius * Math.cos(orbit.phi);
      camera.position.set(
        Math.sin(orbit.theta) * flat,
        orbit.radius * Math.sin(orbit.phi),
        Math.cos(orbit.theta) * flat,
      );
      camera.lookAt(0, 0.7, 0);
      camera.rotation.order = 'XYZ';
      return;
    }
    camera.position.set(walkPose.x, walkPose.y, walkPose.z);
    camera.rotation.order = 'YXZ';
    camera.rotation.y = look.yaw;
    camera.rotation.x = look.pitch;
    camera.rotation.z = 0;
  }

  function setMode(next) {
    if (next === mode) return;
    if (mode === 'walk') {
      walkPose.x = camera.position.x;
      walkPose.z = camera.position.z;
    }
    mode = next;
    walkButton.classList.toggle('is-on', mode === 'walk');
    overviewButton.classList.toggle('is-on', mode === 'overview');
    walkButton.setAttribute('aria-pressed', String(mode === 'walk'));
    overviewButton.setAttribute('aria-pressed', String(mode === 'overview'));
    applyCamera();
  }

  function remember() {
    const desks = {};
    const positions = {};
    for (const person of world.occupants) {
      desks[person.id] = person.deskId;
      positions[person.id] = { x: person.x, z: person.z };
    }
    writeStore({ desks, positions });
  }

  function ensureFigure(person) {
    let figure = figures.get(person.id);
    if (!figure) {
      figure = buildPerson(person);
      figure.position.set(person.x, 0, person.z);
      figures.set(person.id, figure);
      scene.add(figure);
      const label = element('span', 'spatial-room-label', person.name);
      label.dataset.agentLabel = person.id;
      labelLayer.append(label);
    }
    figure.userData.body.material.color.copy(faceColor(person));
    const label = labelLayer.querySelector(`[data-agent-label="${CSS.escape(person.id)}"]`);
    if (label && label.textContent !== person.name) label.textContent = person.name;
    return figure;
  }

  function select(id) {
    selectedId = world.occupants.some((person) => person.id === id) ? id : '';
    paintPeople();
    paintSelection();
  }

  function paintPeople() {
    const key = world.occupants.map((person) => `${person.id}:${person.name}`).join('|');
    if (key !== rosterKey) {
      rosterKey = key;
      peopleList.replaceChildren();
      if (!world.occupants.length) {
        peopleList.append(element('p', 'spatial-room-empty', 'No agents are registered yet.'));
      }
      for (const person of world.occupants) {
        const button = element('button', 'spatial-room-person');
        button.type = 'button';
        button.dataset.person = person.id;
        button.append(
          element('strong', '', person.name),
          element('span', 'spatial-room-person-role', person.role),
          element('span', 'spatial-room-person-place', ''),
        );
        button.addEventListener('click', () => select(person.id));
        peopleList.append(button);
      }
      const current = targetSelect.value;
      targetSelect.replaceChildren();
      for (const person of world.occupants) {
        const option = new Option(person.name, person.id);
        targetSelect.append(option);
      }
      if ([...targetSelect.options].some((option) => option.value === current)) {
        targetSelect.value = current;
      }
    }
    for (const person of world.occupants) {
      const button = peopleList.querySelector(`[data-person="${CSS.escape(person.id)}"]`);
      if (!button) continue;
      button.classList.toggle('is-selected', person.id === selectedId);
      button.setAttribute('aria-pressed', String(person.id === selectedId));
      const place = button.querySelector('.spatial-room-person-place');
      const text = `${placeName(person, world)} · ${statusLine(person)}`;
      if (place.textContent !== text) place.textContent = text;
    }
    paintDesks();
  }

  function paintDesks() {
    for (const desk of DESKS) {
      const who = deskList.querySelector(`[data-desk-who="${desk.id}"]`);
      const names = world.occupants
        .filter((person) => person.deskId === desk.id)
        .map((person) => person.name);
      const text = names.length ? names.join(', ') : 'Empty';
      if (who.textContent !== text) who.textContent = text;
    }
  }

  function paintSelection() {
    const person = world.occupants.find((item) => item.id === selectedId);
    callButton.disabled = !person;
    homeButton.disabled = !person;
    sendTalk.disabled = !person || talking;
    for (const button of deskList.querySelectorAll('[data-send-desk]')) button.disabled = !person;
    if (!person) {
      selectedName.textContent = 'Select someone on the floor or in the list.';
      selectedPlace.textContent = '';
      seen.replaceChildren();
      return;
    }
    selectedName.textContent = `${person.name} · ${person.role}`;
    selectedPlace.textContent = `${placeName(person, world)} · ${statusLine(person)}`;
    seen.replaceChildren();
    if (!person.seen.length) {
      seen.append(element('li', '', 'No one else is in the room.'));
      return;
    }
    for (const other of person.seen) {
      const item = element('li', '');
      const go = element('button', 'spatial-room-seen-go', 'Go');
      go.type = 'button';
      go.addEventListener('click', () => {
        targetSelect.value = other.id;
        talk.requestSubmit();
      });
      item.append(
        element(
          'span',
          '',
          `${other.name} · ${other.place} · ${other.distance.toFixed(1)} m`,
        ),
        go,
      );
      seen.append(item);
    }
  }

  function addLog(text) {
    log.querySelector('.spatial-room-empty')?.remove();
    const row = element('p', '', text);
    log.prepend(row);
    while (log.children.length > 12) log.lastChild.remove();
  }

  async function deliver(event) {
    const from = world.occupants.find((person) => person.id === event.id);
    const target = world.occupants.find((person) => person.id === event.targetId);
    if (!from) return;
    if (event.kind === 'agent' && !event.message) {
      addLog(`${from.name} reached ${target?.name || 'them'}.`);
      status.textContent = `${from.name} is with ${target?.name || 'them'}.`;
      if (returnBox.checked) goToDesk(world, from.id, from.deskId);
      return;
    }
    if (!event.message) return;
    talking = true;
    sendTalk.disabled = true;
    const addressed = event.kind === 'agent' ? target : from;
    status.textContent = event.kind === 'agent'
      ? `${from.name} is talking with ${target?.name || 'them'}.`
      : `${from.name} is at the desk.`;
    addLog(
      event.kind === 'agent'
        ? `${from.name} to ${target?.name || 'them'}: ${event.message}`
        : `${from.name} at ${DESKS.find((desk) => desk.id === event.deskId)?.label || 'the desk'}: ${event.message}`,
    );
    try {
      const message =
        event.kind === 'agent'
          ? `[From ${from.name}, standing with you in the studio]: ${event.message}`
          : `You are at the ${DESKS.find((desk) => desk.id === event.deskId)?.label || 'studio'} desk. The work on this desk: ${event.message}`;
      const response = await fetch('/api/agents/message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agentId: addressed?.id || from.id, message }),
      });
      const data = await response.json();
      if (!response.ok || data.success === false || !data.response) {
        throw new Error(data.error || 'No reply came back.');
      }
      addLog(`${addressed?.name || from.name}: ${data.response}`);
      status.textContent = `${addressed?.name || from.name} replied.`;
    } catch (error) {
      status.textContent = error.message;
      addLog(error.message);
    } finally {
      talking = false;
      if (event.kind === 'agent' && returnBox.checked && from.deskId) {
        goToDesk(world, from.id, from.deskId);
      }
      paintSelection();
    }
  }

  function moveSelected(x, z) {
    if (!selectedId) {
      status.textContent = 'Select someone before sending them across the room.';
      return;
    }
    const point = nearestOpen(x, z, world.obstacles);
    goToPoint(world, selectedId, point.x, point.z);
    status.textContent = 'On their way.';
  }

  function pick(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(scene.children, true);
    for (const hit of hits) {
      const data = hit.object.userData;
      if (data?.kind === 'agent') return { kind: 'agent', id: data.id };
      if (data?.kind === 'desk') return { kind: 'desk', id: data.id, point: hit.point };
      if (hit.object.geometry?.type === 'BoxGeometry' && hit.point.y < 0.2) {
        return { kind: 'floor', point: hit.point };
      }
    }
    const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const point = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(floorPlane, point)) return { kind: 'floor', point };
    return null;
  }

  function onCanvasClick(event) {
    const hit = pick(event.clientX, event.clientY);
    if (!hit) return;
    if (hit.kind === 'agent') {
      select(hit.id);
      return;
    }
    if (hit.kind === 'desk') {
      const card = deskList.querySelector(`[data-desk="${CSS.escape(hit.id)}"]`);
      card?.scrollIntoView({ block: 'nearest' });
      if (!selectedId) {
        status.textContent = 'Select someone to send to this desk.';
        return;
      }
      goToDesk(world, selectedId, hit.id);
      return;
    }
    if (hit.point && !blocked(hit.point.x, hit.point.z, world.obstacles)) {
      moveSelected(hit.point.x, hit.point.z);
    }
  }

  function deskNote(id) {
    const card = deskList.querySelector(`[data-desk="${CSS.escape(id)}"] textarea`);
    return card?.value.trim() || '';
  }

  function standInFront() {
    const ahead =
      mode === 'walk'
        ? {
            x: walkPose.x - Math.sin(look.yaw) * 1.15,
            z: walkPose.z - Math.cos(look.yaw) * 1.15,
          }
        : { x: 0, z: 1.4 };
    return nearestOpen(ahead.x, ahead.z, world.obstacles);
  }

  function syncLabels() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const vector = new THREE.Vector3();
    for (const person of world.occupants) {
      const label = labelLayer.querySelector(`[data-agent-label="${CSS.escape(person.id)}"]`);
      const figure = figures.get(person.id);
      if (!label || !figure) continue;
      vector.set(figure.position.x, 1.48, figure.position.z).project(camera);
      const behind = vector.z > 1;
      label.hidden = behind;
      if (behind) continue;
      label.style.left = `${(vector.x * 0.5 + 0.5) * width}px`;
      label.style.top = `${(-vector.y * 0.5 + 0.5) * height}px`;
      label.classList.toggle('is-selected', person.id === selectedId);
    }
  }

  function animate(now) {
    if (!open) return;
    frameId = requestAnimationFrame(animate);
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
    last = now;
    world.snap = clock.reduce;
    if (mode === 'walk') {
      const forward = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
      const strafe = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
      if (forward || strafe) {
        const sin = Math.sin(look.yaw);
        const cos = Math.cos(look.yaw);
        let mx = -sin * forward + cos * strafe;
        let mz = -cos * forward - sin * strafe;
        const length = Math.hypot(mx, mz) || 1;
        mx = (mx / length) * 3.1 * dt;
        mz = (mz / length) * 3.1 * dt;
        const nextX = walkPose.x + mx;
        const nextZ = walkPose.z + mz;
        if (!blocked(nextX, walkPose.z, world.obstacles)) walkPose.x = nextX;
        if (!blocked(walkPose.x, nextZ, world.obstacles)) walkPose.z = nextZ;
      }
      applyCamera();
    }
    const events = step(world, dt);
    for (const event of events) void deliver(event);
    for (const person of world.occupants) {
      const figure = ensureFigure(person);
      if (clock.reduce) {
        figure.position.set(person.x, 0, person.z);
      } else {
        figure.position.x += (person.x - figure.position.x) * Math.min(1, dt * 10);
        figure.position.z += (person.z - figure.position.z) * Math.min(1, dt * 10);
      }
      const bob = person.state === 'walking' && !clock.reduce ? Math.sin(now / 140) * 0.03 : 0;
      figure.position.y = bob;
      figure.rotation.y = person.heading;
      figure.scale.setScalar(person.id === selectedId ? 1.05 : 1);
    }
    for (const [id, figure] of figures) {
      if (!world.occupants.some((person) => person.id === id)) {
        scene.remove(figure);
        figures.delete(id);
        labelLayer.querySelector(`[data-agent-label="${CSS.escape(id)}"]`)?.remove();
      }
    }
    if (Math.floor(now / 250) !== Math.floor((now - dt * 1000) / 250)) {
      sense(world);
      paintPeople();
      paintSelection();
      remember();
    }
    syncLabels();
    renderer.render(scene, camera);
  }

  async function refreshTeam() {
    const team = await loadTeam();
    const stored = readStore();
    if (!world.occupants.length) world = createWorld(team, stored);
    else syncPeople(world, team, stored);
    if (!world.pending) world.pending = [];
    paintPeople();
    paintSelection();
    if (!team.length) {
      status.textContent = 'No agents are registered. Create one, then open the studio again.';
    } else if (/^Loading|^$/u.test(status.textContent) || status.textContent.endsWith('in the studio.')) {
      status.textContent = `${team.length} in the studio.`;
    }
  }

  function openRoom() {
    root.hidden = false;
    open = true;
    document.body.classList.add('spatial-room-open');
    document.getElementById('railStudioRoom')?.setAttribute('aria-pressed', 'true');
    resize();
    applyCamera();
    last = 0;
    cancelAnimationFrame(frameId);
    frameId = requestAnimationFrame(animate);
    status.textContent = 'Loading the team';
    refreshTeam().catch((error) => {
      status.textContent = error.message;
    });
    clearInterval(poll);
    poll = setInterval(() => {
      refreshTeam().catch((error) => {
        status.textContent = error.message;
      });
    }, 8000);
    canvas.focus();
  }

  function closeRoom() {
    open = false;
    root.hidden = true;
    document.body.classList.remove('spatial-room-open');
    document.getElementById('railStudioRoom')?.setAttribute('aria-pressed', 'false');
    cancelAnimationFrame(frameId);
    clearInterval(poll);
    remember();
  }

  let drag = null;
  canvas.addEventListener('pointerdown', (event) => {
    drag = { x: event.clientX, y: event.clientY, moved: false, id: event.pointerId };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (Math.hypot(dx, dy) > 4) drag.moved = true;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (!drag.moved) return;
    if (mode === 'walk') {
      look.yaw -= dx * 0.005;
      look.pitch = Math.max(-1.1, Math.min(0.55, look.pitch - dy * 0.004));
      applyCamera();
    } else {
      orbit.theta -= dx * 0.005;
      orbit.phi = Math.max(0.35, Math.min(1.25, orbit.phi - dy * 0.004));
      applyCamera();
    }
  });
  canvas.addEventListener('pointerup', (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    const moved = drag.moved;
    drag = null;
    if (!moved) onCanvasClick(event);
  });
  canvas.addEventListener(
    'wheel',
    (event) => {
      if (mode !== 'overview') return;
      event.preventDefault();
      orbit.radius = Math.max(6, Math.min(18, orbit.radius + Math.sign(event.deltaY) * 0.6));
      applyCamera();
    },
    { passive: false },
  );

  window.addEventListener('keydown', (event) => {
    if (!open) return;
    if (event.key === 'Escape' && !event.target.closest('input, textarea, select')) {
      closeRoom();
      return;
    }
    if (event.target.closest('input, textarea, select')) return;
    keys.add(event.key.toLowerCase());
  });
  window.addEventListener('keyup', (event) => keys.delete(event.key.toLowerCase()));
  window.addEventListener('resize', resize);
  new ResizeObserver(resize).observe(root);
  new MutationObserver(() => {
    const next = cssColor('--sg-accent', '#06b6d4');
    accent.copy(next);
    renderer.setClearColor(cssColor('--sg-void', '#050608'), 1);
    scene.fog.color.copy(cssColor('--sg-void', '#050608'));
  }).observe(document.body, { attributes: true, attributeFilter: ['data-theme'] });

  walkButton.addEventListener('click', () => setMode('walk'));
  overviewButton.addEventListener('click', () => setMode('overview'));
  closeButton.addEventListener('click', closeRoom);
  callButton.addEventListener('click', () => {
    if (!selectedId) return;
    const spot = standInFront();
    goToPoint(world, selectedId, spot.x, spot.z);
    status.textContent = 'Coming over.';
  });
  homeButton.addEventListener('click', () => {
    const person = world.occupants.find((item) => item.id === selectedId);
    if (!person) return;
    goToDesk(world, person.id, person.deskId);
    status.textContent = `Sending ${person.name} back to their desk.`;
  });
  talk.addEventListener('submit', (event) => {
    event.preventDefault();
    const person = world.occupants.find((item) => item.id === selectedId);
    if (!person || !targetSelect.value || targetSelect.value === person.id) {
      status.textContent = 'Choose someone else in the room.';
      return;
    }
    goToAgent(world, person.id, targetSelect.value, line.value.trim());
    const target = world.occupants.find((item) => item.id === targetSelect.value);
    status.textContent = `${person.name} is heading to ${target?.name || 'them'}.`;
    line.value = '';
  });
  deskList.addEventListener('click', (event) => {
    const button = event.target.closest('[data-send-desk]');
    if (!button || !selectedId) return;
    const note = deskNote(button.dataset.sendDesk);
    goToDesk(world, selectedId, button.dataset.sendDesk, note);
    const person = world.occupants.find((item) => item.id === selectedId);
    status.textContent = note
      ? `${person?.name || 'They'} will take the work on that desk.`
      : `${person?.name || 'They'} are walking to that desk.`;
  });

  window.addEventListener('SupergenceProfiles:ready', () => {
    if (open) refreshTeam().catch(() => {});
  });
  window.addEventListener('SupergenceProfiles:change', () => {
    if (open) refreshTeam().catch(() => {});
  });

  return { open: openRoom, close: closeRoom, toggle: () => (open ? closeRoom() : openRoom()) };
}

let roomInstance = null;
function getRoom() {
  if (!roomInstance) roomInstance = mount();
  return roomInstance;
}

window.SupergenceRoom = {
  open: () => getRoom().open(),
  close: () => roomInstance?.close(),
  toggle: () => getRoom().toggle(),
};
