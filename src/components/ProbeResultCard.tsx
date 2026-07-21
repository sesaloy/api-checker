import { StyleSheet, Text, View } from 'react-native';
import { ProbeResult } from '../domain/types';

function formatNumber(value: number | undefined, suffix = ''): string {
  return value === undefined ? '未返回' : `${Math.round(value * 10) / 10}${suffix}`;
}

function probePurpose(result: ProbeResult): string {
  if (result.probe.category === 'connectivity') {
    return '检查接口能否正常返回内容，以及模型能否严格照着简单指令输出指定字符串。';
  }
  if (result.probe.category === 'reasoning') {
    return '使用每次随机生成的算术题，检查基础推理能力和答案是否稳定正确。';
  }
  return '要求模型只返回指定 JSON，检查结构化输出和格式约束是否可靠。';
}

function resultMeaning(result: ProbeResult): string {
  if (result.error) {
    return '这项请求没有得到可评分结果。可能是网络、限流、模型路由或协议兼容问题。';
  }
  if (result.passed) {
    return '这项检测通过，说明本次请求的基础能力和指令遵循符合预期。';
  }
  return '请求虽然成功返回，但答案没有满足客观标准，可能存在能力缩水或指令遵循不稳定。';
}

export function ProbeResultCard({ result }: { result: ProbeResult }) {
  const statusText = result.error ? '请求失败' : result.passed ? '通过' : '未通过';
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.title}>
          {result.probe.title}
          {result.iteration && result.iteration > 1 ? ` · 第 ${result.iteration} 轮` : ''}
        </Text>
        <Text
          style={[
            styles.status,
            result.passed ? styles.statusPassed : styles.statusFailed,
          ]}
        >
          {statusText}
        </Text>
      </View>

      <Text style={styles.purpose}>{probePurpose(result)}</Text>
      <Text style={styles.meaning}>{resultMeaning(result)}</Text>

      {result.error ? (
        <Text style={styles.error}>{result.error}</Text>
      ) : (
        <>
          <View style={styles.metricsRow}>
            <Metric label="首字节时间" value={formatNumber(result.metrics?.ttfbMs, ' 毫秒')} />
            <Metric label="首 Token 时间" value={formatNumber(result.metrics?.ttftMs, ' 毫秒')} />
            <Metric label="总耗时" value={formatNumber(result.metrics?.totalMs, ' 毫秒')} />
          </View>
          <View style={styles.metricsRow}>
            <Metric
              label="生成速度"
              value={formatNumber(
                result.metrics?.endToEndTokensPerSecond,
                ' Token/秒',
              )}
            />
            <Metric
              label="分块抖动"
              value={formatNumber(result.metrics?.chunkIntervalJitterMs, ' 毫秒')}
            />
            <Metric
              label="流结束"
              value={
                result.metrics?.streamCompleted === undefined
                  ? '未知'
                  : result.metrics.streamCompleted
                    ? '完整'
                    : '缺失标记'
              }
            />
          </View>
          <Text style={styles.usageText}>
            输入 {formatNumber(result.usage?.inputTokens)} · 输出{' '}
            {formatNumber(result.usage?.outputTokens)} · 事件{' '}
            {formatNumber(result.metrics?.streamEventCount)}
          </Text>
          <Text style={styles.responseLabel}>响应摘要</Text>
          <Text style={styles.responseText}>
            {result.responseText || '响应内容为空'}
          </Text>
          {result.responseModel ? (
            <Text style={styles.modelText}>服务端模型字段：{result.responseModel}</Text>
          ) : null}
        </>
      )}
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
    backgroundColor: '#101c17',
    borderColor: '#20352b',
    borderRadius: 15,
    borderWidth: 1,
    marginBottom: 9,
    padding: 13,
  },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  title: { color: '#ecfaf3', fontSize: 14, fontWeight: '800' },
  status: { borderRadius: 20, fontSize: 11, fontWeight: '800', overflow: 'hidden', paddingHorizontal: 9, paddingVertical: 5 },
  statusPassed: { backgroundColor: '#17402e', color: '#82f5c3' },
  statusFailed: { backgroundColor: '#462422', color: '#ff9b94' },
  error: { color: '#ff9b94', fontSize: 12, lineHeight: 18, marginTop: 10 },
  purpose: { color: '#9eb1a7', fontSize: 11, lineHeight: 17, marginTop: 10 },
  meaning: { color: '#c8d8d0', fontSize: 11, lineHeight: 17, marginTop: 6 },
  metricsRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  metric: { flex: 1 },
  metricValue: { color: '#dcebe4', fontSize: 12, fontWeight: '700' },
  metricLabel: { color: '#71867b', fontSize: 10, marginTop: 2 },
  usageText: { color: '#71867b', fontSize: 10, marginTop: 10 },
  responseLabel: { color: '#71867b', fontSize: 10, marginTop: 12 },
  responseText: { color: '#b8cac1', fontSize: 12, lineHeight: 18, marginTop: 4 },
  modelText: { color: '#71867b', fontSize: 10, marginTop: 8 },
});
