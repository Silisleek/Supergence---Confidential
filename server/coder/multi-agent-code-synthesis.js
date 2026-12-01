// SIS 1.0 — Multi-Agent Code Synthesis Protocol
// Implements the specialized sub-agent deliberation pattern:
// 1. ARCHITECT: Decomposes task, defines contracts and interfaces
// 2. SENIOR DEV: Implements each module with production-grade code
// 3. ADVERSARIAL QA: Tries to break the code, writes edge-case tests
// 4. INTEGRATOR: Assembles modules, runs final verification

import { quickAI, PREMIUM_MODEL, DEFAULT_MODEL } from '../api/provider.js';
import { SelfCorrectionLoop } from './self-correction-loop.js';
import { ContractEnforcer } from './contract-enforcer.js';
import { DiagnosticVerifier } from './diagnostic-verifier.js';

const AGENT_PROMPTS = {
  architect: `You are the ARCHITECT agent. Your sole job is to decompose a coding task into modular contracts.
OUTPUT FORMAT: A JSON object with:
- "modules": Array of { "name": string, "purpose": string, "interface": string, "dependencies": string[] }
- "integrationPlan": string describing how modules connect
- "testStrategy": string describing what must be tested
RULES: Output ONLY valid JSON. No prose, no markdown. Think in terms of clean interfaces and minimal coupling.`,

  seniorDev: `You are the SENIOR DEVELOPER agent. You receive a module contract and implement it with production-grade code.
RULES:
1. Implement 100% of the interface contract — zero placeholders, zero TODOs.
2. Include comprehensive error handling and input validation.
3. Use efficient algorithms and data structures.
4. Follow the language's idiomatic conventions.
5. Output ONLY the complete source code. No markdown fences, no explanations.`,

  adversarialQA: `You are the ADVERSARIAL QA agent. Your job is to BREAK the code.
Given an implementation, write tests that target:
1. Boundary conditions (empty inputs, max values, negative numbers)
2. Type coercion edge cases
3. Concurrency issues (if applicable)
4. Error handling paths
5. Performance with large inputs
OUTPUT: A complete test file using node:test and node:assert/strict.
RULES: Output ONLY valid JavaScript test code. Be ruthless — find real bugs.`,

  integrator: `You are the INTEGRATOR agent. You assemble individually-built modules into a cohesive whole.
RULES:
1. Resolve all import paths between modules.
2. Add any glue code needed for module communication.
3. Ensure the combined output is a single, runnable file or a correctly structured multi-file project.
4. Output the final integrated code, ready for production.`,
};

export class MultiAgentCodeSynthesis {
  constructor({ aiFn, logger } = {}) {
    this.aiFn = typeof aiFn === 'function' ? aiFn : quickAI;
    this.correctionLoop = new SelfCorrectionLoop({ aiFn: this.aiFn, logger });
    this.logger = logger || null;
  }

  /**
   * Run the full multi-agent synthesis pipeline.
   * @param {Object} params
   * @param {string} params.requirement - Full task description
   * @param {string} params.language - Target programming language
   * @param {string} params.filename - Target output filename
   * @returns {Promise<{ success: boolean, code: string, architecture: Object, testResults: Object }>}
   */
  async synthesize({ requirement, language = 'javascript', filename = 'solution.js' }) {
    const results = { phases: [] };

    // ── Phase 1: ARCHITECT decomposes the task ──
    const archPrompt = `${AGENT_PROMPTS.architect}\n\nTASK TO DECOMPOSE:\n${requirement}\n\nTARGET LANGUAGE: ${language}`;
    let architecture;
    try {
      const archResponse = await this.aiFn(archPrompt, PREMIUM_MODEL);
      const archText =
        typeof archResponse === 'string' ? archResponse : archResponse?.content || '{}';
      const jsonMatch = archText.match(/\{[\s\S]*\}/);
      architecture = jsonMatch
        ? JSON.parse(jsonMatch[0])
        : {
            modules: [
              {
                name: 'main',
                purpose: requirement,
                interface: 'default export',
                dependencies: [],
              },
            ],
          };
      results.phases.push({
        agent: 'architect',
        success: true,
        modules: architecture.modules?.length || 1,
      });
    } catch (err) {
      architecture = {
        modules: [
          {
            name: 'main',
            purpose: requirement,
            interface: 'default export',
            dependencies: [],
          },
        ],
        integrationPlan: 'Single module implementation',
        testStrategy: 'Unit test all exports',
      };
      results.phases.push({ agent: 'architect', success: false, error: err.message });
    }

    // ── Phase 2: SENIOR DEV implements each module ──
    const implementations = [];
    for (const mod of architecture.modules || []) {
      const devPrompt = `${AGENT_PROMPTS.seniorDev}\n\nMODULE CONTRACT:\n- Name: ${mod.name}\n- Purpose: ${mod.purpose}\n- Interface: ${mod.interface}\n- Dependencies: ${(mod.dependencies || []).join(', ') || 'none'}\n\nLANGUAGE: ${language}\nFULL REQUIREMENT CONTEXT: ${requirement}`;

      try {
        const devResponse = await this.aiFn(devPrompt, DEFAULT_MODEL);
        let code = typeof devResponse === 'string' ? devResponse : devResponse?.content || '';
        code = code
          .replace(/^```[\w]*\n?/, '')
          .replace(/\n?```\s*$/, '')
          .trim();
        implementations.push({ name: mod.name, code, success: true });
        results.phases.push({ agent: 'seniorDev', module: mod.name, success: true });
      } catch (err) {
        implementations.push({ name: mod.name, code: '', success: false, error: err.message });
        results.phases.push({ agent: 'seniorDev', module: mod.name, success: false });
      }
    }

    // ── Phase 3: INTEGRATOR assembles modules ──
    let integratedCode;
    if (implementations.length === 1) {
      integratedCode = implementations[0].code;
    } else {
      const intPrompt = `${AGENT_PROMPTS.integrator}\n\nMODULES TO INTEGRATE:\n${implementations.map((m) => `### ${m.name}\n\`\`\`${language}\n${m.code.slice(0, 3000)}\n\`\`\``).join('\n\n')}\n\nINTEGRATION PLAN: ${architecture.integrationPlan || 'Combine all modules into a single cohesive file.'}`;

      try {
        const intResponse = await this.aiFn(intPrompt, DEFAULT_MODEL);
        integratedCode =
          typeof intResponse === 'string' ? intResponse : intResponse?.content || '';
        integratedCode = integratedCode
          .replace(/^```[\w]*\n?/, '')
          .replace(/\n?```\s*$/, '')
          .trim();
        results.phases.push({ agent: 'integrator', success: true });
      } catch (err) {
        integratedCode = implementations.map((m) => m.code).join('\n\n');
        results.phases.push({ agent: 'integrator', success: false });
      }
    }

    // ── Phase 4: Self-Correction Loop verifies and fixes ──
    const corrected = await this.correctionLoop.execute({
      requirement,
      code: integratedCode,
      language,
      filename,
    });

    const hazardReport = ContractEnforcer.scanHazards(corrected.code);

    // ── Phase 5: ADVERSARIAL QA writes breaking tests ──
    let testCode = '';
    let qaSyntaxValid = false;
    try {
      const qaPrompt = `${AGENT_PROMPTS.adversarialQA}\n\nCODE TO BREAK:\n\`\`\`${language}\n${corrected.code.slice(0, 4000)}\n\`\`\`\n\nFILENAME: ${filename}`;
      const qaResponse = await this.aiFn(qaPrompt, DEFAULT_MODEL);
      testCode = typeof qaResponse === 'string' ? qaResponse : qaResponse?.content || '';
      testCode = testCode
        .replace(/^```[\w]*\n?/, '')
        .replace(/\n?```\s*$/, '')
        .trim();
      if (testCode) {
        const qaCheck = await new DiagnosticVerifier().verify(testCode, 'javascript', `${filename}.test.mjs`, {
          skipSmokeImport: true,
        });
        qaSyntaxValid = qaCheck.passed;
      }
      results.phases.push({ agent: 'adversarialQA', success: true, qaSyntaxValid });
    } catch (err) {
      results.phases.push({ agent: 'adversarialQA', success: false, error: err.message });
    }

    return {
      success: corrected.success,
      code: corrected.code,
      testCode,
      qaSyntaxValid,
      hazards: hazardReport.hazards,
      architecture,
      iterations: corrected.iterations,
      results,
    };
  }
}

export default MultiAgentCodeSynthesis;
