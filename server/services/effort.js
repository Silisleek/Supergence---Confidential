// Per-turn effort. The installation ceilings in evolution settings stay put.
// A missing effort keeps those ceilings. A dial value spends less of them.

const STOPS = [
  {
    level: 1,
    name: 'Light',
    summary: 'Short answers. One step. Uses the least tokens.',
    maxOutputTokens: 1024,
    maxToolSteps: 1,
    contextBudget: 6000,
    messageLimit: 1500,
    includeArchive: false,
    toolMode: 'none',
    review: false,
  },
  {
    level: 2,
    name: 'Quick',
    summary: 'A few read steps. Faster than a full task.',
    maxOutputTokens: 2048,
    maxToolSteps: 3,
    contextBudget: 10000,
    messageLimit: 2500,
    includeArchive: false,
    toolMode: 'read',
    review: false,
  },
  {
    level: 3,
    name: 'Standard',
    summary: 'Everyday work with tools and a moderate budget.',
    maxOutputTokens: 4096,
    maxToolSteps: 8,
    contextBudget: 18000,
    messageLimit: 4000,
    includeArchive: true,
    toolMode: 'auto',
    review: true,
  },
  {
    level: 4,
    name: 'Thorough',
    summary: 'Longer tasks and more tool steps.',
    maxOutputTokens: 8192,
    maxToolSteps: 16,
    contextBudget: 26000,
    messageLimit: 6000,
    includeArchive: true,
    toolMode: 'auto',
    review: true,
  },
  {
    level: 5,
    name: 'Deep',
    summary: 'The full budget. The most complex work this dial allows.',
    maxOutputTokens: 16384,
    maxToolSteps: 24,
    contextBudget: 30000,
    messageLimit: 8000,
    includeArchive: true,
    toolMode: 'auto',
    review: true,
  },
];

function bound(value, min, max, fallback) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function resolveEffort(raw, ceilings = {}) {
  const ceilingTokens = bound(ceilings.maxOutputTokens, 1024, 65536, 16384);
  const ceilingSteps = bound(ceilings.maxToolSteps, 4, 64, 24);
  if (raw === undefined || raw === null || raw === '') {
    return {
      level: null,
      name: 'Installation',
      explicit: false,
      maxOutputTokens: ceilingTokens,
      maxToolSteps: ceilingSteps,
      contextBudget: 30000,
      messageLimit: 8000,
      includeArchive: true,
      toolMode: 'auto',
      review: true,
    };
  }
  const parsed = Number(raw);
  const level = Number.isInteger(parsed) ? Math.min(5, Math.max(1, parsed)) : 3;
  const stop = STOPS[level - 1];
  return {
    level: stop.level,
    name: stop.name,
    summary: stop.summary,
    explicit: true,
    maxOutputTokens: Math.min(stop.maxOutputTokens, ceilingTokens),
    maxToolSteps: Math.min(stop.maxToolSteps, ceilingSteps),
    contextBudget: stop.contextBudget,
    messageLimit: stop.messageLimit,
    includeArchive: stop.includeArchive,
    toolMode: stop.toolMode,
    review: stop.review,
  };
}

export function effortInstruction(effort) {
  if (!effort?.explicit) return '';
  const limit =
    effort.toolMode === 'none'
      ? 'Answer directly. Do not call tools.'
      : effort.toolMode === 'read'
        ? 'Use tools only to read. Do not edit, run, or create.'
        : 'You may use tools for the requested work.';
  const steps = effort.maxToolSteps === 1 ? 'step' : 'steps';
  return `<effort>Effort is ${effort.name}, ${effort.level} of 5. Stay within ${effort.maxOutputTokens} output tokens and ${effort.maxToolSteps} tool ${steps}. ${limit} If this request needs more than that, say what is left and that a higher effort dial can continue it.</effort>`;
}
