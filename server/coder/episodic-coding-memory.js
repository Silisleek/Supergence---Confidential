// SIS 1.0 — CoALA Episodic Coding Memory
// Implements Read-Before-Reason / Write-After-Act episodic memory for software engineering:
// Records past coding episodes (task, files, rootCause, fixStrategy, outcome) and
// retrieves relevant past lessons before planning new edits.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_STORE_PATH = path.resolve(__dirname, '../../data/memory/coding-episodes.json');

export class EpisodicCodingMemory {
  constructor(storePath = DEFAULT_STORE_PATH) {
    this.storePath = path.resolve(storePath);
    this.episodes = this._load();
  }

  _load() {
    try {
      if (fs.existsSync(this.storePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.storePath, 'utf8'));
        return Array.isArray(parsed) ? parsed : [];
      }
    } catch (_) {
      // Corrupt or unreadable store falls back to empty
    }
    return [];
  }

  _save() {
    try {
      fs.mkdirSync(path.dirname(this.storePath), { recursive: true });
      fs.writeFileSync(this.storePath, JSON.stringify(this.episodes.slice(-200), null, 2), 'utf8');
    } catch (_) {
      // Non-fatal persistence failure
    }
  }

  /**
   * Write-After-Act: Record a completed or failed coding episode.
   */
  recordEpisode({ task, files = [], rootCause = '', fixStrategy = '', outcome = 'success' }) {
    const entry = {
      id: `ep_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      task: String(task || '').slice(0, 300),
      files: Array.isArray(files) ? files.slice(0, 15) : [],
      rootCause: String(rootCause || '').slice(0, 250),
      fixStrategy: String(fixStrategy || '').slice(0, 250),
      outcome: outcome === 'failure' ? 'failure' : 'success',
      timestamp: new Date().toISOString(),
    };
    this.episodes.push(entry);
    this._save();
    return entry;
  }

  /**
   * Read-Before-Reason: Retrieve top-K relevant past episodes for a new task or target files.
   */
  recall(query = '', targetFiles = [], topK = 3) {
    if (this.episodes.length === 0) return [];
    const tokens = new Set(String(query).toLowerCase().match(/[a-z0-9_]{3,}/g) || []);
    const fileSet = new Set(targetFiles.map((f) => path.basename(f).toLowerCase()));

    const scored = this.episodes
      .map((ep) => {
        let score = 0;
        const epText = `${ep.task} ${ep.rootCause} ${ep.fixStrategy}`.toLowerCase();
        for (const t of tokens) {
          if (epText.includes(t)) score += 2;
        }
        for (const f of ep.files || []) {
          if (fileSet.has(path.basename(f).toLowerCase())) score += 5;
        }
        return { ep, score };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK)
      .map((item) => item.ep);

    return scored;
  }

  /**
   * Format recalled episodes for prompt injection.
   */
  formatForPrompt(query = '', targetFiles = [], topK = 3) {
    const recalled = this.recall(query, targetFiles, topK);
    if (recalled.length === 0) return '';
    return [
      '## Episodic Coding Memory (Past Lessons)',
      ...recalled.map(
        (ep) =>
          `- [${ep.outcome.toUpperCase()}] **${ep.task}**${ep.rootCause ? ` | Cause: ${ep.rootCause}` : ''}${ep.fixStrategy ? ` | Strategy: ${ep.fixStrategy}` : ''}`,
      ),
    ].join('\n');
  }
}

export default EpisodicCodingMemory;
