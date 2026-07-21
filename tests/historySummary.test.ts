import assert from 'node:assert/strict';
import test from 'node:test';
import { summarizeReportPerformance } from '../src/core/history';
import { CheckupReport } from '../src/domain/types';

test('历史摘要只聚合脱敏性能指标', () => {
  const report: CheckupReport = {
    startedAt: '2026-07-16T00:00:00.000Z',
    finishedAt: '2026-07-16T00:00:10.000Z',
    config: { protocol: 'openai', baseUrl: 'https://relay.example/v1', model: 'test' },
    scores: {
      capability: 80,
      stability: 70,
      performance: 60,
      tokenTransparency: 100,
      protocolCompatibility: 90,
      dilutionRisk: 25,
    },
    riskAssessment: {
      grade: 'B',
      tone: 'warning',
      label: '需要留意',
      headline: 'headline',
      recommendation: 'recommendation',
    },
    summary: 'summary',
    results: [
      {
        probe: {
          id: 'one',
          title: 'one',
          category: 'connectivity',
          prompt: 'secret prompt',
          grader: { kind: 'exact', expected: 'OK' },
          maxOutputTokens: 10,
        },
        passed: true,
        responseText: 'secret response',
        metrics: {
          ttfbMs: 100,
          ttftMs: 500,
          totalMs: 1000,
          endToEndTokensPerSecond: 20,
          streamCompleted: true,
        },
      },
      {
        probe: {
          id: 'two',
          title: 'two',
          category: 'reasoning',
          prompt: 'another prompt',
          grader: { kind: 'number', expected: 1 },
          maxOutputTokens: 10,
        },
        passed: false,
        responseText: '',
        error: 'timeout',
      },
    ],
  };

  assert.deepEqual(summarizeReportPerformance(report), {
    averageTtftMs: 500,
    averageTotalMs: 1000,
    averageTokensPerSecond: 20,
    successRate: 0.5,
    completedStreamRate: 1,
  });
});
