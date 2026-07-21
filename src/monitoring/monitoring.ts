import { CheckupReport, EndpointConfig } from '../domain/types';
import { MonitoringPlan, StorageService } from '../storage/types';

export interface MonitoringRunSummary {
  dueCount: number;
  successCount: number;
  failureCount: number;
}

export type MonitoringCheckupRunner = (
  config: EndpointConfig,
) => Promise<CheckupReport>;

export function isMonitoringPlanDue(plan: MonitoringPlan, now: Date): boolean {
  if (!plan.enabled) return false;
  if (!plan.lastAttemptAt) return true;
  const elapsedMs = now.getTime() - new Date(plan.lastAttemptAt).getTime();
  return elapsedMs >= plan.intervalMinutes * 60 * 1000;
}

export async function runSingleMonitoringPlan(
  storage: StorageService,
  endpointId: string,
  runCheckup: MonitoringCheckupRunner,
  now = new Date(),
): Promise<boolean> {
  const attemptedAt = now.toISOString();
  try {
    const loaded = await storage.loadEndpoint(endpointId);
    if (!loaded?.apiKey) {
      throw new Error('监测端点缺少可用访问密钥');
    }
    const report = await runCheckup({
      protocol: loaded.profile.protocol,
      baseUrl: loaded.profile.baseUrl,
      apiKey: loaded.apiKey,
      model: loaded.profile.model,
    });
    await storage.saveReport(endpointId, report);
    await storage.recordMonitoringAttempt({
      endpointId,
      attemptedAt,
      success: true,
    });
    return true;
  } catch (error) {
    await storage.recordMonitoringAttempt({
      endpointId,
      attemptedAt,
      success: false,
      error: error instanceof Error ? error.message : '后台监测失败',
    });
    return false;
  }
}

export async function runDueMonitoringPlans(
  storage: StorageService,
  runCheckup: MonitoringCheckupRunner,
  now = new Date(),
): Promise<MonitoringRunSummary> {
  const plans = (await storage.listMonitoringPlans()).filter((plan) =>
    isMonitoringPlanDue(plan, now),
  );
  let successCount = 0;
  let failureCount = 0;

  for (const plan of plans) {
    if (
      await runSingleMonitoringPlan(
        storage,
        plan.endpointId,
        runCheckup,
        now,
      )
    ) {
      successCount += 1;
    } else {
      failureCount += 1;
    }
  }

  return { dueCount: plans.length, successCount, failureCount };
}
