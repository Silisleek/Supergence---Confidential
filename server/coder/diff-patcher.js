// SIS 1.0 — Surgical Diff Patcher
// Implements the Surgical Editing & Diff Budget specification from the Elite Coding Blueprint (§2.4 & §2.5).
// 1. Enforces unique-match exact replacement (fails loudly on ambiguity).
// 2. Enforces hard diff budget (<= 40 changed lines per file unless explicit refactor declared).
// 3. Enforces test-tree protection (source fixes cannot modify test assertions).
// 4. Pre-emptively scans replacement content for slop suppressions before applying.

import fs from 'node:fs';
import path from 'node:path';
import { scanCodeForSlop } from '../improvement/anti-slop.js';
import { AstParser } from '../lsp/ast-parser.js';

function detectLeadingIndent(line) {
  const m = String(line || '').match(/^([ \t]*)/);
  return m ? m[1] : '';
}

function findTrimmedLineMatches(contentLines, targetLines) {
  const trimmedTarget = targetLines.map((l) => l.trim());
  const nonEmptyCount = trimmedTarget.filter(Boolean).length;
  if (nonEmptyCount === 0) return [];

  const matches = [];
  for (let i = 0; i <= contentLines.length - trimmedTarget.length; i++) {
    let allMatch = true;
    for (let j = 0; j < trimmedTarget.length; j++) {
      if (contentLines[i + j].trim() !== trimmedTarget[j]) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) {
      matches.push(i);
    }
  }
  return matches;
}

function reindentReplacement(newString, matchedSlice, targetLines) {
  const baseTarget = detectLeadingIndent(matchedSlice[0]);
  const baseOld = detectLeadingIndent(targetLines[0]);

  if (baseTarget !== baseOld) {
    return newString
      .split(/\r?\n/)
      .map((line) => {
        if (!line.trim()) return line;
        if (baseOld && line.startsWith(baseOld)) {
          return baseTarget + line.slice(baseOld.length);
        }
        return baseTarget + line.replace(/^[ \t]+/, '');
      })
      .join('\n');
  }

  const nestedIdx = targetLines.findIndex((l) => detectLeadingIndent(l).length > baseOld.length);
  if (nestedIdx === -1 || !matchedSlice[nestedIdx]) return newString;

  const oldUnit = detectLeadingIndent(targetLines[nestedIdx]).slice(baseOld.length);
  const targetUnit = detectLeadingIndent(matchedSlice[nestedIdx]).slice(baseTarget.length);
  if (!oldUnit || oldUnit === targetUnit) return newString;

  return newString
    .split(/\r?\n/)
    .map((line) => {
      if (!line.trim()) return line;
      const indent = detectLeadingIndent(line);
      if (indent.length <= baseOld.length) return line;
      const rel = indent.slice(baseOld.length);
      if (rel.startsWith(oldUnit)) {
        const depth = Math.floor(rel.length / oldUnit.length);
        const rem = rel.slice(depth * oldUnit.length);
        return baseTarget + targetUnit.repeat(depth) + rem + line.slice(indent.length);
      }
      return line;
    })
    .join('\n');
}

export class DiffPatcher {
  /**
   * Apply a search-and-replace edit to an in-memory string using layered matching:
   * 1) Exact match, 2) CRLF/LF normalized match, 3) Unique line-trimmed indentation-preserving match.
   */
  static applyInMemoryReplace(content, oldString, newString, options = {}) {
    if (typeof content !== 'string') {
      throw new Error('DiffPatcher: content must be a string');
    }

    if (!options.skipSlopGate) {
      const slopCheck = scanCodeForSlop(newString);
      if (!slopCheck.clean) {
        const details = slopCheck.unjustified
          .map((u) => `[${u.id}] ${u.why} ("${u.line}")`)
          .join('; ');
        throw new Error(
          `DiffPatcher Anti-Slop Gate Failed: Replacement contains banned escape hatches: ${details}`,
        );
      }
    }

    const oldLines = String(oldString).split(/\r?\n/).length;
    const newLines = String(newString).split(/\r?\n/).length;
    const linesChanged = Math.max(oldLines, newLines);
    const maxBudget = options.maxDiffLines || 40;
    if (linesChanged > maxBudget && !options.isRefactor) {
      throw new Error(
        `DiffPatcher Budget Violation: Change touches ${linesChanged} lines, exceeding the hard ${maxBudget}-line budget. Declare change as an explicit refactor with written justification.`,
      );
    }

    let updated;
    let matchStrategy = 'exact';

    const exactMatches = content.split(oldString).length - 1;
    if (exactMatches === 1) {
      updated = content.replace(oldString, () => newString);
    } else if (exactMatches > 1) {
      throw new Error(
        `DiffPatcher Error: Target string matches ${exactMatches} locations. Provide more surrounding context to disambiguate.`,
      );
    } else {
      const eol = content.includes('\r\n') ? '\r\n' : '\n';
      const normContent = content.replace(/\r\n/g, '\n');
      const normOld = String(oldString).replace(/\r\n/g, '\n');
      const normNew = String(newString).replace(/\r\n/g, '\n');
      const normMatches = normContent.split(normOld).length - 1;

      if (normMatches === 1) {
        matchStrategy = 'normalized-eol';
        updated = normContent.replace(normOld, () => normNew);
        if (eol === '\r\n') updated = updated.replace(/\n/g, '\r\n');
      } else if (normMatches > 1) {
        throw new Error(
          `DiffPatcher Error: Target string matches ${normMatches} locations. Provide more surrounding context to disambiguate.`,
        );
      } else {
        const contentLines = normContent.split('\n');
        const targetLines = normOld.split('\n');
        const trimmedMatches = findTrimmedLineMatches(contentLines, targetLines);
        if (trimmedMatches.length === 0) {
          throw new Error('DiffPatcher Error: Target string not found');
        }
        if (trimmedMatches.length > 1) {
          throw new Error(
            `DiffPatcher Error: Target string matches ${trimmedMatches.length} locations (trimmed). Provide more surrounding context to disambiguate.`,
          );
        }
        matchStrategy = 'trimmed-indent';
        const startIdx = trimmedMatches[0];
        const matchedSlice = contentLines.slice(startIdx, startIdx + targetLines.length);
        const adjustedNew = reindentReplacement(normNew, matchedSlice, targetLines);
        const nextLines = [
          ...contentLines.slice(0, startIdx),
          ...adjustedNew.split('\n'),
          ...contentLines.slice(startIdx + targetLines.length),
        ];
        updated = nextLines.join(eol);
      }
    }

    return {
      updated,
      linesChanged,
      oldLines,
      newLines,
      matchStrategy,
    };
  }

  /**
   * Applies an exact or layered search-and-replace edit to a file with pre-write AST syntax verification.
   */
  static applyExactReplace(filePath, oldString, newString, options = {}) {
    if (!fs.existsSync(filePath)) {
      throw new Error(`DiffPatcher: File does not exist: ${filePath}`);
    }

    // Anti-Reward-Hacking: Check if source patch touches test file
    const normPath = filePath.replace(/\\/g, '/');
    const isTestFile =
      normPath.includes('.test.') || normPath.includes('__tests__') || normPath.includes('/tests/');
    if (isTestFile && !options.isTestTask) {
      throw new Error(
        `DiffPatcher Security Error: Modifying a test file (${filePath}) during a source code repair is prohibited.`,
      );
    }

    const content = fs.readFileSync(filePath, 'utf8');
    const applied = DiffPatcher.applyInMemoryReplace(content, oldString, newString, options);

    if (options.verifySyntax !== false) {
      const ext = path.extname(filePath).slice(1);
      const syntax = AstParser.checkSyntax(applied.updated, ext);
      if (!syntax.valid) {
        const errText = syntax.errors.map((e) => `L${e.line}:${e.column} ${e.message}`).join('; ');
        throw new Error(`DiffPatcher Pre-Write AST Gate Failed (${filePath}): ${errText}`);
      }
    }

    fs.writeFileSync(filePath, applied.updated, 'utf8');

    return {
      success: true,
      filePath,
      bytesWritten: Buffer.byteLength(applied.updated, 'utf8'),
      linesChanged: applied.linesChanged,
      oldLines: applied.oldLines,
      newLines: applied.newLines,
      matchStrategy: applied.matchStrategy,
    };
  }

  /**
   * Generates a preview diff of the patch without modifying the file on disk.
   */
  static previewPatch(filePath, oldString, newString, options = {}) {
    if (!fs.existsSync(filePath)) {
      throw new Error(`File does not exist: ${filePath}`);
    }
    const content = fs.readFileSync(filePath, 'utf8');
    const matches = content.split(oldString).length - 1;
    if (matches === 0) {
      return { valid: false, error: `Target string not found in ${filePath}`, matches: 0 };
    }
    if (matches > 1) {
      return {
        valid: false,
        error: `Target string matches ${matches} locations in ${filePath}`,
        matches,
      };
    }

    const oldLines = oldString.split(/\r?\n/).length;
    const newLines = newString.split(/\r?\n/).length;
    const linesChanged = Math.max(oldLines, newLines);

    return {
      valid: true,
      matches: 1,
      oldLength: content.length,
      linesChanged,
      withinBudget: linesChanged <= (options.maxDiffLines || 40),
      diffSummary: `-${oldLines} lines, +${newLines} lines`,
    };
  }

  /**
   * Applies a series of replacements atomically in-memory with pre-write AST syntax verification.
   */
  static applyMultiReplace(filePath, replacements = [], options = {}) {
    if (!fs.existsSync(filePath)) {
      throw new Error(`DiffPatcher: File does not exist: ${filePath}`);
    }
    const normPath = filePath.replace(/\\/g, '/');
    const isTestFile =
      normPath.includes('.test.') || normPath.includes('__tests__') || normPath.includes('/tests/');
    if (isTestFile && !options.isTestTask) {
      throw new Error(
        `DiffPatcher Security Error: Modifying a test file (${filePath}) during a source code repair is prohibited.`,
      );
    }

    let workingContent = fs.readFileSync(filePath, 'utf8');
    const results = [];
    for (const { oldString, newString } of replacements) {
      const applied = DiffPatcher.applyInMemoryReplace(workingContent, oldString, newString, options);
      workingContent = applied.updated;
      results.push({
        success: true,
        filePath,
        linesChanged: applied.linesChanged,
        oldLines: applied.oldLines,
        newLines: applied.newLines,
        matchStrategy: applied.matchStrategy,
      });
    }

    if (options.verifySyntax !== false) {
      const ext = path.extname(filePath).slice(1);
      const syntax = AstParser.checkSyntax(workingContent, ext);
      if (!syntax.valid) {
        const errText = syntax.errors.map((e) => `L${e.line}:${e.column} ${e.message}`).join('; ');
        throw new Error(`DiffPatcher Pre-Write AST Gate Failed (${filePath}): ${errText}`);
      }
    }

    fs.writeFileSync(filePath, workingContent, 'utf8');
    return {
      success: true,
      filePath,
      bytesWritten: Buffer.byteLength(workingContent, 'utf8'),
      replacementsCount: results.length,
      results,
    };
  }

  /**
   * Replace an entire function or class by AST symbol name, preserving surrounding file context.
   */
  static replaceSymbol(filePath, symbolName, newCode, options = {}) {
    if (!fs.existsSync(filePath)) {
      throw new Error(`DiffPatcher: File does not exist: ${filePath}`);
    }
    const content = fs.readFileSync(filePath, 'utf8');
    const ext = path.extname(filePath).slice(1);
    const symbols = AstParser.extractSymbols(content, ext);
    const candidates = [...(symbols.functions || []), ...(symbols.classes || [])].filter(
      (s) => s.name === symbolName,
    );
    if (candidates.length === 0) {
      throw new Error(`DiffPatcher.replaceSymbol: Symbol "${symbolName}" not found in ${filePath}`);
    }
    if (candidates.length > 1) {
      throw new Error(
        `DiffPatcher.replaceSymbol: Symbol "${symbolName}" is ambiguous (${candidates.length} matches) in ${filePath}`,
      );
    }

    const target = candidates[0];
    const lines = content.split(/\r?\n/);
    const oldBlock = lines.slice(target.line - 1, target.endLine).join('\n');
    return DiffPatcher.applyExactReplace(filePath, oldBlock, newCode, options);
  }

  /**
   * Parses Aider-style SEARCH/REPLACE blocks and applies them atomically.
   * Format:
   * <<<<<<< SEARCH
   * old code
   * =======
   * new code
   * >>>>>>> REPLACE
   */
  static parseSearchReplaceBlocks(blockText = '') {
    const blocks = [];
    const regex = /<<<<<<< SEARCH\r?\n([\s\S]*?)\r?\n=======\r?\n([\s\S]*?)\r?\n>>>>>>> REPLACE/g;
    let match;
    while ((match = regex.exec(blockText)) !== null) {
      blocks.push({ oldString: match[1], newString: match[2] });
    }
    return blocks;
  }

  static applySearchReplaceBlocks(filePath, blockText, options = {}) {
    const blocks = DiffPatcher.parseSearchReplaceBlocks(blockText);
    if (blocks.length === 0) {
      throw new Error('DiffPatcher: No valid SEARCH/REPLACE blocks found.');
    }
    return DiffPatcher.applyMultiReplace(filePath, blocks, options);
  }
}

export default DiffPatcher;
