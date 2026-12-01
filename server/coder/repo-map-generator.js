// SIS 1.0 — Intelligent Repository Map Generator
// Builds a ranked, compressed structural map of any codebase using AST symbol extraction.
// Implements PageRank-style file centrality scoring to surface the most important files first.
// Caps output to ~600 tokens to ground the LLM without burning context window.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AstParser } from '../lsp/ast-parser.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const IGNORE_DIRS = new Set([
  'node_modules', '.git', 'dist', 'build', '.cache', 'coverage',
  '__pycache__', '.venv', 'venv', '.next', '.nuxt', '.output',
  'vendor', 'target', '.sandbox', 'screenshots', 'release',
]);

const CODE_EXTS = new Set([
  '.js', '.mjs', '.cjs', '.ts', '.mts', '.cts', '.tsx', '.jsx',
  '.py', '.rs', '.go', '.java', '.cpp', '.c', '.h', '.cs',
  '.rb', '.php', '.swift', '.kt', '.lua', '.zig', '.vue', '.svelte',
]);

export class RepoMapGenerator {
  constructor(rootDir) {
    this.rootDir = path.resolve(rootDir);
    this.fileGraph = new Map(); // filePath -> { imports, exports, functions, classes, lines }
    this.scores = new Map(); // filePath -> centralityScore
  }

  /**
   * Walk directory tree, extract symbols, and build import graph.
   * Returns a compressed text map ranked by structural importance.
   */
  generate(options = {}) {
    const maxDepth = options.maxDepth || 6;
    const maxTokens = options.maxTokens || 600;
    const files = this._collectFiles(this.rootDir, 0, maxDepth);

    // Phase 1: Extract symbols and build import graph
    for (const filePath of files) {
      try {
        const content = fs.readFileSync(filePath, 'utf8');
        const ext = path.extname(filePath).slice(1);
        const symbols = AstParser.extractSymbols(content, ext);

        const importTargets = new Set();
        for (const imp of symbols.imports || []) {
          if (imp.source && imp.source.startsWith('.')) {
            const resolved = this._resolveImport(filePath, imp.source);
            if (resolved) importTargets.add(resolved);
          }
        }

        const exportNames = (symbols.exports || []).map((e) => e.name).filter(Boolean);
        const fnNames = (symbols.functions || []).map((f) => f.name).filter(Boolean);
        const classNames = (symbols.classes || []).map((c) => c.name).filter(Boolean);

        this.fileGraph.set(filePath, {
          imports: importTargets,
          exports: exportNames,
          functions: fnNames,
          classes: classNames,
          lines: content.split('\n').length,
        });
      } catch (_) {
        // Skip unreadable files
      }
    }

    // Phase 2: Compute PageRank-style centrality
    this._computeCentrality();

    // Phase 3: Rank and format
    return this._formatMap(maxTokens);
  }

  _collectFiles(dir, depth, maxDepth) {
    if (depth > maxDepth) return [];
    const results = [];
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return results;
    }

    for (const entry of entries) {
      if (entry.name.startsWith('.') && depth > 0) continue;
      const fullPath = path.join(dir, entry.name);

      if (entry.isDirectory()) {
        if (!IGNORE_DIRS.has(entry.name)) {
          results.push(...this._collectFiles(fullPath, depth + 1, maxDepth));
        }
      } else if (entry.isFile() && CODE_EXTS.has(path.extname(entry.name).toLowerCase())) {
        results.push(fullPath);
      }
    }
    return results;
  }

  _resolveImport(fromFile, importSource) {
    const dir = path.dirname(fromFile);
    const ext = path.extname(fromFile).toLowerCase();

    if (ext === '.py' && importSource.startsWith('.')) {
      const match = importSource.match(/^(\.+)(.*)$/);
      if (match) {
        const upLevels = match[1].length - 1;
        const relModule = match[2].replace(/\./g, '/');
        const baseDir = path.resolve(dir, '../'.repeat(upLevels) || '.');
        const pyCandidates = relModule
          ? [`${relModule}.py`, path.join(relModule, '__init__.py')]
          : ['__init__.py'];
        for (const c of pyCandidates) {
          const resolved = path.resolve(baseDir, c);
          if (this.fileGraph.has(resolved) || fs.existsSync(resolved)) return resolved;
        }
      }
    }

    const candidates = [
      importSource,
      importSource + '.js',
      importSource + '.mjs',
      importSource + '.ts',
      importSource + '.tsx',
      importSource + '.jsx',
      path.join(importSource, 'index.js'),
      path.join(importSource, 'index.mjs'),
      path.join(importSource, 'index.ts'),
      path.join(importSource, 'index.tsx'),
    ];
    for (const c of candidates) {
      const resolved = path.resolve(dir, c);
      if (this.fileGraph.has(resolved) || fs.existsSync(resolved)) return resolved;
    }
    return null;
  }

  /**
   * Simple iterative PageRank: files that are imported by many other files
   * and that import important files get higher scores.
   */
  _computeCentrality(iterations = 8, damping = 0.85) {
    const files = [...this.fileGraph.keys()];
    const N = files.length || 1;

    // Initialize scores
    for (const f of files) this.scores.set(f, 1.0 / N);

    // Build reverse graph (who imports this file?)
    const importedBy = new Map();
    for (const f of files) importedBy.set(f, []);
    for (const [f, data] of this.fileGraph) {
      for (const imp of data.imports) {
        if (importedBy.has(imp)) importedBy.get(imp).push(f);
      }
    }

    for (let i = 0; i < iterations; i++) {
      const newScores = new Map();
      for (const f of files) {
        let inScore = 0;
        for (const importer of importedBy.get(f) || []) {
          const importerOutDegree = this.fileGraph.get(importer)?.imports.size || 1;
          inScore += (this.scores.get(importer) || 0) / importerOutDegree;
        }
        // Boost files that export more symbols (they are "hub" files)
        const exportBoost = 1 + (this.fileGraph.get(f)?.exports.length || 0) * 0.1;
        newScores.set(f, ((1 - damping) / N + damping * inScore) * exportBoost);
      }
      for (const [f, s] of newScores) this.scores.set(f, s);
    }
  }

  _formatMap(maxTokens) {
    const ranked = [...this.scores.entries()].sort((a, b) => b[1] - a[1]);

    const lines = ['### Repository Map (ranked by structural centrality)\n'];
    let tokenEstimate = 10;

    for (const [filePath, _score] of ranked) {
      const rel = path.relative(this.rootDir, filePath).replace(/\\/g, '/');
      const data = this.fileGraph.get(filePath);
      if (!data) continue;

      const symbols = [];
      if (data.classes.length) symbols.push(`classes: ${data.classes.join(', ')}`);
      if (data.functions.length)
        symbols.push(
          `fns: ${data.functions.slice(0, 8).join(', ')}${data.functions.length > 8 ? '...' : ''}`,
        );
      if (data.exports.length) symbols.push(`exports: ${data.exports.length}`);

      const line = `  ${rel} (${data.lines}L) ${symbols.length ? '— ' + symbols.join(' | ') : ''}`;
      const lineTokens = Math.ceil(line.length / 4);

      if (tokenEstimate + lineTokens > maxTokens) break;
      lines.push(line);
      tokenEstimate += lineTokens;
    }

    lines.push(
      `\n(${this.fileGraph.size} files indexed, top ${lines.length - 1} shown by centrality)`,
    );
    return lines.join('\n');
  }
}

export default RepoMapGenerator;
