import {
  runCacheProbeRequest,
  runProbeRequest,
} from '../adapters/apiClient';
import {
  buildQuickCheckupReport,
  CheckupOptions,
  CheckupProgress,
} from '../core/report';
import { CheckupReport, EndpointConfig } from '../domain/types';

export function runQuickCheckup(
  config: EndpointConfig,
  onProgress?: CheckupProgress,
  options: CheckupOptions = {},
): Promise<CheckupReport> {
  return buildQuickCheckupReport(
    config,
    {
      probeRequest: runProbeRequest,
      cacheRequest: runCacheProbeRequest,
    },
    onProgress,
    options,
  );
}
