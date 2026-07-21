import { StyleSheet, Text, View } from 'react-native';
import { CheckupReport, RiskTone } from '../domain/types';
import { assessRisk } from '../core/risk';

function average(values: number[]): number | undefined {
  if (values.length === 0) return undefined;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

function metric(value: number | undefined, suffix: string): string {
  return value === undefined ? '没有可用数据' : `${Math.round(value * 10) / 10}${suffix}`;
}

function toneStyle(tone: RiskTone) {
  return tone === 'danger'
    ? styles.danger
    : tone === 'warning'
      ? styles.warning
      : styles.normal;
}

export function RiskAssessmentSection({ report }: { report: CheckupReport }) {
  const assessment = assessRisk(report.scores);
  const qualityScore = assessment.qualityScore ?? 0;
  return (
    <View style={[styles.assessment, toneStyle(assessment.tone)]}>
      <View style={styles.gradeBox}>
        <Text style={styles.grade}>{assessment.grade}</Text>
        <Text style={styles.gradeLabel}>体检质量</Text>
      </View>
      <View style={styles.assessmentCopy}>
        <Text style={styles.eyebrow}>综合体检质量</Text>
        <Text style={styles.assessmentTitle}>
          {assessment.label} · {qualityScore} 分
        </Text>
        <Text style={styles.body}>{assessment.headline}</Text>
        <Text style={styles.recommendation}>{assessment.recommendation}</Text>
      </View>
    </View>
  );
}

export function DetailedReportSection({ report }: { report: CheckupReport }) {
  const successful = report.results.filter((result) => !result.error);
  const passed = report.results.filter((result) => result.passed);
  const completedStreams = successful.filter(
    (result) => result.metrics?.streamCompleted === true,
  );
  const usageVisible = successful.filter((result) => result.usage).length;
  const averageTtft = average(
    successful
      .map((result) => result.metrics?.ttftMs)
      .filter((value): value is number => value !== undefined),
  );
  const averageSpeed = average(
    successful
      .map((result) => result.metrics?.endToEndTokensPerSecond)
      .filter((value): value is number => value !== undefined),
  );
  const modelFields = new Set(
    successful
      .map((result) => result.responseModel)
      .filter((value): value is string => Boolean(value)),
  );
  const extraRequests =
    (report.concurrency?.levels.reduce(
      (total, level) => total + level.requestCount,
      0,
    ) ?? 0) + (report.cache?.samples.length ?? 0);

  return (
    <View style={styles.details}>
      <Text style={styles.sectionTitle}>正式报告说明</Text>
      <ReportParagraph
        title="本次检测做了什么"
        body={`本次使用${report.mode === 'standard' ? '标准' : '快速'}模式，共完成 ${report.results.length + extraRequests} 次请求。其中 ${successful.length} 次正常返回，${passed.length} 次通过客观答案校验。测试题每次动态生成，不是固定题库。`}
      />
      <ReportParagraph
        title="能力与指令遵循"
        body={`能力分为 ${report.scores.capability}。${passed.length === report.results.length ? '本轮回显、算术和结构化输出均符合要求，基础能力没有出现明显缩水。' : `有 ${report.results.length - passed.length} 项未通过，需要查看下面的探针明细判断是请求失败还是答案错误。`}`}
      />
      <ReportParagraph
        title="稳定性"
        body={`稳定分为 ${report.scores.stability}。本轮请求成功率为 ${Math.round((successful.length / Math.max(report.results.length, 1)) * 100)}%。稳定分同时考虑请求是否成功和不同请求耗时是否波动；分数越低，越可能出现排队、限流或路由不稳定。`}
      />
      <ReportParagraph
        title="响应速度"
        body={`性能分为 ${report.scores.performance}。平均首 Token 时间为 ${metric(averageTtft, ' 毫秒')}，平均持续生成速度为 ${metric(averageSpeed, ' Token/秒')}。首 Token 时间代表用户要等多久才看到模型开始回答，Token/秒代表开始回答后的输出速度。`}
      />
      <ReportParagraph
        title="协议与模型字段"
        body={`协议兼容分为 ${report.scores.protocolCompatibility}，${completedStreams.length}/${successful.length || 0} 个成功请求收到完整流结束标记。服务端共返回 ${modelFields.size} 种模型字段；快速模式只能确认本轮是否一致，标准模式才会进一步检查混合路由。`}
      />
      <ReportParagraph
        title="Token 透明度"
        body={`Token 透明度为 ${report.scores.tokenTransparency}，${usageVisible}/${successful.length || 0} 个成功请求返回 usage。没有 usage 时无法核对输入 Token、输出 Token、缓存 Token 和推理 Token，但字段缺失本身不能直接证明站点造假。`}
      />
      <Text style={styles.metricGuide}>
        指标阅读：首字节时间主要受网络和排队影响；首 Token 时间还包含模型开始生成前的等待；总耗时是完整请求时长；分块抖动越低，流式输出通常越平滑。
      </Text>
    </View>
  );
}

export function FinalConclusionSection({ report }: { report: CheckupReport }) {
  const assessment = assessRisk(report.scores);
  return (
    <View style={[styles.conclusion, toneStyle(assessment.tone)]}>
      <Text style={styles.eyebrow}>最终结论</Text>
      <Text style={styles.conclusionTitle}>
        {assessment.grade} 级：{assessment.label}
      </Text>
      <Text style={styles.body}>{assessment.headline}</Text>
      <Text style={styles.recommendation}>{assessment.recommendation}</Text>
    </View>
  );
}

function ReportParagraph({ title, body }: { title: string; body: string }) {
  return (
    <View style={styles.paragraph}>
      <Text style={styles.paragraphTitle}>{title}</Text>
      <Text style={styles.body}>{body}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  assessment: {
    borderLeftWidth: 4,
    flexDirection: 'row',
    gap: 13,
    marginBottom: 22,
    paddingLeft: 13,
    paddingVertical: 4,
  },
  assessmentCopy: { flex: 1 },
  gradeBox: { alignItems: 'center', justifyContent: 'center', width: 58 },
  grade: { color: '#f5fff9', fontSize: 34, fontWeight: '900' },
  gradeLabel: { color: '#82968c', fontSize: 9, marginTop: 2 },
  eyebrow: { color: '#8ff2c6', fontSize: 9, fontWeight: '900' },
  assessmentTitle: { color: '#effbf5', fontSize: 17, fontWeight: '900', marginTop: 4 },
  body: { color: '#a9bdb3', fontSize: 12, lineHeight: 19, marginTop: 6 },
  recommendation: { color: '#dcebe4', fontSize: 12, fontWeight: '700', lineHeight: 19, marginTop: 7 },
  normal: { borderColor: '#3b9a70' },
  warning: { borderColor: '#c7a447' },
  danger: { borderColor: '#d76b61' },
  details: { borderTopColor: '#26382f', borderTopWidth: 1, marginTop: 22, paddingTop: 18 },
  sectionTitle: { color: '#effbf5', fontSize: 17, fontWeight: '900' },
  paragraph: { borderBottomColor: '#1e3027', borderBottomWidth: 1, paddingVertical: 13 },
  paragraphTitle: { color: '#dcebe4', fontSize: 13, fontWeight: '800' },
  metricGuide: { color: '#71847a', fontSize: 10, lineHeight: 17, marginTop: 14 },
  conclusion: { borderLeftWidth: 4, marginTop: 22, paddingLeft: 13, paddingVertical: 4 },
  conclusionTitle: { color: '#f0fcf6', fontSize: 18, fontWeight: '900', marginTop: 5 },
});
