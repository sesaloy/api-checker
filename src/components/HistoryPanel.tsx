import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  analyzeHistoryTrend,
  HistoryTrendAnalysis,
} from '../core/history';
import { ReportHistoryItem } from '../storage/types';

function formatTime(value: string): string {
  return new Date(value).toLocaleString('zh-CN', { hour12: false });
}

export function HistoryPanel({
  history,
  onOpen,
}: {
  history: ReportHistoryItem[];
  onOpen: (item: ReportHistoryItem) => void;
}) {
  if (history.length === 0) return null;
  const trend = analyzeHistoryTrend(history);
  const latestRisk = [...history].sort((left, right) =>
    right.createdAt.localeCompare(left.createdAt),
  )[0].scores.dilutionRisk;

  return (
    <View style={styles.panel}>
      <Text style={styles.title}>历史报告</Text>
      <Text style={styles.subtitle}>用于后续识别同一端点跨时间的性能或能力变化</Text>
      <TrendSummary currentRisk={latestRisk} trend={trend} />
      {history.map((item) => (
        <Pressable
          disabled={!item.report}
          key={item.id}
          onPress={() => onOpen(item)}
          style={({ pressed }) => [
            styles.item,
            pressed && item.report && styles.itemPressed,
          ]}
        >
          <View style={styles.row}>
            <Text style={styles.time}>{formatTime(item.createdAt)}</Text>
            <Text
              style={[
                styles.risk,
                item.scores.dilutionRisk > 20 && styles.riskWarning,
                item.scores.dilutionRisk > 40 && styles.riskHigh,
              ]}
            >
              风险 {item.scores.dilutionRisk}
            </Text>
          </View>
          <Text style={styles.scores}>
            能力 {item.scores.capability} · 稳定 {item.scores.stability} · 性能 {item.scores.performance}
          </Text>
          <Text style={styles.performance}>
            首 Token {formatMetric(item.performance.averageTtftMs, ' 毫秒')} · 速度{' '}
            {formatMetric(item.performance.averageTokensPerSecond, ' Token/秒')} · 成功{' '}
            {Math.round(item.performance.successRate * 100)}%
          </Text>
          <Text numberOfLines={2} style={styles.summary}>{item.summary}</Text>
          <Text style={[styles.openText, !item.report && styles.openTextDisabled]}>
            {item.report ? '查看完整报告' : '旧记录仅有摘要'}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

function formatMetric(value: number | undefined, suffix: string): string {
  return value === undefined ? '无数据' : `${Math.round(value * 10) / 10}${suffix}`;
}

function formatDelta(value: number | undefined): string {
  if (value === undefined) return '—';
  return `${value > 0 ? '+' : ''}${Math.round(value * 10) / 10}`;
}

function TrendSummary({
  currentRisk,
  trend,
}: {
  currentRisk: number;
  trend: HistoryTrendAnalysis;
}) {
  const directionLabel =
    trend.direction === 'degrading'
      ? '检测到恶化'
      : trend.direction === 'improving'
        ? '正在改善'
        : trend.direction === 'stable'
          ? '整体稳定'
          : '样本不足';
  const hasHighAlert = trend.alerts.some((alert) => alert.severity === 'high');
  const danger = hasHighAlert || currentRisk > 40;
  const warning = !danger && (trend.direction === 'degrading' || currentRisk > 20);
  return (
    <View
      style={[
        styles.trendCard,
        warning && styles.trendCardWarning,
        danger && styles.trendCardDanger,
        trend.direction === 'improving' && styles.trendCardPositive,
      ]}
    >
      <View style={styles.row}>
        <Text style={styles.trendTitle}>{directionLabel}</Text>
        <Text style={styles.sampleCount}>{trend.sampleCount} 次记录</Text>
      </View>
      <Text style={styles.trendSummary}>{trend.summary}</Text>
      {trend.direction !== 'insufficient' ? (
        <View style={styles.deltaRow}>
          <Delta label="能力" value={trend.deltas.capability} inverse={false} />
          <Delta label="性能" value={trend.deltas.performance} inverse={false} />
          <Delta
            harmfulTone={
              currentRisk > 40
                ? 'danger'
                : currentRisk > 20
                  ? 'warning'
                  : 'normal'
            }
            label="风险"
            value={trend.deltas.dilutionRisk}
            inverse
          />
        </View>
      ) : null}
      {trend.alerts.map((alert) => (
        <View key={alert.code} style={styles.alertRow}>
          <Text style={[styles.alertDot, alert.severity === 'high' && styles.alertDotHigh]}>●</Text>
          <View style={styles.alertCopy}>
            <Text style={styles.alertTitle}>{alert.title}</Text>
            <Text style={styles.alertDetail}>{alert.detail}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function Delta({
  harmfulTone = 'danger',
  inverse,
  label,
  value,
}: {
  harmfulTone?: 'normal' | 'warning' | 'danger';
  inverse: boolean;
  label: string;
  value: number | undefined;
}) {
  const harmful = value !== undefined && (inverse ? value > 0 : value < 0);
  const beneficial = value !== undefined && (inverse ? value < 0 : value > 0);
  return (
    <View style={styles.delta}>
      <Text
        style={[
          styles.deltaValue,
          harmful && harmfulTone === 'warning' && styles.deltaWarning,
          harmful && harmfulTone === 'danger' && styles.deltaHarmful,
          beneficial && styles.deltaBeneficial,
        ]}
      >
        {formatDelta(value)}
      </Text>
      <Text style={styles.deltaLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: '#0c1511',
    borderColor: '#1b2c24',
    borderRadius: 20,
    borderWidth: 1,
    marginHorizontal: 14,
    marginTop: 14,
    padding: 18,
  },
  title: { color: '#effbf5', fontSize: 17, fontWeight: '800' },
  subtitle: { color: '#71867b', fontSize: 10, lineHeight: 16, marginTop: 4 },
  trendCard: { backgroundColor: '#111f19', borderColor: '#2a4035', borderRadius: 14, borderWidth: 1, marginTop: 14, padding: 13 },
  trendCardWarning: { backgroundColor: '#282416', borderColor: '#66572d' },
  trendCardDanger: { backgroundColor: '#281b19', borderColor: '#5a342f' },
  trendCardPositive: { backgroundColor: '#10261b', borderColor: '#2d6249' },
  trendTitle: { color: '#eefaf4', fontSize: 14, fontWeight: '900' },
  sampleCount: { color: '#7d9187', fontSize: 10 },
  trendSummary: { color: '#9eb1a7', fontSize: 11, lineHeight: 17, marginTop: 7 },
  deltaRow: { flexDirection: 'row', gap: 8, marginTop: 11 },
  delta: { backgroundColor: '#0a1410', borderRadius: 10, flex: 1, padding: 8 },
  deltaValue: { color: '#c9dad1', fontSize: 13, fontWeight: '900' },
  deltaHarmful: { color: '#f09a8e' },
  deltaWarning: { color: '#e5c36e' },
  deltaBeneficial: { color: '#7ee8b7' },
  deltaLabel: { color: '#687c72', fontSize: 9, marginTop: 2 },
  alertRow: { borderTopColor: '#3d302b', borderTopWidth: 1, flexDirection: 'row', marginTop: 10, paddingTop: 9 },
  alertDot: { color: '#e5bd75', fontSize: 9, marginRight: 8, marginTop: 2 },
  alertDotHigh: { color: '#ef8f84' },
  alertCopy: { flex: 1 },
  alertTitle: { color: '#eadbd4', fontSize: 11, fontWeight: '800' },
  alertDetail: { color: '#927d74', fontSize: 10, lineHeight: 15, marginTop: 2 },
  item: { borderTopColor: '#203129', borderTopWidth: 1, marginTop: 13, paddingTop: 12 },
  itemPressed: { opacity: 0.68 },
  row: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  time: { color: '#9fb1a8', fontSize: 11 },
  risk: { color: '#7eebba', fontSize: 11, fontWeight: '800' },
  riskWarning: { color: '#e5c36e' },
  riskHigh: { color: '#f0a090' },
  scores: { color: '#d3e2da', fontSize: 11, fontWeight: '700', marginTop: 7 },
  performance: { color: '#82968c', fontSize: 10, marginTop: 4 },
  summary: { color: '#74887e', fontSize: 10, lineHeight: 16, marginTop: 5 },
  openText: { color: '#7ee8b7', fontSize: 10, fontWeight: '800', marginTop: 8 },
  openTextDisabled: { color: '#65776e' },
});
