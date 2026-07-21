import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { StorageService } from '../storage/types';
import { MONITORING_BACKGROUND_TASK } from './constants';
import type { MonitoringSchedulerState } from './scheduler';

export async function syncMonitoringScheduler(
  storage: StorageService,
): Promise<MonitoringSchedulerState> {
  const status = await BackgroundTask.getStatusAsync();
  if (status !== BackgroundTask.BackgroundTaskStatus.Available) {
    return { available: false, registered: false };
  }

  const enabledPlans = (await storage.listMonitoringPlans()).filter(
    (plan) => plan.enabled,
  );
  const registered = await TaskManager.isTaskRegisteredAsync(
    MONITORING_BACKGROUND_TASK,
  );
  if (enabledPlans.length === 0) {
    if (registered) {
      await BackgroundTask.unregisterTaskAsync(MONITORING_BACKGROUND_TASK);
    }
    return { available: true, registered: false };
  }

  const minimumInterval = Math.max(
    15,
    Math.min(...enabledPlans.map((plan) => plan.intervalMinutes)),
  );
  await BackgroundTask.registerTaskAsync(MONITORING_BACKGROUND_TASK, {
    minimumInterval,
  });
  return { available: true, registered: true, minimumInterval };
}
