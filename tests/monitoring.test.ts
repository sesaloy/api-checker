import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isMonitoringPlanDue,
  runDueMonitoringPlans,
  runSingleMonitoringPlan,
} from '../src/monitoring/monitoring';
import { storageService } from '../src/storage/storageService';

test('监测计划按实际最后尝试时间判断是否到期', () => {
  const plan = {
    endpointId: 'one',
    enabled: true,
    intervalMinutes: 60,
    lastAttemptAt: '2026-07-16T01:30:00.000Z',
    updatedAt: '2026-07-16T01:30:00.000Z',
  };
  assert.equal(isMonitoringPlanDue(plan, new Date('2026-07-16T02:00:00.000Z')), false);
  assert.equal(isMonitoringPlanDue(plan, new Date('2026-07-16T02:31:00.000Z')), true);
});

test('仅执行到期计划并保存报告与成功时间', async () => {
  const endpoint = await storageService.saveEndpoint({
    name: 'monitor',
    protocol: 'openai',
    baseUrl: 'https://relay.example/v1',
    model: 'model',
    apiKey: 'key',
  });
  await storageService.saveMonitoringPlan({
    endpointId: endpoint.id,
    enabled: true,
    intervalMinutes: 60,
  });
  const summary = await runDueMonitoringPlans(
    storageService,
    async (config) => ({
      startedAt: '2026-07-16T03:00:00.000Z',
      finishedAt: '2026-07-16T03:00:10.000Z',
      config: {
        protocol: config.protocol,
        baseUrl: config.baseUrl,
        model: config.model,
      },
      scores: {
        capability: 100,
        stability: 100,
        performance: 80,
        tokenTransparency: 100,
        protocolCompatibility: 100,
        dilutionRisk: 0,
      },
      riskAssessment: {
        grade: 'A',
        tone: 'normal',
        label: '低风险',
        headline: 'ok',
        recommendation: 'ok',
      },
      summary: 'ok',
      results: [],
      mode: 'quick',
    }),
    new Date('2026-07-16T03:00:00.000Z'),
  );
  assert.deepEqual(summary, { dueCount: 1, successCount: 1, failureCount: 0 });
  assert.equal((await storageService.listReports(endpoint.id)).length, 1);
  assert.equal(
    (await storageService.getMonitoringPlan(endpoint.id))?.lastSuccessAt,
    '2026-07-16T03:00:00.000Z',
  );
  await storageService.deleteEndpoint(endpoint.id);
});

test('手动补测失败时记录实际尝试时间和错误', async () => {
  const endpoint = await storageService.saveEndpoint({
    name: 'manual-monitor',
    protocol: 'anthropic',
    baseUrl: 'https://relay.example/v1',
    model: 'model',
    apiKey: 'key',
  });
  await storageService.saveMonitoringPlan({
    endpointId: endpoint.id,
    enabled: false,
    intervalMinutes: 60,
  });
  const success = await runSingleMonitoringPlan(
    storageService,
    endpoint.id,
    async () => {
      throw new Error('relay unavailable');
    },
    new Date('2026-07-16T03:20:00.000Z'),
  );
  const plan = await storageService.getMonitoringPlan(endpoint.id);
  assert.equal(success, false);
  assert.equal(plan?.lastAttemptAt, '2026-07-16T03:20:00.000Z');
  assert.equal(plan?.lastSuccessAt, undefined);
  assert.equal(plan?.lastError, 'relay unavailable');
  assert.equal((await storageService.listReports(endpoint.id)).length, 0);
  await storageService.deleteEndpoint(endpoint.id);
});
