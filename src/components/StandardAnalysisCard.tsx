import { StyleSheet, Text, View } from 'react-native';
import { ConcurrencyAnalysis, RoutingAnalysis } from '../domain/types';

function riskLabel(level: RoutingAnalysis['riskLevel']): string {
  return level === 'high' ? '高风险' : level === 'medium' ? '需复查' : '低风险';
}

function metric(value: number | undefined, suffix = ''): string {
  return value === undefined ? '无数据' : `${Math.round(value * 10) / 10}${suffix}`;
}

export function StandardAnalysisCard({
  concurrency,
  routing,
}: {
  concurrency?: ConcurrencyAnalysis;
  routing?: RoutingAnalysis;
}) {
  if (!routing && !concurrency) return null;
  return (
    <View style={styles.card}>
      <Text style={styles.eyebrow}>标准模式</Text>
      <Text style={styles.title}>重复与并发分析</Text>

      {routing ? (
        <View style={styles.section}>
          <View style={styles.header}>
            <Text style={styles.sectionTitle}>混合路由风险</Text>
            <Text style={[styles.risk, routing.riskLevel === 'high' && styles.riskHigh]}>
              {riskLabel(routing.riskLevel)} · {routing.riskScore}
            </Text>
          </View>
          <Text style={styles.meta}>
            模型字段 {routing.modelVariants.length || 0} 种 · 分裂探针 {routing.splitProbeCount} 个
          </Text>
          {routing.evidence.length === 0 ? (
            <Text style={styles.normal}>重复样本未发现达到阈值的多分布异常。</Text>
          ) : (
            routing.evidence.map((item) => (
              <Evidence key={item.code} title={item.title} detail={item.detail} high={item.severity === 'high'} />
            ))
          )}
        </View>
      ) : null}

      {concurrency ? (
        <View style={styles.section}>
          <View style={styles.header}>
            <Text style={styles.sectionTitle}>并发衰减</Text>
            <Text style={[styles.risk, concurrency.riskLevel === 'high' && styles.riskHigh]}>
              {riskLabel(concurrency.riskLevel)}
            </Text>
          </View>
          <View style={styles.levelGrid}>
            {concurrency.levels.map((level) => (
              <View key={level.level} style={styles.level}>
                <Text style={styles.levelTitle}>{level.level} 路</Text>
                <Text style={styles.levelValue}>首 Token {metric(level.averageTtftMs, ' 毫秒')}</Text>
                <Text style={styles.levelValue}>速度 {metric(level.averageTokensPerSecond, ' Token/秒')}</Text>
                <Text style={styles.levelValue}>成功 {Math.round(level.successRate * 100)}%</Text>
              </View>
            ))}
          </View>
          {concurrency.evidence.length === 0 ? (
            <Text style={styles.normal}>最高并发下未发现达到阈值的明显衰减。</Text>
          ) : (
            concurrency.evidence.map((item) => (
              <Evidence key={item.code} title={item.title} detail={item.detail} high={item.severity === 'high'} />
            ))
          )}
        </View>
      ) : null}
    </View>
  );
}

function Evidence({
  detail,
  high,
  title,
}: {
  detail: string;
  high: boolean;
  title: string;
}) {
  return (
    <View style={styles.evidence}>
      <Text style={[styles.dot, high && styles.dotHigh]}>●</Text>
      <View style={styles.evidenceCopy}>
        <Text style={styles.evidenceTitle}>{title}</Text>
        <Text style={styles.evidenceDetail}>{detail}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#111a21', borderColor: '#263d4c', borderRadius: 17, borderWidth: 1, marginTop: 18, padding: 15 },
  eyebrow: { color: '#73c9f2', fontSize: 9, fontWeight: '900', letterSpacing: 1.5 },
  title: { color: '#eef8fd', fontSize: 17, fontWeight: '900', marginTop: 3 },
  section: { borderTopColor: '#253844', borderTopWidth: 1, marginTop: 13, paddingTop: 12 },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  sectionTitle: { color: '#dbeaf2', fontSize: 13, fontWeight: '800' },
  risk: { color: '#7de7b6', fontSize: 10, fontWeight: '900' },
  riskHigh: { color: '#ef9489' },
  meta: { color: '#8094a0', fontSize: 10, marginTop: 6 },
  normal: { color: '#7e939e', fontSize: 10, lineHeight: 16, marginTop: 9 },
  levelGrid: { flexDirection: 'row', gap: 7, marginTop: 10 },
  level: { backgroundColor: '#0a1319', borderRadius: 10, flex: 1, padding: 8 },
  levelTitle: { color: '#d8ebf4', fontSize: 11, fontWeight: '900' },
  levelValue: { color: '#718791', fontSize: 9, marginTop: 4 },
  evidence: { flexDirection: 'row', marginTop: 9 },
  dot: { color: '#e5bd75', fontSize: 9, marginRight: 7, marginTop: 2 },
  dotHigh: { color: '#ef8f84' },
  evidenceCopy: { flex: 1 },
  evidenceTitle: { color: '#dce8ee', fontSize: 10, fontWeight: '800' },
  evidenceDetail: { color: '#7d9099', fontSize: 9, lineHeight: 14, marginTop: 2 },
});
