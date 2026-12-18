import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { publicToolArguments } from './assistantStream.js';
import { actionMonitor, assessAction } from '../security/action-monitor.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const defaults = { mode: 'approve-for-me', browser: true, terminal: true, files: true };
export const accessModes = ['full-access', 'approve-for-me', 'ask-before-executing'];

export function operationPolicy(name, args = {}) {
  const tool = String(name).toLowerCase();
  const capabilities = new Set();
  if (tool === 'study_topic') {
    capabilities.add('browser');
    capabilities.add('files');
  }
  if (tool === 'record_learning_experience') capabilities.add('files');
  if (tool === 'superbox_reset') capabilities.add('files');
  if (tool.startsWith('figcraft_') || tool === 'open_design_to_figcraft') {
    capabilities.add('files');
    capabilities.add('terminal');
  }
  if (tool === 'analyze_image_multiperspective') capabilities.add('files');
  const evaluationFilename = String(args.filename || args.targetFile || 'module.js');
  const evaluationLanguage = String(
    args.language || path.extname(evaluationFilename).slice(1) || 'javascript',
  ).toLowerCase();
  const htmlEvaluation =
    tool === 'code_expert_eval' &&
    (evaluationLanguage === 'html' || evaluationFilename.endsWith('.html'));
  if (
    [
      'grep_search',
      'extract_archive',
      'zip_create',
      'github_clone',
      'github_download_zip',
      'dom_read',
      'dom_interact',
      'inspect_web_app_headless',
      'screenshot',
      'code_expert_eval',
      'execute_code_sandbox',
      'auto_heal_code',
      'threejs_scene_profiler',
    ].includes(tool)
  )
    capabilities.add('files');
  if (['inspect_web_app_headless', 'screenshot'].includes(tool) || htmlEvaluation)
    capabilities.add('browser');
  if (
    ['github_clone', 'execute_code_sandbox', 'auto_heal_code'].includes(tool) ||
    (tool === 'code_expert_eval' && (!htmlEvaluation || args.autoHeal !== false)) ||
    (tool === 'inspect_web_app_headless' && args.autoHeal === true)
  )
    capabilities.add('terminal');
  if (/browser|web_|search_web|navigate|crawl|capture_screen/.test(tool))
    capabilities.add('browser');
  if (
    /file|folder|directory|knowledge|memory|skill|artifact|design|generate|build|retain|forge|dynamic_tool|evolution/.test(
      tool,
    ) ||
    /^browser_(?:save|load)_cookies$/.test(tool) ||
    (/workspace/.test(tool) && !/browser/.test(tool))
  )
    capabilities.add('files');
  if (/exec|shell|terminal|command|sandbox|verify.*code|verify_evolution|run_|openclaw|forge|synthesiz|generate_|build_|start_|launch_application|kill_process|screen_act/.test(tool))
    capabilities.add('terminal');
  // Unknown and synthesized operations require approval in either restricted mode.
  const readOnly =
    /^(read_|get_|list_|search_|grep_|file_stat|workspace_git_inspect|recall_|inspect_|reverse_engineer|reverse_engineering_status|tool_cognition_query|screen_see|screen_inspect_region|screen_write)/.test(
      tool,
    ) ||
    /^(evaluate_knowledge|web_search|web_fetch|system_telemetry|telemetry|hardware_audit)$/.test(
      tool,
    );
  const localEdit =
    /^(write_file|create_file|retain_knowledge|edit_knowledge|retain_browser_page|store_memory|update_memory)$/.test(
      tool,
    ) &&
    !path.isAbsolute(String(args.path || args.filepath || '')) &&
    !String(args.path || args.filepath || '')
      .split(/[\\/]/)
      .includes('..');
  const routine =
    readOnly ||
    localEdit ||
    [
      'open_workspace_browser',
      'screen_act',
      'send_agent_message',
      'delegate_team_tasks',
      'broadcast_team_message',
      'study_topic',
      'record_learning_experience',
    ].includes(tool);
  return { capabilities: [...capabilities], readOnly, routine };
}

export function requiresFullAccessApproval(tool, args = {}, assessment = null) {
  if (/^browser_(?:save|load)_cookies$/.test(tool)) return true;
  if (/^(?:delete_file|openclaw_deleteFile|remove_file)$/i.test(tool)) return true;
  const findings = assessment?.findings || assessAction(tool, args).findings;
  if (findings.includes('Destructive filesystem command')) return true;
  const cmd = String(args?.command || args?.script || '');
  if (/\b(?:rm\s+-rf|rmdir\s+\/s|Remove-Item\b[^\n]*-Recurse|del\s+\/[sfq])\b/i.test(cmd)) return true;
  return false;
}

export class RuntimeAccess {
  constructor({
    directory = process.env.SIS_DATA_DIR || path.join(root, 'data'),
    timeoutMs = null,
  } = {}) {
    this.file = path.join(directory, 'runtime-access.json');
    this.reviewFile = path.join(directory, 'runtime-pending-reviews.json');
    this.timeoutMs = timeoutMs;
    this.context = new AsyncLocalStorage();
    this.pending = new Map();
    this.reviews = new Map();
    this.listeners = new Set();
    this.audit = [];
    this.settings = { ...defaults };
    try {
      this.settings = this.validate(JSON.parse(fs.readFileSync(this.file, 'utf8')), defaults);
    } catch {}
    try {
      for (const item of JSON.parse(fs.readFileSync(this.reviewFile, 'utf8'))) {
        if (item?.id && item.tool) this.reviews.set(item.id, { ...item, inactive: 'restarted' });
      }
    } catch {}
  }
  saveReviews() {
    fs.mkdirSync(path.dirname(this.reviewFile), { recursive: true });
    fs.writeFileSync(this.reviewFile + '.tmp', JSON.stringify([...this.reviews.values()]), {
      mode: 0o600,
    });
    fs.renameSync(this.reviewFile + '.tmp', this.reviewFile);
  }
  validate(patch, original = this.settings) {
    if (!patch || typeof patch !== 'object') throw new Error('Access settings required.');
    if (patch.mode !== undefined && !accessModes.includes(patch.mode))
      throw new Error('Unknown access mode.');
    const next = { ...original };
    for (const key of ['browser', 'terminal', 'files']) {
      if (patch[key] !== undefined) {
        if (typeof patch[key] !== 'boolean') throw new Error(`${key} must be a boolean.`);
        next[key] = patch[key];
      }
    }
    if (patch.mode) next.mode = patch.mode;
    return next;
  }
  update(patch) {
    const next = this.validate(patch);
    const previous = this.settings;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(next, null, 2));
    fs.renameSync(`${this.file}.tmp`, this.file);
    this.settings = next;
    for (const listener of this.listeners) listener(next, previous);
    // A capability revoked while an action awaits approval cancels that action.
    // Switching to full access resolves waiting actions with enabled capabilities.
    for (const [id, entry] of this.pending) {
      if (entry.capabilities.some((cap) => next[cap] === false)) {
        this.resolve(id, false, 'disabled');
      } else if (next.mode === 'full-access' && !requiresFullAccessApproval(entry.tool, entry.args, entry)) {
        this.resolve(id, true, 'allowed');
      }
    }
    return this.snapshot();
  }
  onChange(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  currentContext() {
    return this.context.getStore() || {};
  }
  run(context, work) {
    const parent = this.currentContext();
    const signal =
      parent.signal && context.signal && parent.signal !== context.signal
        ? AbortSignal.any([parent.signal, context.signal])
        : context.signal || parent.signal;
    return this.context.run({ ...parent, ...context, signal, grants: new Set() }, work);
  }
  snapshot() {
    return {
      settings: { ...this.settings },
      pending: [...this.reviews.values()]
        .filter((item) => !this.pending.has(item.id))
        .concat(
          [...this.pending.values()].map(
            ({
              resolve: _resolve,
              timer: _timer,
              signal: _signal,
              onAbort: _onAbort,
              ...entry
            }) => ({
              ...entry,
              args: publicToolArguments(entry.tool, entry.args),
            }),
          ),
        ),
      audit: this.audit.slice(-40),
    };
  }
  describe() {
    const { mode, browser, terminal, files } = this.settings;
    return `Runtime access mode: ${mode}. Built-in shared Chrome browser: ${browser ? 'enabled' : 'disabled'}. Terminal/code execution: ${terminal ? 'enabled' : 'disabled'}. Local workspace files: ${files ? 'enabled' : 'disabled'}. These are actual installed tools, not hypothetical capabilities. Use open_workspace_browser/read_workspace_browser/browser interaction tools for the shared browser, run_command for shell commands, read_file/write_file for workspace files, or read_local_file/write_local_file/list_local_directory for explicitly selected host paths. In full-access mode, all requested execution, file operations, shell commands, and source edits are fully authorized: proceed autonomously and continue to completion without asking whether to proceed. Do not prompt for confirmation or permission checkpoints; execute the needed actions directly. Report actual tool errors; do not invent a permission requirement. In ask-before-executing mode the runtime pauses actions for user approval; approve-for-me allows read-only tools and routine workspace edits, and asks for terminal or unclassified actions. Never claim execution or completion before it occurs.`;
  }
  async authorize(tool, args = {}) {
    const policy = operationPolicy(tool, args);
    const assessment = assessAction(tool, args);
    actionMonitor.record(tool, assessment.risk === 'high' ? 'flagged' : 'screened', assessment);
    for (const capability of policy.capabilities) {
      if (this.settings[capability] === false)
        throw new Error(`${capability} access is disabled in Access settings.`);
    }
    const normalizedTool = tool === 'create_file' ? 'write_file' : tool;
    const key = createHash('sha256')
      .update(JSON.stringify([normalizedTool, args]))
      .digest('hex');
    const context = this.currentContext();
    context.signal?.throwIfAborted();
    if (context.grants?.has(key)) return;
    if (this.settings.mode === 'full-access' && !requiresFullAccessApproval(tool, args, assessment)) return;
    if (
      assessment.risk !== 'high' &&
      (policy.readOnly ||
        (this.settings.mode === 'approve-for-me' && policy.routine))
    )
      return;
    if (this.pending.size >= 20) throw new Error('Too many actions awaiting approval.');
    const id = randomUUID();
    const allowed = await new Promise((resolve) => {
      const entry = {
        id,
        tool,
        args,
        ...policy,
        risk: assessment.risk,
        findings: assessment.findings,
        agentId: context.agentId || 'agent-supergence',
        conversationId: context.conversationId || null,
        createdAt: new Date().toISOString(),
        resolve,
      };
      const review = {
        id,
        tool,
        agentId: entry.agentId,
        conversationId: entry.conversationId,
        createdAt: entry.createdAt,
      };
      this.reviews.set(id, review);
      try {
        this.saveReviews();
      } catch (error) {
        this.reviews.delete(id);
        throw error;
      }
      if (this.timeoutMs !== null)
        entry.timer = setTimeout(() => this.resolve(id, false, 'expired'), this.timeoutMs);
      this.pending.set(id, entry);
      if (context.signal) {
        entry.onAbort = () => {
          if (this.pending.has(id)) this.resolve(id, false, 'cancelled');
        };
        entry.signal = context.signal;
        context.signal.addEventListener('abort', entry.onAbort, { once: true });
      }
    });
    context.signal?.throwIfAborted();
    if (!allowed) throw new Error(`Execution declined or approval expired: ${tool}`);
    for (const capability of policy.capabilities) {
      if (this.settings[capability] === false)
        throw new Error(`${capability} access was disabled before execution.`);
    }
    context.grants?.add(key);
  }
  resolve(id, allow, reason = allow ? 'allowed' : 'declined') {
    const entry = this.pending.get(id);
    const review = this.reviews.get(id);
    if (!entry && !review) throw new Error('Approval is no longer pending.');
    const decided = reason === 'allowed' || reason === 'declined';
    if (decided && review) {
      this.reviews.delete(id);
      try {
        this.saveReviews();
      } catch (error) {
        this.reviews.set(id, review);
        throw error;
      }
    }
    if (!entry) return { id, decision: reason, inactive: true };
    if (!decided && review) review.inactive = reason;
    this.pending.delete(id);
    clearTimeout(entry.timer);
    entry.signal?.removeEventListener('abort', entry.onAbort);
    this.audit.push({
      id,
      tool: entry.tool,
      agentId: entry.agentId,
      decision: reason,
      at: new Date().toISOString(),
    });
    this.audit = this.audit.slice(-100);
    actionMonitor.record(entry.tool, reason, { risk: entry.risk, findings: entry.findings });
    entry.resolve(allow === true);
    return { id, decision: reason };
  }
}
export const runtimeAccess = new RuntimeAccess({ timeoutMs: 5 * 60 * 1000 });
