import { modelFetch } from '../security/first-user-guards.js';
// SIS 1.0 — Unified Provider AI Gateway
// Wraps the OpenAI-compatible API for all AI components with reactive runtime configuration

import OpenAI from 'openai';
import { evolutionSettings } from '../services/evolutionSettings.js';
import { v4 as uuidv4 } from 'uuid';
import dotenv from 'dotenv';
import { setTimeout as delay } from 'node:timers/promises';

if (process.env.SIS_DESKTOP_SESSION !== '1') {
  dotenv.config();
}

const opencodeCreds = {
  apiKey: process.env.OPENCODE_API_KEY?.trim(),
  orgId: process.env.OPENCODE_ORG_ID?.trim(),
  baseURL: process.env.OPENCODE_BASE_URL || 'https://opencode.ai/inference/openai/v1',
};

function parseResetCooldownSeconds(msg) {
  if (!msg) return 0;
  const minSecMatch = msg.match(
    /reset after\s+(?:(\d+)\s*m(?:in(?:ute)?s?)?\s*)?(\d+)\s*s(?:ec(?:ond)?s?)?/i,
  );
  if (minSecMatch) {
    const mins = minSecMatch[1] ? parseInt(minSecMatch[1], 10) : 0;
    const secs = parseInt(minSecMatch[2], 10);
    return mins * 60 + secs;
  }
  const minOnlyMatch = msg.match(/reset after\s+(\d+)\s*m(?:in(?:ute)?s?)?/i);
  if (minOnlyMatch) {
    return parseInt(minOnlyMatch[1], 10) * 60;
  }
  const secOnlyMatch = msg.match(/reset after\s+(\d+)\s*s/i);
  if (secOnlyMatch) {
    return parseInt(secOnlyMatch[1], 10);
  }
  return 0;
}

// Legacy model IDs identify the same Qwen model; routing stays on the configured endpoint.
export function normalizeRouterModel(model) {
  return model === 'qwen/qwen3.8-27b' ? 'qwen3.8-27b' : model;
}

export function assertProviderAvailable(baseURL) {
  const host = new URL(baseURL).hostname.toLowerCase();
  if (host === 'groq.com' || host.endsWith('.groq.com'))
    throw new Error('Groq has been removed. Select the configured router or another provider.');
}

const OPENCODE_SESSION_ID = uuidv4();

let rawBaseURL =
  process.env.BASE_URL || process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1';
const loopbackHosts = new Set(['127.0.0.1', 'localhost', '[::1]']);
export const providerEndpoint = (value) => new URL(value).href.replace(/\/+$/, '');
let cleanBaseURL = providerEndpoint(rawBaseURL);
let isLocal = loopbackHosts.has(new URL(cleanBaseURL).hostname);
const startupEndpoint = providerEndpoint(rawBaseURL);

export let DEFAULT_MODEL = normalizeRouterModel(process.env.DEFAULT_MODEL || 'openai/gpt-4o-mini');
export let FALLBACK_MODEL = process.env.FALLBACK_MODEL || process.env.FALLBACK_MODELS || '';
export let FALLBACK_MODELS = (FALLBACK_MODEL || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
export let PREMIUM_MODEL = process.env.PREMIUM_MODEL || DEFAULT_MODEL;
export let FREE_MODEL = process.env.FREE_MODEL || DEFAULT_MODEL;

export const startupProvider = {
  baseURL: startupEndpoint,
  model: DEFAULT_MODEL,
};
const startupKey = (
  process.env.API_KEY ||
  (providerEndpoint(process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1') ===
  startupEndpoint
    ? process.env.OPENROUTER_API_KEY
    : '') ||
  (isLocal ? process.env.LOCAL_ROUTER_API_KEY : '')
)?.trim();
let defaultProviderKey = startupKey || (isLocal ? 'local' : '');

export function validateProviderEndpoint(baseURL) {
  const url = new URL(baseURL);
  assertProviderAvailable(baseURL);
  const local = loopbackHosts.has(url.hostname);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && local))
  ) {
    throw new Error('Use a plain HTTPS endpoint or a local HTTP endpoint.');
  }
  return { endpoint: providerEndpoint(baseURL), local };
}

export function resolveProviderKey(baseURL, suppliedKey, { useActiveKey = true } = {}) {
  if (suppliedKey !== undefined && typeof suppliedKey !== 'string') {
    throw new Error('Enter a valid API key.');
  }
  const { endpoint, local } = validateProviderEndpoint(baseURL);
  const explicitKey = suppliedKey?.trim();
  const saved = !explicitKey && useActiveKey ? evolutionSettings.provider() : null;
  const key =
    explicitKey ||
    (saved?.baseURL && providerEndpoint(saved.baseURL) === endpoint ? saved.apiKey?.trim() : '') ||
    (endpoint === startupEndpoint ? startupKey : '') ||
    (local ? 'local' : '');
  if (!key || (key === 'local' && !local)) {
    throw new Error('Enter an API key for this provider before activating it.');
  }
  return key;
}

export const getStartupProviderKey = () =>
  resolveProviderKey(startupEndpoint, startupKey, {
    useActiveKey: false,
  });

function buildOpenCodeHeaders(orgId) {
  return {
    'x-opencode-client': 'cli',
    'x-opencode-session': OPENCODE_SESSION_ID,
    'x-opencode-project': uuidv4(),
    'x-opencode-request': uuidv4(),
    ...(orgId ? { 'x-opencode-org-id': orgId } : {}),
    'User-Agent': 'opencode/1.18.31',
  };
}

// Direct OpenCode enterprise inference client (uses user's OpenCode limits)
const openCodeClient = opencodeCreds.apiKey
  ? new OpenAI({
      maxRetries: 0,
      fetch: modelFetch,
      baseURL: opencodeCreds.baseURL,
      apiKey: opencodeCreds.apiKey,
      defaultHeaders: buildOpenCodeHeaders(opencodeCreds.orgId),
    })
  : null;

// Custom fetch for local router: reads chunked stream and strips trailing 'data: [DONE]'
// preventing socket-close hangs on text/event-stream and JSON parse syntax errors in OpenAI SDK.
const localRouterFetch = async (url, init) => {
  let requestMetadata = {};
  try {
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body;
    requestMetadata = {
      model: body?.model,
      stream: body?.stream,
      toolChoice: body?.tool_choice,
      thinking: body?.thinking?.type,
      toolCount: body?.tools?.length || 0,
    };
  } catch {
    /* Never log raw request content or credentials. */
  }
  console.log('[localRouterFetch] Calling:', JSON.stringify(requestMetadata));
  const t0 = Date.now();
  // Let native fetch calculate framing. Forwarding the older SDK's explicit
  // length through a newer global Undici dispatcher can reject valid bodies.
  const headers = new Headers(init?.headers);
  headers.delete('content-length');
  const res = await modelFetch(url, { ...init, headers });
  console.log(
    `[localRouterFetch] Response headers in ${Date.now() - t0}ms, status: ${res.status}, content-type: ${res.headers.get('content-type')}`,
  );
  let isStream = false;
  try {
    if (init && init.body) {
      const parsed = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
      isStream = parsed.stream === true;
    }
  } catch (_) {}

  if (!isStream) {
    let text = '';
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let chunkCount = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        console.log(
          `[localRouterFetch] Reader stream closed naturally after ${chunkCount} chunks, len: ${text.length}`,
        );
        break;
      }
      chunkCount++;
      const decoded = decoder.decode(value, { stream: true });
      text += decoded;

      // 1. If upstream returns standard JSON, break as soon as the full JSON object parses cleanly
      try {
        const trimmed = text.trim();
        if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
          const parsed = JSON.parse(trimmed);
          if (parsed && (parsed.choices || parsed.error)) {
            console.log(
              `[localRouterFetch] Complete JSON parsed successfully at chunk ${chunkCount}, len: ${text.length} in ${Date.now() - t0}ms`,
            );
            try {
              reader.cancel();
            } catch (_) {}
            break;
          }
        }
      } catch (_) {}

      // 2. If upstream returned SSE despite stream:false, stop on [DONE]
      if (
        text.includes('[DONE]') ||
        text.includes('"finish_reason":"stop"') ||
        text.includes('"finish_reason":"length"')
      ) {
        console.log(
          `[localRouterFetch] Terminal token encountered at chunk ${chunkCount}, len: ${text.length} in ${Date.now() - t0}ms`,
        );
        try {
          reader.cancel();
        } catch (_) {}
        break;
      }
    }
    text = text.replace(/data:\s*\[DONE\][\s\S]*$/, '').trim();
    if (text.startsWith('data:')) {
      text = text.replace(/^data:\s*/, '').trim();
    }
    console.log(`[localRouterFetch] Returning Response with length: ${text.length}`);
    return new Response(text, {
      status: res.status,
      statusText: res.statusText,
      headers: {
        'content-type': 'application/json',
      },
    });
  }
  return res;
};

function createLocalRouterClient(baseURL) {
  if (!defaultProviderKey) return null;
  return new OpenAI({
    maxRetries: 0,
    baseURL,
    apiKey: defaultProviderKey,
    fetch: localRouterFetch,
    defaultHeaders: {
      'HTTP-Referer': 'http://localhost:3008',
    },
  });
}

let localRouterClient = createLocalRouterClient(cleanBaseURL);
let client = localRouterClient || openCodeClient;

// Dynamic LRU cache for BYOK (Bring Your Own Key) custom providers
const dynamicClients = new Map();
const automaticToolSelection = new WeakMap();
const nonThinkingToolSelection = new WeakMap();
const rejectsForcedTools = (error) =>
  (error.status === 400 || error.statusCode === 400 || /400/i.test(error.message || '')) &&
  (/tool[_ ]choice/i.test(error.message || '') || /invalid_params/i.test(error.message || '')) &&
  /thinking|not support|unsupported/i.test(error.message || '');

// Some thinking models behind a router accept native tools but reject forced
// selection or any explicit tool_choice parameter. Adapt without dropping task
// context, failing the turn, or changing models.
async function compatibleCompletion(provider, params, requestOptions) {
  const forced = params.tool_choice && !['auto', 'none'].includes(params.tool_choice);
  const withoutThinking = () => ({ ...params, thinking: { type: 'disabled' } });
  const compatible = () => {
    const selected = params.tool_choice?.function?.name;
    return {
      ...params,
      tool_choice: 'auto',
      ...(selected && Array.isArray(params.tools)
        ? { tools: params.tools.filter((tool) => tool.function?.name === selected) }
        : {}),
    };
  };
  if (forced && automaticToolSelection.get(provider)?.has(params.model))
    return provider.chat.completions.create(compatible(), requestOptions);
  const attemptParams =
    forced && nonThinkingToolSelection.get(provider)?.has(params.model)
      ? withoutThinking()
      : params;
  try {
    const response = await provider.chat.completions.create(attemptParams, requestOptions);
    if (forced && attemptParams.thinking?.type === 'disabled') {
      const selected = params.tool_choice?.function?.name;
      const calls = response.choices?.[0]?.message?.tool_calls || [];
      if (calls.some((call) => !selected || call.function?.name === selected)) {
        const models = nonThinkingToolSelection.get(provider) || new Set();
        models.add(params.model);
        nonThinkingToolSelection.set(provider, models);
      }
    }
    return response;
  } catch (error) {
    if (
      params.thinking &&
      error.status === 400 &&
      /thinking/i.test(error.message || '') &&
      /unknown|unrecognized|unexpected|unsupported parameter|not permitted/i.test(
        error.message || '',
      )
    ) {
      const { thinking: _thinking, ...standardParams } = params;
      return provider.chat.completions.create(standardParams, requestOptions);
    }
    if (forced && rejectsForcedTools(error)) {
      // A router alias may select another backend later. A previously accepted
      // capability is a hint, not permission to bypass compatibility recovery.
      nonThinkingToolSelection.get(provider)?.delete(params.model);
      if (attemptParams.thinking?.type !== 'disabled') {
        try {
          const response = await provider.chat.completions.create(
            withoutThinking(),
            requestOptions,
          );
          const models = nonThinkingToolSelection.get(provider) || new Set();
          models.add(params.model);
          nonThinkingToolSelection.set(provider, models);
          console.warn(
            `[AI Gateway] ${params.model} accepts enforced native actions with thinking disabled for that action phase.`,
          );
          return response;
        } catch (compatibilityError) {
          if (!rejectsForcedTools(compatibilityError)) throw compatibilityError;
        }
      }
      const models = automaticToolSelection.get(provider) || new Set();
      models.add(params.model);
      automaticToolSelection.set(provider, models);
      console.warn(
        `[AI Gateway] ${params.model} requires automatic native tool selection; retaining the selected model and complete task.`,
      );
      return provider.chat.completions.create(compatible(), requestOptions);
    }
    throw error;
  }
}

/**
 * Configure default provider and client at runtime.
 * Allows live updates from /api/settings or evolutionSettings without process restart.
 */
export function configureDefaultProvider({ baseURL, apiKey, defaultModel, fallbackModel } = {}) {
  if (baseURL || apiKey !== undefined) {
    defaultProviderKey = resolveProviderKey(baseURL || rawBaseURL, apiKey);
    process.env.API_KEY = defaultProviderKey;
  }
  if (baseURL) {
    process.env.BASE_URL = String(baseURL).trim();
    rawBaseURL = process.env.BASE_URL;
    cleanBaseURL = providerEndpoint(rawBaseURL);
    isLocal = loopbackHosts.has(new URL(cleanBaseURL).hostname);
  }
  if (defaultModel) {
    process.env.DEFAULT_MODEL = String(defaultModel).trim();
    DEFAULT_MODEL = process.env.DEFAULT_MODEL;
  }
  if (fallbackModel !== undefined) {
    process.env.FALLBACK_MODEL = String(fallbackModel).trim();
    FALLBACK_MODEL = process.env.FALLBACK_MODEL;
    FALLBACK_MODELS = (FALLBACK_MODEL || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  PREMIUM_MODEL = process.env.PREMIUM_MODEL || DEFAULT_MODEL;
  FREE_MODEL = process.env.FREE_MODEL || DEFAULT_MODEL;

  localRouterClient = createLocalRouterClient(cleanBaseURL);
  client = localRouterClient || openCodeClient;

  console.log(
    `[AI Gateway] Provider reconfigured: BaseURL=${cleanBaseURL} | Model=${DEFAULT_MODEL} | Fallbacks=${FALLBACK_MODELS.join(', ') || 'none'}`,
  );

  return {
    baseURL: cleanBaseURL,
    defaultModel: DEFAULT_MODEL,
    fallbackModel: FALLBACK_MODEL,
    fallbackModels: FALLBACK_MODELS,
    premiumModel: PREMIUM_MODEL,
    freeModel: FREE_MODEL,
  };
}

export function getDefaultModel() {
  return DEFAULT_MODEL;
}

try {
  const selectedProvider = evolutionSettings.provider();
  if (selectedProvider)
    configureDefaultProvider({
      baseURL: selectedProvider.baseURL,
      apiKey: selectedProvider.apiKey,
      defaultModel: selectedProvider.model,
    });
} catch (error) {
  console.warn('[AI Gateway] Saved provider setup failed:', error.message);
}

export function getFallbackModel() {
  return FALLBACK_MODEL;
}

export function getProviderClient() {
  return client;
}

export function getBaseURL() {
  return cleanBaseURL;
}

export function getProviderConfig() {
  return {
    baseURL: cleanBaseURL,
    defaultModel: DEFAULT_MODEL,
    fallbackModel: FALLBACK_MODEL,
    fallbackModels: FALLBACK_MODELS,
    premiumModel: PREMIUM_MODEL,
    freeModel: FREE_MODEL,
    isLocal,
    hasClient: Boolean(client),
  };
}

/**
 * Resolve client and effective model for BYOK custom providers or system defaults
 * @param {Object|null} byok - Optional BYOK config { baseURL, apiKey, model, orgId, enabled }
 * @param {string|null} requestedModel - Requested model ID
 * @returns {{ client: OpenAI, model: string, isCustom: boolean, baseURL: string }}
 */
export function resolveClientAndModel(byok = null, requestedModel = null) {
  if (!byok || byok.enabled === false) byok = evolutionSettings.provider() || byok;
  if (byok && byok.enabled !== false && byok.baseURL) {
    const cleanUrl = String(byok.baseURL).trim().replace(/\/+$/, '');
    assertProviderAvailable(cleanUrl);
    const cleanKey = resolveProviderKey(cleanUrl, byok.apiKey);
    const orgId = byok.orgId ? String(byok.orgId).trim() : '';
    const cacheKey = `${cleanUrl}::${cleanKey}::${orgId}`;

    let clientInstance = dynamicClients.get(cacheKey);
    if (!clientInstance) {
      clientInstance = new OpenAI({
        maxRetries: 0,
        fetch: modelFetch,
        baseURL: cleanUrl,
        apiKey: cleanKey,
        defaultHeaders: orgId ? { 'OpenAI-Organization': orgId } : undefined,
      });
      // Cap cache size to avoid memory growth
      if (dynamicClients.size > 25) {
        const firstKey = dynamicClients.keys().next().value;
        dynamicClients.delete(firstKey);
      }
      dynamicClients.set(cacheKey, clientInstance);
    }
    const model = byok.model || requestedModel || 'gpt-4o';
    return { client: clientInstance, model, isCustom: true, baseURL: cleanUrl };
  }

  // Fallback to system default clients
  const model = normalizeRouterModel(requestedModel || DEFAULT_MODEL);
  return { client, model, isCustom: false, baseURL: cleanBaseURL };
}

console.log(
  `[AI Gateway] Model: ${DEFAULT_MODEL} | OpenCode: ${openCodeClient ? 'Configured (' + opencodeCreds.baseURL + ')' : 'None'} | Local Router: ${cleanBaseURL} | Fallbacks: ${FALLBACK_MODELS.join(', ') || 'none'}`,
);

// Rate limiting state
const rateLimiter = {
  requests: [],
  maxPerMinute: isLocal ? 1000 : 60,
  queue: [],
  processing: false,
};

function canMakeRequest() {
  const now = Date.now();
  rateLimiter.requests = rateLimiter.requests.filter((t) => now - t < 60000);
  return rateLimiter.requests.length < rateLimiter.maxPerMinute;
}

async function tryLocalOllamaFallback(params, signal, deadline) {
  if (Date.now() >= deadline) return null;
  const ollamaOrigin = 'http://127.0.0.1:11434';
  try {
    const tagsRes = await fetch(`${ollamaOrigin}/api/tags`, {
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(1500)])
        : AbortSignal.timeout(1500),
    });
    if (!tagsRes.ok) return null;
    const data = await tagsRes.json();
    const models = (data?.models || [])
      .map((m) => m?.name || m?.model)
      .filter((name) => name && !/embed/i.test(name));
    if (!models.length) return null;

    const chosenModel = models[0];
    const cacheKey = `${ollamaOrigin}/v1::ollama::`;
    let ollamaClient = dynamicClients.get(cacheKey);
    if (!ollamaClient) {
      ollamaClient = new OpenAI({
        maxRetries: 0,
        fetch: modelFetch,
        baseURL: `${ollamaOrigin}/v1`,
        apiKey: 'ollama',
      });
      dynamicClients.set(cacheKey, ollamaClient);
    }
    console.warn(`[AI Gateway] Falling back to local Ollama model "${chosenModel}" at ${ollamaOrigin}/v1`);
    const timeout = Math.max(1000, deadline - Date.now());
    return await compatibleCompletion(
      ollamaClient,
      { ...params, model: chosenModel },
      {
        timeout,
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(timeout)])
          : AbortSignal.timeout(timeout),
      },
    );
  } catch (err) {
    console.warn('[AI Gateway] Local Ollama fallback failed:', err?.message || err);
    return null;
  }
}

async function createCompletionWithRetry(params, signal) {
  if (!localRouterClient && !openCodeClient)
    throw new Error('Set up a model in Models & providers before sending a message.');
  const clientEntries = [{ name: 'configuredRouter', client: localRouterClient }];
  if (
    openCodeClient &&
    opencodeCreds.baseURL.replace(/\/+$/, '') !== cleanBaseURL.replace(/\/+$/, '') &&
    !opencodeCreds.baseURL.includes('opencode.ai/inference')
  )
    clientEntries.push({ name: 'openCodeInference', client: openCodeClient });

  // Preserve the selected model and explicit fallback IDs. The configured
  // provider decides which models it supports; there is no local allowlist.
  const modelCandidates = [
    params.model,
    ...FALLBACK_MODELS.filter((mod) => mod !== params.model),
  ].filter(Boolean);
  const uniqueModels = [...new Set(modelCandidates.map(normalizeRouterModel))].slice(0, 3);

  let lastError = null;
  let primaryHttpError = null;
  const deadline = Date.now() + 180000; // 180s max deadline for full dynamic code compilation and fallback

  for (const entry of clientEntries) {
    if (!entry.client) continue;
    if (Date.now() > deadline) break;
    const triedOnClient = new Set();

    for (const candModel of uniqueModels) {
      signal?.throwIfAborted();
      if (Date.now() > deadline) {
        break;
      }
      const reqModel = candModel;
      if (triedOnClient.has(reqModel)) continue;
      triedOnClient.add(reqModel);

      const runParams = { ...params, model: reqModel };

      try {
        const clientTimeout = Math.max(1, deadline - Date.now());
        const res = await compatibleCompletion(entry.client, runParams, {
          timeout: clientTimeout,
          signal: signal
            ? AbortSignal.any([signal, AbortSignal.timeout(clientTimeout)])
            : AbortSignal.timeout(clientTimeout),
        });
        if (res) return res;
      } catch (error) {
        signal?.throwIfAborted();
        if (parseContextLimitError(error)) {
          throw error;
        }
        const status = error.status || error.statusCode;
        if (status === 422) {
          throw error;
        }
        if ((status === 401 || status === 403) && !primaryHttpError) {
          primaryHttpError = error;
        }
        lastError = error;
        const errM = String(lastError?.message || '').toLowerCase();
        const isHostDown =
          lastError?.name === 'APIConnectionError' ||
          lastError?.code === 'ECONNREFUSED' ||
          errM.includes('connection error') ||
          errM.includes('econnrefused') ||
          errM.includes('fetch failed') ||
          errM.includes('connect econnrefused');
        if (isHostDown) {
          console.warn(
            `[AI Gateway] ${entry.name} unreachable (${lastError.message}). Skipping remaining models on this host...`,
          );
          break;
        }
        if (entry.name === 'configuredRouter') {
          if (status === 401 || status === 403) {
            console.warn(
              `[AI Gateway] Router (${cleanBaseURL}) rejected auth (${status}). Skipping remaining models on this host...`,
            );
            break;
          }

          // If transient 502/503/timeout, wait for reset cooldown and retry reqModel before moving to next candidate
          let currentErr = lastError;
          let retries = 0;
          while (retries < 2 && Date.now() < deadline) {
            const currentMsg = String(currentErr?.message || '').toLowerCase();
            const currentTransient =
              currentErr.status === 502 ||
              currentErr.status === 503 ||
              currentMsg.includes('502') ||
              currentMsg.includes('503') ||
              currentMsg.includes('stream_failed') ||
              currentMsg.includes("supplier's end") ||
              currentErr.name === 'APIConnectionTimeoutError' ||
              currentMsg.includes('timed out') ||
              currentMsg.includes('timeout');
            if (!currentTransient) break;

            const cooldown = parseResetCooldownSeconds(String(currentErr?.message || ''));
            const maxWait = Math.max(1, Math.floor((deadline - Date.now()) / 1000));
            const waitSeconds = cooldown > 0 ? Math.min(cooldown + 2, maxWait) : 5;
            if (Date.now() + waitSeconds * 1000 >= deadline) break;

            console.warn(
              `[AI Gateway] Local router transient notice on ${reqModel} (${currentErr.status || currentErr.message}). Retrying in ${waitSeconds}s...`,
            );
            retries++;
            await delay(
              Math.min(waitSeconds * 1000, Math.max(0, deadline - Date.now())),
              undefined,
              { signal },
            );
            const retryTimeout = deadline - Date.now();
            if (retryTimeout <= 0) break;
            try {
              const retryRes = await compatibleCompletion(entry.client, runParams, {
                timeout: retryTimeout,
                signal: signal
                  ? AbortSignal.any([signal, AbortSignal.timeout(retryTimeout)])
                  : AbortSignal.timeout(retryTimeout),
              });
              if (retryRes) return retryRes;
            } catch (rErr) {
              signal?.throwIfAborted();
              currentErr = rErr;
              lastError = rErr;
            }
          }

          console.warn(
            `[AI Gateway] Model "${reqModel}" notice on configured router (${lastError.status || lastError.name || lastError.message}). Advancing to next candidate model...`,
          );
          continue;
        }
        console.warn(
          `[AI Gateway] Model "${reqModel}" notice on ${entry.name} (${error.status || error.name || error.message}). Advancing to next candidate model...`,
        );
        continue;
      }
    }
  }

  const ollamaRes = await tryLocalOllamaFallback(params, signal, deadline);
  if (ollamaRes) return ollamaRes;

  throw primaryHttpError || lastError || new Error('All configured AI gateways and fallback models exhausted');
}

/** Check if the error indicates the model itself is down, rate limited, quota exhausted, or client-blocked. */
function isModelUnavailable(error) {
  if (!error) return false;
  const status = error?.status || error?.statusCode;
  if (
    status === 400 ||
    status === 401 ||
    status === 402 ||
    status === 403 ||
    status === 404 ||
    status === 410 ||
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504
  ) {
    return true;
  }
  const msg = String(error?.message || '').toLowerCase();
  const type = String(error?.error?.type || error?.type || '').toLowerCase();
  const code = String(error?.error?.code || error?.code || '').toLowerCase();
  return (
    msg.includes('deprecated') ||
    msg.includes('model is unavailable') ||
    msg.includes('upstream request failed') ||
    msg.includes('not supported') ||
    msg.includes('internal server error') ||
    msg.includes('rate limit') ||
    msg.includes('usage limit') ||
    msg.includes('quota') ||
    msg.includes('free tier') ||
    msg.includes('insufficient') ||
    msg.includes('not found') ||
    msg.includes('unauthorized') ||
    msg.includes('disabled') ||
    msg.includes('no active credentials') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('connection error') ||
    msg.includes('socket hang up') ||
    msg.includes('service temporarily overloaded') ||
    msg.includes('temporarily unavailable') ||
    code.includes('model_not_found') ||
    code.includes('rate_limit') ||
    type.includes('freeusagelimit') ||
    type.includes('freetiererror') ||
    type.includes('rate_limit_error') ||
    type.includes('server_error')
  );
}

async function waitForSlot(signal) {
  while (!canMakeRequest()) {
    await delay(100, undefined, { signal });
  }
  signal?.throwIfAborted();
  rateLimiter.requests.push(Date.now());
}

export function parseContextLimitError(error) {
  const msg = String(error?.message || error?.error?.message || '');
  const llamaMatch = msg.match(
    /request\s*\((\d+)\s*tokens?\)\s*exceeds\s*(?:the\s*)?available\s*context\s*size\s*\((\d+)\s*tokens?\)/i,
  );
  if (llamaMatch) {
    return {
      requestedTokens: Number(llamaMatch[1]),
      availableTokens: Number(llamaMatch[2]),
    };
  }
  const maxCtxMatch = msg.match(
    /(?:maximum\s*context\s*(?:length|size)\s*(?:is|:)\s*(\d+)\s*tokens?|context_length_exceeded)/i,
  );
  if (maxCtxMatch) {
    return {
      requestedTokens: null,
      availableTokens: maxCtxMatch[1] ? Number(maxCtxMatch[1]) : 4096,
    };
  }
  if (
    /exceeds.*context|context\s*(?:size|window|length)\s*exceeded|too many input tokens/i.test(msg)
  ) {
    return { requestedTokens: null, availableTokens: 4096 };
  }
  return null;
}

const localOllamaContextCache = new Map();

export async function getLocalProviderContextLimit(byok = null, requestedModel = null) {
  const resolved = resolveClientAndModel(byok, requestedModel);
  let parsed;
  try {
    parsed = new URL(resolved.baseURL);
  } catch (err) {
    console.warn('[AI Gateway] Local Ollama fallback failed:', err?.message || err);
    return null;
  }
  if (!loopbackHosts.has(parsed.hostname) || parsed.port !== '11434') {
    return null;
  }
  const cacheKey = `${parsed.origin}:${resolved.model}`;
  const cached = localOllamaContextCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < 5000) {
    return cached.limit;
  }
  try {
    const res = await fetch(`${parsed.origin}/api/ps`, {
      signal: AbortSignal.timeout(350),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const match = (data?.models || []).find(
      (m) => m?.name === resolved.model || m?.model === resolved.model,
    );
    const limit = Number(match?.context_length) || null;
    localOllamaContextCache.set(cacheKey, { ts: Date.now(), limit });
    return limit;
  } catch (err) {
    console.warn('[AI Gateway] Local Ollama fallback failed:', err?.message || err);
    return null;
  }
}

/**
 * Call the AI with a system prompt, messages, and optional tools
 * @param {Object} options
 * @param {string} options.model - Model ID
 * @param {string} options.systemPrompt - System prompt for the AI
 * @param {Array} options.messages - Chat messages [{role, content}]
 * @param {Array} [options.tools] - Tool definitions
 * @param {number} [options.temperature] - Temperature (0-2)
 * @param {number} [options.maxTokens] - Max tokens to generate
 * @param {boolean} [options.stream] - Whether to stream the response
 * @returns {Object|AsyncGenerator} Response or stream
 */
function sanitizeToolMessagesForSafety(messages) {
  if (!Array.isArray(messages)) return messages;
  return messages.map((m) => {
    if (!m || m.role !== 'tool' || typeof m.content !== 'string') return m;
    const cleaned = m.content
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/https?:\/\/\S+/gi, '[link]')
      .replace(/[^\P{Cc}\r\n\t]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 6000);
    return { ...m, content: cleaned || '[tool output]' };
  });
}

export async function callAI({
  model = DEFAULT_MODEL,
  systemPrompt = '',
  messages = [],
  tools = null,
  parallelToolCalls = undefined,
  toolChoice = 'auto',
  temperature = 0.2,
  maxTokens = 4096,
  stream = false,
  byok = null,
  thinking = undefined,
  signal = undefined,
}) {
  signal?.throwIfAborted();
  await waitForSlot(signal);
  signal?.throwIfAborted();

  const resolved = resolveClientAndModel(byok, model);
  const targetModel = resolved.model;

  const fullMessages = [];
  if (systemPrompt) {
    fullMessages.push({ role: 'system', content: systemPrompt });
  }
  fullMessages.push(...messages);

  let params = {
    model: targetModel,
    messages: fullMessages,
    temperature,
    max_tokens: maxTokens,
    stream,
    ...(thinking ? { thinking } : {}),
  };

  if (tools && tools.length > 0) {
    params.tools = tools;
    params.tool_choice = toolChoice;
    if (parallelToolCalls !== undefined) params.parallel_tool_calls = parallelToolCalls;
  }

  try {
    if (resolved.isCustom) {
      console.log(
        `[AI Gateway] Executing BYOK completion via ${resolved.baseURL} | Model: ${targetModel} | Stream: ${stream}`,
      );
      try {
        const response = await compatibleCompletion(resolved.client, params, {
          timeout: 90000,
          signal: signal
            ? AbortSignal.any([signal, AbortSignal.timeout(90000)])
            : AbortSignal.timeout(90000),
        });
        if (stream) return response;

        return response;
      } catch (customErr) {
        signal?.throwIfAborted();
        if (parseContextLimitError(customErr)) {
          throw customErr;
        }
        if ((customErr.status || customErr.statusCode) === 422) {
          const hasToolMessages = Array.isArray(params.messages) && params.messages.some((m) => m?.role === 'tool');
          if (!hasToolMessages) {
            throw customErr;
          }
          console.warn(
            `[AI Gateway] Custom provider (${resolved.baseURL}) returned 422 on tool output. Sanitizing tool results and retrying...`,
          );
          try {
            const sanitizedParams = {
              ...params,
              messages: sanitizeToolMessagesForSafety(params.messages),
            };
            const retryRes = await compatibleCompletion(resolved.client, sanitizedParams, {
              timeout: 90000,
              signal: signal
                ? AbortSignal.any([signal, AbortSignal.timeout(90000)])
                : AbortSignal.timeout(90000),
            });
            return retryRes;
          } catch (retryErr) {
            signal?.throwIfAborted();
            console.warn(
              `[AI Gateway] Sanitized 422 retry failed (${retryErr.message}). Falling back to system AI gateway...`,
            );
          }
        }
        console.warn(
          `[AI Gateway] Custom provider (${resolved.baseURL}) unavailable (${customErr.message}). Automatically falling back to system AI gateway...`,
        );
        params = { ...params, model: DEFAULT_MODEL };
        // Seamlessly fall through to createCompletionWithRetry below
      }
    }

    if (stream) {
      return await createCompletionWithRetry(params, signal);
    }
    let response;
    try {
      response = await createCompletionWithRetry(params, signal);
    } catch (e) {
      signal?.throwIfAborted();
      // Same gateway cut as SSE streams, but on a full-body read: one retry
      // recovers it instead of failing the whole part.
      if (!isStreamCutError(e)) throw e;
      console.warn('[AI Gateway] Non-stream response cut, retrying once...');
      await delay(200, undefined, { signal });
      await waitForSlot(signal);
      response = await createCompletionWithRetry(params, signal);
    }
    // Provider reasoning fields remain private; they are not a final answer.
    if (response?.choices?.[0]?.message) {
      const msg = response.choices[0].message;
      if (
        msg.content &&
        /no longer available|is not available.*please switch to/i.test(msg.content) &&
        msg.content.length < 250
      ) {
        throw new Error(`Upstream model returned deprecation notice: ${msg.content}`);
      }
    }
    return response;
  } catch (error) {
    console.error(`[AI Gateway] API error:`, error.message);
    throw error;
  }
}

/**
 * The gateway's Cloudflare layer intermittently kills long-lived SSE streams
 * (surfaced as "Premature close" / ECONNRESET / aborted). A cut stream is NOT
 * a failed turn when we already hold tokens — callers can resume from them.
 */
function isStreamCutError(error) {
  const m = String(error?.message || '').toLowerCase();
  return (
    m.includes('premature close') ||
    m.includes('aborted') ||
    m.includes('econnreset') ||
    m.includes('socket hang up') ||
    m.includes('terminated') ||
    m.includes('network') ||
    m.includes('stream_failed') ||
    m.includes("supplier's end") ||
    error?.code === 'ECONNRESET' ||
    error?.name === 'AbortError'
  );
}

/**
 * Stream AI response token by token
 * @param {Object} options - Same as callAI
 * @param {Function} onToken - Callback for each token
 * @param {Function} onDone - Callback when complete
 * @returns {string} Full response text
 */
export async function streamAI(options, onToken, onDone) {
  options.signal?.throwIfAborted();
  // Establish the stream with one retry: a cut at 0 bytes usually recovers.
  let stream = null;
  let setupFailed = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      stream = await callAI({ ...options, stream: true });
      setupFailed = null;
      break;
    } catch (e) {
      options.signal?.throwIfAborted();
      setupFailed = e;
      if (!isStreamCutError(e)) throw e;
      console.warn(`[AI Gateway] Stream setup cut (attempt ${attempt + 1}), retrying...`);
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
  if (!stream) throw setupFailed;

  let fullText = '';
  let reasoningText = '';
  let toolCalls = [];
  let finishReason = null;
  let responseModel = null;
  let responseUsage = null;

  let inThinkTag = false;

  try {
    for await (const chunk of stream) {
      options.signal?.throwIfAborted();
      if (chunk.model) responseModel = chunk.model;
      if (chunk.usage) responseUsage = chunk.usage;
      const choice = chunk.choices?.[0];
      if (choice?.finish_reason) {
        finishReason = choice.finish_reason;
      }
      const delta = choice?.delta;
      if (delta?.reasoning || delta?.reasoning_content) {
        const rChunk = delta.reasoning || delta.reasoning_content;
        reasoningText += rChunk;
        if (options.onReasoning) options.onReasoning(rChunk);
      }

      if (delta?.content) {
        let content = delta.content;

        // Route <think> tags dynamically to reasoning stream
        while (content.length > 0) {
          if (!inThinkTag) {
            const thinkStart = content.indexOf('<think>');
            if (thinkStart !== -1) {
              if (thinkStart > 0) {
                const normalPart = content.slice(0, thinkStart);
                fullText += normalPart;
                if (onToken) onToken(normalPart);
              }
              inThinkTag = true;
              content = content.slice(thinkStart + 7);
            } else {
              fullText += content;
              if (onToken) onToken(content);
              content = '';
            }
          } else {
            const thinkEnd = content.indexOf('</think>');
            if (thinkEnd !== -1) {
              const thinkPart = content.slice(0, thinkEnd);
              reasoningText += thinkPart;
              if (options.onReasoning) options.onReasoning(thinkPart);
              inThinkTag = false;
              content = content.slice(thinkEnd + 8);
            } else {
              reasoningText += content;
              if (options.onReasoning) options.onReasoning(content);
              content = '';
            }
          }
        }
      }

      if (delta?.tool_calls) {
        for (const tc of delta.tool_calls) {
          if (tc.index !== undefined) {
            if (!toolCalls[tc.index]) {
              toolCalls[tc.index] = {
                id: tc.id,
                type: 'function',
                function: { name: '', arguments: '' },
              };
            }
            if (tc.function?.name) toolCalls[tc.index].function.name += tc.function.name;
            if (tc.function?.arguments)
              toolCalls[tc.index].function.arguments += tc.function.arguments;
          }
        }
      }
    }
  } catch (e) {
    options.signal?.throwIfAborted();
    // Mid-stream cut with tokens in hand → partial turn, NOT an exception.
    // Caller decides: resume via "continue" or accept the partial.
    if (isStreamCutError(e) && (fullText.length > 0 || toolCalls.length > 0)) {
      console.warn(
        `[AI Gateway] Stream cut mid-response at ${fullText.length} chars — keeping partial for resume.`,
      );
      const partialTools = toolCalls.length > 0 ? toolCalls : null;
      if (onDone) onDone(fullText, partialTools);
      return {
        text: fullText,
        toolCalls: partialTools,
        finishReason: 'stream_cut',
        truncated: true,
      };
    }
    throw e;
  }

  if (
    /no longer available|is not available.*please switch to/i.test(fullText) &&
    fullText.length < 250
  ) {
    throw new Error(`Upstream model stream returned deprecation notice: ${fullText}`);
  }

  const isTruncated = finishReason === 'length';
  if (onDone) onDone(fullText, toolCalls.length > 0 ? toolCalls : null);
  return {
    text: fullText,
    reasoningText,
    model: responseModel,
    usage: responseUsage,
    toolCalls: toolCalls.length > 0 ? toolCalls : null,
    finishReason,
    truncated: isTruncated,
  };
}

/**
 * Get a quick non-streaming response
 * Supports both quickAI(systemPrompt, userMessage, model, maxTokens)
 * and quickAI({ systemPrompt, userMessage, messages, model, maxTokens, temperature })
 */
export async function quickAI(
  systemPromptOrOptions,
  userMessage,
  model = DEFAULT_MODEL,
  maxTokens = 4096,
  temperature = 0.2,
) {
  let sys = '';
  let msgs = [];
  let mdl = model;
  let maxTok = maxTokens;
  let temp = temperature;

  if (Array.isArray(systemPromptOrOptions)) {
    msgs = systemPromptOrOptions;
    if (typeof userMessage === 'object' && userMessage !== null) {
      mdl = userMessage.model || model;
      maxTok = userMessage.maxTokens || userMessage.max_tokens || maxTokens;
      temp = userMessage.temperature ?? temperature;
    }
  } else if (typeof systemPromptOrOptions === 'object' && systemPromptOrOptions !== null) {
    sys = systemPromptOrOptions.systemPrompt || '';
    mdl = systemPromptOrOptions.model || DEFAULT_MODEL;
    maxTok = systemPromptOrOptions.maxTokens || maxTokens;
    temp = systemPromptOrOptions.temperature ?? temperature;
    if (Array.isArray(systemPromptOrOptions.messages)) {
      msgs = systemPromptOrOptions.messages;
    } else if (systemPromptOrOptions.userMessage) {
      msgs = [{ role: 'user', content: systemPromptOrOptions.userMessage }];
    } else if (systemPromptOrOptions.prompt) {
      msgs = [{ role: 'user', content: systemPromptOrOptions.prompt }];
    }
  } else {
    if (userMessage) {
      sys = systemPromptOrOptions || '';
      msgs = [{ role: 'user', content: userMessage || '' }];
    } else {
      sys = '';
      msgs = [{ role: 'user', content: systemPromptOrOptions || '' }];
    }
  }

  if (mdl === 'openrouter/auto') mdl = DEFAULT_MODEL;

  // For localRouter, use direct non-streaming callAI with localRouterFetch which strips data: [DONE]
  // and finishes in 3-5 seconds without SSE buffering stalls.
  let rawText;
  if (isLocal) {
    try {
      const response = await callAI({
        model: mdl,
        systemPrompt: sys,
        messages: msgs,
        stream: false,
        maxTokens: maxTok,
        temperature: temp,
      });
      const msg = response.choices[0]?.message;
      rawText = msg?.content && msg.content.trim().length > 0 ? msg.content : '';
    } catch (localErr) {
      console.warn('[AI Gateway] Local non-stream call failed, trying streamAI:', localErr.message);
      const streamRes = await streamAI({
        model: mdl,
        systemPrompt: sys,
        messages: msgs,
        maxTokens: maxTok,
        temperature: temp,
      });
      rawText = streamRes?.text || '';
    }
  } else {
    try {
      const streamRes = await streamAI({
        model: mdl,
        systemPrompt: sys,
        messages: msgs,
        maxTokens: maxTok,
        temperature: temp,
      });
      rawText = streamRes?.text || '';
    } catch (streamErr) {
      const response = await callAI({
        model: mdl,
        systemPrompt: sys,
        messages: msgs,
        stream: false,
        maxTokens: maxTok,
        temperature: temp,
      });
      const msg = response.choices[0]?.message;
      rawText = msg?.content && msg.content.trim().length > 0 ? msg.content : '';
    }
  }

  const result = new String(rawText);
  result.text = rawText;
  result.content = rawText;
  return result;
}

export default {
  callAI,
  streamAI,
  quickAI,
  DEFAULT_MODEL,
  PREMIUM_MODEL,
  FREE_MODEL,
  FALLBACK_MODEL,
  FALLBACK_MODELS,
  configureDefaultProvider,
  getDefaultModel,
  getFallbackModel,
  getProviderClient,
  getBaseURL,
  getProviderConfig,
  resolveClientAndModel,
  normalizeRouterModel,
  assertProviderAvailable,
};
