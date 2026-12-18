import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { evolutionSettings } from './evolutionSettings.js';
import { actionMonitor } from '../security/action-monitor.js';
import { PREBUILT_CONNECTORS, CONNECTOR_CATEGORIES } from './composioCatalog.js';

export class ComposioBridge {
  constructor({ settings = evolutionSettings, monitor = actionMonitor, request = fetch } = {}) {
    this.settings = settings;
    this.monitor = monitor;
    this.request = request;
    this.file = path.join(settings.directory, 'connector-requests.json');
    this.pending = [];
    try {
      this.pending = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    for (const item of this.pending) if (item.status === 'executing') item.status = 'uncertain';
  }
  save() {
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.pending, null, 2), { mode: 0o600 });
    fs.renameSync(`${this.file}.tmp`, this.file);
  }
  async api(suffix, body) {
    const key = this.settings.composioKey();
    if (!key) throw new Error('Add a Composio project API key in Evolution settings.');
    const response = await this.request(`https://backend.composio.dev/api/v3.1${suffix}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'x-api-key': key, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(45000),
      redirect: 'error',
    });
    if (!response.ok)
      throw new Error(
        `Composio HTTP ${response.status}. Check the configured session, account, and toolkit permissions.`,
      );
    const result = await response.json();
    if (result.error)
      throw new Error('Composio returned an execution error; inspect the provider dashboard.');
    return result;
  }
  sessionPath() {
    const id = this.settings.value.composio.sessionId;
    if (!id) throw new Error('Create or enter a Composio session first.');
    return `/tool_router/session/${encodeURIComponent(id)}`;
  }
  getStatus() {
    const c = this.settings.value.composio || {};
    const key = this.settings.composioKey();
    const toolkits = Array.isArray(c.toolkits) ? c.toolkits : [];
    const pendingCount = this.pending.filter((item) => item.status === 'pending').length;
    return {
      configured: Boolean(key),
      hasSession: Boolean(c.sessionId),
      userId: c.userId || '',
      sessionId: c.sessionId || '',
      toolkits,
      connectedAppsCount: 0,
      selectedAppsCount: toolkits.length,
      pendingCount,
      totalCatalogCount: PREBUILT_CONNECTORS.length,
    };
  }
  getCatalog({ category = 'All', search = '' } = {}) {
    const status = this.getStatus();
    const activeToolkits = new Set(status.toolkits);
    const q = (search || '').trim().toLowerCase();

    const filtered = PREBUILT_CONNECTORS.filter((app) => {
      if (category === 'Connected') {
        if (!activeToolkits.has(app.slug)) return false;
      } else if (category && category !== 'All' && app.category !== category) {
        return false;
      }
      if (q) {
        return (
          app.name.toLowerCase().includes(q) ||
          app.slug.toLowerCase().includes(q) ||
          app.description.toLowerCase().includes(q) ||
          app.category.toLowerCase().includes(q)
        );
      }
      return true;
    }).map((app) => ({
      ...app,
      connected: false,
      signInStarted: activeToolkits.has(app.slug),
    }));

    return {
      categories: CONNECTOR_CATEGORIES,
      totalCount: PREBUILT_CONNECTORS.length,
      apps: filtered,
      activeToolkits: status.toolkits,
      configured: status.configured,
    };
  }
  async connectApp(slug) {
    if (typeof slug !== 'string' || !/^[a-z0-9_]+$/.test(slug)) {
      throw new Error('Invalid app slug.');
    }
    const c = this.settings.value.composio || {};
    if (!this.settings.composioKey()) {
      return {
        success: false,
        app: slug,
        connected: false,
        error: 'Add a Composio API key in Settings before connecting an app.',
      };
    }
    if (!c.userId) {
      return {
        success: false,
        app: slug,
        connected: false,
        error: 'Enter a Composio user ID in Settings before connecting an app.',
      };
    }
    const current = c.toolkits || [];
    const already = current.includes(slug);
    if (!already) {
      this.settings.update({ composio: { toolkits: [...current, slug] } });
    }
    const rollback = () => {
      if (!already) this.settings.update({ composio: { toolkits: current } });
    };
    try {
      await this.connect();
      const sessionId = this.settings.value.composio.sessionId;
      let redirectUrl = null;
      if (sessionId) {
        const authRes = await this.api(
          `/tool_router/session/${encodeURIComponent(sessionId)}/execute`,
          {
            tool_slug: 'COMPOSIO_MANAGE_CONNECTIONS',
            arguments: { toolkits: [slug] },
          },
        );
        redirectUrl = authRes?.data?.results?.[slug]?.redirect_url || null;
      }
      if (!redirectUrl) {
        rollback();
        return {
          success: false,
          app: slug,
          connected: false,
          error: 'Composio did not return a connection link.',
        };
      }
      return { success: true, app: slug, connected: false, pending: true, redirectUrl };
    } catch (err) {
      rollback();
      return { success: false, app: slug, connected: false, error: err.message };
    }
  }
  async disconnectApp(slug) {
    if (typeof slug !== 'string') throw new Error('Invalid app slug.');
    const current = this.settings.value.composio?.toolkits || [];
    const updated = current.filter((s) => s !== slug);
    this.settings.update({ composio: { toolkits: updated } });
    if (this.settings.composioKey() && this.settings.value.composio.userId && updated.length > 0) {
      try {
        await this.connect();
      } catch (_) {}
    }
    return { success: true, app: slug, connected: false };
  }
  async connect() {
    const c = this.settings.value.composio;
    if (!c.userId || !c.toolkits.length)
      throw new Error('Set a user ID and an explicit toolkit allowlist first.');
    const result = await this.api('/tool_router/session', {
      user_id: c.userId,
      toolkits: { enable: c.toolkits },
      instant: false,
      workbench: { enable: false },
      proxy_execute: { enable: false },
    });
    const id = result.session_id || result.id;
    if (!id) throw new Error('Composio did not return a session ID.');
    this.settings.update({ composio: { sessionId: id } });
    return { sessionId: id };
  }
  async discover() {
    return this.api(`${this.sessionPath()}/tools`);
  }
  requestAction({ tool, arguments: args = {} }) {
    if (
      typeof tool !== 'string' ||
      !/^[A-Z][A-Z0-9_]{1,150}$/.test(tool) ||
      tool.startsWith('COMPOSIO_')
    )
      throw new Error(
        'Select an app tool from the discovered session schemas; meta tools are disabled.',
      );
    if (
      !args ||
      typeof args !== 'object' ||
      Array.isArray(args) ||
      JSON.stringify(args).length > 50000
    )
      throw new Error('Supply tool arguments as an object at most 50 KB.');
    const sessionId = this.settings.value.composio.sessionId;
    if (!sessionId) throw new Error('Configure a Composio session first.');
    if (this.pending.filter((item) => item.status === 'pending').length >= 20)
      throw new Error('Review pending connector requests first.');
    const item = {
      id: randomUUID(),
      tool,
      arguments: args,
      sessionId,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    this.pending.unshift(item);
    this.save();
    this.monitor.record(
      'composio_request',
      'awaiting-user',
      {
        risk: 'high',
        findings: ['External account action requires review of exact tool and arguments.'],
      },
      { requestId: item.id },
    );
    return {
      id: item.id,
      status: item.status,
      message: 'User must review the exact connector action in Evolution Studio.',
    };
  }
  async decide(id, allow) {
    const item = this.pending.find((item) => item.id === id);
    if (!item || item.status !== 'pending')
      throw new Error('Connector request is no longer pending.');
    if (item.sessionId !== this.settings.value.composio.sessionId)
      throw new Error('Session changed; request a fresh action.');
    if (!allow) {
      item.status = 'rejected';
      this.save();
      return item;
    }
    item.status = 'executing';
    this.save();
    try {
      item.result = await this.api(`${this.sessionPath()}/execute`, {
        tool_slug: item.tool,
        arguments: item.arguments,
      });
      item.status = item.result.result_type === 'completed' ? 'completed' : 'needs-attention';
    } catch (error) {
      item.status = 'uncertain';
      item.error = error.message;
    }
    item.finishedAt = new Date().toISOString();
    this.save();
    this.monitor.record(
      'composio_execute',
      item.status,
      {
        risk: 'high',
        findings: [
          'User reviewed this external account action. Uncertain actions are never retried automatically.',
        ],
      },
      { requestId: id },
    );
    return item;
  }
  snapshot() {
    return this.pending.slice(0, 40);
  }
}
export const composioBridge = new ComposioBridge();
