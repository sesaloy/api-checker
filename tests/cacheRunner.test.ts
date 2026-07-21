import assert from 'node:assert/strict';
import test from 'node:test';
import { runCacheCheckup } from '../src/core/cacheRunner';
import { AdapterResponse, EndpointConfig } from '../src/domain/types';

const config: EndpointConfig = {
  protocol: 'openai',
  baseUrl: 'https://relay.example/v1',
  apiKey: 'test-key',
  model: 'test-model',
};

function response(
  cachedInputTokens: number,
  cacheWriteInputTokens: number,
  ttftMs: number,
): AdapterResponse {
  return {
    text: 'CACHE_TEST_OK',
    usage: {
      inputTokens: 5000,
      outputTokens: 3,
      cachedInputTokens,
      cacheWriteInputTokens,
    },
    metrics: {
      ttfbMs: 50,
      ttftMs,
      totalMs: ttftMs + 300,
      streamCompleted: true,
    },
  };
}

test('按冷、热、控制顺序执行且前两个前缀完全相同', async () => {
  const prefixes: string[] = [];
  const replies = [response(0, 4800, 1800), response(4800, 0, 900), response(0, 4700, 1900)];
  const result = await runCacheCheckup(
    config,
    async (_config, prefix) => {
      prefixes.push(prefix);
      return replies[prefixes.length - 1];
    },
    undefined,
    { seed: 99 },
  );

  assert.equal(prefixes.length, 3);
  assert.equal(prefixes[0], prefixes[1]);
  assert.notEqual(prefixes[1], prefixes[2]);
  assert.equal(prefixes[1].slice(30), prefixes[2].slice(30));
  assert.equal(result.status, 'hit');
});

test('单次请求失败会保留三阶段样本并返回 error', async () => {
  let requestIndex = 0;
  const result = await runCacheCheckup(
    config,
    async () => {
      requestIndex += 1;
      if (requestIndex === 2) {
        throw new Error('warm failed');
      }
      return response(0, 4800, 1800);
    },
    undefined,
    { seed: 88 },
  );

  assert.equal(requestIndex, 3);
  assert.equal(result.samples.length, 3);
  assert.equal(result.samples[1].error, 'warm failed');
  assert.equal(result.status, 'error');
});
