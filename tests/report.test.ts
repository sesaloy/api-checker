import assert from 'node:assert/strict';
import test from 'node:test';
import { buildQuickCheckupReport } from '../src/core/report';
import {
  AdapterResponse,
  EndpointConfig,
  ProbeDefinition,
} from '../src/domain/types';

const config: EndpointConfig = {
  protocol: 'openai',
  baseUrl: 'https://relay.example/v1',
  apiKey: 'test-key',
  model: 'test-model',
};

function response(text: string, cached = 0, written = 0): AdapterResponse {
  return {
    text,
    usage: {
      inputTokens: 5000,
      outputTokens: 3,
      cachedInputTokens: cached,
      cacheWriteInputTokens: written,
    },
    metrics: {
      ttfbMs: 50,
      ttftMs: cached > 0 ? 600 : 1200,
      totalMs: cached > 0 ? 900 : 1500,
      endToEndTokensPerSecond: 20,
      streamCompleted: true,
    },
  };
}

function answerForProbe(probe: ProbeDefinition): string {
  if (probe.grader.kind === 'exact') return probe.grader.expected;
  if (probe.grader.kind === 'number') return String(probe.grader.expected);
  return JSON.stringify(probe.grader.expected);
}

test('默认快速检测不会运行缓存专项', async () => {
  let cacheRequests = 0;
  const totals: number[] = [];
  const report = await buildQuickCheckupReport(
    config,
    {
      probeRequest: async (_config, probe) => response(answerForProbe(probe)),
      cacheRequest: async () => {
        cacheRequests += 1;
        return response('CACHE_TEST_OK');
      },
    },
    (_completed, total) => totals.push(total),
  );

  assert.equal(cacheRequests, 0);
  assert.equal(report.cache, undefined);
  assert.equal(report.riskAssessment.grade, 'A+');
  assert.equal('billing' in report, false);
  assert.equal(report.riskAssessment.qualityScore, 95);
  assert.ok(totals.every((total) => total === 3));
});

test('开启缓存专项后运行三次并写入报告', async () => {
  let cacheRequests = 0;
  const progress: Array<{ completed: number; total: number }> = [];
  const report = await buildQuickCheckupReport(
    config,
    {
      probeRequest: async (_config, probe) => response(answerForProbe(probe)),
      cacheRequest: async () => {
        cacheRequests += 1;
        if (cacheRequests === 1) return response('CACHE_TEST_OK', 0, 4800);
        if (cacheRequests === 2) return response('CACHE_TEST_OK', 4800, 0);
        return response('CACHE_TEST_OK', 0, 4700);
      },
    },
    (completed, total) => progress.push({ completed, total }),
    { includeCacheTest: true },
  );

  assert.equal(cacheRequests, 3);
  assert.equal(report.cache?.status, 'hit');
  assert.ok(progress.every((item) => item.total === 6));
  assert.deepEqual(progress.at(-1), { completed: 6, total: 6 });
});

test('标准模式重复三轮并执行 1/2/4 路并发', async () => {
  let probeRequests = 0;
  const progress: Array<{ completed: number; total: number }> = [];
  const report = await buildQuickCheckupReport(
    config,
    {
      probeRequest: async (_config, probe) => {
        probeRequests += 1;
        return response(answerForProbe(probe));
      },
      cacheRequest: async () => response('CACHE_TEST_OK'),
    },
    (completed, total) => progress.push({ completed, total }),
    { mode: 'standard' },
  );

  assert.equal(probeRequests, 16);
  assert.equal(report.results.length, 9);
  assert.equal(report.mode, 'standard');
  assert.equal(report.routing?.riskLevel, 'low');
  assert.deepEqual(report.concurrency?.levels.map((item) => item.level), [1, 2, 4]);
  assert.deepEqual(progress.at(-1), { completed: 16, total: 16 });
});
