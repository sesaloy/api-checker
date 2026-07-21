import { StyleSheet, Text, View } from 'react-native';
import { CacheCheckResult, CacheStatus } from '../domain/types';

const statusLabels: Record<CacheStatus, string> = {
  hit: '已观察到命中',
  write_only: '仅观察到写入',
  not_observed: '未观察到缓存',
  not_exposed: '字段未暴露',
  inconclusive: '证据不足',
  error: '检测未完成',
};

function formatPercent(value: number | undefined): string {
  if (value === undefined) return '无法计算';
  return `${Math.round(value * 1000) / 10}%`;
}

function formatNumber(value: number | undefined): string {
  return value === undefined ? '未返回' : String(Math.round(value));
}

export function CacheResultCard({ result }: { result: CacheCheckResult }) {
  const positive = result.status === 'hit';
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>缓存检测</Text>
          <Text style={styles.title}>缓存专项</Text>
        </View>
        <View style={[styles.badge, positive && styles.badgePositive]}>
          <Text style={[styles.badgeText, positive && styles.badgeTextPositive]}>
            {statusLabels[result.status]}
          </Text>
        </View>
      </View>

      <Text style={styles.summary}>{result.summary}</Text>

      <View style={styles.grid}>
        <Metric label="热请求读取" value={formatNumber(result.warmReadTokens)} />
        <Metric label="冷请求写入" value={formatNumber(result.coldWriteTokens)} />
        <Metric label="缓存命中率" value={formatPercent(result.cacheHitRate)} />
        <Metric label="首 Token 加速" value={formatPercent(result.ttftAcceleration)} />
        <Metric label="总耗时加速" value={formatPercent(result.totalAcceleration)} />
        <Metric label="前缀字符" value={formatNumber(result.prefixCharacters)} />
      </View>

      {result.samples.map((sample) => (
        <View key={sample.phase} style={styles.sampleRow}>
          <Text style={styles.samplePhase}>
            {sample.phase === 'cold'
              ? '冷请求'
              : sample.phase === 'warm'
                ? '热请求'
                : '控制组'}
          </Text>
          <Text style={styles.sampleValue}>
            {sample.error
              ? sample.error
              : `读 ${formatNumber(sample.usage?.cachedInputTokens)} · 写 ${formatNumber(sample.usage?.cacheWriteInputTokens)} · 首 Token ${formatNumber(sample.metrics?.ttftMs)} 毫秒`}
          </Text>
        </View>
      ))}

      <Text style={styles.hint}>
        字段未暴露不等于没有内部缓存；只有读写字段与控制组共同一致时才判定命中。
      </Text>
    </View>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricValue}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#111b17',
    borderColor: '#2a4136',
    borderRadius: 17,
    borderWidth: 1,
    marginTop: 18,
    padding: 15,
  },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  eyebrow: { color: '#71dcae', fontSize: 9, fontWeight: '900', letterSpacing: 1.5 },
  title: { color: '#f0fbf5', fontSize: 17, fontWeight: '900', marginTop: 3 },
  badge: { backgroundColor: '#332824', borderRadius: 20, paddingHorizontal: 10, paddingVertical: 7 },
  badgePositive: { backgroundColor: '#153d2b' },
  badgeText: { color: '#e2bc9d', fontSize: 10, fontWeight: '800' },
  badgeTextPositive: { color: '#83f4c4' },
  summary: { color: '#a9bdb3', fontSize: 12, lineHeight: 18, marginTop: 13 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 14 },
  metric: { backgroundColor: '#0b1410', borderRadius: 11, minWidth: '30%', padding: 9 },
  metricValue: { color: '#effbf5', fontSize: 13, fontWeight: '800' },
  metricLabel: { color: '#708379', fontSize: 9, marginTop: 3 },
  sampleRow: { borderTopColor: '#24372e', borderTopWidth: 1, marginTop: 11, paddingTop: 10 },
  samplePhase: { color: '#cadbd2', fontSize: 11, fontWeight: '800' },
  sampleValue: { color: '#80938a', fontSize: 10, lineHeight: 16, marginTop: 3 },
  hint: { color: '#687b71', fontSize: 10, lineHeight: 16, marginTop: 13 },
});
