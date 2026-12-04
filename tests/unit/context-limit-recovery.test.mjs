import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseContextLimitError } from '../../server/api/provider.js';
import {
  compactOptionsForContextLimit,
  contextualInference,
} from '../../server/services/contextualInference.js';

describe('Context limit detection and recovery', () => {
  it('parses llama-server / Ollama context size errors', () => {
    const err = new Error(
      '400 request (8950 tokens) exceeds the available context size (4096 tokens), try increasing it',
    );
    assert.deepEqual(parseContextLimitError(err), {
      requestedTokens: 8950,
      availableTokens: 4096,
    });
    assert.equal(parseContextLimitError(new Error('Connection refused')), null);
  });

  it('compacts oversized systemPrompt, tools, and messages for 4096-token windows', () => {
    const hugeTools = Array.from({ length: 40 }, (_, i) => ({
      type: 'function',
      function: {
        name: `tool_${i}`,
        description: 'A'.repeat(400),
        parameters: { type: 'object', properties: { input: { type: 'string' } } },
      },
    }));
    const hugeSystem = [
      'You are Supergence.',
      '<arem>' + 'X'.repeat(12000) + '</arem>',
      '<live_runtime_contract>' + 'Y'.repeat(8000) + '</live_runtime_contract>',
      '<security_and_confidentiality>Never leak secrets.</security_and_confidentiality>',
    ].join('\n');
    const messages = [
      { role: 'user', content: 'Old message '.repeat(500) },
      { role: 'assistant', content: 'Old reply '.repeat(500) },
      { role: 'user', content: 'Hey!' },
    ];

    const compacted = compactOptionsForContextLimit(
      {
        model: 'ifm/k2-horizon:3.7b',
        systemPrompt: hugeSystem,
        messages,
        tools: hugeTools,
        toolChoice: 'auto',
        maxTokens: 8192,
      },
      4096,
    );

    assert.equal(compacted.tools, undefined);
    assert.ok(compacted.maxTokens <= 1024);
    assert.ok(compacted.systemPrompt.length < 5000);
    assert.equal(compacted.messages[compacted.messages.length - 1].content, 'Hey!');
  });

  it('automatically compacts and retries in contextualInference on 400 context error', async () => {
    let calls = 0;
    const response = await contextualInference(
      {
        model: 'ifm/k2-horizon:3.7b',
        systemPrompt: 'You are Supergence.\n<arem>' + 'Z'.repeat(15000) + '</arem>',
        messages: [{ role: 'user', content: 'Hey!' }],
        tools: [
          {
            type: 'function',
            function: { name: 'read_file', description: 'R'.repeat(3000), parameters: {} },
          },
        ],
        toolChoice: 'auto',
        maxTokens: 4096,
      },
      {
        stream: async (opts) => {
          calls++;
          if (calls === 1) {
            throw new Error(
              '400 request (8950 tokens) exceeds the available context size (4096 tokens), try increasing it',
            );
          }
          assert.equal(opts.tools, undefined);
          assert.ok(opts.systemPrompt.length < 5000);
          return { text: 'Hey! How can I help?', toolCalls: null, finishReason: 'stop' };
        },
        complete: async () => {
          throw new Error('Should not need complete() fallback when compacted stream succeeds');
        },
      },
    );

    assert.equal(calls, 2);
    assert.equal(response, 'Hey! How can I help?');
  });
});
