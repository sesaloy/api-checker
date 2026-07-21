import assert from 'node:assert/strict';
import test from 'node:test';
import { assessRisk, riskGrade, riskTone } from '../src/core/risk';

test('风险等级和颜色使用 20/40/70 分界', () => {
  assert.equal(riskGrade(20), 'A');
  assert.equal(riskTone(20), 'normal');
  assert.equal(riskGrade(21), 'B');
  assert.equal(riskTone(21), 'warning');
  assert.equal(riskGrade(40), 'B');
  assert.equal(riskTone(40), 'warning');
  assert.equal(riskGrade(41), 'C');
  assert.equal(riskTone(41), 'danger');
  assert.equal(riskGrade(70), 'D');
  assert.equal(riskTone(70), 'danger');
});

test('风险评定给出直白的继续使用建议', () => {
  const result = assessRisk({
    capability: 100,
    stability: 90,
    performance: 80,
    tokenTransparency: 100,
    protocolCompatibility: 100,
    dilutionRisk: 8,
  });
  assert.equal(result.grade, 'A');
  assert.match(result.recommendation, /继续使用/);
});

test('性能正好 20 分时综合质量最高为 C-', () => {
  const result = assessRisk({
    capability: 100,
    stability: 100,
    performance: 20,
    tokenTransparency: 100,
    protocolCompatibility: 100,
    dilutionRisk: 0,
  });
  assert.equal(result.grade, 'C-');
  assert.equal(result.qualityScore, 84);
});

test('任一核心指标低于 20 分时直接进入 D 档', () => {
  const result = assessRisk({
    capability: 100,
    stability: 100,
    performance: 19,
    tokenTransparency: 100,
    protocolCompatibility: 100,
    dilutionRisk: 0,
  });
  assert.match(result.grade, /^D/);
});
