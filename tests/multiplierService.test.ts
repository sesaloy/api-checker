import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MULTIPLIER_TARGET_INPUT_TOKENS,
  runRealMultiplierProbe,
} from '../src/services/multiplierService';

test('真实倍率校准累计至少一万输入 Token', async () => {
  const prompts: number[] = [];
  const result = await runRealMultiplierProbe(
    { protocol: 'openai', baseUrl: 'https://relay.example/v1', apiKey: 'key', model: 'gpt-4.1' },
    undefined,
    async (_config, probe) => {
      prompts.push(probe.prompt.length);
      return {
        text: 'OK',
        usage: { inputTokens: 10_120, outputTokens: 1 },
        metrics: { ttfbMs: 1, totalMs: 2 },
      };
    },
  );
  assert.ok(result.inputTokens >= MULTIPLIER_TARGET_INPUT_TOKENS);
  assert.equal(result.requestCount, 1);
  assert.ok(prompts[0] > 40_000);
});

test('服务端不返回 usage 时拒绝生成倍率结果', async () => {
  await assert.rejects(() =>
    runRealMultiplierProbe(
      { protocol: 'openai', baseUrl: 'https://relay.example/v1', apiKey: 'key', model: 'gpt-4.1' },
      undefined,
      async () => ({ text: 'OK', metrics: { ttfbMs: 1, totalMs: 2 } }),
    ),
  );
});
