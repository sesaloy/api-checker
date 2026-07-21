import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analyzeConcurrencyLevels,
  runConcurrencyCheck,
} from '../src/core/concurrency';
import { AdapterResponse, EndpointConfig } from '../src/domain/types';

const config: EndpointConfig = {
  protocol: 'openai',
  baseUrl: 'https://relay.example/v1',
  apiKey: 'key',
  model: 'model',
};

function response(ttftMs: number, throughput: number): AdapterResponse {
  return {
    text: 'OK',
    metrics: {
      ttfbMs: 50,
      ttftMs,
      totalMs: ttftMs + 300,
      endToEndTokensPerSecond: throughput,
      streamCompleted: true,
    },
  };
}

test('识别并发成功率、TTFT 和吞吐衰减', () => {
  const analysis = analyzeConcurrencyLevels([
    {
      level: 1,
      requestCount: 1,
      successRate: 1,
      averageTtftMs: 800,
      averageTotalMs: 1200,
      averageTokensPerSecond: 24,
      aggregateTokensPerSecond: 24,
    },
    {
      level: 4,
      requestCount: 4,
      successRate: 0.5,
      averageTtftMs: 2400,
      averageTotalMs: 3000,
      averageTokensPerSecond: 10,
      aggregateTokensPerSecond: 20,
    },
  ]);
  assert.equal(analysis.riskLevel, 'high');
  assert.ok(analysis.evidence.some((item) => item.code === 'concurrency_success_drop'));
  assert.ok(analysis.evidence.some((item) => item.code === 'concurrency_ttft_regression'));
  assert.ok(analysis.evidence.some((item) => item.code === 'concurrency_throughput_drop'));
});

test('并发执行器按 1、2、4 路发起共 7 次请求', async () => {
  let calls = 0;
  const progress: number[] = [];
  const analysis = await runConcurrencyCheck(
    config,
    async () => {
      calls += 1;
      return response(800, 20);
    },
    123,
    (completed) => progress.push(completed),
  );
  assert.equal(calls, 7);
  assert.deepEqual(analysis.levels.map((item) => item.level), [1, 2, 4]);
  assert.equal(progress.at(-1), 7);
});
