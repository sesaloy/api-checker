import {
  AdapterResponse,
  CacheCheckResult,
  CacheSample,
  CacheTestPhase,
  EndpointConfig,
} from '../domain/types';
import { analyzeCacheSamples, createCacheTestPrompts } from './cache';

export type CacheProgress = (
  completed: number,
  total: number,
  phase: CacheTestPhase,
) => void;

export type CacheRequestExecutor = (
  config: EndpointConfig,
  prefix: string,
  expectedReply: string,
) => Promise<AdapterResponse>;

export interface CacheRunnerOptions {
  seed?: number;
}

const phases: Array<{ phase: CacheTestPhase; useControlPrefix: boolean }> = [
  { phase: 'cold', useControlPrefix: false },
  { phase: 'warm', useControlPrefix: false },
  { phase: 'control', useControlPrefix: true },
];

export async function runCacheCheckup(
  config: EndpointConfig,
  request: CacheRequestExecutor,
  onProgress?: CacheProgress,
  options: CacheRunnerOptions = {},
): Promise<CacheCheckResult> {
  const prompts = createCacheTestPrompts(options.seed ?? (Date.now() & 0xffffffff));
  const samples: CacheSample[] = [];

  for (let index = 0; index < phases.length; index += 1) {
    const item = phases[index];
    onProgress?.(index, phases.length, item.phase);
    const prefix = item.useControlPrefix
      ? prompts.controlPrefix
      : prompts.stablePrefix;

    try {
      const response = await request(config, prefix, prompts.expectedReply);
      samples.push({
        phase: item.phase,
        usage: response.usage,
        metrics: response.metrics,
      });
    } catch (error) {
      samples.push({
        phase: item.phase,
        error: error instanceof Error ? error.message : '未知缓存请求错误',
      });
    }

    onProgress?.(index + 1, phases.length, item.phase);
  }

  return analyzeCacheSamples(
    config.protocol,
    prompts.stablePrefix.length,
    samples,
  );
}
