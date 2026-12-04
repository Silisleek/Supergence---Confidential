import { responseWithToolCall, extractToolCall } from './assistantStream.js';
import { getLocalProviderContextLimit, parseContextLimitError } from '../api/provider.js';

const CHARS_PER_TOKEN_CONSERVATIVE = 3.0;

function estimateOptionsInputChars(options) {
  const sysLen = String(options.systemPrompt || '').length;
  const toolsLen = options.tools?.length ? JSON.stringify(options.tools).length : 0;
  const msgLen = (options.messages || []).reduce((sum, m) => {
    const contentLen =
      typeof m?.content === 'string' ? m.content.length : JSON.stringify(m?.content || '').length;
    const tcLen = m?.tool_calls ? JSON.stringify(m.tool_calls).length : 0;
    return sum + contentLen + tcLen + 32;
  }, 0);
  return sysLen + toolsLen + msgLen;
}

function compactSystemPromptForBudget(systemPrompt, maxChars) {
  let text = String(systemPrompt || '');
  if (!text || text.length <= maxChars) return text;

  // Strip bulky reference/AREM/evolution dumps first while preserving core persona & active tags.
  const stripSections = [
    /<reference_evidence>[\s\S]*?<\/reference_evidence>/gi,
    /<arem>[\s\S]*?<\/arem>/gi,
    /<domain_directives>[\s\S]*?<\/domain_directives>/gi,
    /<live_runtime_contract>[\s\S]*?<\/live_runtime_contract>/gi,
  ];
  for (const pattern of stripSections) {
    if (text.length <= maxChars) break;
    text = text.replace(pattern, '').replace(/\n{3,}/g, '\n\n').trim();
  }
  if (text.length <= maxChars) return text;

  const trimmed = text.slice(0, Math.max(200, maxChars - 40));
  const lastNewline = trimmed.lastIndexOf('\n');
  const cut = lastNewline > maxChars * 0.5 ? trimmed.slice(0, lastNewline) : trimmed;
  return `${cut}\n[System context compacted to fit model window]`;
}

function compactMessagesForBudget(messages, maxChars) {
  if (!Array.isArray(messages) || messages.length === 0) return [];
  const msgSize = (m) =>
    (typeof m?.content === 'string' ? m.content.length : JSON.stringify(m?.content || '').length) +
    (m?.tool_calls ? JSON.stringify(m.tool_calls).length : 0) +
    32;

  const selected = [];
  let used = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    const size = msgSize(msg);
    if (selected.length > 0 && used + size > maxChars) break;
    selected.unshift(msg);
    used += size;
  }

  // Drop leading orphaned tool messages if their assistant tool_calls message was trimmed.
  while (selected.length > 1 && selected[0]?.role === 'tool') {
    selected.shift();
  }

  // Ensure the final message fits if it alone exceeded maxChars.
  if (selected.length === 1 && msgSize(selected[0]) > maxChars && typeof selected[0].content === 'string') {
    const keepChars = Math.max(120, maxChars - 40);
    selected[0] = {
      ...selected[0],
      content: `[...earlier text omitted...]\n${selected[0].content.slice(-keepChars)}`,
    };
  }
  return selected;
}

export function compactOptionsForContextLimit(options, availableTokens = 4096) {
  const safeAvailable = Math.max(1024, Number(availableTokens) || 4096);
  const maxTokens = Math.min(
    options.maxTokens || 1024,
    Math.max(256, Math.floor(safeAvailable * 0.25)),
  );
  const inputBudgetTokens = Math.max(512, safeAvailable - maxTokens - 160);
  const inputBudgetChars = Math.floor(inputBudgetTokens * CHARS_PER_TOKEN_CONSERVATIVE);

  let tools = options.tools;
  let toolChoice = options.toolChoice;
  let parallelToolCalls = options.parallelToolCalls;
  const selectedName = toolChoice?.function?.name;

  if (selectedName && Array.isArray(tools)) {
    tools = tools.filter((t) => t.function?.name === selectedName);
  } else if (Array.isArray(tools) && tools.length > 0) {
    if (safeAvailable <= 8192 && toolChoice !== 'required') {
      tools = undefined;
      toolChoice = undefined;
      parallelToolCalls = undefined;
    } else {
      const toolBudget = Math.floor(inputBudgetChars * 0.35);
      const kept = [];
      let usedTools = 2;
      for (const tool of tools) {
        const len = JSON.stringify(tool).length + 2;
        if (usedTools + len > toolBudget) break;
        kept.push(tool);
        usedTools += len;
      }
      if (kept.length === 0 && toolChoice !== 'required') {
        tools = undefined;
        toolChoice = undefined;
        parallelToolCalls = undefined;
      } else {
        tools = kept;
      }
    }
  }

  const toolsChars = tools?.length ? JSON.stringify(tools).length : 0;
  const remainingChars = Math.max(400, inputBudgetChars - toolsChars);
  const systemBudget = Math.floor(remainingChars * 0.55);
  const systemPrompt = compactSystemPromptForBudget(options.systemPrompt, systemBudget);
  const messageBudget = Math.max(250, remainingChars - systemPrompt.length);
  const messages = compactMessagesForBudget(options.messages, messageBudget);

  return {
    ...options,
    systemPrompt,
    messages,
    tools,
    toolChoice,
    parallelToolCalls,
    maxTokens,
  };
}

const fromCompletion = (raw) => {
  const choice = raw.choices?.[0];
  return {
    text: choice?.message?.content || '',
    toolCalls: choice?.message?.tool_calls || null,
    finishReason: choice?.finish_reason,
    truncated: choice?.finish_reason === 'length',
  };
};
const incomplete = (result) =>
  result?.truncated || ['length', 'stream_cut'].includes(result?.finishReason);

// Retries generate a proposal only; they never replay an executed tool.
export async function contextualInference(options, { stream, complete }, onToken) {
  const selectedName = options.toolChoice?.function?.name;
  if (selectedName && options.tools?.some((tool) => tool.function?.name === selectedName)) {
    options = {
      ...options,
      tools: options.tools.filter((tool) => tool.function?.name === selectedName),
      systemPrompt: `${options.systemPrompt || ''}\n<required_native_action>The next action must use the native ${selectedName} function. Only its schema is offered in this action phase. A proposal for a different tool is not accepted or executed. Generate complete arguments for this function from the task and observed file interfaces. Continue implementation rather than repeating discovery.</required_native_action>`,
    };
  }
  const localLimit = await getLocalProviderContextLimit(options.byok, options.model).catch(
    () => null,
  );
  if (localLimit) {
    const estInputTokens = estimateOptionsInputChars(options) / CHARS_PER_TOKEN_CONSERVATIVE;
    const estOutputTokens = Math.min(options.maxTokens || 1024, Math.floor(localLimit * 0.25));
    const threshold = localLimit <= 8192 ? localLimit * 0.6 : localLimit * 0.9;
    if (estInputTokens + estOutputTokens > threshold) {
      console.warn(
        `[ContextualInference] Proactive compaction for local model context (${localLimit} tokens, est input ~${Math.round(estInputTokens)} tokens).`,
      );
      options = compactOptionsForContextLimit(options, localLimit);
    }
  }

  let result,
    failure,
    partial = '';
  const isRequired = (opts) => opts.toolChoice && !['auto', 'none'].includes(opts.toolChoice);
  const validAction = (response) => {
    const raw = extractToolCall(response);
    if (!raw) return false;
    const expected = options.toolChoice?.function?.name;
    const call = JSON.parse(raw);
    return !expected || (call.tool || call.name || call.function?.name) === expected;
  };
  const deferred = options.deferActionText || isRequired(options);
  const forward = (token) => {
    partial += token;
    if (!deferred) onToken?.(token);
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    failure = null;
    partial = '';
    try {
      result = await stream(options, forward);
    } catch (error) {
      failure = error;
    }

    const limitFromStream = failure ? parseContextLimitError(failure) : null;
    if (limitFromStream && attempt === 0) {
      console.warn(
        `[ContextualInference] Context limit reached (${limitFromStream.availableTokens} tokens). Compacting request and retrying...`,
      );
      options = compactOptionsForContextLimit(options, limitFromStream.availableTokens);
      continue;
    }

    if (!result || (!result.text?.trim() && !result.toolCalls?.length && !incomplete(result))) {
      try {
        result = fromCompletion(await complete({ ...options, stream: false }));
        if (result.text && !deferred) onToken?.(result.text);
      } catch (error) {
        const limitFromComplete = parseContextLimitError(error);
        if (limitFromComplete && attempt === 0) {
          console.warn(
            `[ContextualInference] Context limit reached on completion (${limitFromComplete.availableTokens} tokens). Compacting request and retrying...`,
          );
          options = compactOptionsForContextLimit(options, limitFromComplete.availableTokens);
          continue;
        }
        error.partialResponse = partial;
        throw error;
      }
    }
    break;
  }

  const required = isRequired(options);
  let response = '',
    parseFailure;
  try {
    response = responseWithToolCall(result, partial);
  } catch (error) {
    parseFailure = error;
  }
  const needsAction = required && !validAction(response);
  if (incomplete(result) || parseFailure || needsAction) {
    if (!required && !options.tools?.length) {
      const error =
        parseFailure ||
        new Error(
          'The provider response was interrupted or reached its output limit. The unfinished response is saved; this turn is not complete.',
        );
      error.partialResponse = response || partial || result?.text || '';
      throw error;
    }
    const correction = `The previous proposal did not complete a usable tool action (missing, wrong tool, malformed, interrupted or output-limited). No action from that proposal was executed. Preserve the original task and observations. ${selectedName ? `Call the native ${selectedName} function now; a different function is invalid.` : 'Produce ONE complete registered tool call now.'} Use one brief sentence and no internal planning or code drafts in chat. For implementation, write a small complete module through the file tool; split large work across modules instead of spending the output budget planning. Ordinary requested work is already authorized; do not ask for routine confirmation or invent execution.`;
    const repaired = fromCompletion(
      await complete({
        ...options,
        toolChoice: required ? options.toolChoice : 'required',
        thinking: { type: 'disabled' },
        maxTokens: Math.min(options.maxTokens || 8192, 8192),
        systemPrompt: `${options.systemPrompt || ''}\n<tool_action_repair>${correction}</tool_action_repair>`,
        messages: [
          ...options.messages,
          ...(response || partial ? [{ role: 'assistant', content: response || partial }] : []),
        ],
        stream: false,
      }),
    );
    let repairedResponse = '';
    if (!incomplete(repaired)) {
      try {
        repairedResponse = responseWithToolCall(repaired, '');
      } catch {
        /* Invalid native argument packets are not executable actions. */
      }
    }
    if (!validAction(repairedResponse)) {
      const error = new Error(
        'The provider did not produce a valid tool action after retry. Your request and the unfinished response are saved; no action from these proposals was executed.',
      );
      error.partialResponse = [
        response || partial || result?.text,
        repairedResponse || repaired.text,
      ]
        .filter(Boolean)
        .join('\n\n');
      throw error;
    }
    response = repairedResponse;
  }
  if (!response.trim()) {
    const error =
      failure || new Error('The provider returned no usable response. Your request is saved.');
    error.partialResponse = partial;
    throw error;
  }
  // Tool executors emit actual action commentary. Keep project code and long
  // planning drafts out of chat while native tool arguments are generated.
  if (deferred && !extractToolCall(response)) onToken?.(response);
  return response;
}
