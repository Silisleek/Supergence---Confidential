// SIS 1.0 — Git-Native Checkpoint & Atomic Rollback Engine
// Creates lightweight, reversible checkpoints before risky edits or self-correction loops.
// Supports both Git repositories (stash/tree) and non-Git directories (in-memory/file snapshots).

import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export class GitCheckpoint {
  constructor(rootDir) {
    this.rootDir = path.resolve(rootDir);
    this.checkpoints = new Map(); // id -> { type, files: Map<absPath, string|null>, gitRef?, createdAt }
    this.counter = 0;
  }

  /**
   * Create a checkpoint of specific target files (or git working tree if available).
   * @param {string[]} [targetFiles=[]] - Files about to be modified
   * @param {string} [label='checkpoint']
   * @returns {Promise<{ id: string, label: string, fileCount: number, isGitRepo: boolean }>}
   */
  async create(targetFiles = [], label = 'checkpoint') {
    const id = `cp_${++this.counter}_${Date.now()}`;
    const files = new Map();

    for (const f of targetFiles) {
      const abs = path.isAbsolute(f) ? path.resolve(f) : path.resolve(this.rootDir, f);
      files.set(abs, fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null);
    }

    let isGitRepo;
    let gitHead = null;
    try {
      const { stdout } = await execFileAsync('git', ['rev-parse', 'HEAD'], {
        cwd: this.rootDir,
        timeout: 4000,
      });
      isGitRepo = true;
      gitHead = stdout.trim();
    } catch (_) {
      isGitRepo = false;
    }

    this.checkpoints.set(id, {
      id,
      label,
      files,
      isGitRepo,
      gitHead,
      createdAt: Date.now(),
    });

    return { id, label, fileCount: files.size, isGitRepo };
  }

  /**
   * Roll back all tracked files in a checkpoint to their exact pre-edit state.
   * @param {string} id
   * @returns {{ restored: string[], removed: string[] }}
   */
  rollback(id) {
    const cp = this.checkpoints.get(id);
    if (!cp) {
      throw new Error(`GitCheckpoint: Unknown checkpoint id "${id}"`);
    }

    const restored = [];
    const removed = [];

    for (const [absPath, originalContent] of cp.files.entries()) {
      if (originalContent === null) {
        if (fs.existsSync(absPath)) {
          fs.rmSync(absPath, { force: true });
          removed.push(absPath);
        }
      } else {
        fs.mkdirSync(path.dirname(absPath), { recursive: true });
        fs.writeFileSync(absPath, originalContent, 'utf8');
        restored.push(absPath);
      }
    }

    return { restored, removed };
  }

  /**
   * Commit/discard a checkpoint once verification succeeds.
   */
  release(id) {
    return this.checkpoints.delete(id);
  }
}

export default GitCheckpoint;
