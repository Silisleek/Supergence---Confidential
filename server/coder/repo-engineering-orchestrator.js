// SIS 1.0 — Unified Repo Engineering Orchestrator
// Combines multi-file architecture decomposition, math verification, atomic GitCheckpoint
// rollback, SelfCorrectionLoop, ContractEnforcer, ImpactAnalyzer, and EpisodicCodingMemory
// into a cohesive project-level software engineering pipeline.

import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { quickAI, DEFAULT_MODEL, PREMIUM_MODEL } from '../api/provider.js';
import { resolveWithinRoot } from '../utils/path-confinement.js';
import { sandboxEnvironment } from '../security/child-environment.js';
import mathExpertEngine from '../orchestrator/math-expert.js';
import { RepoMapGenerator } from './repo-map-generator.js';
import { GitCheckpoint } from './git-checkpoint.js';
import { SelfCorrectionLoop } from './self-correction-loop.js';
import { ContractEnforcer } from './contract-enforcer.js';
import { ImpactAnalyzer } from './impact-analyzer.js';
import { EpisodicCodingMemory } from './episodic-coding-memory.js';
import { BestOfNReranker } from './best-of-n-reranker.js';

const execFileAsync = promisify(execFile);

function topologicalSortModules(modules) {
  const byPath = new Map(modules.map((m) => [m.path, m]));
  const visited = new Set();
  const visiting = new Set();
  const ordered = [];

  function visit(mod) {
    if (visited.has(mod.path)) return;
    if (visiting.has(mod.path)) return;
    visiting.add(mod.path);
    for (const dep of mod.dependencies || []) {
      const target = byPath.get(dep);
      if (target) visit(target);
    }
    visiting.delete(mod.path);
    visited.add(mod.path);
    ordered.push(mod);
  }

  for (const mod of modules) visit(mod);
  return ordered;
}

function stripCodeFences(raw) {
  const text = String(raw || '').trim();
  const match = text.match(/^```[a-zA-Z0-9_-]*\r?\n([\s\S]*?)\r?\n```$/);
  return match ? match[1] : text;
}

export class RepoEngineeringOrchestrator {
  constructor({ workspaceRoot, aiFn, memoryPath, logger } = {}) {
    this.workspaceRoot = path.resolve(
      workspaceRoot || process.env.SIS_WORKSPACE_DIR || path.resolve(process.cwd(), 'workspace'),
    );
    this.aiFn = typeof aiFn === 'function' ? aiFn : quickAI;
    this.logger = logger || null;
    this.memory = new EpisodicCodingMemory(memoryPath);
    this.correctionLoop = new SelfCorrectionLoop({ aiFn: this.aiFn, logger: this.logger });
    this.reranker = new BestOfNReranker({ aiFn: this.aiFn });
  }

  /**
   * Build or update a multi-file software project inside a workspace-confined directory.
   *
   * @param {Object} params
   * @param {string} params.projectName - Relative directory name inside workspaceRoot
   * @param {string} params.specification - Full product/feature specification
   * @param {Object} [params.plan] - Optional pre-computed architecture plan { modules, tests }
   * @param {boolean} [params.rollbackOnFailure=true] - Roll back files on failure
   * @param {boolean} [params.executeTests=true] - Run generated node:test suite
   * @param {boolean} [params.enforceContracts=true] - Reject breaking API changes on existing files
   */
  async buildProject({
    projectName,
    specification,
    plan = null,
    rollbackOnFailure = true,
    executeTests = true,
    enforceContracts = true,
  }) {
    if (!projectName || typeof projectName !== 'string') {
      throw new Error('RepoEngineeringOrchestrator: projectName is required');
    }
    if (!specification || typeof specification !== 'string') {
      throw new Error('RepoEngineeringOrchestrator: specification is required');
    }

    const projectDir = resolveWithinRoot(this.workspaceRoot, projectName);
    fs.mkdirSync(projectDir, { recursive: true });

    // Phase 1: Read-Before-Reason (Repo Map + Episodic Memory)
    const repoMap = new RepoMapGenerator(projectDir).generate({ maxTokens: 1500 });
    const lessons = this.memory.recall(specification, [], 3);
    const lessonsText = lessons.length
      ? lessons.map((l) => `- [${l.outcome}] ${l.task}: ${l.fixStrategy}`).join('\n')
      : 'None';

    // Phase 2: Architect — decompose into multi-file module contracts
    const architecture = plan || (await this._planArchitecture(specification, repoMap, lessonsText));
    const modules = topologicalSortModules(architecture.modules || []);
    const testSpecs = Array.isArray(architecture.tests) ? architecture.tests : [];

    if (modules.length === 0) {
      throw new Error('RepoEngineeringOrchestrator: architecture produced zero modules');
    }

    // Phase 3: Atomic Checkpoint
    const allTargetRelPaths = [
      ...modules.map((m) => m.path),
      ...testSpecs.map((t) => t.path),
    ];
    const resolvedTargets = allTargetRelPaths.map((rel) => resolveWithinRoot(projectDir, rel));
    const checkpoint = new GitCheckpoint(projectDir);
    const cp = await checkpoint.create(resolvedTargets, `build:${projectName}`);

    const writtenFiles = [];
    const mathResults = [];
    const contractReports = [];

    try {
      // Phase 4: Math Verification + Module Synthesis + SelfCorrectionLoop
      for (const mod of modules) {
        if (Array.isArray(mod.mathChecks)) {
          for (const check of mod.mathChecks) {
            const mRes = await mathExpertEngine.solveAndVerify(check.expression);
            mathResults.push({ module: mod.path, expression: check.expression, ...mRes });
            if (!mRes.verified) {
              throw new Error(
                `Math verification failed for ${mod.path} (${check.expression}): ${mRes.error || 'unverified'}`,
              );
            }
            if (check.expected !== undefined && mRes.solution !== check.expected) {
              throw new Error(
                `Math assertion mismatch for ${mod.path}: expected ${check.expected}, got ${JSON.stringify(mRes.solution)}`,
              );
            }
          }
        }

        const absPath = resolveWithinRoot(projectDir, mod.path);
        const beforeCode = fs.existsSync(absPath) ? fs.readFileSync(absPath, 'utf8') : null;
        const language = mod.language || this._languageFromPath(mod.path);

        let preImpact = null;
        if (beforeCode !== null) {
          try {
            preImpact = new ImpactAnalyzer(projectDir).analyzeFile(mod.path);
          } catch (_) {
            // Best-effort pre-synthesis impact check
          }
        }

        const synthPrompt = this._buildModulePrompt({
          specification,
          mod,
          repoMap,
          lessonsText,
          beforeCode,
          writtenFiles,
          preImpact,
        });

        const rawDraft = await this.aiFn(synthPrompt, DEFAULT_MODEL);
        const draftCode = stripCodeFences(
          typeof rawDraft === 'string' ? rawDraft : rawDraft?.content || '',
        );

        const hasRelativeImports = /(?:from|import)\s+['"]\.\.?\//.test(draftCode);
        let loopRes = await this.correctionLoop.execute({
          requirement: `${mod.purpose} (exports: ${(mod.exports || []).join(', ')})`,
          code: draftCode,
          language,
          filename: path.basename(mod.path),
          skipSmokeImport: hasRelativeImports,
        });

        if (!loopRes.success) {
          const rerankRes = await this.reranker.sampleAndRank({
            requirement: `${mod.purpose} (exports: ${(mod.exports || []).join(', ')})`,
            existingCode: beforeCode || draftCode,
            language,
            filename: path.basename(mod.path),
            n: 2,
          });
          if (rerankRes.success && rerankRes.best?.code) {
            loopRes = { success: true, code: rerankRes.best.code, iterations: loopRes.iterations };
          }
        }

        if (!loopRes.success) {
          throw new Error(`Module verification failed for ${mod.path}`);
        }

        if (beforeCode !== null && enforceContracts) {
          const compat = ContractEnforcer.checkCompatibility(beforeCode, loopRes.code, language);
          contractReports.push({ module: mod.path, ...compat });
          if (!compat.compatible) {
            throw new Error(
              `Contract violation in ${mod.path}: ${compat.breakingChanges.join('; ')}`,
            );
          }
        }

        const hazardScan = ContractEnforcer.scanHazards(loopRes.code);
        fs.mkdirSync(path.dirname(absPath), { recursive: true });
        fs.writeFileSync(absPath, loopRes.code, 'utf8');
        writtenFiles.push({
          path: mod.path,
          exports: mod.exports || [],
          hazards: hazardScan.hazards,
        });
      }

      // Phase 5: Generate & Verify Tests
      const testRunResults = [];
      for (const testSpec of testSpecs) {
        const absTestPath = resolveWithinRoot(projectDir, testSpec.path);
        const testPrompt = this._buildTestPrompt({ specification, testSpec, writtenFiles, projectDir });
        const rawTest = await this.aiFn(testPrompt, DEFAULT_MODEL);
        const testCode = stripCodeFences(
          typeof rawTest === 'string' ? rawTest : rawTest?.content || '',
        );

        const testHasRelativeImports = /(?:from|import)\s+['"]\.\.?\//.test(testCode);
        const testLoop = await this.correctionLoop.execute({
          requirement: testSpec.purpose || `Test ${testSpec.path}`,
          code: testCode,
          language: 'javascript',
          filename: path.basename(testSpec.path),
          skipSmokeImport: testHasRelativeImports,
        });

        if (!testLoop.success) {
          throw new Error(`Test synthesis failed verification for ${testSpec.path}`);
        }

        fs.mkdirSync(path.dirname(absTestPath), { recursive: true });
        fs.writeFileSync(absTestPath, testLoop.code, 'utf8');
        writtenFiles.push({ path: testSpec.path, isTest: true, hazards: [] });

        if (executeTests) {
          let execRes = await this._runNodeTest(absTestPath, projectDir);
          const MAX_TEST_REPAIRS = 2;
          let repairAttempt = 0;
          while (!execRes.passed && repairAttempt < MAX_TEST_REPAIRS) {
            repairAttempt++;
            const repaired = await this._repairFailedTest({
              absTestPath,
              testSpec,
              execRes,
              writtenFiles,
              projectDir,
              specification,
            });
            if (!repaired) break;
            execRes = await this._runNodeTest(absTestPath, projectDir);
          }
          testRunResults.push({ path: testSpec.path, repairAttempts: repairAttempt, ...execRes });
          if (!execRes.passed) {
            throw new Error(`Test execution failed for ${testSpec.path}: ${execRes.stderr || execRes.stdout}`);
          }
        }
      }

      // Phase 6: Impact Analysis across the built repo
      const impactAnalyzer = new ImpactAnalyzer(projectDir);
      const impact = writtenFiles
        .filter((f) => !f.isTest)
        .map((f) => impactAnalyzer.analyzeFile(f.path));

      // Phase 7: Write-After-Act Episodic Memory
      this.memory.recordEpisode({
        task: specification,
        files: writtenFiles.map((f) => f.path),
        rootCause: '',
        fixStrategy: `Built ${modules.length} modules with ${testSpecs.length} test files`,
        outcome: 'success',
      });

      return {
        success: true,
        projectDir,
        checkpointId: cp.id,
        modules: writtenFiles,
        mathResults,
        contractReports,
        testRunResults,
        impact,
      };
    } catch (err) {
      let rolledBack = false;
      if (rollbackOnFailure) {
        checkpoint.rollback(cp.id);
        rolledBack = true;
      }
      this.memory.recordEpisode({
        task: specification,
        files: writtenFiles.map((f) => f.path),
        rootCause: err.message,
        fixStrategy: rolledBack ? 'Atomic rollback via GitCheckpoint' : 'Left partial state',
        outcome: 'failure',
      });
      return {
        success: false,
        projectDir,
        checkpointId: cp.id,
        rolledBack,
        error: err.message,
        mathResults,
        contractReports,
      };
    }
  }

  async _planArchitecture(specification, repoMap, lessonsText) {
    const prompt = `You are the Chief Software Architect. Decompose this project into modular ES modules and tests.
OUTPUT ONLY VALID JSON:
{
  "modules": [{ "path": "src/example.js", "purpose": "...", "exports": ["fn"], "dependencies": [] }],
  "tests": [{ "path": "tests/example.test.mjs", "purpose": "..." }]
}
SPECIFICATION:
${specification}

EXISTING REPO MAP:
${repoMap || '(empty)'}

PAST LESSONS:
${lessonsText}`;

    const raw = await this.aiFn(prompt, PREMIUM_MODEL);
    const text = typeof raw === 'string' ? raw : raw?.content || '{}';
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) {
      throw new Error('Architect failed to return valid JSON plan');
    }
    return JSON.parse(match[0]);
  }

  _buildModulePrompt({ specification, mod, repoMap, lessonsText, beforeCode, writtenFiles, preImpact }) {
    const impactNote =
      preImpact && (preImpact.directDependents.length || preImpact.affectedTests.length)
        ? `\nBLAST RADIUS: dependents=[${preImpact.directDependents.join(', ')}], affectedTests=[${preImpact.affectedTests.join(', ')}]`
        : '';
    return `Implement module "${mod.path}".
PURPOSE: ${mod.purpose}
REQUIRED EXPORTS: ${(mod.exports || []).join(', ') || 'default'}
DEPENDENCIES: ${(mod.dependencies || []).join(', ') || 'none'}
UPSTREAM MODULES BUILT: ${writtenFiles.map((f) => `${f.path} (${f.exports.join(', ')})`).join('; ') || 'none'}${impactNote}
PROJECT SPEC: ${specification}
${beforeCode !== null ? `EXISTING CODE:\n${beforeCode}` : ''}
REPO MAP:\n${repoMap || '(new repo)'}
PAST LESSONS:\n${lessonsText}
Output ONLY complete, production-grade code without markdown fences.`;
  }

  _buildTestPrompt({ specification, testSpec, writtenFiles }) {
    return `Write a comprehensive node:test + node:assert/strict test file for "${testSpec.path}".
PURPOSE: ${testSpec.purpose}
MODULES IN PROJECT: ${writtenFiles.map((f) => `${f.path} (exports: ${f.exports.join(', ')})`).join('; ')}
PROJECT SPEC: ${specification}
Output ONLY valid JavaScript test code without markdown fences.`;
  }

  async _repairFailedTest({ absTestPath, testSpec, execRes, writtenFiles, projectDir, specification }) {
    const testCode = fs.existsSync(absTestPath) ? fs.readFileSync(absTestPath, 'utf8') : '';
    const failureOutput = [execRes.stderr, execRes.stdout].filter(Boolean).join('\n').slice(0, 3000);
    const sourceFiles = writtenFiles.filter((f) => !f.isTest);
    const sourceSnippets = sourceFiles
      .map((f) => {
        const p = resolveWithinRoot(projectDir, f.path);
        const content = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
        return `### ${f.path}\n\`\`\`javascript\n${content}\n\`\`\``;
      })
      .join('\n\n');

    const prompt = `A generated test failed at runtime. Diagnose whether the bug is in a source module or the test file, and fix the root cause.
OUTPUT ONLY VALID JSON:
{ "targetPath": "relative/path/to/file.js", "code": "complete fixed file content" }

PROJECT SPEC: ${specification}
FAILING TEST: ${testSpec.path}
TEST OUTPUT:
${failureOutput}

CURRENT TEST CODE:
\`\`\`javascript
${testCode}
\`\`\`

SOURCE MODULES:
${sourceSnippets}`;

    try {
      const raw = await this.aiFn(prompt, PREMIUM_MODEL);
      const text = typeof raw === 'string' ? raw : raw?.content || '';
      const match = text.match(/\{[\s\S]*\}/);
      if (!match) return false;
      const parsed = JSON.parse(match[0]);
      if (!parsed.targetPath || !parsed.code) return false;

      const targetAbs = resolveWithinRoot(projectDir, parsed.targetPath);
      if (!fs.existsSync(targetAbs)) return false;

      const fixedCode = stripCodeFences(parsed.code);
      const hasRel = /(?:from|import)\s+['"]\.\.?\//.test(fixedCode);
      const loopRes = await this.correctionLoop.execute({
        requirement: `Fix runtime test failure in ${testSpec.path}: ${failureOutput.slice(0, 200)}`,
        code: fixedCode,
        language: this._languageFromPath(parsed.targetPath),
        filename: path.basename(parsed.targetPath),
        skipSmokeImport: hasRel,
      });
      if (!loopRes.success) return false;

      fs.writeFileSync(targetAbs, loopRes.code, 'utf8');
      return true;
    } catch {
      return false;
    }
  }

  async _runNodeTest(absTestPath, cwd) {
    try {
      const { stdout, stderr } = await execFileAsync(process.execPath, ['--test', absTestPath], {
        cwd,
        timeout: 15000,
        env: sandboxEnvironment(),
      });
      return { passed: true, stdout, stderr };
    } catch (err) {
      return { passed: false, stdout: err.stdout || '', stderr: err.stderr || err.message };
    }
  }

  _languageFromPath(filePath) {
    const ext = path.extname(filePath).toLowerCase();
    if (ext === '.py') return 'python';
    if (ext === '.ts' || ext === '.mts') return 'typescript';
    return 'javascript';
  }
}

export default RepoEngineeringOrchestrator;
