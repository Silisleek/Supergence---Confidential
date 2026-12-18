import { modelFetch } from '../security/first-user-guards.js';
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import OpenAI from 'openai';
import { evolutionSettings } from '../services/evolutionSettings.js';
import {
  callAI,
  getBaseURL,
  getDefaultModel,
  configureDefaultProvider,
  resolveProviderKey,
  getStartupProviderKey,
  providerEndpoint,
  startupProvider,
  validateProviderEndpoint,
} from '../api/provider.js';
import { checkProviderConnection } from '../services/providerConnection.js';
import { registerLivePlanner } from './live-planner.js';

function current() {
  const saved = evolutionSettings.provider();
  const baseURL = saved?.baseURL || getBaseURL();
  const model = saved?.model || getDefaultModel();
  const configured = Boolean(saved || process.env.BASE_URL || process.env.OPENROUTER_BASE_URL);
  const digest = createHash('sha256')
    .update(
      JSON.stringify(
        saved || {
          baseURL,
          model,
          key:
            process.env.API_KEY ||
            process.env.OPENROUTER_API_KEY ||
            process.env.LOCAL_ROUTER_API_KEY ||
            '',
        },
      ),
    )
    .digest('hex');
  return { configured, model, baseURL, digest, profileId: saved?.profileId, saved: Boolean(saved) };
}

const configuredProfile = {
  id: 'configured-provider',
  name: 'Configured provider',
  ...startupProvider,
};
const hasEnvProvider = () => Boolean(process.env.BASE_URL || process.env.OPENROUTER_BASE_URL);
function sameEndpoint(left, right) {
  try {
    return providerEndpoint(left) === providerEndpoint(right);
  } catch {
    return false;
  }
}
const sameProvider = (profile, config) =>
  sameEndpoint(profile.baseURL, config.baseURL) && profile.model === config.model;

function normalizeModelList(list = [], primaryModel = '') {
  const seen = new Set();
  const result = [];
  const push = (value) => {
    if (typeof value !== 'string') return;
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > 500 || seen.has(trimmed)) return;
    seen.add(trimmed);
    result.push(trimmed);
  };
  if (primaryModel) push(primaryModel);
  if (Array.isArray(list)) {
    for (const item of list) {
      push(typeof item === 'string' ? item : item?.id || item?.name || '');
    }
  }
  return result;
}

export async function detectProviderModels({ baseURL, apiKey, timeoutMs = 6000 } = {}) {
  try {
    const { endpoint } = validateProviderEndpoint(String(baseURL || '').trim());
    const client = new OpenAI({
      fetch: modelFetch,
      baseURL: endpoint,
      apiKey: String(apiKey || '').trim() || 'local',
      maxRetries: 0,
      timeout: timeoutMs,
    });
    const list = await client.models.list();
    const raw = Array.isArray(list?.data) ? list.data : Array.isArray(list?.models) ? list.models : [];
    const models = normalizeModelList(raw.map((entry) => entry?.id || entry?.name || entry)).sort((a, b) =>
      a.localeCompare(b),
    );
    return { models, detectedCount: models.length, error: null };
  } catch (error) {
    return { models: [], detectedCount: 0, error: error?.message || 'Model auto-detection unavailable.' };
  }
}

export function registerProviderRoutes(app) {
  if (process.env.SIS_LIVE_CONTROL === '1' && process.env.SIS_DESKTOP_SESSION === '1')
    registerLivePlanner(app, {
      current, validateProviderEndpoint, resolveProviderKey,
      modelFile: path.join(evolutionSettings.directory, 'live-model.json'),
    });
  const file = path.join(evolutionSettings.directory, 'provider-check.json');
  const profilesFile = path.join(evolutionSettings.directory, 'provider-profiles.json');

  const loadProfiles = () => {
    const prefix = hasEnvProvider() ? [configuredProfile] : [];
    try {
      if (fs.existsSync(profilesFile)) {
        const stored = JSON.parse(fs.readFileSync(profilesFile, 'utf8'));
        if (Array.isArray(stored))
          return [
            ...prefix,
            ...stored.filter((p) => p?.id && p.id !== configuredProfile.id),
          ];
      }
    } catch {}
    return [
      ...prefix,
      {
        id: 'openrouter',
        name: 'OpenRouter (Recommended)',
        baseURL: 'https://openrouter.ai/api/v1',
        model: 'openai/gpt-4o-mini',
        hasKey: Boolean(process.env.API_KEY || process.env.OPENROUTER_API_KEY),
      },
      {
        id: 'openai',
        name: 'OpenAI Direct',
        baseURL: 'https://api.openai.com/v1',
        model: 'gpt-4o',
        hasKey: false,
      },
      {
        id: 'ollama',
        name: 'Ollama (Local Offline)',
        baseURL: 'http://127.0.0.1:11434/v1',
        model: 'llama3.2',
        hasKey: true,
      },
    ];
  };

  const saveProfiles = (list) => {
    const temporary = `${profilesFile}.${randomUUID()}.tmp`;
    try {
      fs.writeFileSync(
        temporary,
        JSON.stringify(
          list.filter((p) => p.id !== configuredProfile.id),
          null,
          2,
        ),
        { flag: 'wx', mode: 0o600 },
      );
      fs.renameSync(temporary, profilesFile);
    } finally {
      if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
    }
  };

  const profileKey = (profile, selected) => {
    if (profile.id === configuredProfile.id) return getStartupProviderKey();
    const key = evolutionSettings.decrypt(profile.secret);
    const useActiveKey =
      selected?.id === profile.id && sameEndpoint(selected.baseURL, profile.baseURL);
    return resolveProviderKey(profile.baseURL, key, { useActiveKey });
  };

  const describeProfile = (record, selected) => {
    const { id, name, baseURL, model } = record;
    const models = normalizeModelList(record.models, model);
    const profile = {
      id,
      name,
      baseURL,
      model,
      models,
      modelsDetected: Boolean(record.modelsDetected),
      editable: id !== configuredProfile.id,
    };
    try {
      validateProviderEndpoint(baseURL);
    } catch (error) {
      return { ...profile, hasKey: false, issue: error.message };
    }
    try {
      profileKey(record, selected);
      return { ...profile, hasKey: true };
    } catch {
      return { ...profile, hasKey: false, issue: 'Add an API key for this provider.' };
    }
  };

  const activeProfile = (profiles) => {
    const config = current();
    if (!config.configured) {
      return {
        id: 'unconfigured',
        name: 'No active provider',
        baseURL: '',
        model: '',
        configured: false,
      };
    }
    return (
      (config.profileId
        ? profiles.find((p) => p.id === config.profileId && sameProvider(p, config))
        : (config.saved &&
            profiles.find((p) => p.id !== configuredProfile.id && sameProvider(p, config))) ||
          profiles.find((p) => sameProvider(p, config))) || {
        id: 'active',
        name: 'Active Model',
        baseURL: config.baseURL,
        model: config.model,
      }
    );
  };

  const activateProfile = (profile, key) => {
    evolutionSettings.update({
      provider: {
        enabled: true,
        profileId: profile.id,
        baseURL: profile.baseURL,
        model: profile.model,
        apiKey: key,
      },
    });
    configureDefaultProvider({
      baseURL: profile.baseURL,
      defaultModel: profile.model,
      apiKey: key,
    });
  };

  const describeProfiles = (profiles) => {
    const selected = activeProfile(profiles);
    const summaries = profiles.map((profile) => describeProfile(profile, selected));
    return {
      active: summaries.find((profile) => profile.id === selected.id) || selected,
      profiles: summaries,
    };
  };
  const status = () => {
    const config = current();
    let check = null;
    try {
      const stored = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (stored.digest === config.digest) check = stored.check;
    } catch {}
    const isReady = check ? Boolean(check.passed) : Boolean(config.configured && config.model);
    return {
      configured: config.configured,
      model: config.configured ? config.model : '',
      baseURL: config.configured ? config.baseURL : '',
      ready: isReady,
      check,
    };
  };

  app.get('/api/provider/status', (_req, res) => res.json(status()));

  app.post('/api/config/validate', async (req, res) => {
    const { baseURL, apiKey, model, orgId, profileId } = req.body || {};
    try {
      if (typeof baseURL !== 'string' || !baseURL.trim()) throw new Error('Base URL is required.');
      const { endpoint } = validateProviderEndpoint(baseURL.trim());
      const profiles = profileId ? loadProfiles() : [];
      const profile = profiles.find((entry) => entry.id === profileId);
      if (profileId && !profile) throw new Error('Provider profile no longer exists.');
      const key =
        !apiKey && profile && sameEndpoint(profile.baseURL, endpoint)
          ? profileKey(profile, activeProfile(profiles))
          : resolveProviderKey(endpoint, apiKey, { useActiveKey: profileId === undefined });
      const testModel = String(model || 'gpt-4o-mini').trim();
      const client = new OpenAI({
        fetch: modelFetch,
        baseURL: endpoint,
        apiKey: key,
        maxRetries: 0,
        timeout: 9000,
        defaultHeaders: orgId ? { 'OpenAI-Organization': String(orgId).trim() } : undefined,
      });
      const startTime = Date.now();
      const completion = await client.chat.completions.create({
        model: testModel,
        messages: [{ role: 'user', content: 'Ping. Reply with "pong".' }],
        max_tokens: 128,
      });
      const reply = completion?.choices?.[0]?.message?.content?.trim();
      if (!reply) throw new Error('The provider returned no message.');
      res.json({ success: true, latencyMs: Date.now() - startTime, modelUsed: testModel, reply });
    } catch (error) {
      res.status(400).json({ success: false, error: error.message || 'Connection failed.' });
    }
  });

  app.get('/api/provider/profiles', (_req, res) => {
    res.json(describeProfiles(loadProfiles()));
  });

  app.post('/api/provider/detect-models', async (req, res) => {
    try {
      const { baseURL, apiKey, profileId } = req.body || {};
      if (typeof baseURL !== 'string' || !baseURL.trim()) {
        return res.status(400).json({ success: false, error: 'Base URL is required.' });
      }
      const { endpoint } = validateProviderEndpoint(baseURL.trim());
      const profiles = profileId ? loadProfiles() : [];
      const profile = profiles.find((entry) => entry.id === profileId);
      let resolvedKey = typeof apiKey === 'string' ? apiKey.trim() : '';
      if (!resolvedKey && profile && sameEndpoint(profile.baseURL, endpoint)) {
        try {
          resolvedKey = profileKey(profile, activeProfile(profiles));
        } catch {}
      }
      if (!resolvedKey) {
        try {
          resolvedKey = resolveProviderKey(endpoint, apiKey, { useActiveKey: profileId === undefined });
        } catch {}
      }
      const detected = await detectProviderModels({ baseURL: endpoint, apiKey: resolvedKey });
      res.json({ success: true, ...detected });
    } catch (error) {
      res.status(400).json({ success: false, error: error.message || 'Model detection failed.' });
    }
  });

  app.post('/api/provider/profiles', async (req, res) => {
    try {
      const { id, name, baseURL, model, apiKey, models: suppliedModels, activate = true } = req.body || {};
      if (
        typeof baseURL !== 'string' ||
        typeof model !== 'string' ||
        !baseURL.trim() ||
        !model.trim() ||
        baseURL.length > 500 ||
        model.length > 500
      ) {
        return res.status(400).json({ error: 'Base URL and Default Model ID are required.' });
      }
      const { endpoint, local } = validateProviderEndpoint(baseURL.trim());
      const url = new URL(endpoint);
      if (
        (id !== undefined &&
          (typeof id !== 'string' || !/^[\w-]{1,100}$/.test(id) || id === configuredProfile.id)) ||
        (name !== undefined && (typeof name !== 'string' || name.length > 160)) ||
        (apiKey !== undefined && (typeof apiKey !== 'string' || apiKey.length > 4096)) ||
        typeof activate !== 'boolean'
      )
        return res.status(400).json({ error: 'Invalid provider profile details.' });
      const profiles = loadProfiles();
      const selected = activeProfile(profiles);
      const defaultModel = model.trim();
      const matchedExisting =
        !id &&
        profiles.find(
          (p) =>
            p.id !== configuredProfile.id &&
            sameProvider(p, { baseURL: endpoint, model: defaultModel }),
        );
      const profileId = id || matchedExisting?.id || 'profile-' + randomUUID();
      const profileName = name?.trim() || matchedExisting?.name || url.hostname;

      const existingIdx = profiles.findIndex((p) => p.id === profileId);
      const previousModels = existingIdx !== -1 ? profiles[existingIdx].models : [];
      const profileData = {
        id: profileId,
        name: profileName,
        baseURL: endpoint,
        model: defaultModel,
        hasKey: Boolean(apiKey || local),
        ...(apiKey ? { secret: evolutionSettings.encrypt(apiKey) } : {}),
      };

      if (existingIdx !== -1) {
        if (
          !apiKey &&
          profiles[existingIdx].secret &&
          sameEndpoint(profiles[existingIdx].baseURL, endpoint)
        ) {
          profileData.secret = profiles[existingIdx].secret;
          profileData.hasKey = true;
        }
        profiles[existingIdx] = profileData;
      } else {
        profiles.push(profileData);
      }
      const effectiveKey = activate ? profileKey(profileData, selected) : '';
      if (activate && !profileData.secret && effectiveKey !== 'local')
        profileData.secret = evolutionSettings.encrypt(effectiveKey);

      if (!activate && selected.id === profileId)
        return res.status(400).json({ error: 'Use Save & Switch to update the active provider.' });

      let detectionKey = effectiveKey;
      if (!detectionKey) {
        try {
          detectionKey = profileKey(profileData, selected);
        } catch {}
      }
      const detected = await detectProviderModels({ baseURL: endpoint, apiKey: detectionKey });
      profileData.models = normalizeModelList(
        [...(Array.isArray(suppliedModels) ? suppliedModels : []), ...(previousModels || []), ...detected.models],
        defaultModel,
      );
      profileData.modelsDetected = detected.models.length > 0;

      saveProfiles(profiles);
      if (activate) activateProfile(profileData, effectiveKey);

      res.json({
        success: true,
        detectedCount: detected.models.length,
        detectionError: detected.error,
        ...describeProfiles(profiles),
      });
    } catch (err) {
      res.status(400).json({ error: err.message || 'Failed to save provider profile.' });
    }
  });

  app.post('/api/provider/profiles/:id/models', (req, res) => {
    try {
      const { id } = req.params;
      const { model, activate = false } = req.body || {};
      if (typeof model !== 'string' || !model.trim() || model.length > 500) {
        return res.status(400).json({ error: 'A valid Model ID is required.' });
      }
      const profiles = loadProfiles();
      const target = profiles.find((p) => p.id === id);
      if (!target) {
        return res.status(404).json({ error: `Provider profile "${id}" not found.` });
      }
      const trimmedModel = model.trim();
      target.models = normalizeModelList([...(target.models || []), trimmedModel], target.model);
      if (activate) {
        target.model = trimmedModel;
        const key = profileKey(target, activeProfile(profiles));
        activateProfile(target, key);
      }
      saveProfiles(profiles);
      res.json({
        success: true,
        ...describeProfiles(profiles),
      });
    } catch (err) {
      res.status(400).json({ error: err.message || 'Failed to add model to provider profile.' });
    }
  });

  app.post('/api/provider/profiles/switch', (req, res) => {
    try {
      const { id, model } = req.body || {};
      const profiles = loadProfiles();
      const target = profiles.find((p) => p.id === id);
      if (!target) {
        return res.status(404).json({ error: `Provider profile "${id}" not found.` });
      }
      if (typeof model === 'string' && model.trim()) {
        const nextModel = model.trim();
        target.model = nextModel;
        target.models = normalizeModelList(target.models || [], nextModel);
        if (target.id !== configuredProfile.id) {
          saveProfiles(profiles);
        }
      }
      const key = profileKey(target, activeProfile(profiles));

      activateProfile(target, key);

      res.json({
        success: true,
        active: describeProfile(target, target),
        ...describeProfiles(profiles),
      });
    } catch (err) {
      res.status(400).json({ error: err.message || 'Failed to switch provider profile.' });
    }
  });

  app.delete('/api/provider/profiles/:id', (req, res) => {
    try {
      const { id } = req.params;
      const profiles = loadProfiles();
      const target = profiles.find((p) => p.id === id);
      if (!target) {
        return res.status(404).json({ error: `Provider profile "${id}" not found.` });
      }
      if (target.id === configuredProfile.id || activeProfile(profiles).id === target.id) {
        return res.status(400).json({
          error: 'Cannot delete the currently active profile. Switch to another profile first.',
        });
      }
      const remaining = profiles.filter((p) => p.id !== id);
      saveProfiles(remaining);
      res.json({
        success: true,
        ...describeProfiles(remaining),
      });
    } catch (err) {
      res.status(400).json({ error: err.message || 'Failed to delete provider profile.' });
    }
  });

  app.post('/api/provider/configure', (req, res) => {
    try {
      const { baseURL, model, apiKey } = req.body || {};
      const effectiveKey = resolveProviderKey(baseURL, apiKey);
      evolutionSettings.update({
        provider: {
          enabled: true,
          baseURL,
          model,
          apiKey: effectiveKey,
        },
      });
      configureDefaultProvider({
        baseURL,
        apiKey: effectiveKey,
        defaultModel: model,
      });
      res.json({ success: true, ...status() });
    } catch (error) {
      res.status(400).json({
        error: error.message,
      });
    }
  });
  let checking = false;
  app.post('/api/provider/check', async (_req, res) => {
    if (checking)
      return res.status(409).json({ error: 'A model connection check is already running.' });
    checking = true;
    try {
      const config = current();
      if (!config.configured)
        return res.status(400).json({ error: 'Configure a model provider first.' });
      const check = await checkProviderConnection((args) =>
        callAI({ ...args, signal: AbortSignal.timeout(30000) }),
      );
      if (current().digest !== config.digest)
        return res
          .status(409)
          .json({ error: 'Provider settings changed during the check. Run it again.' });
      const temporary = `${file}.${randomUUID()}.tmp`;
      try {
        fs.writeFileSync(temporary, JSON.stringify({ digest: config.digest, check }), {
          flag: 'wx',
        });
        fs.renameSync(temporary, file);
      } finally {
        if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
      }
      res.json({ success: true, ...status() });
    } catch (error) {
      try {
        fs.unlinkSync(file);
      } catch {}
      res.status(400).json({
        error: error.message.startsWith('The model did not')
          ? error.message
          : 'Model check failed. Check endpoint, credentials, model support and network availability.',
      });
    } finally {
      checking = false;
    }
  });
}
