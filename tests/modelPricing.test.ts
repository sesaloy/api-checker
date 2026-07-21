import assert from 'node:assert/strict';
import test from 'node:test';
import { lookupModelPricing } from '../src/core/modelPricing';

function catalogFetcher(): typeof fetch {
  return (async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      openai: {
        name: 'OpenAI',
        models: {
          'gpt-4.1': {
            id: 'gpt-4.1',
            name: 'GPT-4.1',
            cost: { input: 2, output: 8 },
          },
        },
      },
    }),
  })) as unknown as typeof fetch;
}

test('按所选模型自动匹配每百万 Token 价格', async () => {
  const pricing = await lookupModelPricing('gpt-4.1', catalogFetcher());
  assert.equal(pricing?.inputPerMillion, 2);
  assert.equal(pricing?.outputPerMillion, 8);
  assert.equal(pricing?.provider, 'OpenAI');
});

test('中转站自定义后缀可匹配基础公开型号', async () => {
  const pricing = await lookupModelPricing('gpt-4.1-sol', catalogFetcher());
  assert.equal(pricing?.modelId, 'gpt-4.1');
});
