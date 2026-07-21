import {
  CheckupScores,
  QualityGrade,
  RiskAssessment,
  RiskGrade,
  RiskTone,
} from '../domain/types';

export function riskGrade(risk: number): RiskGrade {
  if (risk > 69) return 'D';
  if (risk > 40) return 'C';
  if (risk > 20) return 'B';
  return 'A';
}

export function riskTone(risk: number): RiskTone {
  if (risk > 40) return 'danger';
  if (risk > 20) return 'warning';
  return 'normal';
}

const qualityOrder: QualityGrade[] = [
  'D-',
  'D',
  'D+',
  'C-',
  'C',
  'C+',
  'B-',
  'B',
  'B+',
  'A-',
  'A',
  'A+',
];

function gradeForScore(score: number): QualityGrade {
  if (score >= 95) return 'A+';
  if (score >= 90) return 'A';
  if (score >= 85) return 'A-';
  if (score >= 80) return 'B+';
  if (score >= 75) return 'B';
  if (score >= 70) return 'B-';
  if (score >= 65) return 'C+';
  if (score >= 60) return 'C';
  if (score >= 50) return 'C-';
  if (score >= 40) return 'D+';
  if (score >= 25) return 'D';
  return 'D-';
}

function capGrade(grade: QualityGrade, cap: QualityGrade): QualityGrade {
  return qualityOrder.indexOf(grade) > qualityOrder.indexOf(cap) ? cap : grade;
}

function gradeLabel(grade: QualityGrade): string {
  if (grade.startsWith('A')) return grade === 'A+' ? '卓越' : grade === 'A' ? '优秀' : '良好';
  if (grade.startsWith('B')) return grade === 'B+' ? '良好' : grade === 'B' ? '稳健' : '可用';
  if (grade.startsWith('C')) return grade === 'C+' ? '一般' : grade === 'C' ? '需留意' : '较弱';
  return grade === 'D+' ? '较差' : grade === 'D' ? '高风险' : '不建议';
}

export function calculateQualityScore(scores: CheckupScores): number {
  const weighted =
    scores.capability * 0.28 +
    scores.stability * 0.24 +
    scores.performance * 0.2 +
    scores.tokenTransparency * 0.1 +
    scores.protocolCompatibility * 0.18;
  return Math.max(0, Math.min(100, Math.round(weighted - scores.dilutionRisk * 0.2)));
}

export function assessRisk(scores: CheckupScores): RiskAssessment {
  const qualityScore = calculateQualityScore(scores);
  const indicators = [
    scores.capability,
    scores.stability,
    scores.performance,
    scores.tokenTransparency,
    scores.protocolCompatibility,
  ];
  const lowest = Math.min(...indicators);
  let grade = gradeForScore(qualityScore);

  // A single severe shortfall must be visible in the final quality grade.
  if (lowest < 20) {
    grade = capGrade(grade, lowest < 10 ? 'D-' : 'D');
  } else if (lowest <= 20) {
    grade = capGrade(grade, 'C-');
  } else if (lowest < 60) {
    grade = capGrade(grade, 'B-');
  }
  if (scores.dilutionRisk > 40) grade = capGrade(grade, 'C');

  const tone: RiskTone = grade.startsWith('D')
    ? 'danger'
    : grade.startsWith('C') || scores.dilutionRisk > 20
      ? 'warning'
      : riskTone(scores.dilutionRisk);
  const label = gradeLabel(grade);
  const headline =
    grade.startsWith('A')
      ? `综合质量 ${qualityScore} 分，各项核心能力表现均衡。`
      : grade.startsWith('B')
        ? `综合质量 ${qualityScore} 分，主体功能可用，但仍有指标需要留意。`
        : grade.startsWith('C')
          ? `综合质量 ${qualityScore} 分，至少有一项关键指标偏弱，不能只看单项高分。`
          : `综合质量 ${qualityScore} 分，存在严重短板或高风险信号。`;
  const recommendation =
    grade.startsWith('A')
      ? '可以继续使用；重要业务仍建议保留历史记录并定期复测。'
      : grade.startsWith('B')
        ? '可用于一般场景，重要任务建议先做标准模式和跨时段复测。'
        : grade.startsWith('C')
          ? '不建议用于关键任务；先定位弱项，确认性能和稳定性改善后再扩大使用。'
          : '不建议继续用于正式业务或敏感数据，优先更换端点并复测。';

  return { grade, tone, qualityScore, label, headline, recommendation };
}
