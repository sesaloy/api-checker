import { ProbeResult, RoutingAnalysis } from '../domain/types';

function clusterRatio(values: number[], minimumGap: number): number | undefined {
  if (values.length < 4) return undefined;
  const sorted = [...values].sort((left, right) => left - right);
  let largestGap = 0;
  let splitIndex = -1;
  for (let index = 1; index < sorted.length; index += 1) {
    const gap = sorted[index] - sorted[index - 1];
    if (gap > largestGap) {
      largestGap = gap;
      splitIndex = index;
    }
  }
  if (
    largestGap < minimumGap ||
    splitIndex < 2 ||
    sorted.length - splitIndex < 2
  ) {
    return undefined;
  }
  const lower = sorted.slice(0, splitIndex);
  const upper = sorted.slice(splitIndex);
  const lowerMean = lower.reduce((total, value) => total + value, 0) / lower.length;
  const upperMean = upper.reduce((total, value) => total + value, 0) / upper.length;
  if (lowerMean <= 0) return undefined;
  const ratio = upperMean / lowerMean;
  return ratio >= 1.8 ? ratio : undefined;
}

export function analyzeRoutingConsistency(
  results: ProbeResult[],
): RoutingAnalysis {
  const evidence: RoutingAnalysis['evidence'] = [];
  const modelVariants = [
    ...new Set(
      results
        .map((result) => result.responseModel)
        .filter((value): value is string => Boolean(value)),
    ),
  ];
  const grouped = new Map<string, ProbeResult[]>();
  for (const result of results) {
    const group = grouped.get(result.probe.id) ?? [];
    group.push(result);
    grouped.set(result.probe.id, group);
  }
  const splitProbeCount = [...grouped.values()].filter((group) => {
    const passed = group.filter((result) => result.passed).length;
    const failed = group.filter((result) => !result.passed).length;
    return passed > 0 && failed > 0;
  }).length;
  const ttftClusterRatio = clusterRatio(
    results
      .map((result) => result.metrics?.ttftMs)
      .filter((value): value is number => value !== undefined),
    600,
  );
  const throughputClusterRatio = clusterRatio(
    results
      .map((result) => result.metrics?.endToEndTokensPerSecond)
      .filter((value): value is number => value !== undefined),
    5,
  );

  if (modelVariants.length > 1) {
    evidence.push({
      code: 'multiple_model_fields',
      severity: 'high',
      title: '服务端模型字段不一致',
      detail: `同一配置返回了 ${modelVariants.join('、')}。`,
    });
  }
  if (splitProbeCount > 0) {
    evidence.push({
      code: 'same_probe_split',
      severity: 'high',
      title: '相同探针结果分裂',
      detail: `${splitProbeCount} 个相同探针同时出现通过和失败。`,
    });
  }
  if (ttftClusterRatio !== undefined) {
    evidence.push({
      code: 'ttft_bimodal',
      severity: 'warning',
      title: '首 Token 时间呈现双分布',
      detail: `慢速组平均约为快速组的 ${ttftClusterRatio.toFixed(1)} 倍。`,
    });
  }
  if (throughputClusterRatio !== undefined) {
    evidence.push({
      code: 'throughput_bimodal',
      severity: 'warning',
      title: '生成速度呈现双分布',
      detail: `高速组平均约为低速组的 ${throughputClusterRatio.toFixed(1)} 倍。`,
    });
  }

  const riskScore = Math.min(
    100,
    (modelVariants.length > 1 ? 40 : 0) +
      (splitProbeCount > 0 ? 35 : 0) +
      (ttftClusterRatio !== undefined ? 20 : 0) +
      (throughputClusterRatio !== undefined ? 15 : 0),
  );
  return {
    riskLevel: riskScore >= 50 ? 'high' : riskScore >= 20 ? 'medium' : 'low',
    riskScore,
    modelVariants,
    splitProbeCount,
    ttftClusterRatio,
    throughputClusterRatio,
    evidence,
  };
}
