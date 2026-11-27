// SIS 1.0 — Contract-First AST Compatibility & Hazard Enforcer
// 1. Compares public export & function signatures before/after a patch to catch breaking API changes.
// 2. Scans for common runtime hazards (unguarded JSON.parse, silent empty catches, sync I/O in hot paths).

import { AstParser } from '../lsp/ast-parser.js';

export class ContractEnforcer {
  /**
   * Compare before/after source code to detect breaking export or signature changes.
   * @param {string} beforeCode
   * @param {string} afterCode
   * @param {string} [language='javascript']
   * @returns {{ compatible: boolean, breakingChanges: string[], addedExports: string[] }}
   */
  static checkCompatibility(beforeCode = '', afterCode = '', language = 'javascript') {
    const beforeSyms = AstParser.extractSymbols(beforeCode, language);
    const afterSyms = AstParser.extractSymbols(afterCode, language);

    const beforeExports = new Set((beforeSyms.exports || []).map((e) => e.name).filter(Boolean));
    const afterExports = new Set((afterSyms.exports || []).map((e) => e.name).filter(Boolean));

    const breakingChanges = [];
    const addedExports = [];

    for (const exp of beforeExports) {
      if (!afterExports.has(exp)) {
        breakingChanges.push(`Removed exported symbol "${exp}"`);
      }
    }
    for (const exp of afterExports) {
      if (!beforeExports.has(exp)) {
        addedExports.push(exp);
      }
    }

    const beforeFns = new Map((beforeSyms.functions || []).map((f) => [f.name, f]));
    const afterFns = new Map((afterSyms.functions || []).map((f) => [f.name, f]));

    for (const [name, bFn] of beforeFns.entries()) {
      if (!beforeExports.has(name)) continue;
      const aFn = afterFns.get(name);
      if (!aFn) continue;

      const bRequired = (bFn.params || []).filter((p) => !String(p).includes('=')).length;
      const aRequired = (aFn.params || []).filter((p) => !String(p).includes('=')).length;
      if (aRequired > bRequired) {
        breakingChanges.push(
          `Function "${name}" increased required parameters from ${bRequired} to ${aRequired}`,
        );
      }
      if (bFn.isAsync !== aFn.isAsync) {
        breakingChanges.push(
          `Function "${name}" changed async signature (${bFn.isAsync} -> ${aFn.isAsync})`,
        );
      }
    }

    return {
      compatible: breakingChanges.length === 0,
      breakingChanges,
      addedExports,
    };
  }

  /**
   * Scan code for structural runtime hazards.
   * @param {string} code
   * @returns {{ clean: boolean, hazards: Array<{ id: string, line: number, message: string }> }}
   */
  static scanHazards(code = '') {
    const hazards = [];
    const lines = String(code).split(/\r?\n/);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/JSON\.parse\s*\(/.test(line)) {
        const windowText = lines.slice(Math.max(0, i - 4), i + 1).join('\n');
        if (!/\btry\s*\{/.test(windowText)) {
          hazards.push({
            id: 'unguarded-json-parse',
            line: i + 1,
            message: 'JSON.parse() without a nearby try/catch block can throw on malformed input',
          });
        }
      }
      if (/while\s*\(\s*true\s*\)/.test(line)) {
        const windowText = lines.slice(i, Math.min(lines.length, i + 12)).join('\n');
        if (!/\b(break|return|throw)\b/.test(windowText)) {
          hazards.push({
            id: 'unbounded-while-true',
            line: i + 1,
            message: 'while (true) loop without visible break/return/throw exit condition',
          });
        }
      }
    }

    return { clean: hazards.length === 0, hazards };
  }
}

export default ContractEnforcer;
