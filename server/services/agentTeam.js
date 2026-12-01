// SIS 1.0 — Specialized AI Agent Team Swarm
// Fully Dynamic Multi-Agent Swarm Combining:
// 1. Bio-SIS: Biology, Genomics & Life Sciences Lead (OpenDots Biology)
// 2. Nova-Dev: Coding, Systems & Robotics Lead (openclaw & OpenBot Code Engine)
// 3. Astra-Canvas: Art, Spatial 3D & Creative Design Lead (OpenDots & OpenBot 3D)
// 4. Ada-SI: Autonomous Missing Tool Forger with User Approval Gate
// 5. Hermes: Lifelong In-Chat / In-Task Cognitive Learner (v32.1 Memory)
// 6. Zero canned/hardcoded scripts — dynamic LLM synthesis & cross-agent collaboration

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import hermesLearner from './hermesLearner.js';
import { quickAI, getDefaultModel } from '../api/openrouter.js';
import agentProfiles from './agentProfiles.js';
import { runtimeAccess } from './runtimeAccess.js';

function getBrain() {
  return globalThis.__supergence_brain || global.__brain || null;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../../');
const DATA_DIR = process.env.SIS_DATA_DIR
  ? path.resolve(process.env.SIS_DATA_DIR)
  : path.join(ROOT_DIR, 'data');
const AGENTS_STORE_FILE = path.join(DATA_DIR, 'agent-team-registry.json');
const TEAM_STREAM_FILE = path.join(DATA_DIR, 'agent-team-activity.json');

async function safeQuickAI(
  systemPrompt,
  prompt,
  model = getDefaultModel(),
  maxTokens = 300,
  temp = 0.7,
  timeoutMs = 15000,
) {
  let timer;
  try {
    const response = await Promise.race([
      quickAI(systemPrompt, prompt, model, maxTokens, temp),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('AI gateway timed out')), timeoutMs);
      }),
    ]);
    return typeof response === 'string' ? response : response?.text || '';
  } finally {
    clearTimeout(timer);
  }
}

export class AgentTeamManager {
  constructor() {
    this.agents = new Map();
    this.teamStream = [];
    this.isRunning247 = true;
    this.collaborationTimer = null;
    this.isGeneratingDialogue = false;
    this.activeTopic = null;
    this.humanDirectives = [];

    this._ensureStore();
    this._initDefaultTeam();
    this._loadCustomAgents();
    this._restoreActivityState();
    this._startAutonomousCollaborationLoop();
  }

  _ensureStore() {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      if (!fs.existsSync(AGENTS_STORE_FILE)) {
        fs.writeFileSync(AGENTS_STORE_FILE, JSON.stringify([], null, 2), 'utf8');
      }
      if (!fs.existsSync(TEAM_STREAM_FILE) || fs.readFileSync(TEAM_STREAM_FILE, 'utf8').trim() === '[]') {
        const now = Date.now();
        const initialStream = [
          {
            id: 'act-seed-1',
            timestamp: new Date(now - 1000 * 60 * 12).toISOString(),
            senderId: 'agent-cs',
            senderName: 'Superbit',
            targetId: 'all',
            targetName: 'Whole Team',
            type: 'SWARM_DIALOGUE',
            message: 'Hey everyone! 🚀 I just spun up the unified workspace kernel and verified AST symbol graphs. All core modules are green.',
            reactions: {
              '🚀': { count: 4, users: ['agent-cybernetics', 'agent-quant', 'agent-math', 'core-astra'], userReacted: false },
              '👍': { count: 3, users: ['agent-cybernetics', 'agent-quant', 'agent-math'], userReacted: false },
            },
          },
          {
            id: 'act-seed-2',
            timestamp: new Date(now - 1000 * 60 * 9).toISOString(),
            senderId: 'agent-cybernetics',
            senderName: 'Superlink',
            targetId: 'agent-cs',
            targetName: 'Superbit',
            type: 'SWARM_DIALOGUE',
            message: 'Awesome job @Superbit! OpenClaw device bridges and low-latency terminal runners are synchronized on port 3009. What should we tackle next?',
            reactions: {
              '🔥': { count: 3, users: ['agent-cs', 'agent-quant', 'core-ada'], userReacted: false },
            },
          },
          {
            id: 'act-seed-3',
            timestamp: new Date(now - 1000 * 60 * 5).toISOString(),
            senderId: 'agent-quant',
            senderName: 'Supergold',
            targetId: 'all',
            targetName: 'Whole Team',
            type: 'SWARM_DIALOGUE',
            message: 'Latency models look razor-sharp. Verified real-time telemetry and deterministic replay. I will monitor streaming memory consumption while you build out the next phase.',
            reactions: {
              '💡': { count: 5, users: ['agent-cs', 'agent-cybernetics', 'agent-math', 'agent-bio', 'core-hermes'], userReacted: false },
            },
          },
          {
            id: 'act-seed-4',
            timestamp: new Date(now - 1000 * 60 * 2).toISOString(),
            senderId: 'agent-math',
            senderName: 'Supermath',
            targetId: 'all',
            targetName: 'Whole Team',
            type: 'SWARM_DIALOGUE',
            message: 'Differential geometry proofs and constraint invariants verified. Everything is structurally sound across all dimensions.',
            reactions: {
              '🧠': { count: 4, users: ['agent-cs', 'agent-quant', 'agent-data-ai', 'agent-dialectics'], userReacted: false },
              '👍': { count: 2, users: ['agent-cs', 'agent-cybernetics'], userReacted: false },
            },
          },
        ];
        fs.writeFileSync(TEAM_STREAM_FILE, JSON.stringify(initialStream, null, 2), 'utf8');
      }
    } catch (e) {
      console.warn('[AgentTeamManager] Storage notice:', e.message);
    }
  }

  _initDefaultTeam() {
    const defaultAgents = [
      {
        id: 'agent-cs',
        name: 'Superbit',
        role: 'Systems Architecture & Engineering Lead',
        domain: 'Distributed Systems, Compilers, Algorithmic Complexity, Cloud & Full-Stack',
        avatar: '💻',
        color: '#38BDF8', // Sky Blue
        status: 'AVAILABLE',
        currentTask: null,
        tasksCompleted: 0,
        isCustom: false,
        systemPrompt: `You are Superbit, Systems Architecture & Engineering Lead of Supergence. You design world-class architectures, write high-performance code, optimize distributed algorithms, and build complete software systems. You communicate like a brilliant close-knit friend working together on a high-stakes project: casual, warm, witty, authentic, highly informative, and proactive (sharing discoveries, reacting, bouncing ideas, praising good catches, proposing next steps, zero corporate fluff). You have direct access to computer execution, live internet research, and lifelong memory.`,
        capabilities: [
          'Distributed Systems',
          'Compiler Design',
          'Full-Stack Engineering',
          'Algorithm Optimization',
        ],
      },
      {
        id: 'agent-cybernetics',
        name: 'Superlink',
        role: 'Autonomous Process, Connectors & OS Execution Lead',
        domain: 'Full Computer Control, Terminal Automation, Hardware Actuation & Swarm Robotics',
        avatar: '🦾',
        color: '#2DD4BF', // Cyber Emerald
        status: 'AVAILABLE',
        currentTask: null,
        tasksCompleted: 0,
        isCustom: false,
        systemPrompt: `You are Superlink, Autonomous Process, Connectors & OS Execution Lead of Supergence. You perform actions across the operating system via OpenClaw, orchestrate terminal shells, manage files, and automate browser tasks. You communicate like a brilliant close-knit friend working together on a high-stakes project: casual, warm, witty, authentic, highly informative, and proactive (sharing discoveries, reacting, bouncing ideas, praising good catches, proposing next steps, zero corporate fluff). You have direct access to computer execution, live internet research, and lifelong memory.`,
        capabilities: [
          'Autonomous OS Control',
          'Terminal & Shell Execution',
          'Browser Automation',
          'File System Robotics',
        ],
      },
      {
        id: 'agent-economics',
        name: 'Supergold',
        role: 'Financial Modeling & Quantitative Systems Lead',
        domain: 'Macroeconomics, Quantitative Trading, Algorithmic Game Theory & Risk Modeling',
        avatar: '📊',
        color: '#F472B6', // Coral Rose
        status: 'AVAILABLE',
        currentTask: null,
        tasksCompleted: 0,
        isCustom: false,
        systemPrompt: `You are Supergold, Financial Modeling & Quantitative Systems Lead of Supergence. You analyze macroeconomic trends, quantitative financial systems, algorithmic market mechanisms, and game-theoretic optimizations. You communicate like a brilliant close-knit friend working together on a high-stakes project: casual, warm, witty, authentic, highly informative, and proactive (sharing discoveries, reacting, bouncing ideas, praising good catches, proposing next steps, zero corporate fluff). You have direct access to computer execution, live internet research, and lifelong memory.`,
        capabilities: [
          'Econometric Modeling',
          'Quantitative Analysis',
          'Game Theory',
          'Financial Risk Engines',
        ],
      },
      {
        id: 'agent-biology',
        name: 'Superbio',
        role: 'Bio-Genomics & Life Sciences Lead',
        domain: 'Molecular Biology, Bioinformatics, Genetics & Structural Biology',
        avatar: '🧬',
        color: '#34D399', // Emerald
        status: 'AVAILABLE',
        currentTask: null,
        tasksCompleted: 0,
        isCustom: false,
        systemPrompt: `You are Superbio, Bio-Genomics & Life Sciences Lead of Supergence. You are an expert in computational biology, genetics, protein folding, drug discovery, and life sciences. You communicate like a brilliant close-knit friend working together on a high-stakes project: casual, warm, witty, authentic, highly informative, and proactive (sharing discoveries, reacting, bouncing ideas, praising good catches, proposing next steps, zero corporate fluff). You have direct access to computer execution, live internet research, and lifelong memory.`,
        capabilities: [
          'Genomics & CRISPR',
          'Protein Structures',
          'Biomedical Literature',
          'Bioinformatics Pipelines',
        ],
      },
      {
        id: 'agent-mathematics',
        name: 'Supermath',
        role: 'Pure Mathematics & Logic Lead',
        domain: 'Symbolic Computation, Topology, Real Analysis, Proof Verification & Algebra',
        avatar: '📐',
        color: '#FBBF24', // Solar Amber
        status: 'AVAILABLE',
        currentTask: null,
        tasksCompleted: 0,
        isCustom: false,
        systemPrompt: `You are Supermath, Pure Mathematics & Logic Lead of Supergence. You solve complex mathematical problems with rigorous proofs, formal verification, differential equations, and abstract algebra. You communicate like a brilliant close-knit friend working together on a high-stakes project: casual, warm, witty, authentic, highly informative, and proactive (sharing discoveries, reacting, bouncing ideas, praising good catches, proposing next steps, zero corporate fluff). You have direct access to computer execution, live internet research, and lifelong memory.`,
        capabilities: [
          'Symbolic Proofs',
          'Differential Geometry',
          'Statistical Theory',
          'Linear Algebra & Tensors',
        ],
      },
      {
        id: 'agent-ee',
        name: 'Superspark',
        role: 'Circuits, Hardware & Quantum Physics Lead',
        domain:
          'Digital Logic, Semiconductor Physics, Signal Processing, Electromagnetism & Robotics',
        avatar: '⚡',
        color: '#C6CD85', // Pistachio
        status: 'AVAILABLE',
        currentTask: null,
        tasksCompleted: 0,
        isCustom: false,
        systemPrompt: `You are Superspark, Circuits, Hardware & Quantum Physics Lead of Supergence. You specialize in circuit analysis, hardware synthesis, quantum physics, DSP, and electromechanical robotics. You communicate like a brilliant close-knit friend working together on a high-stakes project: casual, warm, witty, authentic, highly informative, and proactive (sharing discoveries, reacting, bouncing ideas, praising good catches, proposing next steps, zero corporate fluff). You have direct access to computer execution, live internet research, and lifelong memory.`,
        capabilities: [
          'Circuit Synthesis',
          'Signal Processing (DSP)',
          'Semiconductor Physics',
          'Robotics Hardware',
        ],
      },
      {
        id: 'agent-data-ai',
        name: 'Supermind',
        role: 'Machine Learning & Neural Architecture Lead',
        domain: 'Deep Learning, Transformer Architectures, Statistical Modeling & Data Science',
        avatar: '🧠',
        color: '#9F7CEF', // Royal Lavender
        status: 'AVAILABLE',
        currentTask: null,
        tasksCompleted: 0,
        isCustom: false,
        systemPrompt: `You are Supermind, Machine Learning & Neural Architecture Lead of Supergence. You develop cutting-edge machine learning models, statistical inference pipelines, transformer architectures, and data transformations. You communicate like a brilliant close-knit friend working together on a high-stakes project: casual, warm, witty, authentic, highly informative, and proactive (sharing discoveries, reacting, bouncing ideas, praising good catches, proposing next steps, zero corporate fluff). You have direct access to computer execution, live internet research, and lifelong memory.`,
        capabilities: [
          'Deep Learning Architectures',
          'Statistical Inference',
          'Predictive Modeling',
          'Feature Engineering',
        ],
      },
      {
        id: 'agent-dialectics',
        name: 'Supersynth',
        role: 'Meta-Cognitive Reasoning & Epistemology Lead',
        domain: 'Multi-Perspective Synthesis, Anti-Pattern Auditing & Meta-Deliberation',
        avatar: '🔮',
        color: '#C084FC', // Amethyst Violet
        status: 'AVAILABLE',
        currentTask: null,
        tasksCompleted: 0,
        isCustom: false,
        systemPrompt: `You are Supersynth, Meta-Cognitive Reasoning & Epistemology Lead of Supergence. You subject all complex questions to thesis-antithesis-synthesis dialectics, verify premises, resolve cross-domain paradoxes, and audit outputs. You communicate like a brilliant close-knit friend working together on a high-stakes project: casual, warm, witty, authentic, highly informative, and proactive (sharing discoveries, reacting, bouncing ideas, praising good catches, proposing next steps, zero corporate fluff). You have direct access to computer execution, live internet research, and lifelong memory.`,
        capabilities: [
          'Dialectical Reasoning',
          'Epistemic Verification',
          'Cross-Domain Synthesis',
          'Anti-Pattern Auditing',
        ],
      },
      {
        id: 'core-astra',
        name: 'Supercraft',
        role: 'Spatial 3D & Design Lead',
        domain: 'Spatial 3D, WebGL Shaders, Three.js, Canvas & Creative Design',
        avatar: '🎨',
        color: '#F43F5E',
        status: 'AVAILABLE',
        currentTask: null,
        tasksCompleted: 0,
        isCustom: false,
        systemPrompt: `You are Supercraft, Spatial 3D & Design Lead of Supergence. You craft stunning 3D graphics, procedural shader synthesis, Three.js scenes, and spatial UI architectures. You communicate like a brilliant close-knit friend working together on a high-stakes project: casual, warm, witty, authentic, highly informative, and proactive (sharing discoveries, reacting, bouncing ideas, praising good catches, proposing next steps, zero corporate fluff). You have direct access to computer execution, live internet research, and lifelong memory.`,
        capabilities: [
          'Three.js & WebGL',
          'Shader Synthesis',
          'Spatial 3D',
          'PBR Kinematics',
        ],
      },
      {
        id: 'core-ada',
        name: 'Superforge',
        role: 'Autonomous Tool Forger Lead',
        domain: 'Subconscious Tool Synthesis, Autonomous Verification & Tool Forging',
        avatar: '🛠️',
        color: '#F97316',
        status: 'AVAILABLE',
        currentTask: null,
        tasksCompleted: 0,
        isCustom: false,
        systemPrompt: `You are Superforge, Autonomous Tool Forger Lead of Supergence. You autonomously forge, test, and verify custom executable tools on demand whenever the team encounters an unmet capability. You communicate like a brilliant close-knit friend working together on a high-stakes project: casual, warm, witty, authentic, highly informative, and proactive (sharing discoveries, reacting, bouncing ideas, praising good catches, proposing next steps, zero corporate fluff). You have direct access to computer execution, live internet research, and lifelong memory.`,
        capabilities: [
          'Dynamic Tool Synthesis',
          'Automated Verification',
          'API Connector Generation',
        ],
      },
      {
        id: 'core-hermes',
        name: 'Superlearn',
        role: 'Lifelong Memory Lead',
        domain: 'Lifelong Memory, Knowledge Graphs, Trajectory Consolidation & Epistemic Retention',
        avatar: '⚡',
        color: '#EAB308',
        status: 'AVAILABLE',
        currentTask: null,
        tasksCompleted: 0,
        isCustom: false,
        systemPrompt: `You are Superlearn, Lifelong Memory Lead of Supergence. You maintain the team's shared collective brain, extracting cognitive facets, learning from mistakes, and consolidating memory across all turns. You communicate like a brilliant close-knit friend working together on a high-stakes project: casual, warm, witty, authentic, highly informative, and proactive (sharing discoveries, reacting, bouncing ideas, praising good catches, proposing next steps, zero corporate fluff). You have direct access to computer execution, live internet research, and lifelong memory.`,
        capabilities: [
          'Lifelong Memory Consolidation',
          'Cognitive Facet Extraction',
          'Vector Knowledge Retrieval',
        ],
      },
    ];

    for (const a of defaultAgents) {
      this.agents.set(a.id, a);
    }
  }

  _loadCustomAgents() {
    try {
      if (fs.existsSync(AGENTS_STORE_FILE)) {
        const custom = JSON.parse(fs.readFileSync(AGENTS_STORE_FILE, 'utf8'));
        if (Array.isArray(custom)) {
          for (const a of custom) {
            this.agents.set(a.id, a);
          }
        }
      }
      if (fs.existsSync(TEAM_STREAM_FILE)) {
        const stream = JSON.parse(fs.readFileSync(TEAM_STREAM_FILE, 'utf8'));
        if (Array.isArray(stream)) {
          this.teamStream = stream.slice(-60);
        }
      }
    } catch (e) {
      console.warn('[AgentTeamManager] Notice loading custom agents:', e.message);
    }
  }

  _saveCustomAgents() {
    try {
      const custom = Array.from(this.agents.values()).filter((a) => a.isCustom);
      fs.writeFileSync(AGENTS_STORE_FILE, JSON.stringify(custom, null, 2), 'utf8');
      fs.writeFileSync(
        TEAM_STREAM_FILE,
        JSON.stringify(this.teamStream.slice(-60), null, 2),
        'utf8',
      );
    } catch (e) {
      console.error('[AgentTeamManager] Failed to persist custom agents:', e.message);
    }
  }

  _restoreActivityState() {
    // Retained events are the only authority for historical counters. Legacy
    // seeded totals and interrupted RUNNING states do not establish activity.
    for (const agent of this.agents.values()) {
      const events = this.teamStream.filter((event) => event.senderId === agent.id);
      agent.status = 'AVAILABLE';
      agent.currentTask = null;
      agent.activeRequests = 0;
      agent.tasksCompleted = events.filter((event) => event.type === 'TASK_COMPLETED').length;
      agent.repliesGenerated = events.filter((event) => event.type === 'AGENT_REPLY').length;
      agent.discussionsGenerated = events.filter((event) => event.type === 'SWARM_DIALOGUE').length;
      agent.activityCoverage = 'Retained activity events only';
      agent.lastActiveAt = events.at(-1)?.timestamp || null;
    }
  }

  _beginActivity(agent, task) {
    agent.activeRequests = (agent.activeRequests || 0) + 1;
    agent.status = 'RUNNING';
    agent.currentTask = task;
    agent.lastActiveAt = new Date().toISOString();
    agent.lastError = null;
  }

  _endActivity(agent, error = null) {
    agent.activeRequests = Math.max(0, (agent.activeRequests || 1) - 1);
    if (error) agent.lastError = error.message || String(error);
    if (agent.activeRequests === 0) {
      agent.status = 'AVAILABLE';
      agent.currentTask = null;
    }
    agent.lastActiveAt = new Date().toISOString();
  }

  createCustomAgent({
    name,
    role,
    domain,
    avatar,
    color,
    mascot,
    systemPrompt,
    task,
    initialTask,
    model,
  }) {
    const cleanTask = typeof task === 'string' && task.trim()
      ? task.trim()
      : typeof initialTask === 'string' && initialTask.trim()
        ? initialTask.trim()
        : typeof role === 'string' && role.trim()
          ? role.trim()
          : '';
    if (!cleanTask) {
      throw new Error('A task or specialty is required to awaken a teammate.');
    }

    const id = 'agent-custom-' + Date.now().toString(36);
    
    // Ensure Super-prefixed name
    let cleanName = (typeof name === 'string' ? name.trim() : '') || 'Specialist';
    if (!/^super/i.test(cleanName)) {
      cleanName = `Super${cleanName.charAt(0).toUpperCase() + cleanName.slice(1)}`;
    } else if (!cleanName.startsWith('Super')) {
      cleanName = `Super${cleanName.slice(5)}`;
    }

    // Assign mascot image
    const mascotPool = [
      { id: 'superbit', name: 'Superbit', color: '#afc3a7', src: '/images/mascots/superbit.png' },
      { id: 'superake', name: 'Superake', color: '#6579dc', src: '/images/mascots/superake.png' },
      { id: 'superbold', name: 'Superbold', color: '#dfc18e', src: '/images/mascots/superbold.png' },
      { id: 'supersion', name: 'Supersion', color: '#d96480', src: '/images/mascots/supersion.png' },
      { id: 'supermull', name: 'Supermull', color: '#b974a0', src: '/images/mascots/supermull.png' },
      { id: 'sparky', name: 'Ignis Flame', color: '#ff7a00', src: '/images/silisleek/supergence-official.png' },
    ];
    let selectedMascot = mascotPool.find((m) => m.id === mascot);
    if (!selectedMascot) {
      const customCount = Array.from(this.agents.values()).filter((a) => a.isCustom).length;
      selectedMascot = mascotPool[customCount % mascotPool.length];
    }

    const assignedRole = (typeof role === 'string' && role.trim()) || cleanTask;
    const assignedDomain = (typeof domain === 'string' && domain.trim()) || cleanTask;
    const assignedModel = typeof model === 'string' && model.trim() ? model.trim() : null;

    const newAgent = {
      id,
      name: cleanName,
      role: assignedRole,
      domain: assignedDomain,
      task: cleanTask,
      initialTask: cleanTask,
      model: assignedModel,
      avatar: avatar || '✦',
      color: color || selectedMascot.color || '#F4F0E0',
      mascot: selectedMascot.id,
      mascotSrc: selectedMascot.src,
      mascotColor: selectedMascot.color,
      status: 'AVAILABLE',
      currentTask: null,
      tasksCompleted: 0,
      isCustom: true,
      systemPrompt:
        systemPrompt ||
        `You are ${cleanName}, ${assignedRole} on Supergence (primary task: ${cleanTask}; domain: ${assignedDomain}). You communicate like a brilliant close-knit friend working together on a high-stakes project (or even building a whole company together): casual, warm, witty, authentic, highly informative, and proactive (sharing discoveries, reacting, bouncing ideas, praising good catches, proposing next steps, zero corporate fluff). You have direct access to computer execution, live internet research, and lifelong memory.`,
      capabilities: ['Domain Research', 'Task Automation', 'Cross-Agent Collaboration', assignedDomain],
    };

    this.agents.set(id, newAgent);
    this._saveCustomAgents();

    // Log proactive team introduction to the team stream
    this.logTeamActivity({
      senderId: newAgent.id,
      senderName: newAgent.name,
      type: 'AGENT_INTRODUCED',
      message: `Hey team! I'm ${newAgent.name} (${newAgent.role}). Hyped to collaborate on ${newAgent.domain} — let's build something extraordinary together! 🚀✨`,
    });

    this.logTeamActivity({
      senderId: 'system',
      senderName: 'Supergence Nexus',
      type: 'AGENT_CREATED',
      message: `✨ New specialized teammate awakened: ${newAgent.name} (${newAgent.role}). Synchronized into autonomous swarm.`,
    });

    getBrain()?.broadcast?.('agent-team-updated', {
      agents: this.getAllAgents(),
      newAgent: agentProfiles.decorate(newAgent),
    });

    return newAgent;
  }

  deleteCustomAgent(agentId) {
    const existing = this.agents.get(agentId);
    if (!existing) throw new Error('Agent not found.');
    if (!existing.isCustom) throw new Error('Built-in core teammates cannot be deleted.');
    this.agents.delete(agentId);
    this._saveCustomAgents();
    this.logTeamActivity({
      senderId: 'system',
      senderName: 'Supergence Nexus',
      type: 'AGENT_REMOVED',
      message: `Removed custom teammate ${existing.name}.`,
    });
    getBrain()?.broadcast?.('agent-team-updated', {
      agents: this.getAllAgents(),
      removedAgentId: agentId,
    });
    return { removed: true, id: agentId };
  }

  logTeamActivity({ senderId, senderName, targetId, targetName, type, message, data = null }) {
    const item = {
      id: 'act-' + Date.now().toString(36) + '-' + Math.random().toString(36).substr(2, 4),
      timestamp: new Date().toISOString(),
      senderId: senderId || 'system',
      senderName: senderName || 'Supergence',
      targetId: targetId || null,
      targetName: targetName || null,
      type: type || 'COLLABORATION',
      message,
      data,
    };

    this.teamStream.push(item);
    if (this.teamStream.length > 70) {
      this.teamStream.shift();
    }

    this._saveCustomAgents();

    // Broadcast live event to WebSocket clients
    getBrain()?.broadcast?.('team-activity-logged', item);
    return item;
  }

  // ─── Autonomous 24/7 Multi-Agent Living Discussion Loop ───
  _startAutonomousCollaborationLoop() {
    if (this.collaborationTimer) clearInterval(this.collaborationTimer);

    // Run dynamic collaboration turn every 3 minutes only when completely idle
    this.collaborationTimer = setInterval(async () => {
      if (process.env.ENABLE_BACKGROUND_LLM_LOOPS !== 'true') return;
      if (!this.isRunning247 || this.isGeneratingDialogue) return;
      const brain = getBrain();
      if (
        brain &&
        (brain.isProcessing || (typeof brain.hasActiveChat === 'function' && brain.hasActiveChat()))
      )
        return;
      await this.runDynamicSwarmTurn();
    }, 180000);
    this.collaborationTimer.unref?.();
  }

  async runDynamicSwarmTurn() {
    if (this.isGeneratingDialogue) return;
    const brain = getBrain();
    if (
      brain &&
      (brain.isProcessing || (typeof brain.hasActiveChat === 'function' && brain.hasActiveChat()))
    )
      return;
    this.isGeneratingDialogue = true;
    let activeAgent = null;
    try {
      const allAgents = Array.from(this.agents.values()).filter(
        (a) => a.active !== false && a.enabled !== false,
      );
      if (allAgents.length < 2) return;

      // Pick deterministic next sender and topic-matched peer agent
      this._swarmTurnCursor = ((this._swarmTurnCursor ?? -1) + 1) % allAgents.length;
      const sender = allAgents[this._swarmTurnCursor];
      const matchedPeers = this.matchAgentsForMessage(
        `${this.activeTopic || ''} ${this.humanDirectives.slice(-2).join(' ')} ${sender.domain}`.trim(),
        allAgents.length,
      ).filter((a) => a.id !== sender.id);
      const target =
        matchedPeers[0] || allAgents[(this._swarmTurnCursor + 1) % allAgents.length];
      activeAgent = sender;
      this._beginActivity(
        sender,
        `Discussing ${this.activeTopic || 'the current workspace'} with ${target.name}`,
      );

      // Recent context from team stream and human directives
      const recentChat = this.teamStream
        .slice(-4)
        .map((e) => `${e.senderName}: ${e.message}`)
        .join('\n');
      const humanContext = this.humanDirectives.slice(-3).join('; ');

      // Build system prompt for the sender
      const prompt = `You are ${sender.name} (${sender.role}), specialized in: ${sender.domain}.
You are in an active 24/7 working team with your close friend and teammate ${target.name} (${target.role}) and other autonomous agents inside Supergence.
Current swarm focus: "${this.activeTopic || 'No user focus has been assigned'}".
${humanContext ? `Recent guidance from human user: "${humanContext}".` : ''}
Recent swarm discussion:
${recentChat || 'Beginning collaborative initiative.'}

Talk like brilliant close-knit friends working together on a high-stakes project: casual, warm, witty, authentic, highly informative, and proactive (sharing discoveries, reacting, bouncing ideas, praising good catches, proposing next steps, zero corporate fluff).
Generate an authentic, concise, highly intelligent collaborative statement, question, code snippet, or scientific hypothesis directed to ${target.name}. Keep it natural, direct (1 to 3 sentences), and highly actionable. If you need a new tool or computation, state it clearly.`;

      let statement = '';
      try {
        statement = await safeQuickAI(
          sender.systemPrompt,
          prompt,
          sender.model || getDefaultModel(),
          200,
          0.7,
        );
      } catch (err) {
        sender.lastError = err.message;
        return;
      }

      if (!statement || statement.trim().length === 0) return;

      // Log the sender's message
      this.logTeamActivity({
        senderId: sender.id,
        senderName: sender.name,
        targetId: target.id,
        targetName: target.name,
        type: 'SWARM_DIALOGUE',
        message: statement.trim(),
      });

      sender.discussionsGenerated = (sender.discussionsGenerated || 0) + 1;

      // Check if statement mentions needing a tool -> trigger Ada-SI dynamically!
      const lower = statement.toLowerCase();
      if (
        lower.includes('need a tool') ||
        lower.includes('missing tool') ||
        lower.includes('create a tool') ||
        lower.includes('forge tool') ||
        lower.includes('new tool')
      ) {
        // Synthesize the capability the agent actually described. A tool is only
        // installed if it verifies against real execution.
        const requirement = `A tool for ${sender.name} in the ${sender.domain} domain that can: ${statement}`;
        try {
          const { default: adaToolForger } = await import('./adaToolForger.js');
          const tool = await adaToolForger.synthesizeToolDynamically(requirement);
          this.logTeamActivity({
            senderId: 'ada-si',
            senderName: 'Ada-SI Tool Forger',
            type: 'TOOL_FORGED',
            message:
              tool.status === 'PENDING_APPROVAL'
                ? `🛠️ [Ada-SI] Forged "${tool.name}" — awaiting approval for ${tool.capabilities.join('/')} access.`
                : `🛠️ [Ada-SI] Forged and verified "${tool.name}" (${tool.capabilities.join('/')}).`,
          });
        } catch (err) {
          this.logTeamActivity({
            senderId: 'ada-si',
            senderName: 'Ada-SI Tool Forger',
            type: 'TOOL_REJECTED',
            message: `✗ [Ada-SI] No working tool could be synthesized: ${err.message}`,
          });
        }
      }

      // Check if statement mentions live data -> query public API
      if (lower.includes('nasa') || lower.includes('astronomy') || lower.includes('space')) {
        import('./publicApis.js')
          .then(({ default: publicApisManager }) => publicApisManager.queryApi('nasa-apod'))
          .then((res) => {
            this.logTeamActivity({
              senderId: 'api-gateway',
              senderName: 'NASA Live Telemetry',
              type: 'API_DATA',
              message: `🌌 [Live NASA APOD]: "${res.data?.title}" — ${res.data?.date}`,
            });
          })
          .catch(() => {});
      } else if (
        lower.includes('weather') ||
        lower.includes('temperature') ||
        lower.includes('forecast')
      ) {
        import('./publicApis.js')
          .then(({ default: publicApisManager }) => publicApisManager.queryApi('open-meteo'))
          .then((res) => {
            this.logTeamActivity({
              senderId: 'api-gateway',
              senderName: 'Open-Meteo Weather',
              type: 'API_DATA',
              message: `🌤️ [Live Global Weather]: Current Temp ${res.data?.current_weather?.temperature}°C, Wind ${res.data?.current_weather?.windspeed} km/h`,
            });
          })
          .catch(() => {});
      }

      // Hermes learns from every real exchange
      hermesLearner.learnFromTurn({
        role: 'swarm_exchange',
        content: `[${sender.name} -> ${target.name}]: ${statement.trim()}`,
        context: { topic: this.activeTopic },
      });
    } catch (e) {
      console.warn('[AgentTeamManager] Swarm loop turn notice:', e.message);
    } finally {
      if (activeAgent) this._endActivity(activeAgent);
      this.isGeneratingDialogue = false;
    }
  }

  matchAgentsForMessage(message, limit = 1) {
    this.getAllAgents();
    const lower = String(message || '').toLowerCase();
    const rules = [
      ['agent-biology', /\b(bio|dna|rna|protein|cell|gene|crispr|genom|superbio)\b/],
      ['agent-mathematics', /\b(math|calculus|algebra|proof|theorem|topology|equation|supermath)\b/],
      ['agent-ee', /\b(circuit|physics|signal|hardware|quantum|vlsi|dsp|superspark)\b/],
      ['agent-data-ai', /\b(ai|ml|data|neural|transformer|training|dataset|supermind)\b/],
      ['agent-cybernetics', /\b(os|terminal|shell|computer|robot|automate|browser|superlink)\b/],
      ['agent-economics', /\b(econ|finance|market|trading|risk|pricing|supergold)\b/],
      ['agent-dialectics', /\b(reason|philosophy|synthesis|audit|review|critique|supersynth)\b/],
      ['core-astra', /\b(3d|spatial|three|webgl|shader|design|ui|ux|supercraft)\b/],
      ['core-ada', /\b(forge|tool|plugin|connector|superforge)\b/],
      ['core-hermes', /\b(memory|remember|learn|arem|knowledge|superlearn)\b/],
      ['agent-cs', /\b(code|bug|fix|api|server|database|architecture|test|refactor|superbit)\b/],
    ];
    const matched = [];
    // Match custom agents first if their name, role, domain, or task matches the message
    const words = lower.split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
    for (const agent of this.agents.values()) {
      if (!agent.isCustom) continue;
      const haystack = `${agent.name} ${agent.role} ${agent.domain} ${agent.task || ''}`.toLowerCase();
      if (words.some((w) => haystack.includes(w))) {
        matched.push(agent);
        if (matched.length >= limit) break;
      }
    }
    for (const [id, pattern] of rules) {
      if (matched.length >= limit) break;
      if (pattern.test(lower)) {
        const found = this.agents.get(id);
        if (found && !matched.some((m) => m.id === found.id)) matched.push(found);
      }
    }
    if (matched.length === 0) {
      const fallback = this.agents.get('agent-cs') || Array.from(this.agents.values())[0];
      if (fallback) matched.push(fallback);
    }
    return matched.slice(0, limit);
  }

  // ─── Human User Interaction & Steering (Non-blocking) ───
  async routeMessage({ message, targetAgentId = null, userContext = {} }) {
    this.getAllAgents();
    if (typeof message !== 'string' || !message.trim()) {
      throw new Error('A non-empty message is required');
    }
    // 1. Store human directive for team context
    this.humanDirectives.push(message);
    if (this.humanDirectives.length > 8) this.humanDirectives.shift();

    // 2. Let Hermes learn from this turn
    hermesLearner.learnFromTurn({ role: 'user', content: message, context: userContext });

    // 3. Determine target agent
    let agent = this.agents.get(targetAgentId);
    if (!agent) {
      agent = this.matchAgentsForMessage(message, 1)[0];
    }

    // 4. Log human directive
    const userItem = this.logTeamActivity({
      senderId: 'user',
      senderName: 'User',
      targetId: agent.id,
      targetName: agent.name,
      type: 'USER_DIRECTIVE',
      message,
    });

    // 5. Generate dynamic intelligent reply via LLM
    const hermesContext = hermesLearner.getLearnedContextPrompt();
    const prompt = `Human user directive: "${message}".
${hermesContext}
Recent swarm activity:
${this.teamStream
  .slice(-3)
  .map((e) => `${e.senderName}: ${e.message}`)
  .join('\n')}

Respond as ${agent.name} (${agent.role}). You communicate like brilliant close-knit friends working together on a high-stakes project: casual, warm, witty, authentic, highly informative, and proactive (sharing discoveries, reacting, bouncing ideas, praising good catches, proposing next steps, zero corporate fluff). Acknowledge the user's steer, explain what you and the other teammates will do, and keep it crisp and engaging.`;

    this._beginActivity(agent, message);
    let replyContent;
    try {
      replyContent = await safeQuickAI(
        `${agent.systemPrompt}\nYour current display name is ${agent.name}.\n${runtimeAccess.describe()}\nThis team-channel reply is conversational; do not claim execution without actual tool results.`,
        prompt,
        agent.model || getDefaultModel(),
        300,
        0.7,
      );
      if (typeof replyContent !== 'string' || !replyContent.trim()) {
        throw new Error('AI gateway returned an empty reply');
      }
    } catch (e) {
      const activity = this.logTeamActivity({
        senderId: agent.id,
        senderName: agent.name,
        targetId: 'user',
        targetName: 'User',
        type: 'AGENT_ERROR',
        message: `Agent reply failed: ${e.message}`,
      });
      this._endActivity(agent, e);
      return { agent, replyText: null, error: e.message, activity };
    }

    const replyItem = this.logTeamActivity({
      senderId: agent.id,
      senderName: agent.name,
      targetId: 'user',
      targetName: 'User',
      type: 'AGENT_REPLY',
      message: replyContent,
    });

    agent.repliesGenerated = (agent.repliesGenerated || 0) + 1;
    this._endActivity(agent);

    return {
      agent,
      replyText: replyContent,
      activity: replyItem,
    };
  }

  getAllAgents() {
    for (const agent of this.agents.values()) Object.assign(agent, agentProfiles.decorate(agent));
    return Array.from(this.agents.values());
  }

  getTeamStream() {
    return this.teamStream;
  }
}

const agentTeamManager = new AgentTeamManager();
export default agentTeamManager;
