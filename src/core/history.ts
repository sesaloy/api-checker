import { CheckupReport } from '../domain/types';
import {
  HistoryPerformanceSummary,
  ReportHistoryItem,
} from '../storage/types';

export type HistoryTrendDirection =
  | 'insufficient'
  | 'stable'
  | 'improving'
  | 'degrading';

export type HistoryAlertSeverity = 'warning' | 'high';

export interface HistoryTrendAlert {
  code: string;
  severity: HistoryAlertSeverity;
  title: string;
  detail: string;
}

export interface HistoryTrendDeltas {
  capability?: number;
  stability?: number;
  performance?: number;
  dilutionRisk?: number;
  ttftPercent?: number;
  tokensPerSecondPercent?: number;
  successRate?: number;
}

export interface HistoryTrendAnalysis {
  direction: HistoryTrendDirection;
  sampleCount: number;
  summary: string;
  deltas: HistoryTrendDeltas;
  alerts: HistoryTrendAlert[];
}

function average(values: number[]): number | undefined {
  if (values.length === 0) return undefined;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

export function summarizeReportPerformance(
  report: CheckupReport,
): HistoryPerformanceSummary {
  const total = report.results.length;
  const successful = report.results.filter((result) => !result.error);
  const observedStreams = successful.filter(
    (result) => result.metrics?.streamCompleted !== undefined,
  );
  const completedStreams = observedStreams.filter(
    (result) => result.metrics?.streamCompleted === true,
  );

  return {
    averageTtftMs: average(
      successful
        .map((result) => result.metrics?.ttftMs)
        .filter((value): value is number => value !== undefined),
    ),
    averageTotalMs: average(
      successful
        .map((result) => result.metrics?.totalMs)
        .filter((value): value is number => value !== undefined),
    ),
    averageTokensPerSecond: average(
      successful
        .map((result) => result.metrics?.endToEndTokensPerSecond)
        .filter((value): value is number => value !== undefined),
    ),
    successRate: total > 0 ? successful.length / total : 0,
    completedStreamRate:
      observedStreams.length > 0
        ? completedStreams.length / observedStreams.length
        : undefined,
  };
}

function relativeChange(
  current: number | undefined,
  previous: number | undefined,
): number | undefined {
  if (current === undefined || previous === undefined || previous === 0) {
    return undefined;
  }
  return current / previous - 1;
}

function roundedDelta(current: number, previous: number): number {
  return Math.round((current - previous) * 10) / 10;
}

function percentage(value: number): string {
  return `${Math.round(Math.abs(value) * 100)}%`;
}

export function analyzeHistoryTrend(
  history: ReportHistoryItem[],
): HistoryTrendAnalysis {
  const ordered = [...history].sort((left, right) =>
    right.createdAt.localeCompare(left.createdAt),
  );
  if (ordered.length < 2) {
    return {
      direction: 'insufficient',
      sampleCount: ordered.length,
      summary: '至少需要两次历史检测才能判断变化趋势。',
      deltas: {},
      alerts: [],
    };
  }

  const latest = ordered[0];
  const previous = ordered[1];
  const deltas: HistoryTrendDeltas = {
    capability: roundedDelta(
      latest.scores.capability,
      previous.scores.capability,
    ),
    stability: roundedDelta(latest.scores.stability, previous.scores.stability),
    performance: roundedDelta(
      latest.scores.performance,
      previous.scores.performance,
    ),
    dilutionRisk: roundedDelta(
      latest.scores.dilutionRisk,
      previous.scores.dilutionRisk,
    ),
    ttftPercent: relativeChange(
      latest.performance.averageTtftMs,
      previous.performance.averageTtftMs,
    ),
    tokensPerSecondPercent: relativeChange(
      latest.performance.averageTokensPerSecond,
      previous.performance.averageTokensPerSecond,
    ),
    successRate:
      latest.performance.successRate - previous.performance.successRate,
  };
  const alerts: HistoryTrendAlert[] = [];

  if ((deltas.capability ?? 0) <= -20) {
    alerts.push({
      code: 'capability_drop',
      severity: 'high',
      title: '能力分显著下降',
      detail: `相比上次下降 ${Math.abs(deltas.capability ?? 0)} 分。`,
    });
  }
  if ((deltas.dilutionRisk ?? 0) >= 25) {
    alerts.push({
      code: 'risk_jump',
      severity: 'high',
      title: '掺水风险显著上升',
      detail: `相比上次上升 ${deltas.dilutionRisk} 分。`,
    });
  }
  if ((deltas.successRate ?? 0) <= -0.2) {
    alerts.push({
      code: 'success_rate_drop',
      severity: 'high',
      title: '请求成功率下降',
      detail: `相比上次下降 ${percentage(deltas.successRate ?? 0)}。`,
    });
  }
  if ((deltas.performance ?? 0) <= -15) {
    alerts.push({
      code: 'performance_drop',
      severity: 'warning',
      title: '性能评分下降',
      detail: `相比上次下降 ${Math.abs(deltas.performance ?? 0)} 分。`,
    });
  }
  if ((deltas.stability ?? 0) <= -15) {
    alerts.push({
      code: 'stability_drop',
      severity: 'warning',
      title: '稳定性下降',
      detail: `相比上次下降 ${Math.abs(deltas.stability ?? 0)} 分。`,
    });
  }
  if (
    (deltas.ttftPercent ?? 0) >= 0.5 &&
    (latest.performance.averageTtftMs ?? 0) -
      (previous.performance.averageTtftMs ?? 0) >=
      500
  ) {
    alerts.push({
      code: 'ttft_regression',
      severity: 'warning',
      title: '首 Token 明显变慢',
      detail: `平均首 Token 时间增加 ${percentage(deltas.ttftPercent ?? 0)}。`,
    });
  }
  if ((deltas.tokensPerSecondPercent ?? 0) <= -0.3) {
    alerts.push({
      code: 'throughput_regression',
      severity: 'warning',
      title: '生成吞吐下降',
      detail: `平均 Token/秒下降 ${percentage(deltas.tokensPerSecondPercent ?? 0)}。`,
    });
  }

  if (ordered.length >= 3) {
    const older = ordered[2];
    if (
      latest.scores.capability < previous.scores.capability &&
      previous.scores.capability < older.scores.capability &&
      older.scores.capability - latest.scores.capability >= 15
    ) {
      alerts.push({
        code: 'capability_three_run_decline',
        severity: 'warning',
        title: '能力连续三次恶化',
        detail: `最近三次能力分为 ${older.scores.capability} → ${previous.scores.capability} → ${latest.scores.capability}。`,
      });
    }
    if (
      latest.scores.dilutionRisk > previous.scores.dilutionRisk &&
      previous.scores.dilutionRisk > older.scores.dilutionRisk &&
      latest.scores.dilutionRisk - older.scores.dilutionRisk >= 20
    ) {
      alerts.push({
        code: 'risk_three_run_rise',
        severity: 'warning',
        title: '风险连续三次上升',
        detail: `最近三次风险为 ${older.scores.dilutionRisk} → ${previous.scores.dilutionRisk} → ${latest.scores.dilutionRisk}。`,
      });
    }
  }

  const hasHighAlert = alerts.some((alert) => alert.severity === 'high');
  const improving =
    (deltas.capability ?? 0) >= 10 &&
    (deltas.dilutionRisk ?? 0) <= -10 &&
    alerts.length === 0;
  const direction: HistoryTrendDirection =
    hasHighAlert || alerts.length > 0
      ? 'degrading'
      : improving
        ? 'improving'
        : 'stable';
  const summary =
    direction === 'degrading'
      ? `发现 ${alerts.length} 项跨时间异常，需要复查是否发生动态降级或路由变化。`
      : direction === 'improving'
        ? '最新检测能力提升且风险下降。'
        : '最近两次检测未发现达到阈值的明显恶化。';

  return {
    direction,
    sampleCount: ordered.length,
    summary,
    deltas,
    alerts,
  };
}
