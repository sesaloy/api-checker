import { StorageService } from '../storage/types';

export interface MonitoringSchedulerState {
  available: boolean;
  registered: boolean;
  minimumInterval?: number;
}
export async function syncMonitoringScheduler(
  _storage: StorageService,
): Promise<MonitoringSchedulerState> {
  return { available: false, registered: false };
}
