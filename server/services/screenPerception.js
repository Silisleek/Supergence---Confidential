// SIS 1.0 — Universal Screen Perception & Immediate Action Service
// Converts the entire live desktop (windows, UI Automation tree, spatial WinRT OCR)
// into a grounded, spatially-accurate textual representation so ANY normal text-only
// model can see everything on screen and take immediate actions.

import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../../');
const SCREEN_AGENT_EXE = path.join(ROOT_DIR, 'dist', 'ScreenAgent.exe');

/**
 * Build a compact 2D ASCII spatial map of the screen so text-only models
 * can perceive window geometry, overlap, and element positions directly.
 */
export function buildSpatialAsciiMap(perception, cols = 88, rows = 24) {
  const sw = Math.max(1, perception?.screen?.width || 1920);
  const sh = Math.max(1, perception?.screen?.height || 1080);
  const sx = perception?.screen?.x || 0;
  const sy = perception?.screen?.y || 0;

  const grid = Array.from({ length: rows }, () => Array(cols).fill(' '));
  const mapX = (px) => Math.max(0, Math.min(cols - 1, Math.round(((px - sx) / sw) * (cols - 1))));
  const mapY = (py) => Math.max(0, Math.min(rows - 1, Math.round(((py - sy) / sh) * (rows - 1))));

  const writeLabel = (row, col, text, overwrite = false) => {
    if (row < 0 || row >= rows) return;
    for (let i = 0; i < text.length; i++) {
      const c = col + i;
      if (c < 0 || c >= cols) break;
      if (overwrite || grid[row][c] === ' ' || grid[row][c] === '─') {
        grid[row][c] = text[i];
      }
    }
  };

  // Draw up to 5 visible non-minimized windows (back-to-front order)
  const windows = (perception?.windows || []).filter((w) => !w.isMinimized).slice(0, 5).reverse();
  for (const win of windows) {
    const x1 = mapX(win.x);
    const y1 = mapY(win.y);
    const x2 = mapX(win.x + win.w);
    const y2 = mapY(win.y + win.h);
    if (x2 - x1 < 4 || y2 - y1 < 2) continue;

    for (let x = x1 + 1; x < x2; x++) {
      grid[y1][x] = win.isForeground ? '═' : '─';
      grid[y2][x] = win.isForeground ? '═' : '─';
    }
    for (let y = y1 + 1; y < y2; y++) {
      grid[y][x1] = win.isForeground ? '║' : '│';
      grid[y][x2] = win.isForeground ? '║' : '│';
    }
    grid[y1][x1] = win.isForeground ? '╔' : '┌';
    grid[y1][x2] = win.isForeground ? '╗' : '┐';
    grid[y2][x1] = win.isForeground ? '╚' : '└';
    grid[y2][x2] = win.isForeground ? '╝' : '┘';

    const tag = `${win.isForeground ? '*' : ''}${win.app}`;
    writeLabel(y1, x1 + 1, `[${tag.slice(0, Math.max(4, x2 - x1 - 3))}]`, true);
  }

  // Place top interactive UIA controls with [#id]
  const controls = (perception?.controls || []).slice(0, 35);
  for (const ctrl of controls) {
    const gx = mapX(ctrl.cx);
    const gy = mapY(ctrl.cy);
    const shortName = (ctrl.name || ctrl.controlType || '').slice(0, 12);
    const marker = `[${ctrl.id}${shortName ? ':' + shortName : ''}]`;
    writeLabel(gy, Math.min(cols - marker.length, Math.max(0, gx - Math.floor(marker.length / 2))), marker, false);
  }

  // Place non-overlapping OCR snippets
  const ocrLines = (perception?.ocrLines || []).slice(0, 45);
  for (const line of ocrLines) {
    const gx = mapX(line.cx);
    const gy = mapY(line.cy);
    const snippet = line.text.slice(0, 16);
    if (grid[gy][gx] === ' ') {
      writeLabel(gy, Math.min(cols - snippet.length, Math.max(0, gx)), snippet, false);
    }
  }

  // Mark cursor with '+'
  if (perception?.cursor) {
    const cx = mapX(perception.cursor.x);
    const cy = mapY(perception.cursor.y);
    if (grid[cy]?.[cx] === ' ') grid[cy][cx] = '+';
  }

  return grid.map((row) => row.join('')).join('\n');
}

function isNearDuplicate(ocrLine, controls) {
  const txt = ocrLine.text.toLowerCase();
  return controls.some((c) => {
    if (!c.name) return false;
    const cn = c.name.toLowerCase();
    const dx = Math.abs(c.cx - ocrLine.cx);
    const dy = Math.abs(c.cy - ocrLine.cy);
    return dx < 90 && dy < 32 && (cn.includes(txt) || txt.includes(cn));
  });
}

/**
 * Format perception data into a crisp, token-efficient prompt view for normal text-only models.
 */
export function formatScreenForModel(perception, options = {}) {
  const { includeAsciiMap = true, maxControls = 80, maxOcr = 90 } = options;
  const s = perception?.screen || { width: 0, height: 0 };
  const c = perception?.cursor || { x: 0, y: 0 };
  const windows = perception?.windows || [];
  const controls = (perception?.controls || []).slice(0, maxControls);
  const rawOcr = perception?.ocrLines || [];
  const ocrLines = rawOcr.filter((line) => !isNearDuplicate(line, controls)).slice(0, maxOcr);

  const lines = [];
  lines.push(`SCREEN: ${s.width}x${s.height} (origin ${s.x || 0},${s.y || 0}) | CURSOR: (${c.x},${c.y}) | CAPTURED IN: ${perception?.elapsedMs ?? 0}ms`);

  lines.push('');
  lines.push(`WINDOWS (${windows.length}):`);
  for (const w of windows.slice(0, 15)) {
    const flags = [
      w.isForeground ? 'FOREGROUND' : null,
      w.isMaximized ? 'MAX' : null,
      w.isMinimized ? 'MIN' : null,
    ]
      .filter(Boolean)
      .join(',');
    lines.push(`- ${flags ? `[${flags}] ` : ''}${w.app} | "${w.title}" | rect(${w.x},${w.y},${w.w}x${w.h})`);
  }

  if (includeAsciiMap) {
    lines.push('');
    lines.push('SPATIAL SCREEN MAP (* = foreground window, [#] = control, + = cursor):');
    lines.push(buildSpatialAsciiMap(perception));
  }

  if (controls.length > 0) {
    lines.push('');
    lines.push(`INTERACTIVE CONTROLS (${controls.length}):`);
    for (const ctrl of controls) {
      const parts = [
        `[${ctrl.id}]`,
        ctrl.controlType,
        ctrl.name ? `"${ctrl.name}"` : null,
        ctrl.verb ? `{${ctrl.verb}}` : null,
        ctrl.state ? `(${ctrl.state})` : null,
        ctrl.value ? `val="${ctrl.value}"` : null,
        `@(${ctrl.cx},${ctrl.cy})`,
        `[${ctrl.x},${ctrl.y},${ctrl.w}x${ctrl.h}]`,
      ].filter(Boolean);
      lines.push(parts.join(' '));
    }
  }

  if (ocrLines.length > 0) {
    lines.push('');
    lines.push(`VISIBLE TEXT / OCR (${ocrLines.length}):`);
    ocrLines.forEach((line, idx) => {
      lines.push(`[T${idx + 1}] "${line.text}" @(${line.cx},${line.cy})`);
    });
  }

  return lines.join('\n');
}

class ScreenPerceptionService {
  constructor() {
    this.child = null;
    this.queue = Promise.resolve();
    this.inflight = new Map();
    this.buffer = '';
    this.decoder = new StringDecoder('utf8');
  }

  isAvailable() {
    return process.platform === 'win32' && fs.existsSync(SCREEN_AGENT_EXE);
  }

  _ensureWorker() {
    if (!this.isAvailable()) {
      throw new Error('ScreenAgent.exe is unavailable. Run "node scripts/build-screen-agent.mjs" on Windows.');
    }
    if (this.child && this.child.exitCode === null && !this.child.killed) {
      return this.child;
    }

    const child = spawn(SCREEN_AGENT_EXE, [], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.buffer = '';
    this.decoder = new StringDecoder('utf8');

    child.stdout.on('data', (chunk) => {
      this.buffer += this.decoder.write(chunk);
      const lines = this.buffer.split(/\r?\n/);
      this.buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const parsed = JSON.parse(line);
          const reqId = parsed?.reqId;
          if (reqId && this.inflight.has(reqId)) {
            const entry = this.inflight.get(reqId);
            this.inflight.delete(reqId);
            clearTimeout(entry.timer);
            entry.resolve(parsed);
          }
        } catch {
          // Ignore malformed stdout line
        }
      }
    });

    const failAll = (msg) => {
      for (const [id, entry] of this.inflight.entries()) {
        clearTimeout(entry.timer);
        this.inflight.delete(id);
        entry.resolve({ ok: false, message: msg });
      }
      if (this.child === child) this.child = null;
    };

    child.once('error', (err) => failAll(`ScreenAgent error: ${err.message}`));
    child.once('exit', () => failAll('ScreenAgent worker exited.'));
    this.child = child;
    return child;
  }

  _send(payload, timeoutMs = 12000) {
    const run = () =>
      new Promise((resolve) => {
        let worker;
        try {
          worker = this._ensureWorker();
        } catch (err) {
          resolve({ ok: false, message: err.message });
          return;
        }
        const reqId = randomUUID();
        const timer = setTimeout(() => {
          this.inflight.delete(reqId);
          try {
            worker.kill();
          } catch {}
          if (this.child === worker) this.child = null;
          resolve({ ok: false, message: `ScreenAgent timed out after ${timeoutMs}ms.` });
        }, timeoutMs);

        this.inflight.set(reqId, { resolve, timer });
        try {
          worker.stdin.write(JSON.stringify({ ...payload, reqId }) + '\n');
        } catch (err) {
          clearTimeout(timer);
          this.inflight.delete(reqId);
          resolve({ ok: false, message: `Failed to write to ScreenAgent: ${err.message}` });
        }
      });

    const next = this.queue.then(run, run);
    this.queue = next.catch(() => {});
    return next;
  }

  async perceiveScreen(options = {}) {
    const {
      includeOcr = true,
      includeUia = true,
      includeAsciiMap = true,
      includeImage = false,
      maxControls = 90,
      maxOcr = 120,
      region = null,
    } = options;

    const payload = {
      op: 'perceive',
      includeOcr,
      includeUia,
      includeImage,
      maxControls,
      maxOcr,
    };
    if (region && Number(region.width) > 0 && Number(region.height) > 0) {
      payload.regionX = Math.round(Number(region.x) || 0);
      payload.regionY = Math.round(Number(region.y) || 0);
      payload.regionW = Math.round(Number(region.width));
      payload.regionH = Math.round(Number(region.height));
    }

    const raw = await this._send(payload);

    if (!raw?.ok) {
      return {
        success: false,
        error: raw?.message || 'Screen perception failed.',
      };
    }

    const asciiMap = includeAsciiMap ? buildSpatialAsciiMap(raw) : null;
    const modelView = formatScreenForModel(raw, { includeAsciiMap, maxControls, maxOcr });

    return {
      success: true,
      elapsedMs: raw.elapsedMs,
      region: raw.region || null,
      screen: raw.screen,
      cursor: raw.cursor,
      windows: raw.windows,
      controls: raw.controls,
      ocrLines: raw.ocrLines,
      asciiMap,
      modelView,
      ...(includeImage && raw.imageJpeg ? { imageJpeg: raw.imageJpeg } : {}),
    };
  }

  async actOnScreen(options = {}) {
    const {
      action,
      x = 0,
      y = 0,
      toX = 0,
      toY = 0,
      delta = -3,
      text = '',
      keys = [],
      enter = false,
      windowTitle = '',
      app = '',
      target = '',
      settleMs = 120,
      seeAfter = true,
      includeImage = false,
    } = options;

    if (!action || typeof action !== 'string') {
      return { success: false, error: 'An action name is required.' };
    }

    const actRes = await this._send({
      op: 'act',
      action,
      x: Math.round(Number(x) || 0),
      y: Math.round(Number(y) || 0),
      toX: Math.round(Number(toX) || 0),
      toY: Math.round(Number(toY) || 0),
      delta: Math.round(Number(delta) || -3),
      text: text != null ? String(text) : '',
      keys: Array.isArray(keys) ? keys.map(String) : [],
      enter: Boolean(enter),
      windowTitle: windowTitle ? String(windowTitle) : '',
      app: app ? String(app) : '',
      target: target ? String(target) : '',
      settleMs: Math.max(0, Math.min(2000, Number(settleMs) || 0)),
    });

    if (!actRes?.ok) {
      return {
        success: false,
        action,
        error: actRes?.message || 'Screen action failed.',
      };
    }

    let screenAfter = null;
    if (seeAfter) {
      screenAfter = await this.perceiveScreen({
        includeOcr: true,
        includeUia: true,
        includeAsciiMap: true,
        includeImage,
      });
    }

    return {
      success: true,
      action,
      message: actRes.message,
      ...(screenAfter ? { screenAfter } : {}),
    };
  }

  async writeOnScreen({ text, title = 'Supergence', durationMs = 5000, position = 'top-right' } = {}) {
    if (!text || typeof text !== 'string' || !text.trim()) {
      return { success: false, error: 'Text is required to write on screen.' };
    }
    const cleanDuration = Math.max(1000, Math.min(30000, Number(durationMs) || 5000));
    const res = await this._send({
      op: 'write_overlay',
      text: text.trim().slice(0, 600),
      title: String(title || 'Supergence').slice(0, 60),
      durationMs: cleanDuration,
      position,
    });
    if (!res?.ok) {
      return { success: false, error: res?.message || 'Failed to write on screen.' };
    }
    return {
      success: true,
      text: text.trim().slice(0, 600),
      title: String(title || 'Supergence').slice(0, 60),
      durationMs: cleanDuration,
      position,
      message: res.message,
    };
  }

  async clearScreenMessage() {
    const res = await this._send({ op: 'clear_overlay' });
    return { success: Boolean(res?.ok), message: res?.message || 'Cleared.' };
  }

  shutdown() {
    if (this.child) {
      try {
        this.child.stdin.end();
      } catch {}
      try {
        this.child.kill();
      } catch {}
      this.child = null;
    }
  }
}

export const screenPerception = new ScreenPerceptionService();
export default screenPerception;
