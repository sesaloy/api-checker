import assert from 'node:assert/strict';
import test from 'node:test';
import { ProviderStreamAccumulator } from '../src/adapters/streamProtocol';

test('聚合 OpenAI 文本、模型、usage 和 DONE', () => {
  const accumulator = new ProviderStreamAccumulator('openai');
  accumulator.consume(
    {
      data: JSON.stringify({
        model: 'gpt-test',
        choices: [{ delta: { content: '你' } }],
      }),
    },
    120,
  );
  accumulator.consume(
    {
      data: JSON.stringify({
        choices: [{ delta: { content: '好' } }],
      }),
    },
    180,
  );
  accumulator.consume(
    {
      data: JSON.stringify({
        choices: [],
        usage: {
          prompt_tokens: 10,
          completion_tokens: 2,
          total_tokens: 12,
          prompt_tokens_details: { cached_tokens: 4 },
        },
      }),
    },
    190,
  );
  accumulator.consume({ data: '[DONE]' }, 195);

  assert.deepEqual(accumulator.snapshot(), {
    text: '你好',
    responseModel: 'gpt-test',
    usage: {
      inputTokens: 10,
      outputTokens: 2,
      totalTokens: 12,
      cachedInputTokens: 4,
      cacheWriteInputTokens: undefined,
      reasoningTokens: undefined,
    },
    firstTextAtMs: 120,
    lastTextAtMs: 180,
    contentEventTimes: [120, 180],
    completed: true,
    eventCount: 4,
  });
});

test('聚合 Anthropic 消息生命周期和 usage', () => {
  const accumulator = new ProviderStreamAccumulator('anthropic');
  accumulator.consume(
    {
      event: 'message_start',
      data: JSON.stringify({
        type: 'message_start',
        message: {
          model: 'claude-test',
          usage: {
            input_tokens: 9,
            cache_read_input_tokens: 3,
            cache_creation_input_tokens: 1,
          },
        },
      }),
    },
    80,
  );
  accumulator.consume(
    {
      event: 'content_block_delta',
      data: JSON.stringify({
        type: 'content_block_delta',
        delta: { type: 'text_delta', text: 'OK' },
      }),
    },
    130,
  );
  accumulator.consume(
    {
      event: 'message_delta',
      data: JSON.stringify({
        type: 'message_delta',
        usage: { output_tokens: 2 },
      }),
    },
    170,
  );
  accumulator.consume(
    { event: 'message_stop', data: '{"type":"message_stop"}' },
    180,
  );

  assert.deepEqual(accumulator.snapshot(), {
    text: 'OK',
    responseModel: 'claude-test',
    usage: {
      inputTokens: 9,
      outputTokens: 2,
      totalTokens: 15,
      cachedInputTokens: 3,
      cacheWriteInputTokens: 1,
      reasoningTokens: undefined,
    },
    firstTextAtMs: 130,
    lastTextAtMs: 130,
    contentEventTimes: [130],
    completed: true,
    eventCount: 4,
  });
});

test('供应商错误事件会中止检测', () => {
  const accumulator = new ProviderStreamAccumulator('anthropic');
  assert.throws(
    () =>
      accumulator.consume(
        {
          event: 'error',
          data: JSON.stringify({ error: { message: 'overloaded' } }),
        },
        20,
      ),
    /overloaded/,
  );
});
