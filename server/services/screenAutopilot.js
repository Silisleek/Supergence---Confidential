// SIS 1.0 — Concurrent Immediate Screen Autopilot & Region Inspector
// Uses the already configured default model from Supergence settings (resolveClientAndModel).
// Supports non-blocking concurrent execution, 2-3s action cadence, on-screen auto-disappearing
// HUD messages, and specific screen-region screenshot self-inspection.

import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { resolveClientAndModel } from '../api/provider.js';
import screenPerception from './screenPerception.js';

const activeRuns = new Map();
const textOnlyCache = new Set();

function emitBroadcast(event, payload) {
  import('../orchestrator/brain.js')
    .then(({ default: brain }) => {
      if (typeof brain?.broadcast === 'function') {
        brain.broadcast(event, payload);
      }
    })
    .catch(() => {});
}

async function callConfiguredDefaultModel({ systemPrompt, userText, imageJpeg = null, maxTokens = 2048 }) {
  const { client, model, baseURL } = resolveClientAndModel();
  if (!client || !model) {
    throw new Error('No default model is configured in Supergence settings.');
  }
  const cacheKey = `${baseURL}::${model}`;
  const useImage = Boolean(imageJpeg) && !textOnlyCache.has(cacheKey);

  const buildMessages = (withImage) => [
    { role: 'system', content: systemPrompt },
    {
      role: 'user',
      content: withImage
        ? [
            { type: 'text', text: userText },
            { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${imageJpeg}` } },
          ]
        : userText,
    },
  ];

  const extractReply = (resp) => {
    const msg = resp?.choices?.[0]?.message;
    const raw = typeof msg?.content === 'string' ? msg.content : '';
    const cleaned = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    if (cleaned) return cleaned;
    const reasoning = typeof msg?.reasoning_content === 'string' ? msg.reasoning_content : '';
    return reasoning.trim();
  };

  try {
    const resp = await client.chat.completions.create({
      model,
      messages: buildMessages(useImage),
      max_tokens: maxTokens,
      temperature: 0.15,
    });
    return {
      model,
      text: extractReply(resp),
      usedVision: useImage,
    };
  } catch (err) {
    const errStr = String(err?.message || err?.status || '');
    if (useImage && /image|vision|multimodal|content|400|404|415|422/i.test(errStr)) {
      textOnlyCache.add(cacheKey);
      const resp = await client.chat.completions.create({
        model,
        messages: buildMessages(false),
        max_tokens: maxTokens,
        temperature: 0.15,
      });
      return {
        model,
        text: extractReply(resp),
        usedVision: false,
      };
    }
    if ((err?.status || err?.statusCode) === 422) {
      const sanitizedText = String(userText || '')
        .replace(/https?:\/\/\S+/gi, '[link]')
        .replace(/[^\x20-\x7E\n]/g, ' ')
        .slice(0, 5000);
      const resp = await client.chat.completions.create({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: sanitizedText },
        ],
        max_tokens: maxTokens,
        temperature: 0.15,
      });
      return {
        model,
        text: extractReply(resp),
        usedVision: false,
      };
    }
    throw err;
  }
}

function parseJsonObject(raw) {
  const cleaned = String(raw || '').replace(/^```(?:json)?\s*|\s*```$/gi, '').trim();
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]);
  } catch {
    return null;
  }
}

/**
 * Write an auto-disappearing message on screen (both native Windows overlay and web HUD).
 */
export async function writeScreenNote({ text, title = 'Supergence', durationMs = 5000, position = 'top-right' }) {
  const cleanDuration = Math.max(1000, Math.min(30000, Number(durationMs) || 5000));
  emitBroadcast('screen-overlay-message', {
    id: randomUUID(),
    title,
    text,
    durationMs: cleanDuration,
    position,
    timestamp: Date.now(),
  });
  if (screenPerception.isAvailable()) {
    return await screenPerception.writeOnScreen({ text, title, durationMs: cleanDuration, position });
  }
  return { success: true, text, title, durationMs: cleanDuration, position, webOnly: true };
}

/**
 * Capture a screenshot of a specific part of the screen, let the configured default model
 * inspect it directly (image + OCR/UIA, with automatic text-only fallback), and reply.
 */
export async function inspectScreenRegion({
  x,
  y,
  width,
  height,
  question = 'Describe what is in this part of the screen and answer clearly.',
  writeToScreen = true,
  durationMs = 7000,
} = {}) {
  const region = {
    x: Math.round(Number(x) || 0),
    y: Math.round(Number(y) || 0),
    width: Math.max(16, Math.round(Number(width) || 400)),
    height: Math.max(16, Math.round(Number(height) || 300)),
  };

  const perceived = await screenPerception.perceiveScreen({
    region,
    includeOcr: true,
    includeUia: true,
    includeAsciiMap: false,
    includeImage: true,
    maxControls: 40,
    maxOcr: 80,
  });

  if (!perceived.success) {
    return { success: false, error: perceived.error || 'Failed to capture screen region.' };
  }

  const systemPrompt = [
    'You are Supergence inspecting a specific captured region of the user screen.',
    'Answer the user question concisely and accurately based strictly on the captured region image and extracted OCR/UI controls.',
  ].join(' ');

  const userText = [
    `User question: ${question}`,
    `Captured Region: x=${region.x}, y=${region.y}, width=${region.width}, height=${region.height}`,
    '',
    perceived.modelView,
  ].join('\n');

  const ai = await callConfiguredDefaultModel({
    systemPrompt,
    userText,
    imageJpeg: perceived.imageJpeg || null,
    maxTokens: 600,
  });

  if (writeToScreen && ai.text) {
    await writeScreenNote({
      title: 'Region Reply',
      text: ai.text,
      durationMs,
      position: 'top-right',
    });
  }

  emitBroadcast('screen-hud-reply', {
    kind: 'region',
    region,
    model: ai.model,
    usedVision: ai.usedVision,
    reply: ai.text,
    imageDataUrl: perceived.imageJpeg ? `data:image/jpeg;base64,${perceived.imageJpeg}` : null,
    timestamp: Date.now(),
  });

  return {
    success: true,
    region,
    model: ai.model,
    usedVision: ai.usedVision,
    reply: ai.text,
    imageDataUrl: perceived.imageJpeg ? `data:image/jpeg;base64,${perceived.imageJpeg}` : null,
    ocrCount: perceived.ocrLines?.length || 0,
    controlCount: perceived.controls?.length || 0,
  };
}

/**
 * Start a non-blocking, immediate screen autopilot run with a 2-3s cadence
 * using the configured default model. Runs concurrently with chat/voice/other tasks.
 */
export function startScreenAutopilot({
  instruction,
  delayMs = 2500,
  maxSteps = 8,
  writeToScreen = true,
} = {}) {
  if (!instruction || typeof instruction !== 'string' || !instruction.trim()) {
    throw new Error('An instruction is required.');
  }
  const runId = randomUUID();
  const controller = new AbortController();
  const stepDelay = Math.max(500, Math.min(10000, Number(delayMs) || 2500));
  const limit = Math.max(1, Math.min(20, Number(maxSteps) || 8));

  const state = {
    runId,
    instruction: instruction.trim(),
    status: 'running',
    steps: [],
    reply: null,
    startedAt: Date.now(),
    controller,
  };
  activeRuns.set(runId, state);

  const execute = async () => {
    const history = [];
    try {
      for (let step = 1; step <= limit; step++) {
        if (controller.signal.aborted) break;

        const screen = await screenPerception.perceiveScreen({
          includeOcr: true,
          includeUia: true,
          includeAsciiMap: true,
          includeImage: false,
        });
        if (!screen.success) {
          throw new Error(screen.error || 'Screen perception failed.');
        }

        const systemPrompt = [
          'You are Supergence Live Autopilot controlling the user screen immediately.',
          'Respond with ONE JSON object only.',
          'If more work is needed, return {"action":"click|double_click|right_click|move|drag|scroll|type|hotkey|focus_window|window_action|launch_app","x":0,"y":0,"toX":0,"toY":0,"delta":-3,"text":"","enter":false,"keys":[],"windowTitle":"","target":"","screenNote":"short note for user","done":false}.',
          'When the goal is complete or you are answering a question, return {"done":true,"reply":"concise answer","screenNote":"short note for user"}.',
          'Use exact @(cx,cy) coordinates from the screen controls or OCR text.',
        ].join(' ');

        const userText = [
          `Goal: ${state.instruction}`,
          history.length ? `Completed steps:\n${history.join('\n')}` : 'Completed steps: none',
          '',
          screen.modelView,
        ].join('\n');

        const ai = await callConfiguredDefaultModel({ systemPrompt, userText, maxTokens: 2048 });
        const plan = parseJsonObject(ai.text);

        if (!plan) {
          const fallbackMsg = ai.text || 'Model returned an empty response. Try again.';
          state.status = ai.text ? 'completed' : 'failed';
          state.reply = fallbackMsg;
          if (!ai.text) state.error = fallbackMsg;
          if (writeToScreen) {
            await writeScreenNote({ title: 'Supergence', text: fallbackMsg, durationMs: 6000 });
          }
          emitBroadcast('screen-hud-reply', {
            runId,
            kind: 'autopilot',
            model: ai.model,
            reply: fallbackMsg,
            done: true,
            timestamp: Date.now(),
          });
          break;
        }

        if (plan.done || !plan.action) {
          const reply = plan.reply || plan.screenNote || 'Done.';
          state.status = 'completed';
          state.reply = reply;
          if (writeToScreen && reply) {
            await writeScreenNote({ title: 'Supergence', text: reply, durationMs: 6000 });
          }
          emitBroadcast('screen-hud-reply', {
            runId,
            kind: 'autopilot',
            model: ai.model,
            reply,
            done: true,
            steps: state.steps,
            timestamp: Date.now(),
          });
          break;
        }

        const actResult = await screenPerception.actOnScreen({
          ...plan,
          seeAfter: false,
        });

        const summary = `Step ${step}: ${plan.action}${actResult.success ? ` -> ${actResult.message}` : ` -> failed (${actResult.error})`}`;
        history.push(summary);
        state.steps.push({ step, plan, result: actResult, timestamp: Date.now() });

        if (writeToScreen) {
          await writeScreenNote({
            title: `Step ${step}`,
            text: plan.screenNote || actResult.message || plan.action,
            durationMs: Math.max(2500, stepDelay),
          });
        }

        emitBroadcast('screen-hud-step', {
          runId,
          step,
          action: plan.action,
          message: actResult.message || actResult.error,
          model: ai.model,
          timestamp: Date.now(),
        });

        if (!actResult.success) {
          state.status = 'failed';
          break;
        }

        if (step < limit && !controller.signal.aborted) {
          await delay(stepDelay, undefined, { signal: controller.signal }).catch(() => {});
        }
      }
      if (state.status === 'running') state.status = 'completed';
    } catch (err) {
      if (!controller.signal.aborted) {
        state.status = 'failed';
        state.error = err.message;
        emitBroadcast('screen-hud-reply', {
          runId,
          kind: 'error',
          reply: err.message,
          done: true,
          timestamp: Date.now(),
        });
      }
    }
  };

  // Run concurrently without blocking caller
  void execute();

  return {
    runId,
    status: state.status,
    delayMs: stepDelay,
    maxSteps: limit,
  };
}

export function stopScreenAutopilot(runId) {
  if (runId && activeRuns.has(runId)) {
    const run = activeRuns.get(runId);
    run.controller.abort();
    run.status = 'stopped';
    return true;
  }
  for (const run of activeRuns.values()) {
    run.controller.abort();
    run.status = 'stopped';
  }
  return true;
}

export function listScreenAutopilotRuns() {
  return [...activeRuns.values()].map(({ controller, ...rest }) => rest);
}
