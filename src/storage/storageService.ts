import { CheckupReport } from '../domain/types';
import { summarizeReportPerformance } from '../core/history';
import {
  EndpointProfile,
  LoadedEndpoint,
  MonitoringAttemptInput,
  MonitoringPlan,
  ReportHistoryItem,
  SaveEndpointInput,
  StorageService,
} from './types';

const endpoints = new Map<string, EndpointProfile>();
const keys = new Map<string, string>();
const reports: ReportHistoryItem[] = [];
const monitoringPlans = new Map<string, MonitoringPlan>();

function createId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function cloneProfile(profile: EndpointProfile): EndpointProfile {
  return { ...profile };
}

function cloneReport(report: ReportHistoryItem): ReportHistoryItem {
  return {
    ...report,
    scores: { ...report.scores },
    performance: { ...report.performance },
    report: report.report
      ? (JSON.parse(JSON.stringify(report.report)) as CheckupReport)
      : undefined,
  };
}

export const storageService: StorageService = {
  mode: 'session-memory',

  async initialize() {},

  async listEndpoints() {
    return [...endpoints.values()]
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .map(cloneProfile);
  },

  async saveEndpoint(input: SaveEndpointInput) {
    const now = new Date().toISOString();
    const existing = input.id ? endpoints.get(input.id) : undefined;
    const id = input.id ?? createId('endpoint');
    const profile: EndpointProfile = {
      id,
      name: input.name.trim(),
      protocol: input.protocol,
      baseUrl: input.baseUrl.trim(),
      model: input.model.trim(),
      hasKey: Boolean(input.apiKey),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    endpoints.set(id, profile);
    keys.set(id, input.apiKey);
    return cloneProfile(profile);
  },

  async loadEndpoint(id: string): Promise<LoadedEndpoint | null> {
    const profile = endpoints.get(id);
    if (!profile) return null;
    return { profile: cloneProfile(profile), apiKey: keys.get(id) ?? null };
  },

  async deleteEndpoint(id: string) {
    endpoints.delete(id);
    keys.delete(id);
    monitoringPlans.delete(id);
    for (let index = reports.length - 1; index >= 0; index -= 1) {
      if (reports[index].endpointId === id) reports.splice(index, 1);
    }
  },

  async saveReport(endpointId: string, report: CheckupReport) {
    const item: ReportHistoryItem = {
      id: createId('report'),
      endpointId,
      startedAt: report.startedAt,
      finishedAt: report.finishedAt,
      summary: report.summary,
      scores: { ...report.scores },
      performance: summarizeReportPerformance(report),
      report: JSON.parse(JSON.stringify(report)) as CheckupReport,
      cacheStatus: report.cache?.status,
      createdAt: new Date().toISOString(),
    };
    reports.push(item);
    return cloneReport(item);
  },

  async listReports(endpointId: string, limit = 20) {
    return reports
      .filter((report) => report.endpointId === endpointId)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .slice(0, limit)
      .map(cloneReport);
  },

  async listMonitoringPlans() {
    return [...monitoringPlans.values()].map((plan) => ({ ...plan }));
  },

  async getMonitoringPlan(endpointId: string) {
    const plan = monitoringPlans.get(endpointId);
    return plan ? { ...plan } : null;
  },

  async saveMonitoringPlan(input) {
    const existing = monitoringPlans.get(input.endpointId);
    const plan: MonitoringPlan = {
      endpointId: input.endpointId,
      enabled: input.enabled,
      intervalMinutes: Math.max(15, Math.round(input.intervalMinutes)),
      lastAttemptAt: existing?.lastAttemptAt,
      lastSuccessAt: existing?.lastSuccessAt,
      lastError: existing?.lastError,
      updatedAt: new Date().toISOString(),
    };
    monitoringPlans.set(input.endpointId, plan);
    return { ...plan };
  },

  async recordMonitoringAttempt(input: MonitoringAttemptInput) {
    const existing = monitoringPlans.get(input.endpointId);
    if (!existing) return;
    monitoringPlans.set(input.endpointId, {
      ...existing,
      lastAttemptAt: input.attemptedAt,
      lastSuccessAt: input.success ? input.attemptedAt : existing.lastSuccessAt,
      lastError: input.success ? undefined : input.error ?? '监测失败',
      updatedAt: input.attemptedAt,
    });
  },
};
