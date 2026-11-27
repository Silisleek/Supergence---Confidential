// SIS 1.0 — Context Condensation Engine
// Prevents context-window exhaustion in long coding sessions.
// Implements the "Stateless Iterative Loop" and "Progressive Condensation" techniques.
// Periodically compresses conversation history into structured summaries,
// preserving goals, milestones, and failing tests while discarding verbose logs.

export class ContextCondenser {
  constructor({ maxTokenBudget = 24000 } = {}) {
    this.maxTokenBudget = maxTokenBudget;
    this.condensedHistory = [];
    this.activeGoals = [];
    this.completedMilestones = [];
    this.failingTests = [];
    this.fileModifications = new Map(); // filePath -> lastAction
    this.turnCount = 0;
  }

  /**
   * Process a new turn's context and decide if condensation is needed.
   * @param {Object} turn - { role, content, toolOutputs?, filesModified? }
   * @returns {{ shouldCondense: boolean, condensed?: string }}
   */
  processTurn(turn) {
    this.turnCount++;
    const tokenEstimate = this._estimateTokens(turn.content || '');

    // Track file modifications
    if (turn.filesModified) {
      for (const f of turn.filesModified) {
        this.fileModifications.set(f.path, { action: f.action, turn: this.turnCount });
      }
    }

    // Track goals and milestones
    if (turn.role === 'user') {
      this.activeGoals.push({ goal: (turn.content || '').slice(0, 200), turn: this.turnCount });
    }

    // Track test results
    if (turn.toolOutputs) {
      for (const output of turn.toolOutputs) {
        if (output.type === 'test_result') {
          if (output.passed) {
            this.completedMilestones.push({ test: output.name, turn: this.turnCount });
            this.failingTests = this.failingTests.filter((t) => t.name !== output.name);
          } else {
            this.failingTests.push({
              name: output.name,
              error: (output.error || '').slice(0, 200),
              turn: this.turnCount,
            });
          }
        }
      }
    }

    this.condensedHistory.push({
      turn: this.turnCount,
      role: turn.role,
      summary: this._summarizeTurn(turn),
      tokenCost: tokenEstimate,
    });

    // Trigger condensation if we're using too much context
    const totalTokens = this.condensedHistory.reduce((acc, h) => acc + h.tokenCost, 0);
    if (totalTokens > this.maxTokenBudget * 0.8) {
      return { shouldCondense: true, condensed: this.condense() };
    }

    return { shouldCondense: false };
  }

  /**
   * Produce a compressed context summary suitable for injecting into a fresh prompt.
   * Preserves: goals, milestones, failing tests, recent file changes.
   * Discards: verbose tool outputs, intermediate reasoning, raw logs.
   */
  condense() {
    const sections = [];

    // Active Goals
    if (this.activeGoals.length > 0) {
      const recentGoals = this.activeGoals.slice(-3);
      sections.push(`## Active Goals\n${recentGoals.map((g) => `- ${g.goal}`).join('\n')}`);
    }

    // Completed Milestones
    if (this.completedMilestones.length > 0) {
      const recent = this.completedMilestones.slice(-10);
      sections.push(
        `## Completed Milestones (${this.completedMilestones.length} total)\n${recent.map((m) => `- ✅ ${m.test}`).join('\n')}`,
      );
    }

    // Failing Tests (CRITICAL — always preserved)
    if (this.failingTests.length > 0) {
      sections.push(
        `## ⚠️ Currently Failing Tests\n${this.failingTests.map((t) => `- ❌ ${t.name}: ${t.error}`).join('\n')}`,
      );
    }

    // Recent File Modifications
    const recentFiles = [...this.fileModifications.entries()]
      .sort((a, b) => b[1].turn - a[1].turn)
      .slice(0, 15);
    if (recentFiles.length > 0) {
      sections.push(
        `## Recent File Changes\n${recentFiles.map(([f, d]) => `- ${d.action}: ${f}`).join('\n')}`,
      );
    }

    // Compressed conversation (last 5 turns in detail, rest as one-liners)
    const history = this.condensedHistory;
    const detailed = history.slice(-5);
    const compressed = history.slice(0, -5);

    if (compressed.length > 0) {
      sections.push(
        `## Earlier Context (${compressed.length} turns compressed)\n${compressed.map((h) => `[Turn ${h.turn}] ${h.role}: ${h.summary}`).join('\n')}`,
      );
    }

    if (detailed.length > 0) {
      sections.push(
        `## Recent Context (last ${detailed.length} turns)\n${detailed.map((h) => `### Turn ${h.turn} (${h.role})\n${h.summary}`).join('\n\n')}`,
      );
    }

    // Drop old history from memory
    this.condensedHistory = detailed;

    return sections.join('\n\n---\n\n');
  }

  /**
   * Reset for a fresh sub-task (the "Stateless Iterative" technique).
   * Preserves goals and test state but wipes conversation history.
   */
  resetForSubTask() {
    this.condensedHistory = [];
    this.turnCount = 0;
    // Goals, milestones, and failing tests are intentionally preserved
  }

  _summarizeTurn(turn) {
    const content = turn.content || '';
    if (content.length <= 150) return content;
    const firstSentence = content.split(/[.!?\n]/).filter(Boolean)[0] || '';
    const codeBlocks = (content.match(/```[\w]*\n[\s\S]*?```/g) || []).length;
    const fileRefs = (content.match(/[\w-]+\.(js|ts|py|html|css|json|md)/g) || []).slice(0, 5);
    return `${firstSentence.slice(0, 120)}${codeBlocks ? ` [${codeBlocks} code blocks]` : ''}${fileRefs.length ? ` [files: ${fileRefs.join(', ')}]` : ''}`;
  }

  _estimateTokens(text) {
    return Math.ceil(text.length / 4);
  }
}

export default ContextCondenser;
