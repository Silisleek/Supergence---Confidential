// SIS 1.0 — Elite Prompt Compiler
// Compiles a coding task into an optimally-structured system prompt by layering:
// 1. Repository Constitution (from RepoMap)
// 2. Retrieval Context (from ContextScanner)
// 3. Anti-Pattern Rules (from Anti-Slop)
// 4. Task-Specific Constraints
// 5. Output Format Specification
// 6. Self-Verification Instructions

import RepoMapGenerator from './repo-map-generator.js';
import { ContextCondenser } from './context-condenser.js';

export class PromptCompiler {
  constructor({ projectRoot, workspaceDir } = {}) {
    this.projectRoot = projectRoot;
    this.workspaceDir = workspaceDir || projectRoot;
    this.condenser = new ContextCondenser();
    this.rulesets = new Map();
    this._loadDefaultRules();
  }

  /**
   * Compile a full system prompt for a coding task.
   * @param {Object} params
   * @param {string} params.task - User's task description
   * @param {string} params.language - Target language
   * @param {string} params.targetFile - File being created/edited
   * @param {string[]} params.relevantFiles - Files to include as context
   * @param {string} params.conversationHistory - Condensed history if any
   * @returns {string} Compiled system prompt
   */
  compile({
    task,
    language = 'javascript',
    targetFile,
    relevantFiles = [],
    conversationHistory = '',
  }) {
    const sections = [];

    // Section 1: Role & Task Framing
    sections.push(this._buildRoleSection(task, language));

    // Section 2: Repository Grounding
    if (this.projectRoot) {
      try {
        const repoMap = new RepoMapGenerator(this.workspaceDir || this.projectRoot);
        const map = repoMap.generate({ maxTokens: 400 });
        sections.push(`## Repository Structure\n${map}`);
      } catch (_) {
        // Repo map generation is best-effort
      }
    }

    // Section 3: Relevant File Context
    if (relevantFiles.length > 0) {
      sections.push(this._buildFileContext(relevantFiles));
    }

    // Section 4: Language-Specific Rules
    const langRules = this.rulesets.get(language) || this.rulesets.get('universal');
    if (langRules) {
      sections.push(`## Language Rules (${language})\n${langRules}`);
    }

    // Section 5: Anti-Pattern Guard Rails
    sections.push(this._buildAntiPatternSection());

    // Section 6: Output Format Specification
    sections.push(this._buildOutputFormat(language, targetFile));

    // Section 7: Condensed History (if long session)
    if (conversationHistory) {
      sections.push(`## Session Context\n${conversationHistory}`);
    }

    // Section 8: Self-Verification Checklist
    sections.push(this._buildVerificationChecklist(language));

    return sections.join('\n\n---\n\n');
  }

  _buildRoleSection(task, language) {
    return `## Task
You are an elite ${language} engineer working on a production codebase.

**YOUR TASK:** ${task}

**CONSTRAINTS:**
- Output ONLY complete, production-ready code. No placeholders, no TODOs, no stubs.
- Every function must have error handling.
- Code must pass syntax verification and smoke import without errors.
- Follow the project's existing patterns and conventions.`;
  }

  _buildFileContext(files) {
    return `## Relevant Context Files
${files
  .map((f) =>
    typeof f === 'string'
      ? `- ${f}`
      : `### ${f.path}\n\`\`\`${f.language || ''}\n${(f.content || '').slice(0, 2000)}\n\`\`\``,
  )
  .join('\n')}`;
  }

  _buildAntiPatternSection() {
    return `## Anti-Pattern Guard Rails (Hard Gates)
The following will cause automatic rejection:
- eslint-disable, noqa, @ts-ignore without explicit 10+ char justification
- Empty catch blocks that swallow errors
- \`as any\` type assertions
- eval() or new Function()
- Dead branches: if (false) { ... }
- console.log statements in production code (use proper logging)
- Unreachable code after return statements
- Duplicate function/variable declarations`;
  }

  _buildOutputFormat(language, targetFile) {
    return `## Output Format
Deliver your implementation as a single, complete, runnable ${language} file${targetFile ? ` named "${targetFile}"` : ''}.
- Begin with all necessary imports.
- End with all necessary exports.
- Include inline JSDoc/docstring comments for public APIs.
- No markdown fences — output raw code only.`;
  }

  _buildVerificationChecklist(language) {
    const checks = [
      'All brackets, braces, and parentheses are properly matched',
      'All imports resolve to existing modules',
      'All exported functions are fully implemented',
      'Error handling covers all async operations and I/O',
      'No infinite loops or unbounded recursion',
      'Variable names are descriptive and consistent',
    ];

    if (['javascript', 'typescript', 'js', 'ts'].includes(language)) {
      checks.push('Promises are properly awaited or returned');
      checks.push('No unhandled promise rejections');
    }

    if (['python', 'py'].includes(language)) {
      checks.push('Type hints on function signatures');
      checks.push('Context managers for file/resource handling');
    }

    return `## Pre-Delivery Checklist (verify before outputting)
${checks.map((c, i) => `${i + 1}. ${c}`).join('\n')}`;
  }

  _loadDefaultRules() {
    this.rulesets.set(
      'universal',
      `- Write clean, self-documenting code with meaningful names
- Handle errors explicitly — never swallow exceptions
- Prefer composition over inheritance
- Keep functions focused (single responsibility)
- Minimize mutable state`,
    );

    this.rulesets.set(
      'javascript',
      `- Use ES modules (import/export), not CommonJS (require) unless .cjs
- Prefer const over let, never var
- Use async/await over raw Promises
- Destructure parameters for clarity
- Use optional chaining (?.) and nullish coalescing (??)
- Template literals over string concatenation`,
    );

    this.rulesets.set(
      'python',
      `- Follow PEP 8 style guidelines
- Use type hints (PEP 484)
- Prefer list/dict comprehensions for simple transforms
- Use pathlib.Path over os.path
- Use dataclasses or Pydantic for structured data
- Context managers (with) for resource management`,
    );

    this.rulesets.set(
      'typescript',
      `- Strict mode enabled (strict: true in tsconfig)
- Explicit return types on exported functions
- Use discriminated unions over type assertions
- Prefer unknown over any
- Use readonly for immutable properties
- Generics over type assertions`,
    );
  }

  /**
   * Register additional language-specific rules.
   */
  addRuleset(language, rules) {
    this.rulesets.set(language, rules);
  }
}

export default PromptCompiler;
