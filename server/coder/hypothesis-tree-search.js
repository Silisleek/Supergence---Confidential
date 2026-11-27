// SIS 1.0 — UCB1 Hypothesis Tree Search (MCTS-Inspired Code Exploration)
// Explores branching repair/implementation hypotheses instead of getting stuck in linear retries.
// Scores nodes using UCB1 = avgReward + C * sqrt(ln(parentVisits) / visits),
// evaluates candidates with DiagnosticVerifier + optional testFn, and backpropagates rewards.

import { DiagnosticVerifier } from './diagnostic-verifier.js';
import { scanCodeForSlop } from '../improvement/anti-slop.js';

export class HypothesisTreeSearch {
  constructor({ explorationConstant = 1.41, verifier } = {}) {
    this.explorationConstant = explorationConstant;
    this.verifier = verifier || new DiagnosticVerifier();
  }

  /**
   * Run bounded tree search over candidate hypotheses.
   * @param {Object} params
   * @param {string[]} params.hypotheses - Initial root hypotheses to explore
   * @param {Function} params.expandFn - async (hypothesis, depth, history) => { code, nextHypotheses?: string[] }
   * @param {string} [params.language='javascript']
   * @param {string} [params.filename='solution.mjs']
   * @param {Function} [params.testFn] - Optional async (code) => { passed: boolean, score?: number }
   * @param {number} [params.maxRollouts=6]
   * @returns {Promise<{ success: boolean, best: Object|null, explored: number, nodes: Object[] }>}
   */
  async search({
    hypotheses = [],
    expandFn,
    language = 'javascript',
    filename = 'solution.mjs',
    testFn = null,
    maxRollouts = 6,
  }) {
    if (typeof expandFn !== 'function') {
      throw new Error('HypothesisTreeSearch: expandFn is required');
    }

    const root = {
      id: 'root',
      hypothesis: 'root',
      parent: null,
      children: [],
      visits: 0,
      totalReward: 0,
      depth: 0,
      result: null,
    };

    for (let i = 0; i < hypotheses.length; i++) {
      root.children.push({
        id: `node_${i + 1}`,
        hypothesis: hypotheses[i],
        parent: root,
        children: [],
        visits: 0,
        totalReward: 0,
        depth: 1,
        result: null,
      });
    }

    const evaluatedNodes = [];
    let best = null;
    let rollouts = 0;

    while (rollouts < maxRollouts) {
      const target = this._selectNode(root);
      if (!target) break;
      rollouts++;

      const history = this._pathFromRoot(target).map((n) => n.hypothesis);
      let expanded;
      try {
        expanded = await expandFn(target.hypothesis, target.depth, history);
      } catch (err) {
        this._backpropagate(target, 0);
        evaluatedNodes.push({ id: target.id, hypothesis: target.hypothesis, reward: 0, error: err.message });
        continue;
      }

      const code = String(expanded?.code || '').trim();
      const { reward, passed, diagnostics } = await this._evaluateCandidate(
        code,
        language,
        filename,
        testFn,
      );

      target.result = { code, passed, reward, diagnostics };
      this._backpropagate(target, reward);
      evaluatedNodes.push({ id: target.id, hypothesis: target.hypothesis, reward, passed });

      if (!best || reward > best.reward) {
        best = { id: target.id, hypothesis: target.hypothesis, code, passed, reward, diagnostics };
      }

      if (passed && reward >= 1.0) {
        break;
      }

      if (Array.isArray(expanded?.nextHypotheses) && target.children.length === 0) {
        expanded.nextHypotheses.slice(0, 3).forEach((h, idx) => {
          target.children.push({
            id: `${target.id}_${idx + 1}`,
            hypothesis: h,
            parent: target,
            children: [],
            visits: 0,
            totalReward: 0,
            depth: target.depth + 1,
            result: null,
          });
        });
      }
    }

    return {
      success: Boolean(best && best.passed),
      best,
      explored: rollouts,
      nodes: evaluatedNodes,
    };
  }

  _selectNode(node) {
    if (node.children.length === 0) {
      return node.visits === 0 && node.parent ? node : null;
    }

    const unvisited = node.children.filter((c) => c.visits === 0);
    if (unvisited.length > 0) return unvisited[0];

    let bestChild = null;
    let bestUcb = -Infinity;
    for (const child of node.children) {
      const avg = child.totalReward / child.visits;
      const ucb =
        avg + this.explorationConstant * Math.sqrt(Math.log(Math.max(1, node.visits)) / child.visits);
      if (ucb > bestUcb) {
        bestUcb = ucb;
        bestChild = child;
      }
    }
    if (!bestChild) return null;
    return bestChild.children.length > 0 ? this._selectNode(bestChild) || bestChild : bestChild;
  }

  _backpropagate(node, reward) {
    let curr = node;
    while (curr) {
      curr.visits += 1;
      curr.totalReward += reward;
      curr = curr.parent;
    }
  }

  _pathFromRoot(node) {
    const path = [];
    let curr = node;
    while (curr && curr.parent) {
      path.unshift(curr);
      curr = curr.parent;
    }
    return path;
  }

  async _evaluateCandidate(code, language, filename, testFn) {
    if (!code) return { reward: 0, passed: false, diagnostics: ['Empty candidate'] };

    const slop = scanCodeForSlop(code);
    if (!slop.clean) {
      return { reward: 0.1, passed: false, diagnostics: ['Failed Anti-Slop gate'] };
    }

    const diag = await this.verifier.verify(code, language, filename);
    if (!diag.passed) {
      return { reward: 0.2 + diag.tier * 0.1, passed: false, diagnostics: diag.diagnostics };
    }

    if (typeof testFn === 'function') {
      try {
        const res = await testFn(code);
        const passed = Boolean(res?.passed);
        const reward = passed ? 1.0 : 0.5;
        return { reward, passed, diagnostics: diag.diagnostics };
      } catch (err) {
        return { reward: 0.4, passed: false, diagnostics: [...diag.diagnostics, err.message] };
      }
    }

    return { reward: 1.0, passed: true, diagnostics: diag.diagnostics };
  }
}

export default HypothesisTreeSearch;
