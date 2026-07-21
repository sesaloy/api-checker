import {
  AdapterResponse,
  AnalysisEvidence,
  ConcurrencyAnalysis,
  ConcurrencyLevelResult,
  EndpointConfig,
  ProbeDefinition,
} from '../domain/types';
import { createQuickProbes } from './probes';

export type ConcurrencyRequestExecutor = (
  config: EndpointConfig,
  probe: ProbeDefinition,
) => Promise<AdapterResponse>;

export type ConcurrencyProgress = (
  completed: number,
  total: number,
  level: number,
) => void;

interface Attempt {
  success: boolean;
  response?: AdapterResponse;
}

function average(values: number[]): number | undefined {
  if (values.length === 0) return undefined;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

function aggregateLevel(level: number, attempts: Attempt[]): ConcurrencyLevelResult {
  const successful = attempts.filter(
    (attempt): attempt is Attempt & { response: AdapterResponse } =>
      attempt.success && attempt.response !== undefined,
  );
  const throughputs = successful
    .map((attempt) => attempt.response.metrics.endToEndTokensPerSecond)
    .filter((value): value is number => value !== undefined);
  return {
    level,
    requestCount: attempts.length,
    successRate: attempts.length > 0 ? successful.length / attempts.length : 0,
    averageTtftMs: average(
      successful
        .map((attempt) => attempt.response.metrics.ttftMs)
        .filter((value): value is number => value !== undefined),
    ),
    averageTotalMs: average(
      successful.map((attempt) => attempt.response.metrics.totalMs),
    ),
    averageTokensPerSecond: average(throughputs),
    aggregateTokensPerSecond:
      throughputs.length > 0
        ? throughputs.reduce((total, value) => total + value, 0)
        : undefined,
  };
}

export function analyzeConcurrencyLevels(
  levels: ConcurrencyLevelResult[],
): ConcurrencyAnalysis {
  const ordered = [...levels].sort((left, right) => left.level - right.level);
  const baseline = ordered[0];
  const maximum = ordered.at(-1);
  if (!baseline || !maximum) {
    return { riskLevel: 'low', levels: ordered, evidence: [] };
  }

  const withEfficiency = ordered.map((level) => ({
    ...level,
    scalingEfficiency:
      baseline.aggregateTokensPerSecond && level.aggregateTokensPerSecond
        ? level.aggregateTokensPerSecond /
          (baseline.aggregateTokensPerSecond * level.level)
        : undefined,
  }));
  const latest = withEfficiency.at(-1) ?? maximum;
  const ttftIncreaseAtMax =
    baseline.averageTtftMs && latest.averageTtftMs
      ? latest.averageTtftMs / baseline.averageTtftMs - 1
      : undefined;
  const throughputDropAtMax =
    baseline.averageTokensPerSecond && latest.averageTokensPerSecond
      ? 1 - latest.averageTokensPerSecond / baseline.averageTokensPerSecond
      : undefined;
  const successRateDropAtMax = baseline.successRate - latest.successRate;
  const evidence: AnalysisEvidence[] = [];

  if (successRateDropAtMax >= 0.25) {
    evidence.push({
      code: 'concurrency_success_drop',
      severity: 'high',
      title: '并发时成功率下降',
      detail: `从 ${Math.round(baseline.successRate * 100)}% 降至 ${Math.round(latest.successRate * 100)}%。`,
    });
  }
  if ((ttftIncreaseAtMax ?? 0) >= 1) {
    evidence.push({
      code: 'concurrency_ttft_regression',
      severity: (ttftIncreaseAtMax ?? 0) >= 1.5 ? 'high' : 'warning',
      title: '并发时首 Token 变慢',
      detail: `最高并发下首 Token 时间增加 ${Math.round((ttftIncreaseAtMax ?? 0) * 100)}%。`,
    });
  }
  if ((throughputDropAtMax ?? 0) >= 0.4) {
    evidence.push({
      code: 'concurrency_throughput_drop',
      severity: 'warning',
      title: '并发时单请求吞吐下降',
      detail: `最高并发下 Token/秒下降 ${Math.round((throughputDropAtMax ?? 0) * 100)}%。`,
    });
  }
  if ((latest.scalingEfficiency ?? 1) < 0.6) {
    evidence.push({
      code: 'poor_scaling_efficiency',
      severity: 'warning',
      title: '并发扩展效率偏低',
      detail: `最高并发扩展效率为 ${Math.round((latest.scalingEfficiency ?? 0) * 100)}%。`,
    });
  }

  const riskLevel = evidence.some((item) => item.severity === 'high')
    ? 'high'
    : evidence.length > 0
      ? 'medium'
      : 'low';
  return {
    riskLevel,
    levels: withEfficiency,
    ttftIncreaseAtMax,
    throughputDropAtMax,
    successRateDropAtMax,
    evidence,
  };
}

export async function runConcurrencyCheck(
  config: EndpointConfig,
  request: ConcurrencyRequestExecutor,
  seed: number,
  onProgress?: ConcurrencyProgress,
): Promise<ConcurrencyAnalysis> {
  const probe = createQuickProbes(seed)[0];
  const concurrencyLevels = [1, 2, 4];
  const total = concurrencyLevels.reduce((sum, level) => sum + level, 0);
  let completed = 0;
  const results: ConcurrencyLevelResult[] = [];

  for (const level of concurrencyLevels) {
    onProgress?.(completed, total, level);
    const attempts = await Promise.all(
      Array.from({ length: level }, async (): Promise<Attempt> => {
        try {
          return { success: true, response: await request(config, probe) };
        } catch {
          return { success: false };
        } finally {
          completed += 1;
          onProgress?.(completed, total, level);
        }
      }),
    );
    results.push(aggregateLevel(level, attempts));
  }

  return analyzeConcurrencyLevels(results);
}
