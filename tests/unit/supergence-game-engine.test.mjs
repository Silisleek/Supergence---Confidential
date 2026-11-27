import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  supergenceGameEngine,
  validateScriptSyntax,
  inspectGameDocument,
} from '../../server/games/game-engine.js';

test('SupergenceGameEngine: validates modern ES module syntax with top-level await & import.meta', () => {
  const validModule = `
    import * as THREE from 'three';
    import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
    const scene = new THREE.Scene();
    console.log(import.meta.url);
    await Promise.resolve(scene);
  `;
  assert.equal(validateScriptSyntax(validModule).valid, true);

  const brokenScript = `
    const a = ;
  `;
  assert.equal(validateScriptSyntax(brokenScript).valid, false);
});

test('SupergenceGameEngine: inspects game HTML documents and validates script tags', () => {
  const validHtml = `<!DOCTYPE html>
<html>
<head><title>Test Game</title></head>
<body>
  <canvas id="c"></canvas>
  <script>
    const c = document.getElementById('c');
    requestAnimationFrame(() => {});
  </script>
</body>
</html>`;
  const res = inspectGameDocument(validHtml);
  assert.equal(res.valid, true);
  assert.equal(res.error, null);

  const incompleteHtml = `<html><body><div>Missing script and doctype</div></body></html>`;
  assert.equal(inspectGameDocument(incompleteHtml).valid, false);
});

test('SupergenceGameEngine: accurately classifies game requests by dimension and archetype', () => {
  assert.deepEqual(supergenceGameEngine.classifyGameRequest('Make me a 2D flappy bird game'), {
    dimension: '2D',
    archetype: '2d_flappy',
  });

  assert.deepEqual(supergenceGameEngine.classifyGameRequest('Create a retro neon snake game'), {
    dimension: '2D',
    archetype: '2d_snake',
  });

  assert.deepEqual(supergenceGameEngine.classifyGameRequest('Build a 2D platformer with coins'), {
    dimension: '2D',
    archetype: '2d_platformer',
  });

  assert.deepEqual(supergenceGameEngine.classifyGameRequest('Create a 3D space shooter dogfight'), {
    dimension: '3D',
    archetype: '3d_space_combat',
  });

  assert.deepEqual(supergenceGameEngine.classifyGameRequest('Build a voxel Minecraft survival world'), {
    dimension: '3D',
    archetype: '3d_voxel_world',
  });

  assert.deepEqual(supergenceGameEngine.classifyGameRequest('Make a car racing game with drift physics'), {
    dimension: '2D',
    archetype: '2d_car_racing',
  });
});

test('SupergenceGameEngine: synthesizes complete, standalone, playable 2D games', async () => {
  const res = await supergenceGameEngine.synthesizeGame({
    prompt: 'Create a space shooter arcade game',
    title: 'Cyber Starfighter',
    offline: true,
  });

  assert.equal(res.success, true);
  assert.ok(res.filename.startsWith('game_'));
  assert.ok(fs.existsSync(res.filepath));

  const content = fs.readFileSync(res.filepath, 'utf8');
  assert.ok(content.includes('<!DOCTYPE html>'));
  assert.ok(content.includes('<canvas'));
  assert.ok(content.includes('requestAnimationFrame'));
  assert.ok(content.includes('AudioContext'));
  assert.ok(content.includes('SoundFX'));
  assert.ok(content.includes('keydown'));
  assert.ok(res.sizeBytes > 2000);
});

test('SupergenceGameEngine: generates sovereign flappy bird with full controls & physics', async () => {
  const res = await supergenceGameEngine.synthesizeGame({
    prompt: 'Make me a flappy bird game',
    title: 'Neon Flap',
    offline: true,
  });

  assert.equal(res.success, true);
  assert.equal(res.archetype, '2d_flappy');

  const content = fs.readFileSync(res.filepath, 'utf8');
  assert.ok(content.includes('bird'));
  assert.ok(content.includes('pipes'));
  assert.ok(content.includes('gravity'));
});

test('SupergenceGameEngine: generates sovereign snake game with grid logic and score tracking', async () => {
  const res = await supergenceGameEngine.synthesizeGame({
    prompt: 'Make a snake game',
    title: 'Cyber Snake',
    offline: true,
  });

  assert.equal(res.success, true);
  assert.equal(res.archetype, '2d_snake');

  const content = fs.readFileSync(res.filepath, 'utf8');
  assert.ok(content.includes('snake'));
  assert.ok(content.includes('food'));
  assert.ok(content.includes('tileCount'));
});
