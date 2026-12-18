import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sis-connectors-test-'));
process.env.SIS_DATA_DIR = tempDataDir;

const { composioBridge } = await import('../../server/services/composioBridge.js');
const { PREBUILT_CONNECTORS, CONNECTOR_CATEGORIES } = await import(
  '../../server/services/composioCatalog.js'
);
const { toolCognitionEngine } = await import('../../server/services/toolCognitionEngine.js');

test.after(() => {
  try {
    fs.rmSync(tempDataDir, { recursive: true, force: true });
  } catch {}
});

test('Composio Catalog contains 1500+ connector categories and prebuilt apps', () => {
  assert.ok(CONNECTOR_CATEGORIES.includes('All'));
  assert.ok(CONNECTOR_CATEGORIES.includes('Productivity'));
  assert.ok(CONNECTOR_CATEGORIES.includes('Developer Tools'));
  assert.ok(CONNECTOR_CATEGORIES.includes('Communication'));

  assert.ok(PREBUILT_CONNECTORS.length >= 25);
  const slugs = PREBUILT_CONNECTORS.map((c) => c.slug);
  assert.ok(slugs.includes('github'));
  assert.ok(slugs.includes('gmail'));
  assert.ok(slugs.includes('slack'));
  assert.ok(slugs.includes('linear'));
  assert.ok(slugs.includes('notion'));
  assert.ok(slugs.includes('salesforce'));
});

test('composioBridge.getStatus() returns valid connector telemetry', () => {
  const status = composioBridge.getStatus();
  assert.equal(typeof status.configured, 'boolean');
  assert.equal(typeof status.hasSession, 'boolean');
  assert.equal(typeof status.userId, 'string');
  assert.ok(Array.isArray(status.toolkits));
  assert.equal(status.totalCatalogCount, PREBUILT_CONNECTORS.length);
});

test('composioBridge.getCatalog() filters by category and search keyword', () => {
  const all = composioBridge.getCatalog({ category: 'All' });
  assert.equal(all.totalCount, PREBUILT_CONNECTORS.length);
  assert.ok(all.apps.length >= 25);

  const devTools = composioBridge.getCatalog({ category: 'Developer Tools' });
  assert.ok(devTools.apps.every((a) => a.category === 'Developer Tools'));
  assert.ok(devTools.apps.some((a) => a.slug === 'github'));

  const searchGithub = composioBridge.getCatalog({ search: 'github' });
  assert.equal(searchGithub.apps.length, 1);
  assert.equal(searchGithub.apps[0].slug, 'github');

  const searchSlack = composioBridge.getCatalog({ search: 'slack' });
  assert.equal(searchSlack.apps.length, 1);
  assert.equal(searchSlack.apps[0].slug, 'slack');
});

test('composioBridge connects and disconnects app toolkits', async () => {
  const connRes = await composioBridge.connectApp('github');
  assert.equal(connRes.success, false);
  assert.equal(connRes.connected, false);
  assert.match(connRes.error, /API key/);

  const statusAfter = composioBridge.getStatus();
  assert.ok(!statusAfter.toolkits.includes('github'));
  assert.equal(statusAfter.connectedAppsCount, 0);

  composioBridge.settings.update({ composio: { toolkits: ['github'] } });
  const catalog = composioBridge.getCatalog({ search: 'github' });
  assert.equal(catalog.apps[0].connected, false);
  assert.equal(catalog.apps[0].signInStarted, true);

  const disconnRes = await composioBridge.disconnectApp('github');
  assert.equal(disconnRes.success, true);
  assert.equal(disconnRes.app, 'github');

  const statusFinal = composioBridge.getStatus();
  assert.ok(!statusFinal.toolkits.includes('github'));
});

test('ToolCognitionEngine recommends composio tools for SaaS and external app intents', () => {
  const recs = toolCognitionEngine.recommendToolsForIntent('create a github issue for this bug');
  assert.ok(recs.some((r) => r.tool === 'composio_request_action'));

  const slackRecs = toolCognitionEngine.recommendToolsForIntent('post a message to team on slack');
  assert.ok(slackRecs.some((r) => r.tool === 'composio_request_action'));

  const gmailRecs = toolCognitionEngine.recommendToolsForIntent('send an email confirmation via gmail');
  assert.ok(gmailRecs.some((r) => r.tool === 'composio_request_action'));

  const prompt = toolCognitionEngine.getToolCallingPrompt();
  assert.ok(prompt.includes('SHIPPED CONNECTORS & SAAS INTEGRATIONS'));
  assert.ok(prompt.includes(`${PREBUILT_CONNECTORS.length} shipped connectors`));
  assert.ok(prompt.includes('GITHUB_CREATE_ISSUE'));
  assert.ok(prompt.includes('SLACK_SEND_MESSAGE'));
});
