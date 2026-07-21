import {
  ApiProtocol,
  CacheStatus,
  CheckupReport,
  CheckupScores,
} from '../domain/types';

export type StorageMode = 'native-secure' | 'session-memory';

export interface EndpointProfile {
  id: string;
  name: string;
  protocol: ApiProtocol;
  baseUrl: string;
  model: string;
  hasKey: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SaveEndpointInput {
  id?: string;
  name: string;
  protocol: ApiProtocol;
  baseUrl: string;
  model: string;
  apiKey: string;
}

export interface LoadedEndpoint {
  profile: EndpointProfile;
  apiKey: string | null;
}

export interface HistoryPerformanceSummary {
  averageTtftMs?: number;
  averageTotalMs?: number;
  averageTokensPerSecond?: number;
  successRate: number;
  completedStreamRate?: number;
}

export interface ReportHistoryItem {
  id: string;
  endpointId: string;
  startedAt: string;
  finishedAt: string;
  summary: string;
  scores: CheckupScores;
  performance: HistoryPerformanceSummary;
  report?: CheckupReport;
  cacheStatus?: CacheStatus;
  createdAt: string;
}

export interface MonitoringPlan {
  endpointId: string;
  enabled: boolean;
  intervalMinutes: number;
  lastAttemptAt?: string;
  lastSuccessAt?: string;
  lastError?: string;
  updatedAt: string;
}

export interface SaveMonitoringPlanInput {
  endpointId: string;
  enabled: boolean;
  intervalMinutes: number;
}

export interface MonitoringAttemptInput {
  endpointId: string;
  attemptedAt: string;
  success: boolean;
  error?: string;
}

export interface StorageService {
  readonly mode: StorageMode;
  initialize(): Promise<void>;
  listEndpoints(): Promise<EndpointProfile[]>;
  saveEndpoint(input: SaveEndpointInput): Promise<EndpointProfile>;
  loadEndpoint(id: string): Promise<LoadedEndpoint | null>;
  deleteEndpoint(id: string): Promise<void>;
  saveReport(endpointId: string, report: CheckupReport): Promise<ReportHistoryItem>;
  listReports(endpointId: string, limit?: number): Promise<ReportHistoryItem[]>;
  listMonitoringPlans(): Promise<MonitoringPlan[]>;
  getMonitoringPlan(endpointId: string): Promise<MonitoringPlan | null>;
  saveMonitoringPlan(input: SaveMonitoringPlanInput): Promise<MonitoringPlan>;
  recordMonitoringAttempt(input: MonitoringAttemptInput): Promise<void>;
}
