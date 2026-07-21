import {
  AdapterResponse,
  CheckupReport,
  CheckupScores,
  DetectionMode,
  EndpointConfig,
  ProbeResult,
} from '../domain/types';
import { createQuickProbes, gradeResponse } from './probes';
import { runConcurrencyCheck } from './concurrency';
import { analyzeRoutingConsistency } from './routing';
import { assessRisk } from './risk';
import {
  CacheRequestExecutor,
  runCacheCheckup,
} from './cacheRunner';

export type CheckupProgress = (completed: number, total: number, title: string) => void;

export interface CheckupOptions {
  includeCacheTest?: boolean;
  mode?: DetectionMode;
}

export type ProbeRequestExecutor = (
  config: EndpointConfig,
  probe: ReturnType<typeof createQuickProbes>[number],
) => Promise<AdapterResponse>;

export interface CheckupDependencies {
  probeRequest: ProbeRequestExecutor;
  cacheRequest: CacheRequestExecutor;
}

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function average(values: number[]): number {
  return values.length === 0
    ? 0
    : values.reduce((total, value) => total + value, 0) / values.length;
}

function calculatePerformanceScore(results: ProbeResult[]): number {
  const ttftValues = results
    .map((result) => result.metrics?.ttftMs)
    .filter((value): value is number => typeof value === 'number');
  const throughputValues = results
    .map((result) => result.metrics?.endToEndTokensPerSecond)
    .filter((value): value is number => typeof value === 'number');
  const meanTtft = average(ttftValues);
  const meanThroughput = average(throughputValues);

  const latencyScore =
    meanTtft === 0
      ? 0
      : meanTtft <= 800
        ? 100
        : meanTtft <= 1800
          ? 82
          : meanTtft <= 4000
            ? 62
            : meanTtft <= 8000
              ? 40
              : 20;
  const throughputScore =
    meanThroughput === 0
      ? latencyScore
      : meanThroughput >= 50
        ? 100
        : meanThroughput >= 25
          ? 82
          : meanThroughput >= 12
            ? 64
            : meanThroughput >= 5
              ? 42
              : 20;

  return clampScore(latencyScore * 0.65 + throughputScore * 0.35);
}

function calculateStabilityScore(totalTimes: number[], successRate: number): number {
  if (totalTimes.length < 2) {
    return clampScore(successRate * 70);
  }

  const mean = average(totalTimes);
  const variance = average(totalTimes.map((value) => (value - mean) ** 2));
  const coefficientOfVariation = mean > 0 ? Math.sqrt(variance) / mean : 1;
  return clampScore(successRate * 80 + Math.max(0, 20 - coefficientOfVariation * 40));
}

function calculateScores(results: ProbeResult[]): CheckupScores {
  const total = Math.max(results.length, 1);
  const successful = results.filter((result) => !result.error);
  const completedStreams = successful.filter(
    (result) => result.metrics?.streamCompleted !== false,
  );
  const passed = results.filter((result) => result.passed);
  const usageVisible = successful.filter((result) => result.usage).length;
  const successRate = successful.length / total;
  const capability = (passed.length / total) * 100;
  const protocolCompatibility = (completedStreams.length / total) * 100;
  const tokenTransparency =
    successful.length > 0 ? (usageVisible / successful.length) * 100 : 0;
  const totalTimes = successful
    .map((result) => result.metrics?.totalMs)
    .filter((value): value is number => typeof value === 'number');
  const stability = calculateStabilityScore(totalTimes, successRate);
  const performance = calculatePerformanceScore(successful);
  const dilutionRisk =
    100 - (capability * 0.5 + stability * 0.25 + protocolCompatibility * 0.25);

  return {
    capability: clampScore(capability),
    stability: clampScore(stability),
    performance: clampScore(performance),
    tokenTransparency: clampScore(tokenTransparency),
    protocolCompatibility: clampScore(protocolCompatibility),
    dilutionRisk: clampScore(dilutionRisk),
  };
}

function buildSummary(scores: CheckupScores): string {
  if (scores.protocolCompatibility < 50) {
    return '接口兼容性不足，当前证据不足以判断是否存在能力降级。';
  }
  if (scores.dilutionRisk > 69) {
    return '多项基础探针出现异常，存在较高的能力降级或路由异常风险。';
  }
  if (scores.dilutionRisk > 40) {
    return '部分指标存在异常，建议使用标准模式进行重复与并发检测。';
  }
  if (scores.dilutionRisk > 20) {
    return '基础检测总体可用，但存在少量异常或证据缺口，建议继续观察。';
  }
  return '快速检测未发现明显异常，仍建议通过跨时段深度检测验证稳定性。';
}

export async function buildQuickCheckupReport(
  config: EndpointConfig,
  dependencies: CheckupDependencies,
  onProgress?: CheckupProgress,
  options: CheckupOptions = {},
): Promise<CheckupReport> {
  const startedAt = new Date();
  const seed = Date.now() & 0xffffffff;
  const probes = createQuickProbes(seed);
  const results: ProbeResult[] = [];
  const mode = options.mode ?? 'quick';
  const repetitions = mode === 'standard' ? 3 : 1;
  const capabilityRequestCount = probes.length * repetitions;
  const concurrencyRequestCount = mode === 'standard' ? 7 : 0;
  const overallTotal =
    capabilityRequestCount +
    concurrencyRequestCount +
    (options.includeCacheTest ? 3 : 0);

  let completedRequests = 0;
  for (let iteration = 0; iteration < repetitions; iteration += 1) {
    for (const probe of probes) {
      onProgress?.(
        completedRequests,
        overallTotal,
        repetitions > 1 ? `${probe.title} · 第 ${iteration + 1} 轮` : probe.title,
      );

      try {
        const response = await dependencies.probeRequest(config, probe);
        results.push({
          probe,
          passed: gradeResponse(response.text, probe.grader),
          responseText: response.text,
          responseModel: response.responseModel,
          usage: response.usage,
          metrics: response.metrics,
          iteration: iteration + 1,
        });
      } catch (error) {
        results.push({
          probe,
          passed: false,
          responseText: '',
          error: error instanceof Error ? error.message : '未知请求错误',
          iteration: iteration + 1,
        });
      }

      completedRequests += 1;
      onProgress?.(completedRequests, overallTotal, probe.title);
    }
  }

  const scores = calculateScores(results);
  const routing =
    mode === 'standard' ? analyzeRoutingConsistency(results) : undefined;
  const concurrency =
    mode === 'standard'
      ? await runConcurrencyCheck(
          config,
          dependencies.probeRequest,
          seed ^ 0x1f123bb5,
          (completed, _total, level) => {
            onProgress?.(
              capabilityRequestCount + completed,
              overallTotal,
              `并发 ${level} 路`,
            );
          },
        )
      : undefined;
  if (routing?.riskLevel === 'high') scores.dilutionRisk += 20;
  else if (routing?.riskLevel === 'medium') scores.dilutionRisk += 10;
  if (concurrency?.riskLevel === 'high') scores.dilutionRisk += 10;
  else if (concurrency?.riskLevel === 'medium') scores.dilutionRisk += 5;
  scores.dilutionRisk = clampScore(scores.dilutionRisk);
  const riskAssessment = assessRisk(scores);
  const cache = options.includeCacheTest
    ? await runCacheCheckup(
        config,
        dependencies.cacheRequest,
        (completed, _total, phase) => {
          const labels = {
            cold: '缓存冷请求',
            warm: '缓存热请求',
            control: '缓存控制组',
          } as const;
          onProgress?.(
            capabilityRequestCount + concurrencyRequestCount + completed,
            overallTotal,
            labels[phase],
          );
        },
        { seed: seed ^ 0x5f3759df },
      )
    : undefined;

  return {
    startedAt: startedAt.toISOString(),
    finishedAt: new Date().toISOString(),
    config: {
      protocol: config.protocol,
      baseUrl: config.baseUrl,
      model: config.model,
    },
    scores,
    riskAssessment,
    summary: buildSummary(scores),
    results,
    cache,
    mode,
    routing,
    concurrency,
  };
}
