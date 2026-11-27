// SIS 1.0 — AST Call-Graph & Impact Analyzer
// Computes the blast radius of modifying a file or symbol:
// 1. Direct & transitive importers (dependents)
// 2. Affected test files (diff-aware test selection)
// 3. Exported symbols and cross-file references

import fs from 'node:fs';
import path from 'node:path';
import { RepoMapGenerator } from './repo-map-generator.js';
import { AstParser } from '../lsp/ast-parser.js';

export class ImpactAnalyzer {
  constructor(rootDir) {
    this.rootDir = path.resolve(rootDir);
  }

  /**
   * Analyze the impact of changing `targetFile` (relative to rootDir or absolute).
   * @param {string} targetFile
   * @param {Object} [options]
   * @param {number} [options.maxDepth=6]
   * @returns {{ target: string, exports: string[], directDependents: string[], transitiveDependents: string[], affectedTests: string[], totalFilesIndexed: number }}
   */
  analyzeFile(targetFile, options = {}) {
    const absTarget = path.isAbsolute(targetFile)
      ? path.resolve(targetFile)
      : path.resolve(this.rootDir, targetFile);

    const repoMap = new RepoMapGenerator(this.rootDir);
    repoMap.generate({ maxDepth: options.maxDepth || 6, maxTokens: 10000 });

    // Build reverse dependency map: file -> Set<importerFile>
    const importedBy = new Map();
    for (const file of repoMap.fileGraph.keys()) {
      importedBy.set(file, new Set());
    }
    for (const [file, data] of repoMap.fileGraph.entries()) {
      for (const imp of data.imports) {
        if (importedBy.has(imp)) {
          importedBy.get(imp).add(file);
        }
      }
    }

    const directDependents = [...(importedBy.get(absTarget) || [])];
    const visited = new Set([absTarget]);
    const queue = [...directDependents];
    const transitiveDependents = [];

    while (queue.length > 0) {
      const curr = queue.shift();
      if (visited.has(curr)) continue;
      visited.add(curr);
      transitiveDependents.push(curr);
      for (const next of importedBy.get(curr) || []) {
        if (!visited.has(next)) queue.push(next);
      }
    }

    const toRel = (p) => path.relative(this.rootDir, p).replace(/\\/g, '/');
    const isTestFile = (p) => {
      const norm = p.replace(/\\/g, '/');
      return (
        norm.includes('.test.') ||
        norm.includes('.spec.') ||
        norm.includes('/tests/') ||
        norm.includes('__tests__')
      );
    };

    const affectedTests = new Set(transitiveDependents.filter(isTestFile).map(toRel));

    // Also scan test files for symbol references to exported symbols of targetFile
    let exportsList = repoMap.fileGraph.get(absTarget)?.exports || [];
    if (exportsList.length === 0 && fs.existsSync(absTarget)) {
      const content = fs.readFileSync(absTarget, 'utf8');
      const syms = AstParser.extractSymbols(content, path.extname(absTarget).slice(1));
      exportsList = (syms.exports || []).map((e) => e.name).filter(Boolean);
    }

    if (exportsList.length > 0) {
      for (const file of repoMap.fileGraph.keys()) {
        if (!isTestFile(file)) continue;
        const rel = toRel(file);
        if (affectedTests.has(rel)) continue;
        try {
          const content = fs.readFileSync(file, 'utf8');
          if (exportsList.some((sym) => content.includes(sym))) {
            affectedTests.add(rel);
          }
        } catch (_) {
          // Ignore unreadable test files
        }
      }
    }

    return {
      target: toRel(absTarget),
      exports: exportsList,
      directDependents: directDependents.map(toRel),
      transitiveDependents: transitiveDependents.map(toRel),
      affectedTests: [...affectedTests],
      totalFilesIndexed: repoMap.fileGraph.size,
    };
  }
}

export default ImpactAnalyzer;
