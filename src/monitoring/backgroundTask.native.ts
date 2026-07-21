import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { runQuickCheckup } from '../services/checkupService';
import { storageService } from '../storage/storageService';
import { MONITORING_BACKGROUND_TASK } from './constants';
import { runDueMonitoringPlans } from './monitoring';

TaskManager.defineTask(MONITORING_BACKGROUND_TASK, async () => {
  try {
    await storageService.initialize();
    await runDueMonitoringPlans(storageService, (config) =>
      runQuickCheckup(config, undefined, { mode: 'quick' }),
    );
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});
