import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeRoutingConsistency } from '../src/core/routing';
import { ProbeDefinition, ProbeResult } from '../src/domain/types';

const probe: ProbeDefinition = {
  id: 'same-probe',
  title: 'same',
  category: 'reasoning',
  prompt: 'same prompt',
  grader: { kind: 'number', expected: 42 },
  maxOutputTokens: 10,
};

function result(
  passed: boolean,
  model: string,
  ttftMs: number,
  tokensPerSecond: number,
): ProbeResult {
  return {
    probe,
    passed,
    responseText: passed ? '42' : '41',
    responseModel: model,
    metrics: {
      ttfbMs: 100,
      ttftMs,
      totalMs: ttftMs + 500,
      endToEndTokensPerSecond: tokensPerSecond,
      streamCompleted: true,
    },
  };
}

test('一致结果返回低路由风险', () => {
  const analysis = analyzeRoutingConsistency([
    result(true, 'model-a', 900, 20),
    result(true, 'model-a', 950, 21),
    result(true, 'model-a', 1000, 19),
    result(true, 'model-a', 1050, 20),
  ]);
  assert.equal(analysis.riskLevel, 'low');
  assert.equal(analysis.evidence.length, 0);
});

test('识别模型字段、正确率和性能双分布', () => {
  const analysis = analyzeRoutingConsistency([
    result(true, 'model-a', 700, 30),
    result(true, 'model-a', 800, 28),
    result(false, 'model-b', 2600, 8),
    result(false, 'model-b', 2800, 7),
  ]);
  assert.equal(analysis.riskLevel, 'high');
  assert.equal(analysis.splitProbeCount, 1);
  assert.ok(analysis.evidence.some((item) => item.code === 'multiple_model_fields'));
  assert.ok(analysis.evidence.some((item) => item.code === 'same_probe_split'));
  assert.ok(analysis.evidence.some((item) => item.code === 'ttft_bimodal'));
  assert.ok(analysis.evidence.some((item) => item.code === 'throughput_bimodal'));
});
