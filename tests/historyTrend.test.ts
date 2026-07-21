import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeHistoryTrend } from '../src/core/history';
import { ReportHistoryItem } from '../src/storage/types';

function item(
  id: string,
  createdAt: string,
  capability: number,
  performanceScore: number,
  risk: number,
  ttft: number,
  tokensPerSecond: number,
  successRate = 1,
): ReportHistoryItem {
  return {
    id,
    endpointId: 'endpoint',
    startedAt: createdAt,
    finishedAt: createdAt,
    createdAt,
    summary: id,
    scores: {
      capability,
      stability: performanceScore,
      performance: performanceScore,
      tokenTransparency: 100,
      protocolCompatibility: 100,
      dilutionRisk: risk,
    },
    performance: {
      averageTtftMs: ttft,
      averageTotalMs: ttft + 500,
      averageTokensPerSecond: tokensPerSecond,
      successRate,
      completedStreamRate: 1,
    },
  };
}

test('单次历史只能返回证据不足', () => {
  const result = analyzeHistoryTrend([
    item('one', '2026-07-16T00:00:00.000Z', 80, 70, 20, 1000, 20),
  ]);
  assert.equal(result.direction, 'insufficient');
});

test('识别能力骤降、风险上升和成功率下降', () => {
  const result = analyzeHistoryTrend([
    item('latest', '2026-07-16T02:00:00.000Z', 55, 50, 55, 2200, 10, 0.6),
    item('previous', '2026-07-16T01:00:00.000Z', 85, 75, 20, 1000, 22, 1),
  ]);
  assert.equal(result.direction, 'degrading');
  assert.ok(result.alerts.some((alert) => alert.code === 'capability_drop'));
  assert.ok(result.alerts.some((alert) => alert.code === 'risk_jump'));
  assert.ok(result.alerts.some((alert) => alert.code === 'success_rate_drop'));
  assert.ok(result.alerts.some((alert) => alert.code === 'ttft_regression'));
});

test('识别最近三次连续恶化', () => {
  const result = analyzeHistoryTrend([
    item('latest', '2026-07-16T03:00:00.000Z', 70, 60, 40, 1400, 15),
    item('middle', '2026-07-16T02:00:00.000Z', 80, 65, 28, 1200, 17),
    item('older', '2026-07-16T01:00:00.000Z', 90, 70, 15, 1000, 20),
  ]);
  assert.ok(
    result.alerts.some((alert) => alert.code === 'capability_three_run_decline'),
  );
  assert.ok(result.alerts.some((alert) => alert.code === 'risk_three_run_rise'));
});

test('能力提升且风险下降时标记改善', () => {
  const result = analyzeHistoryTrend([
    item('latest', '2026-07-16T02:00:00.000Z', 90, 80, 10, 900, 25),
    item('previous', '2026-07-16T01:00:00.000Z', 75, 75, 25, 1000, 22),
  ]);
  assert.equal(result.direction, 'improving');
  assert.equal(result.alerts.length, 0);
});
