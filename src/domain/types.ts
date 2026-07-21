export type ApiProtocol = 'openai' | 'anthropic';

export type ProbeCategory =
  | 'connectivity'
  | 'reasoning'
  | 'instruction_following';

export interface EndpointConfig {
  protocol: ApiProtocol;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export type DetectionMode = 'quick' | 'standard';

export type ProbeGrader =
  | { kind: 'exact'; expected: string }
  | { kind: 'number'; expected: number }
  | { kind: 'json'; expected: Record<string, string | number | boolean> };

export interface ProbeDefinition {
  id: string;
  title: string;
  category: ProbeCategory;
  prompt: string;
  grader: ProbeGrader;
  maxOutputTokens: number;
}

export interface TokenUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  cachedInputTokens?: number;
  cacheWriteInputTokens?: number;
  reasoningTokens?: number;
}

export interface RequestMetrics {
  ttfbMs: number;
  ttftMs?: number;
  totalMs: number;
  generationMs?: number;
  endToEndTokensPerSecond?: number;
  averageChunkIntervalMs?: number;
  chunkIntervalJitterMs?: number;
  streamEventCount?: number;
  streamCompleted?: boolean;
}

export interface AdapterResponse {
  text: string;
  responseModel?: string;
  usage?: TokenUsage;
  metrics: RequestMetrics;
}

export interface ProbeResult {
  probe: ProbeDefinition;
  passed: boolean;
  responseText: string;
  responseModel?: string;
  usage?: TokenUsage;
  metrics?: RequestMetrics;
  error?: string;
  iteration?: number;
}

export type AnalysisRiskLevel = 'low' | 'medium' | 'high';

export interface AnalysisEvidence {
  code: string;
  severity: 'warning' | 'high';
  title: string;
  detail: string;
}

export interface RoutingAnalysis {
  riskLevel: AnalysisRiskLevel;
  riskScore: number;
  modelVariants: string[];
  splitProbeCount: number;
  ttftClusterRatio?: number;
  throughputClusterRatio?: number;
  evidence: AnalysisEvidence[];
}

export interface ConcurrencyLevelResult {
  level: number;
  requestCount: number;
  successRate: number;
  averageTtftMs?: number;
  averageTotalMs?: number;
  averageTokensPerSecond?: number;
  aggregateTokensPerSecond?: number;
  scalingEfficiency?: number;
}

export interface ConcurrencyAnalysis {
  riskLevel: AnalysisRiskLevel;
  levels: ConcurrencyLevelResult[];
  ttftIncreaseAtMax?: number;
  throughputDropAtMax?: number;
  successRateDropAtMax?: number;
  evidence: AnalysisEvidence[];
}

export interface CheckupScores {
  capability: number;
  stability: number;
  performance: number;
  tokenTransparency: number;
  protocolCompatibility: number;
  dilutionRisk: number;
}

export type RiskGrade = 'A' | 'B' | 'C' | 'D';
export type QualityGrade =
  | 'A+'
  | 'A'
  | 'A-'
  | 'B+'
  | 'B'
  | 'B-'
  | 'C+'
  | 'C'
  | 'C-'
  | 'D+'
  | 'D'
  | 'D-';
export type RiskTone = 'normal' | 'warning' | 'danger';

export interface RiskAssessment {
  grade: QualityGrade;
  qualityScore?: number;
  tone: RiskTone;
  label: string;
  headline: string;
  recommendation: string;
}

export type CacheTestPhase = 'cold' | 'warm' | 'control';

export type CacheStatus =
  | 'hit'
  | 'write_only'
  | 'not_observed'
  | 'not_exposed'
  | 'inconclusive'
  | 'error';

export interface CacheSample {
  phase: CacheTestPhase;
  usage?: TokenUsage;
  metrics?: RequestMetrics;
  error?: string;
}

export interface CacheCheckResult {
  status: CacheStatus;
  summary: string;
  prefixCharacters: number;
  samples: CacheSample[];
  warmReadTokens?: number;
  coldWriteTokens?: number;
  cacheHitRate?: number;
  ttftAcceleration?: number;
  totalAcceleration?: number;
}

export interface CheckupReport {
  startedAt: string;
  finishedAt: string;
  config: Omit<EndpointConfig, 'apiKey'>;
  scores: CheckupScores;
  riskAssessment: RiskAssessment;
  summary: string;
  results: ProbeResult[];
  cache?: CacheCheckResult;
  mode?: DetectionMode;
  routing?: RoutingAnalysis;
  concurrency?: ConcurrencyAnalysis;
}
