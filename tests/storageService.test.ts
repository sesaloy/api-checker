import assert from 'node:assert/strict';
import test from 'node:test';
import { storageService } from '../src/storage/storageService';
import { CheckupReport } from '../src/domain/types';

function report(): CheckupReport {
  return {
    startedAt: '2026-07-15T12:00:00.000Z',
    finishedAt: '2026-07-15T12:00:10.000Z',
    config: {
      protocol: 'openai',
      baseUrl: 'https://relay.example/v1',
      model: 'test-model',
    },
    scores: {
      capability: 90,
      stability: 80,
      performance: 70,
      tokenTransparency: 100,
      protocolCompatibility: 100,
      dilutionRisk: 15,
    },
    riskAssessment: {
      grade: 'A',
      tone: 'normal',
      label: '低风险',
      headline: 'ok',
      recommendation: 'ok',
    },
    summary: '测试报告',
    results: [],
    cache: {
      status: 'hit',
      summary: '缓存命中',
      prefixCharacters: 30460,
      samples: [],
    },
  };
}

test('会话存储将 Key 与端点档案隔离并维护历史', async () => {
  await storageService.initialize();
  const profile = await storageService.saveEndpoint({
    name: '测试端点',
    protocol: 'openai',
    baseUrl: 'https://relay.example/v1',
    model: 'test-model',
    apiKey: 'secret-key',
  });

  assert.equal('apiKey' in profile, false);
  assert.equal(profile.hasKey, true);
  const loaded = await storageService.loadEndpoint(profile.id);
  assert.equal(loaded?.apiKey, 'secret-key');
  assert.equal('apiKey' in (loaded?.profile ?? {}), false);

  const updated = await storageService.saveEndpoint({
    id: profile.id,
    name: '更新后的端点',
    protocol: 'anthropic',
    baseUrl: 'https://relay.example/anthropic/v1',
    model: 'updated-model',
    apiKey: 'updated-secret',
  });
  assert.equal(updated.createdAt, profile.createdAt);
  assert.equal((await storageService.loadEndpoint(profile.id))?.apiKey, 'updated-secret');
  assert.equal(
    (await storageService.listEndpoints()).filter((item) => item.id === profile.id).length,
    1,
  );

  const secondProfile = await storageService.saveEndpoint({
    name: '第二个端点',
    protocol: 'openai',
    baseUrl: 'https://second-relay.example/v1',
    model: 'second-model',
    apiKey: 'second-secret',
  });
  assert.notEqual(secondProfile.id, profile.id);
  assert.equal((await storageService.listEndpoints()).length, 2);
  assert.equal((await storageService.loadEndpoint(profile.id))?.apiKey, 'updated-secret');

  const savedReport = await storageService.saveReport(profile.id, report());
  assert.equal(savedReport.cacheStatus, 'hit');
  assert.equal(savedReport.report?.config.model, 'test-model');
  assert.equal('apiKey' in (savedReport.report?.config ?? {}), false);
  const history = await storageService.listReports(profile.id);
  assert.equal(history.length, 1);
  assert.equal(history[0].scores.capability, 90);
  assert.equal(history[0].performance.successRate, 0);
  assert.equal('estimatedInputMultiplier' in history[0].performance, false);

  const plan = await storageService.saveMonitoringPlan({
    endpointId: profile.id,
    enabled: true,
    intervalMinutes: 5,
  });
  assert.equal(plan.intervalMinutes, 15);
  await storageService.recordMonitoringAttempt({
    endpointId: profile.id,
    attemptedAt: '2026-07-16T01:00:00.000Z',
    success: false,
    error: 'offline',
  });
  assert.equal((await storageService.getMonitoringPlan(profile.id))?.lastError, 'offline');
  await storageService.recordMonitoringAttempt({
    endpointId: profile.id,
    attemptedAt: '2026-07-16T02:00:00.000Z',
    success: true,
  });
  assert.equal(
    (await storageService.getMonitoringPlan(profile.id))?.lastSuccessAt,
    '2026-07-16T02:00:00.000Z',
  );

  await storageService.deleteEndpoint(profile.id);
  assert.equal(await storageService.loadEndpoint(profile.id), null);
  assert.deepEqual(await storageService.listReports(profile.id), []);
  assert.equal(await storageService.getMonitoringPlan(profile.id), null);
  await storageService.deleteEndpoint(secondProfile.id);
});
