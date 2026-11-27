import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  resolveStorageLocations,
  updateStorageLocations,
  initializeStorageEnvironment,
} from '../../server/services/storageLocations.js';

test('Canonical Storage Locations: resolves C:/Supergence on Windows by default', () => {
  const locs = resolveStorageLocations(true);
  assert.ok(locs.dataDir);
  assert.ok(locs.workspaceDir);
  assert.ok(locs.chatsWorkspaceDir);

  if (process.platform === 'win32') {
    assert.match(locs.dataDir, /Supergence[\\/]data/i);
    assert.match(locs.workspaceDir, /Supergence[\\/]workspace/i);
    assert.match(locs.chatsWorkspaceDir, /Supergence[\\/]workspace[\\/]chats/i);
    assert.match(locs.projectRoot, /Supergence/i);
  }
});

test('Canonical Storage Locations: honors custom config overrides in temporary sandbox', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-storage-config-'));
  const customData = path.join(tmpDir, 'custom-data');
  const customWs = path.join(tmpDir, 'custom-ws');
  const customConfig = path.join(tmpDir, 'supergence-config.json');

  try {
    const updated = updateStorageLocations(
      {
        dataPath: customData,
        workspacePath: customWs,
      },
      { configPath: customConfig },
    );

    assert.equal(path.resolve(updated.dataDir), path.resolve(customData));
    assert.equal(path.resolve(updated.workspaceDir), path.resolve(customWs));
    assert.ok(fs.existsSync(customData));
    assert.ok(fs.existsSync(customWs));
    assert.ok(fs.existsSync(customConfig));
  } finally {
    // Reset back
    delete process.env.SIS_DATA_DIR;
    delete process.env.SIS_WORKSPACE_DIR;
    resolveStorageLocations(true);
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  }
});

test('Canonical Storage Locations: environment initialization sets process.env properly', () => {
  delete process.env.SIS_DATA_DIR;
  delete process.env.SIS_WORKSPACE_DIR;

  const initialized = initializeStorageEnvironment();
  assert.equal(process.env.SIS_DATA_DIR, initialized.dataDir);
  assert.equal(process.env.SIS_WORKSPACE_DIR, initialized.workspaceDir);
});
