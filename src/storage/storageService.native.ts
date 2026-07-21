import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';
import { CheckupReport, CheckupScores } from '../domain/types';
import { summarizeReportPerformance } from '../core/history';
import {
  EndpointProfile,
  HistoryPerformanceSummary,
  MonitoringAttemptInput,
  MonitoringPlan,
  ReportHistoryItem,
  SaveEndpointInput,
  StorageService,
} from './types';

interface EndpointRow {
  id: string;
  name: string;
  protocol: EndpointProfile['protocol'];
  base_url: string;
  model: string;
  has_key: number;
  created_at: string;
  updated_at: string;
}

interface ReportRow {
  id: string;
  endpoint_id: string;
  started_at: string;
  finished_at: string;
  summary: string;
  scores_json: string;
  performance_json: string | null;
  report_json: string | null;
  cache_status: ReportHistoryItem['cacheStatus'] | null;
  created_at: string;
}

interface MonitoringPlanRow {
  endpoint_id: string;
  enabled: number;
  interval_minutes: number;
  last_attempt_at: string | null;
  last_success_at: string | null;
  last_error: string | null;
  updated_at: string;
}

const secureOptions: SecureStore.SecureStoreOptions = {
  keychainService: 'relay-checkup-api-keys',
};

let databasePromise: Promise<SQLite.SQLiteDatabase> | undefined;
let initializationPromise: Promise<void> | undefined;

function createId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function keyName(endpointId: string): string {
  return `relay_checkup_endpoint_${endpointId}`;
}

function mapEndpoint(row: EndpointRow): EndpointProfile {
  return {
    id: row.id,
    name: row.name,
    protocol: row.protocol,
    baseUrl: row.base_url,
    model: row.model,
    hasKey: row.has_key === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function parseScores(value: string): CheckupScores {
  const parsed = JSON.parse(value) as CheckupScores;
  return { ...parsed };
}

function parsePerformance(value: string | null): HistoryPerformanceSummary {
  if (!value) return { successRate: 0 };
  try {
    return JSON.parse(value) as HistoryPerformanceSummary;
  } catch {
    return { successRate: 0 };
  }
}

function parseReport(value: string | null): CheckupReport | undefined {
  if (!value) return undefined;
  try {
    return JSON.parse(value) as CheckupReport;
  } catch {
    return undefined;
  }
}

function mapReport(row: ReportRow): ReportHistoryItem {
  return {
    id: row.id,
    endpointId: row.endpoint_id,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    summary: row.summary,
    scores: parseScores(row.scores_json),
    performance: parsePerformance(row.performance_json),
    report: parseReport(row.report_json),
    cacheStatus: row.cache_status ?? undefined,
    createdAt: row.created_at,
  };
}

function mapMonitoringPlan(row: MonitoringPlanRow): MonitoringPlan {
  return {
    endpointId: row.endpoint_id,
    enabled: row.enabled === 1,
    intervalMinutes: row.interval_minutes,
    lastAttemptAt: row.last_attempt_at ?? undefined,
    lastSuccessAt: row.last_success_at ?? undefined,
    lastError: row.last_error ?? undefined,
    updatedAt: row.updated_at,
  };
}

async function initializeDatabase(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS endpoints (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      protocol TEXT NOT NULL,
      base_url TEXT NOT NULL,
      model TEXT NOT NULL,
      has_key INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY NOT NULL,
      endpoint_id TEXT NOT NULL,
      started_at TEXT NOT NULL,
      finished_at TEXT NOT NULL,
      summary TEXT NOT NULL,
      scores_json TEXT NOT NULL,
      performance_json TEXT,
      report_json TEXT,
      cache_status TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (endpoint_id) REFERENCES endpoints(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_reports_endpoint_created
      ON reports(endpoint_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS monitoring_plans (
      endpoint_id TEXT PRIMARY KEY NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 0,
      interval_minutes INTEGER NOT NULL DEFAULT 60,
      last_attempt_at TEXT,
      last_success_at TEXT,
      last_error TEXT,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (endpoint_id) REFERENCES endpoints(id) ON DELETE CASCADE
    );
  `);

  const reportColumns = await db.getAllAsync<{ name: string }>(
    'PRAGMA table_info(reports)',
  );
  if (!reportColumns.some((column) => column.name === 'performance_json')) {
    await db.execAsync('ALTER TABLE reports ADD COLUMN performance_json TEXT;');
  }
  if (!reportColumns.some((column) => column.name === 'report_json')) {
    await db.execAsync('ALTER TABLE reports ADD COLUMN report_json TEXT;');
  }
}

async function database(): Promise<SQLite.SQLiteDatabase> {
  databasePromise ??= SQLite.openDatabaseAsync('relay-checkup.db');
  const db = await databasePromise;
  initializationPromise ??= initializeDatabase(db);
  await initializationPromise;
  return db;
}

export const storageService: StorageService = {
  mode: 'native-secure',

  async initialize() {
    await database();
  },

  async listEndpoints() {
    const db = await database();
    const rows = await db.getAllAsync<EndpointRow>(
      'SELECT * FROM endpoints ORDER BY updated_at DESC',
    );
    return rows.map(mapEndpoint);
  },

  async saveEndpoint(input: SaveEndpointInput) {
    const db = await database();
    const id = input.id ?? createId('endpoint');
    const previous = await db.getFirstAsync<EndpointRow>(
      'SELECT * FROM endpoints WHERE id = ?',
      id,
    );
    const previousKey = await SecureStore.getItemAsync(keyName(id), secureOptions);
    const now = new Date().toISOString();

    await SecureStore.setItemAsync(keyName(id), input.apiKey, secureOptions);
    try {
      await db.runAsync(
        `INSERT INTO endpoints
          (id, name, protocol, base_url, model, has_key, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          protocol = excluded.protocol,
          base_url = excluded.base_url,
          model = excluded.model,
          has_key = 1,
          updated_at = excluded.updated_at`,
        id,
        input.name.trim(),
        input.protocol,
        input.baseUrl.trim(),
        input.model.trim(),
        previous?.created_at ?? now,
        now,
      );
    } catch (error) {
      if (previousKey === null) {
        await SecureStore.deleteItemAsync(keyName(id), secureOptions);
      } else {
        await SecureStore.setItemAsync(keyName(id), previousKey, secureOptions);
      }
      throw error;
    }

    const saved = await db.getFirstAsync<EndpointRow>(
      'SELECT * FROM endpoints WHERE id = ?',
      id,
    );
    if (!saved) throw new Error('端点保存后无法读取');
    return mapEndpoint(saved);
  },

  async loadEndpoint(id: string) {
    const db = await database();
    const row = await db.getFirstAsync<EndpointRow>(
      'SELECT * FROM endpoints WHERE id = ?',
      id,
    );
    if (!row) return null;
    return {
      profile: mapEndpoint(row),
      apiKey: await SecureStore.getItemAsync(keyName(id), secureOptions),
    };
  },

  async deleteEndpoint(id: string) {
    const db = await database();
    const previousKey = await SecureStore.getItemAsync(keyName(id), secureOptions);
    await SecureStore.deleteItemAsync(keyName(id), secureOptions);
    try {
      await db.runAsync('DELETE FROM endpoints WHERE id = ?', id);
    } catch (error) {
      if (previousKey !== null) {
        await SecureStore.setItemAsync(keyName(id), previousKey, secureOptions);
      }
      throw error;
    }
  },

  async saveReport(endpointId: string, report: CheckupReport) {
    const db = await database();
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
    await db.runAsync(
      `INSERT INTO reports
        (id, endpoint_id, started_at, finished_at, summary, scores_json, performance_json, report_json, cache_status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      item.id,
      item.endpointId,
      item.startedAt,
      item.finishedAt,
      item.summary,
      JSON.stringify(item.scores),
      JSON.stringify(item.performance),
      JSON.stringify(item.report),
      item.cacheStatus ?? null,
      item.createdAt,
    );
    return item;
  },

  async listReports(endpointId: string, limit = 20) {
    const db = await database();
    const rows = await db.getAllAsync<ReportRow>(
      `SELECT * FROM reports
       WHERE endpoint_id = ?
       ORDER BY created_at DESC
       LIMIT ?`,
      endpointId,
      limit,
    );
    return rows.map(mapReport);
  },

  async listMonitoringPlans() {
    const db = await database();
    const rows = await db.getAllAsync<MonitoringPlanRow>(
      'SELECT * FROM monitoring_plans ORDER BY updated_at DESC',
    );
    return rows.map(mapMonitoringPlan);
  },

  async getMonitoringPlan(endpointId: string) {
    const db = await database();
    const row = await db.getFirstAsync<MonitoringPlanRow>(
      'SELECT * FROM monitoring_plans WHERE endpoint_id = ?',
      endpointId,
    );
    return row ? mapMonitoringPlan(row) : null;
  },

  async saveMonitoringPlan(input) {
    const db = await database();
    const now = new Date().toISOString();
    await db.runAsync(
      `INSERT INTO monitoring_plans
        (endpoint_id, enabled, interval_minutes, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(endpoint_id) DO UPDATE SET
        enabled = excluded.enabled,
        interval_minutes = excluded.interval_minutes,
        updated_at = excluded.updated_at`,
      input.endpointId,
      input.enabled ? 1 : 0,
      Math.max(15, Math.round(input.intervalMinutes)),
      now,
    );
    const row = await db.getFirstAsync<MonitoringPlanRow>(
      'SELECT * FROM monitoring_plans WHERE endpoint_id = ?',
      input.endpointId,
    );
    if (!row) throw new Error('监测计划保存后无法读取');
    return mapMonitoringPlan(row);
  },

  async recordMonitoringAttempt(input: MonitoringAttemptInput) {
    const db = await database();
    await db.runAsync(
      `UPDATE monitoring_plans SET
        last_attempt_at = ?,
        last_success_at = CASE WHEN ? = 1 THEN ? ELSE last_success_at END,
        last_error = CASE WHEN ? = 1 THEN NULL ELSE ? END,
        updated_at = ?
       WHERE endpoint_id = ?`,
      input.attemptedAt,
      input.success ? 1 : 0,
      input.attemptedAt,
      input.success ? 1 : 0,
      input.error ?? '监测失败',
      input.attemptedAt,
      input.endpointId,
    );
  },
};
